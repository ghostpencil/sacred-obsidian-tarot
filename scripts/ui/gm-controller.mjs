// The GM's private console. It is only ever constructed for a GM or Assistant GM, and it is the
// only place the draft, the prepared choices and the private order are shown. Nothing here is
// written anywhere except through the controller, which publishes the public projection only.

import { DEFAULT_LAYOUT_ID, LAYOUTS, MAX_CLARIFIERS, getLayout } from "../core/layouts.mjs";
import { MAX_QUESTION_LENGTH, readingPool, remainingCardIds } from "../core/ceremony-machine.mjs";
import { DEFAULT_POOL, POOLS, cardGroups, poolCardIds } from "../core/deck.mjs";
import { playersCanWriteSettings } from "../foundry/authority.mjs";
import { CONSOLE_APP_ID, STAGE_APP_ID, TEMPLATES } from "../foundry/constants.mjs";
import { saveReading } from "../foundry/journal-archive.mjs";
import { getEndSavePreference, getReversalChance } from "../foundry/gm-settings.mjs";
import { endChoices } from "../core/end-policy.mjs";

const freshDraft = () => ({
  layoutId: DEFAULT_LAYOUT_ID,
  pool: DEFAULT_POOL,
  publicQuestion: "",
  mode: "random",
  reversalsEnabled: false,
  showSignificance: true,
  effectsEnabled: true,
  soundsEnabled: true,
  picks: {} // slotId -> { cardId, reversed }; prepared mode only
});

