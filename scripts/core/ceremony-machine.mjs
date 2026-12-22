// The ceremony as a pure state machine.
//
// The state returned here is the GM controller's PRIVATE state: it holds every slot's card and
// orientation, revealed or not, plus the draw mode, the deck pool and the reversal chance. It must only ever live in the controlling
// GM's browser memory. Anything shared with other clients goes through public-projection.mjs.
//
// Every transition takes the current state plus an explicit command and context, and returns
// either { ok: true, state } with a new frozen state, or { ok: false, code, message } with no
// state. Nothing is mutated, and time and randomness are injected, never read from globals.

import { MAX_CLARIFIERS, clarifierSlot, getLayout } from "./layouts.mjs";
import { randomInt, randomOrientation, shuffle } from "./shuffle.mjs";
import { POOLS, poolCardIds } from "./deck.mjs";
import { ORIENTATIONS, deepFreeze, isIsoInstant, isNonEmptyString, isPlainObject, isRevision } from "./util.mjs";

export const MODES = Object.freeze(["random", "prepared"]);
// How often a randomly drawn card comes up reversed, when reversals are on (owner decision
// 2026-12-22). The GM picks one in Configure Settings; a reading keeps the one it began with.
export const REVERSAL_CHANCES = Object.freeze({ 25: 0.25, 33: 1 / 3, 50: 0.5 });
export const DEFAULT_REVERSAL_CHANCE = "33";
/** The chance a reading draws with. A reading kept by 0.2.0 or earlier has none: it used 50%. */
const chanceOf = (state) => REVERSAL_CHANCES[state.reversalChance ?? "50"];
export const isReversalChance = (key) => typeof key === "string" && Object.hasOwn(REVERSAL_CHANCES, key);
export const MAX_QUESTION_LENGTH = 500; // owner decision 2026-12-20 (the prototype used 160)
const OPTION_KEYS = ["reversalsEnabled", "showSignificance", "effectsEnabled", "soundsEnabled"];

const fail = (code, message, extra = {}) => ({ ok: false, code, message, ...extra });
const ok = (state) => ({ ok: true, state: deepFreeze(state) });

/**
 * Check a GM draft before Begin.
 * @returns {{ok: boolean, errors: {code: string, message: string, slotId?: string}[]}}
 */
