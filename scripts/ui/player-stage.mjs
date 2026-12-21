// The shared reading window. Everyone, GM included, sees the same thing here, and it is
// rendered from the public snapshot and the public deck catalog only. The toolbar holds this
// player's own sound and motion preferences, which affect no one else.

import { motionAllowed } from "../core/prefs.mjs";
import { STAGE_APP_ID, TEMPLATES } from "../foundry/constants.mjs";
import { getPrefs, setPrefs } from "../foundry/prefs-store.mjs";
import { buildStageView } from "./stage-view.mjs";

/** Questions longer than this are shown shortened on the stage, with a control to expand. */
const LONG_QUESTION = 120;
const systemReducedMotion = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

export function definePlayerStage(runtime) {
  const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

  return class PlayerStage extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      id: STAGE_APP_ID,
      classes: ["sot-window", "sot-stage-window"],
      window: { title: "SOT.Stage.Title", resizable: true },
      position: { width: 1040, height: 700 },
      actions: {
        inspect: PlayerStage.#onInspect,
        closeInspect: PlayerStage.#onCloseInspect,
        toggleMute: () => setPrefs({ muted: !getPrefs().muted }),
        toggleQuestion: PlayerStage.#onToggleQuestion,
        enableSound: PlayerStage.#onEnableSound,
        revealCard: PlayerStage.#onRevealCard
      }
    };

    // Keeps the table's scroll position across the re-render that every reveal causes.
    static PARTS = { main: { template: TEMPLATES.stage, scrollable: [".sot-table"] } };

    #inspecting = null; // slot id being inspected, local to this client
    #pendingEffect = null; // effect for the next render only; never replayed
    #returnFocus = false;
    #questionExpanded = null; // session id whose long question this player expanded

    /** Ask for a one-shot effect on the next render (set only for live changes). */
    queueEffect(effect) {
      this.#pendingEffect = effect;
    }

    async _prepareContext() {
      const store = runtime.store;
      const snapshot = store?.current ?? null;
      const view = buildStageView(snapshot, runtime.deck, runtime.paths);
      const prefs = getPrefs();
      view.emptyKey = !store || store.corrupt ? "SOT.Stage.Unavailable" : "SOT.Stage.Empty";
      view.prefs = prefs;
      view.volumePercent = Math.round(prefs.volume * 100);
      view.reduced = !view.active || !motionAllowed(prefs, snapshot.presentation, systemReducedMotion());
      view.needsUnlock = view.active && snapshot.presentation.soundsEnabled && !prefs.muted && runtime.audio?.locked === true;
      view.questionLong = view.active && view.question.length > LONG_QUESTION;
      view.questionClamped = view.questionLong && this.#questionExpanded !== snapshot.sessionId;
      // Only the GM conducting this reading can reveal by clicking a face-down card. The page
      // still holds public data only: the click sends a position to this GM's own controller.
      view.canReveal = view.active && runtime.controller?.controls(snapshot.sessionId) === true;
      const slots = view.groups.flatMap((g) => g.slots);
      const inspected = slots.find((s) => s.id === this.#inspecting && s.revealed);
      if (inspected) view.inspect = inspected;
      else this.#inspecting = null;
      return view;
    }

    _onRender(context, options) {
      super._onRender(context, options);
      const root = this.element;

      // Missing image: try the approved original once, then fall back to a plain frame.
      for (const img of root.querySelectorAll("img[data-fallback]")) {
        img.addEventListener("error", () => {
          const fallback = img.dataset.fallback;
          if (fallback && img.getAttribute("src") !== fallback) img.setAttribute("src", fallback);
          else img.closest(".sot-card, .sot-inspect-art")?.classList.add("sot-image-missing");
        });
      }

      root.querySelector('[name="volume"]')?.addEventListener("change", (event) => setPrefs({ volume: Number(event.target.value) / 100 }));
      root.querySelector('[name="reducedMotion"]')?.addEventListener("change", (event) => setPrefs({ reducedMotion: event.target.checked }));
      root.querySelector(".sot-inspect")?.addEventListener("keydown", (event) => {
        if (event.key === "Escape") { event.stopPropagation(); PlayerStage.#onCloseInspect.call(this); }
      });

      if (context.inspect) root.querySelector('[data-action="closeInspect"]')?.focus();
      else if (this.#returnFocus) root.querySelector(`.sot-card[data-slot-id="${this.#returnFocus}"]`)?.focus();
      this.#returnFocus = false;

      // One-shot effect for a live change. Hydration, reopen and unrelated re-renders have none.
      const effect = this.#pendingEffect;
      this.#pendingEffect = null;
      if (!effect || context.reduced) return;
      if (effect.kind === "deal") {
        const targets = effect.slotId ? root.querySelectorAll(`.sot-slot[data-slot-id="${effect.slotId}"]`) : root.querySelectorAll(".sot-slot");
        targets.forEach((el, i) => { el.style.setProperty("--sot-i", String(i)); el.classList.add("sot-anim-deal"); });
      } else if (effect.kind === "reveal") {
        root.querySelector(`.sot-slot[data-slot-id="${effect.slotId}"]`)?.classList.add("sot-anim-reveal");
      }
    }

    _onFirstRender(context, options) {
      super._onFirstRender(context, options);
      runtime.onStageOpened?.();
    }

    _onClose(options) {
      super._onClose(options);
      this.#inspecting = null;
      runtime.onStageClosed?.(); // dismissing stops this client's ceremony audio
    }

    static #onInspect(event, target) {
      this.#inspecting = target.dataset.slotId;
      this.render();
    }

    static async #onRevealCard(event, target) {
      const controller = runtime.controller;
      if (!controller) return;
      game.tooltip?.deactivate(); // the card under it is about to be replaced by its face
      const result = await controller.reveal(target.dataset.slotId);
      // BUSY is a second click while the first is still being confirmed: nothing to report.
      if (!result.ok && result.code !== "BUSY") {
        ui.notifications.warn(game.i18n.format("SOT.Error.Generic", { message: result.message }));
      }
    }

    static #onCloseInspect() {
      this.#returnFocus = this.#inspecting;
      this.#inspecting = null;
      this.render();
    }

    static async #onToggleQuestion() {
      const sessionId = runtime.store?.current?.sessionId ?? null;
      this.#questionExpanded = this.#questionExpanded === sessionId ? null : sessionId;
      await this.render();
      this.element.querySelector('[data-action="toggleQuestion"]')?.focus();
    }

    static #onEnableSound() {
      // The click itself is the gesture the browser was waiting for.
      runtime.audio?.onUnlocked();
      setTimeout(() => this.rendered && this.render(), 150);
    }
  };
}