export function defineGmController(runtime) {
  const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
  const t = (key) => game.i18n.localize(key);
  // Dialog text below is fixed text from the language file; no user input is interpolated.
  const confirm = (name) => DialogV2.confirm({
    window: { title: t(`SOT.Confirm.${name}Title`) },
    content: `<p>${t(`SOT.Confirm.${name}Body`)}</p>`,
    rejectClose: false
  });

  return class GmController extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      id: CONSOLE_APP_ID,
      classes: ["sot-window", "sot-console-window"],
      window: { title: "SOT.Console.Title", resizable: true },
      position: { width: 460, height: "auto", top: 70, left: 120 },
      actions: {
        begin: GmController.#onBegin,
        reveal: GmController.#onReveal,
        revealNext: GmController.#onRevealNext,
        addClarifier: GmController.#onAddClarifier,
        save: GmController.#onSave,
        end: GmController.#onEnd,
        abandon: GmController.#onAbandon,
        resume: GmController.#onResume,
        openStage: () => runtime.openStage()
      }
    };

    static PARTS = { main: { template: TEMPLATES.console } };

    /** The unpublished draft. Lives in this window only. */
    #draft = freshDraft();

    async _prepareContext() {
      const controller = runtime.controller;
      const deck = runtime.deck;
      const deckError = !deck || !controller;
      const status = deckError ? { phase: "idle", busy: false } : controller.status();
      const unsafe = playersCanWriteSettings();
      const draft = this.#draft;
      const snapshot = runtime.store?.current;
      const context = {
        status: status.phase,
        isIdle: status.phase === "idle",
        isControlling: status.phase === "controlling",
        isDetached: status.phase === "detached",
        ownedByMe: status.ownedByMe === true,
        deckError,
        unsafe,
        blocked: deckError || unsafe,
        maxQuestion: MAX_QUESTION_LENGTH,
        reversalsLabel: game.i18n.format("SOT.Console.ReversalsWithChance", { chance: getReversalChance() }),
        draft,
        isPrepared: draft.mode === "prepared",
        layouts: LAYOUTS.map((l) => ({ id: l.id, name: l.name, selected: l.id === draft.layoutId })),
        pools: deck ? POOLS.map((id) => ({
          id,
          name: game.i18n.format(id === "full" ? "SOT.Console.PoolFull" : "SOT.Console.PoolMajor", { count: poolCardIds(deck, id).length }),
          selected: id === draft.pool
        })) : [],
        hasRevealed: snapshot?.phase === "active" && snapshot.slots.some((s) => s.revealed),
        canResume: status.phase === "detached" && controller.canResume()
      };
      if (context.isIdle && context.isPrepared && deck) {
        const layout = getLayout(draft.layoutId);
        const inPool = new Set(poolCardIds(deck, draft.pool) ?? []);
        const taken = new Set(layout.positions.map((p) => draft.picks[p.id]?.cardId).filter((id) => inPool.has(id)));
        context.positions = layout.positions.map((p) => {
          const pick = draft.picks[p.id] ?? {};
          return {
            id: p.id,
            label: p.label,
            reversed: pick.reversed === true,
            groups: this.#groups(draft.pool, (c) => ({ selected: c.id === pick.cardId, taken: taken.has(c.id) && c.id !== pick.cardId }))
          };
        });
      }
      if (context.isControlling) {
        const secret = controller.privateView();
        const clarifierCount = secret.slots.length - getLayout(secret.layoutId).positions.length;
        const remaining = remainingCardIds(secret, deck);
        context.slots = secret.slots.map((slot) => ({
          id: slot.id,
          label: slot.label,
          revealed: slot.revealed,
          name: deck.getCard(slot.cardId).name,
          reversed: slot.orientation === "reversed"
        }));
        context.hasConcealed = secret.slots.some((slot) => !slot.revealed);
        context.reversalsEnabled = secret.reversalsEnabled;
        context.clarifierCount = clarifierCount;
        context.clarifierMax = MAX_CLARIFIERS;
        context.canClarify = clarifierCount < MAX_CLARIFIERS && remaining.length > 0;
        const used = new Set(secret.slots.map((s) => s.cardId));
        context.remainingGroups = this.#groups(readingPool(secret), () => ({}), used);
      }
      return context;
    }

    /** A pool's cards for a picker, grouped (Major Arcana, then each suit) under localized labels. */
    #groups(pool, extra, exclude) {
      return cardGroups(runtime.deck, pool, exclude).map((g) => ({
        label: t(`SOT.Group.${g.id}`),
        cards: g.cards.map((c) => ({ id: c.id, name: c.name, ...extra(c) }))
      }));
    }

    _onRender(context, options) {
      super._onRender(context, options);
      const form = this.element.querySelector(".sot-console");
      form?.addEventListener("change", (event) => {
        if (!this.element.querySelector('[name="layoutId"]')) return; // not the draft form
        this.#readDraft();
        // Structural choices redraw the form; everything else is updated in place to keep focus.
        if (event.target.matches("[data-rerender]")) this.render();
        else if (event.target.matches("[data-pick]")) this.#syncTakenOptions();
      });
    }

    #readDraft() {
      const root = this.element;
      const value = (name) => root.querySelector(`[name="${name}"]`);
      if (!value("layoutId")) return;
      const picks = { ...this.#draft.picks };
      for (const select of root.querySelectorAll("[data-pick]")) {
        const slotId = select.dataset.pick;
        picks[slotId] = { cardId: select.value || null, reversed: value(`rev-${slotId}`)?.checked === true };
      }
      this.#draft = {
        layoutId: value("layoutId").value,
        pool: value("pool")?.value ?? this.#draft.pool,
        publicQuestion: value("publicQuestion").value,
        mode: value("mode").value,
        reversalsEnabled: value("reversalsEnabled").checked,
        showSignificance: value("showSignificance").checked,
        effectsEnabled: value("effectsEnabled").checked,
        soundsEnabled: value("soundsEnabled").checked,
        picks
      };
    }

    /** Grey out cards already chosen for another position, without redrawing the form. */
    #syncTakenOptions() {
      const selects = [...this.element.querySelectorAll("[data-pick]")];
      const chosen = selects.map((s) => s.value).filter(Boolean);
      for (const select of selects) {
        for (const option of select.options) {
          option.disabled = option.value !== "" && option.value !== select.value && chosen.includes(option.value);
        }
      }
    }

    #toMachineDraft() {
      const d = this.#draft;
      const layout = getLayout(d.layoutId);
      const selections = d.mode !== "prepared" || !layout ? [] : layout.positions
        .filter((p) => d.picks[p.id]?.cardId)
        .map((p) => ({ slotId: p.id, cardId: d.picks[p.id].cardId, orientation: d.reversalsEnabled && d.picks[p.id].reversed ? "reversed" : "upright" }));
      return {
        deckId: runtime.deck.id,
        pool: d.pool,
        layoutId: d.layoutId,
        publicQuestion: d.publicQuestion,
        mode: d.mode,
        reversalsEnabled: d.reversalsEnabled,
        reversalChance: getReversalChance(),
        showSignificance: d.showSignificance,
        effectsEnabled: d.effectsEnabled,
        soundsEnabled: d.soundsEnabled,
        selections
      };
    }

    /**
     * Run one command with the console's own buttons disabled until it is confirmed. The window
     * header (close, menu) is left alone: the render below never redraws it, so disabling it
     * there would leave the window impossible to close.
     */
    async #run(command) {
      const buttons = [...this.element.querySelectorAll(".sot-console button:not(:disabled)")];
      buttons.forEach((b) => { b.disabled = true; });
      let result;
      try {
        result = await command();
      } catch (err) {
        result = { ok: false, message: err?.message ?? String(err) };
      } finally {
        buttons.forEach((b) => { b.disabled = false; });
      }
      if (!result.ok) {
        const detail = result.errors?.map((e) => e.message).join(" ") || result.message;
        ui.notifications.warn(game.i18n.format("SOT.Error.Generic", { message: detail }));
      }
      if (this.rendered) await this.render();
      return result;
    }

    async #save() {
      const snapshot = runtime.store.readLive();
      if (!snapshot || snapshot.phase !== "active") return { ok: false, message: t("SOT.Stage.Empty") };
      const saved = await saveReading(snapshot, runtime.deck);
      ui.notifications.info(game.i18n.format(saved.action === "created" ? "SOT.Console.SavedCreated" : "SOT.Console.SavedUpdated", { name: saved.name }));
      return saved;
    }

    static async #onBegin() {
      this.#readDraft();
      if (playersCanWriteSettings()) return;
      if (!(await confirm("Begin"))) return;
      const result = await this.#run(() => runtime.controller.begin(this.#toMachineDraft()));
      if (result.ok) this.#draft = { ...this.#draft, publicQuestion: "", picks: {} };
    }

    static async #onReveal(event, target) {
      await this.#run(() => runtime.controller.reveal(target.dataset.slotId));
    }

    static async #onRevealNext() {
      await this.#run(() => runtime.controller.revealNext());
    }

    static async #onAddClarifier() {
      const cardId = this.element.querySelector('[name="clarifierCard"]')?.value || undefined;
      const reversed = this.element.querySelector('[name="clarifierReversed"]')?.checked === true;
      // An explicit card takes the chosen orientation; a random card draws its own.
      const orientation = cardId ? (reversed ? "reversed" : "upright") : undefined;
      await this.#run(() => runtime.controller.addClarifier({ cardId, orientation }));
    }

    static async #onResume() {
      const result = await this.#run(() => runtime.controller.resume());
      // Face-down cards on this GM's stage become clickable once control is back.
      const stage = foundry.applications.instances.get(STAGE_APP_ID);
      if (result.ok && stage?.rendered) stage.render();
    }

    static async #onSave() {
      await this.#run(() => this.#save());
    }

    /**
     * Ask how to finish the reading, honouring the GM's "when a reading ends" preference.
     * `kind` is "End" or "Abandon". Returns "save", "end" or null (cancelled).
     */
    async #askFinish(kind) {
      const hasRevealed = runtime.store.readLive()?.slots?.some((s) => s.revealed) === true;
      const plan = endChoices(getEndSavePreference(), hasRevealed);
      const labels = {
        save: t(`SOT.Confirm.${kind}Save`),
        end: t(plan.buttons.includes("save") ? `SOT.Confirm.${kind}NoSave` : `SOT.Confirm.${kind}Plain`),
        cancel: t("SOT.Confirm.Cancel")
      };
      const body = plan.buttons.includes("save") && !plan.buttons.includes("end") ? `SOT.Confirm.${kind}BodySaving` : `SOT.Confirm.${kind}Body`;
      // Dialog text is fixed text from the language file; no user input is interpolated.
      const choice = await DialogV2.wait({
        window: { title: t(`SOT.Confirm.${kind}Title`) },
        content: `<p>${t(body)}</p>`,
        buttons: plan.buttons.map((action) => ({ action, label: labels[action], default: action === plan.default })),
        rejectClose: false
      });
      return choice === "save" || choice === "end" ? choice : null;
    }

    /** Save first when asked to; a failed save throws, and the reading stays on the table. */
    async #finish(choice, command) {
      await this.#run(async () => {
        if (choice === "save") await this.#save();
        return command();
      });
    }

    static async #onEnd() {
      const choice = await this.#askFinish("End");
      if (choice) await this.#finish(choice, () => runtime.controller.end());
    }

    static async #onAbandon() {
      const choice = await this.#askFinish("Abandon");
      if (choice) await this.#finish(choice, () => runtime.controller.abandon());
    }
  };
}