export function validateDraft(draft, deck) {
  const errors = [];
  const err = (code, message, slotId) => errors.push(slotId ? { code, message, slotId } : { code, message });
  if (!isPlainObject(draft)) {
    err("INVALID_DRAFT", "Draft must be an object.");
    return { ok: false, errors };
  }
  if (draft.deckId !== deck.id) err("UNKNOWN_DECK", `Deck "${draft.deckId}" is not available.`);
  const pool = POOLS.includes(draft.pool) ? poolCardIds(deck, draft.pool) : null;
  if (!pool) err("INVALID_POOL", "Choose the full deck or the Major Arcana.");
  const layout = typeof draft.layoutId === "string" ? getLayout(draft.layoutId) : undefined;
  if (!layout) err("UNKNOWN_LAYOUT", `Spread "${draft.layoutId}" is not available.`);
  if (!MODES.includes(draft.mode)) err("INVALID_MODE", "Mode must be random or prepared.");
  if (OPTION_KEYS.some((k) => typeof draft[k] !== "boolean")) err("INVALID_OPTION", "Reading options must be on or off.");
  if (!isReversalChance(draft.reversalChance)) err("INVALID_REVERSAL_CHANCE", "The reversal chance must be 25%, 33% or 50%.");
  if (typeof draft.publicQuestion !== "string" || draft.publicQuestion.trim().length > MAX_QUESTION_LENGTH) {
    err("INVALID_QUESTION", `The public question must be text of at most ${MAX_QUESTION_LENGTH} characters.`);
  }
  if (layout && pool && layout.positions.length > pool.length) err("DECK_TOO_SMALL", "The deck has fewer cards than the spread needs.");

  if (layout && draft.mode === "prepared") {
    const selections = Array.isArray(draft.selections) ? draft.selections : [];
    const slotIds = new Set(layout.positions.map((p) => p.id));
    const bySlot = new Map();
    const usedCards = new Set();
    for (const sel of selections) {
      if (!isPlainObject(sel) || !slotIds.has(sel.slotId)) { err("UNKNOWN_SLOT", "A selection names a position that is not in this spread."); continue; }
      if (bySlot.has(sel.slotId)) { err("DUPLICATE_SLOT", "A position has more than one selection.", sel.slotId); continue; }
      bySlot.set(sel.slotId, sel);
    }
    for (const pos of layout.positions) {
      const sel = bySlot.get(pos.id);
      if (!sel) { err("MISSING_SELECTION", `Choose a card for ${pos.label}.`, pos.id); continue; }
      if (typeof sel.cardId !== "string" || !deck.getCard(sel.cardId)) err("UNKNOWN_CARD", `${pos.label} names a card that is not in the deck.`, pos.id);
      else if (pool && !pool.includes(sel.cardId)) err("CARD_NOT_IN_POOL", `${pos.label} names a card that is not in the chosen deck.`, pos.id);
      else if (usedCards.has(sel.cardId)) err("DUPLICATE_CARD", `${pos.label} repeats a card already chosen.`, pos.id);
      else usedCards.add(sel.cardId);
      if (!ORIENTATIONS.includes(sel.orientation)) err("INVALID_ORIENTATION", `${pos.label} has an invalid orientation.`, pos.id);
      else if (sel.orientation === "reversed" && draft.reversalsEnabled !== true) err("REVERSAL_NOT_ENABLED", `${pos.label} is reversed but reversals are off.`, pos.id);
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Begin a reading from a valid draft.
 * @param {object} ctx {sessionId, controllerId, baseRevision, now, rng}; the new state's revision
 *   is baseRevision + 1 so revisions keep rising across sessions.
 */
export function begin(draft, deck, ctx) {
  if (!isPlainObject(ctx) || !isNonEmptyString(ctx.sessionId) || !isNonEmptyString(ctx.controllerId)
    || !isRevision(ctx.baseRevision) || !isIsoInstant(ctx.now) || typeof ctx.rng !== "function") {
    return fail("INVALID_CONTEXT", "Begin needs a session ID, controller ID, base revision, time and RNG.");
  }
  const check = validateDraft(draft, deck);
  if (!check.ok) return fail("INVALID_DRAFT", "The draft is not ready to begin.", { errors: check.errors });

  const layout = getLayout(draft.layoutId);
  let dealt;
  if (draft.mode === "prepared") {
    const bySlot = new Map(draft.selections.map((s) => [s.slotId, s]));
    dealt = layout.positions.map((p) => ({ cardId: bySlot.get(p.id).cardId, orientation: bySlot.get(p.id).orientation }));
  } else {
    const order = shuffle(poolCardIds(deck, draft.pool), ctx.rng).slice(0, layout.positions.length);
    const chance = REVERSAL_CHANCES[draft.reversalChance];
    dealt = order.map((cardId) => ({ cardId, orientation: draft.reversalsEnabled ? randomOrientation(ctx.rng, chance) : "upright" }));
  }
  const revision = ctx.baseRevision + 1;
  return ok({
    sessionId: ctx.sessionId,
    controllerId: ctx.controllerId,
    revision,
    phase: "active",
    deckId: deck.id,
    deckVersion: deck.version,
    layoutId: layout.id,
    publicQuestion: draft.publicQuestion.trim(),
    mode: draft.mode,
    pool: draft.pool,
    reversalsEnabled: draft.reversalsEnabled,
    reversalChance: draft.reversalChance,
    presentation: {
      showSignificance: draft.showSignificance,
      effectsEnabled: draft.effectsEnabled,
      soundsEnabled: draft.soundsEnabled
    },
    slots: layout.positions.map((p, i) => ({ id: p.id, label: p.label, revealed: false, ...dealt[i] })),
    lastEvent: { id: `${ctx.sessionId}:${revision}`, kind: "begin" },
    updatedAt: ctx.now
  });
}

/** Shared guard: the command must target this active session at exactly its current revision. */
function guard(state, command, ctx, { needsRng = false } = {}) {
  if (!isPlainObject(state) || !isNonEmptyString(state.sessionId)) return fail("NO_SESSION", "There is no reading to act on.");
  if (!isPlainObject(command)) return fail("INVALID_COMMAND", "The command is malformed.");
  if (!isPlainObject(ctx) || !isIsoInstant(ctx.now) || (needsRng && typeof ctx.rng !== "function")) {
    return fail("INVALID_CONTEXT", "The command needs a valid time" + (needsRng ? " and RNG." : "."));
  }
  if (command.sessionId !== state.sessionId) return fail("WRONG_SESSION", "The command belongs to a different reading.");
  if (state.phase !== "active") return fail("NOT_ACTIVE", "This reading has ended.");
  if (command.revision !== state.revision) return fail("STALE_REVISION", "The reading has changed since this command was issued.");
  return null;
}

function advance(state, ctx, kind, slotId, slots) {
  const revision = state.revision + 1;
  const lastEvent = { id: `${state.sessionId}:${revision}`, kind };
  if (slotId) lastEvent.slotId = slotId;
  return ok({ ...state, revision, slots, lastEvent, updatedAt: ctx.now });
}

/** Reveal one concealed slot. Command: {sessionId, revision, slotId}. */
export function reveal(state, command, ctx) {
  const rejected = guard(state, command, ctx);
  if (rejected) return rejected;
  const index = state.slots.findIndex((s) => s.id === command.slotId);
  if (index < 0) return fail("UNKNOWN_SLOT", "That position is not part of this reading.");
  if (state.slots[index].revealed) return fail("ALREADY_REVEALED", "That card is already revealed.");
  const slots = state.slots.map((s, i) => (i === index ? { ...s, revealed: true } : s));
  return advance(state, ctx, "reveal", command.slotId, slots);
}

/** Reveal the first concealed slot in spread order (clarifiers follow the spread). */
export function revealNext(state, command, ctx) {
  const rejected = guard(state, command, ctx);
  if (rejected) return rejected;
  const next = state.slots.find((s) => !s.revealed);
  if (!next) return fail("NOTHING_TO_REVEAL", "Every card is already revealed.");
  return reveal(state, { ...command, slotId: next.id }, ctx);
}

/** The pool a reading draws from. A reading kept by 0.1.x has none: it used the Major Arcana. */
export const readingPool = (state) => state.pool ?? "major";

/** IDs of cards in this reading's pool not yet placed in it, in deck order. */
export function remainingCardIds(state, deck) {
  const used = new Set(state.slots.map((s) => s.cardId));
  return (poolCardIds(deck, readingPool(state)) ?? []).filter((id) => !used.has(id));
}

/**
 * Add a concealed clarifier. Command: {sessionId, revision, cardId?, orientation?}.
 * Without cardId a random unused card is drawn; with it, that exact unused card is placed.
 */
export function addClarifier(state, command, deck, ctx) {
  const rejected = guard(state, command, ctx, { needsRng: true });
  if (rejected) return rejected;
  if (deck.id !== state.deckId || deck.version !== state.deckVersion) return fail("DECK_MISMATCH", "This reading was begun with a different deck.");
  const layout = getLayout(state.layoutId);
  const count = state.slots.length - layout.positions.length;
  if (count >= MAX_CLARIFIERS) return fail("CLARIFIER_LIMIT", `A reading may have at most ${MAX_CLARIFIERS} clarifiers.`);
  const remaining = remainingCardIds(state, deck);
  if (remaining.length === 0) return fail("DECK_EXHAUSTED", "No unused cards remain.");

  const explicit = command.cardId !== undefined && command.cardId !== null;
  if (command.orientation !== undefined && !ORIENTATIONS.includes(command.orientation)) return fail("INVALID_ORIENTATION", "Orientation must be upright or reversed.");
  if (command.orientation === "reversed" && !state.reversalsEnabled) return fail("REVERSAL_NOT_ENABLED", "Reversals are off for this reading.");

  let cardId;
  let orientation;
  if (explicit) {
    if (typeof command.cardId !== "string" || !deck.getCard(command.cardId)) return fail("UNKNOWN_CARD", "That card is not in the deck.");
    if (state.slots.some((s) => s.cardId === command.cardId)) return fail("CARD_ALREADY_USED", "That card is already part of this reading.");
    if (!remaining.includes(command.cardId)) return fail("CARD_NOT_IN_POOL", "That card is not in the deck this reading uses.");
    cardId = command.cardId;
    orientation = command.orientation ?? "upright";
  } else {
    cardId = remaining[randomInt(remaining.length, ctx.rng)];
    orientation = command.orientation ?? (state.reversalsEnabled ? randomOrientation(ctx.rng, chanceOf(state)) : "upright");
  }
  const slot = { ...clarifierSlot(count + 1), revealed: false, cardId, orientation };
  return advance(state, ctx, "clarifier", slot.id, [...state.slots, slot]);
}

/** End the reading. Concealed cards stay concealed. Command: {sessionId, revision}. */
export function end(state, command, ctx) {
  const rejected = guard(state, command, ctx);
  if (rejected) return rejected;
  const result = advance(state, ctx, "end", null, state.slots);
  return ok({ ...result.state, phase: "ended" });
}
