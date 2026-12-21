// The public side of a reading: the only shapes that may be written to shared Foundry state.
//
// projectPublic() builds a snapshot from the GM's private state by copying named fields one at
// a time, so a field that is not listed here cannot leak. validatePublicSnapshot() is the
// matching strict check used by every reader before it renders anything.

import { MAX_CLARIFIERS, clarifierSlot, getLayout } from "./layouts.mjs";
import { MAX_QUESTION_LENGTH } from "./ceremony-machine.mjs";
import { ORIENTATIONS, deepFreeze, isIsoInstant, isNonEmptyString, isPlainObject, isRevision } from "./util.mjs";

export const PUBLIC_SCHEMA_VERSION = 1;
export const PUBLIC_KEYS = Object.freeze([
  "schemaVersion", "sessionId", "revision", "phase", "controllerId", "deckId", "deckVersion",
  "layoutId", "publicQuestion", "presentation", "slots", "lastEvent", "updatedAt"
]);
const PRESENTATION_KEYS = ["showSignificance", "effectsEnabled", "soundsEnabled"];
const EVENT_KINDS = ["begin", "reveal", "clarifier", "end", "abandon"];
const SLOT_EVENT_KINDS = ["reveal", "clarifier"];
const IDLE_KEYS = ["schemaVersion", "revision", "phase"];

const sameKeys = (obj, keys) => {
  const actual = Object.keys(obj);
  return actual.length === keys.length && keys.every((k) => actual.includes(k));
};

/**
 * An ended reading clears the table: it keeps the spread's outline (so clients can close the
 * stage and play the closing cue) but no card identity, orientation or question. Anything worth
 * keeping is saved to the journal before End.
 */
const clearedSlots = (slots) => slots.map((slot) => ({ id: slot.id, label: slot.label, revealed: false }));

/** Build the public snapshot of a private ceremony state. */
export function projectPublic(state) {
  const lastEvent = { id: state.lastEvent.id, kind: state.lastEvent.kind };
  if (state.lastEvent.slotId) lastEvent.slotId = state.lastEvent.slotId;
  if (state.phase === "ended") {
    return deepFreeze({ ...projectPublic({ ...state, phase: "active" }), phase: "ended", publicQuestion: "", slots: clearedSlots(state.slots) });
  }
  return deepFreeze({
    schemaVersion: PUBLIC_SCHEMA_VERSION,
    sessionId: state.sessionId,
    revision: state.revision,
    phase: state.phase,
    controllerId: state.controllerId,
    deckId: state.deckId,
    deckVersion: state.deckVersion,
    layoutId: state.layoutId,
    publicQuestion: state.publicQuestion,
    presentation: {
      showSignificance: state.presentation.showSignificance,
      effectsEnabled: state.presentation.effectsEnabled,
      soundsEnabled: state.presentation.soundsEnabled
    },
    slots: state.slots.map((slot) => (slot.revealed === true
      ? { id: slot.id, label: slot.label, revealed: true, cardId: slot.cardId, orientation: slot.orientation }
      : { id: slot.id, label: slot.label, revealed: false })),
    lastEvent,
    updatedAt: state.updatedAt
  });
}

/** The snapshot stored when no reading has ever run, or as a neutral reset. */
export const idleSnapshot = (revision = 0) => ({ schemaVersion: PUBLIC_SCHEMA_VERSION, revision, phase: "idle" });

/**
 * Strictly validate a value read from shared state.
 * @param {unknown} snapshot
 * @param {object} [deck] When given, card IDs and the deck ID are checked against it.
 * @returns {{ok: boolean, errors: string[]}}
 */
export function validatePublicSnapshot(snapshot, deck) {
  const errors = [];
  if (!isPlainObject(snapshot)) return { ok: false, errors: ["snapshot must be an object"] };
  if (snapshot.schemaVersion !== PUBLIC_SCHEMA_VERSION) return { ok: false, errors: [`unsupported schemaVersion ${JSON.stringify(snapshot.schemaVersion)}`] };
  if (!isRevision(snapshot.revision)) errors.push("revision must be a non-negative integer");

  if (snapshot.phase === "idle") {
    if (!sameKeys(snapshot, IDLE_KEYS)) errors.push("an idle snapshot may only hold schemaVersion, revision and phase");
    return { ok: errors.length === 0, errors };
  }
  if (snapshot.phase !== "active" && snapshot.phase !== "ended") errors.push("phase must be idle, active or ended");

  for (const key of Object.keys(snapshot)) if (!PUBLIC_KEYS.includes(key)) errors.push(`unexpected key "${key}"`);
  for (const key of ["sessionId", "controllerId", "deckId", "deckVersion"]) {
    if (!isNonEmptyString(snapshot[key])) errors.push(`${key} must be a non-empty string`);
  }
  if (deck && snapshot.deckId !== deck.id) errors.push(`deckId "${snapshot.deckId}" does not match the loaded deck`);
  if (typeof snapshot.publicQuestion !== "string" || snapshot.publicQuestion.length > MAX_QUESTION_LENGTH) errors.push("publicQuestion must be short text");
  if (!isIsoInstant(snapshot.updatedAt)) errors.push("updatedAt must be an ISO instant");

  const p = snapshot.presentation;
  if (!isPlainObject(p) || !sameKeys(p, PRESENTATION_KEYS) || PRESENTATION_KEYS.some((k) => typeof p[k] !== "boolean")) {
    errors.push("presentation must hold exactly three on/off options");
  }

  const layout = typeof snapshot.layoutId === "string" ? getLayout(snapshot.layoutId) : undefined;
  if (!layout) errors.push(`layoutId "${snapshot.layoutId}" is not a known spread`);

  const slotIds = new Set();
  const cardIds = new Set();
  if (!Array.isArray(snapshot.slots)) errors.push("slots must be an array");
  else {
    if (layout) {
      const extra = snapshot.slots.length - layout.positions.length;
      if (extra < 0) errors.push("slots are fewer than the spread's positions");
      if (extra > MAX_CLARIFIERS) errors.push(`at most ${MAX_CLARIFIERS} clarifier slots are allowed`);
    }
    snapshot.slots.forEach((slot, i) => {
      const at = `slots[${i}]`;
      if (!isPlainObject(slot)) return errors.push(`${at} must be an object`);
      if (layout) {
        const n = i - layout.positions.length;
        const expected = n < 0 ? layout.positions[i] : n < MAX_CLARIFIERS ? clarifierSlot(n + 1) : null;
        if (expected && slot.id !== expected.id && !slotIds.has(slot.id)) errors.push(`${at}.id should be "${expected.id}"`);
      }
      if (!isNonEmptyString(slot.id)) errors.push(`${at}.id must be a non-empty string`);
      else if (slotIds.has(slot.id)) errors.push(`duplicate slot id "${slot.id}"`);
      else slotIds.add(slot.id);
      if (!isNonEmptyString(slot.label)) errors.push(`${at}.label must be a non-empty string`);
      if (slot.revealed === false) {
        if (!sameKeys(slot, ["id", "label", "revealed"])) errors.push(`${at} is concealed and may only hold id, label and revealed`);
      } else if (slot.revealed === true) {
        if (!sameKeys(slot, ["id", "label", "revealed", "cardId", "orientation"])) errors.push(`${at} is revealed and must hold exactly id, label, revealed, cardId and orientation`);
        if (!ORIENTATIONS.includes(slot.orientation)) errors.push(`${at}.orientation must be upright or reversed`);
        if (isNonEmptyString(slot.cardId)) {
          if (cardIds.has(slot.cardId)) errors.push(`duplicate card "${slot.cardId}" at ${at}`);
          cardIds.add(slot.cardId);
          if (deck && !deck.getCard(slot.cardId)) errors.push(`unknown card "${slot.cardId}" at ${at}`);
        }
      } else errors.push(`${at}.revealed must be true or false`);
    });
  }

  if (snapshot.phase === "ended") {
    if (snapshot.publicQuestion !== "") errors.push("an ended reading keeps no question");
    if (Array.isArray(snapshot.slots) && snapshot.slots.some((s) => s?.revealed !== false)) errors.push("an ended reading keeps no revealed card");
  }

  const e = snapshot.lastEvent;
  if (!isPlainObject(e) || !EVENT_KINDS.includes(e.kind) || e.id !== `${snapshot.sessionId}:${snapshot.revision}`) {
    errors.push("lastEvent must name a known kind and carry this session and revision");
  } else if (SLOT_EVENT_KINDS.includes(e.kind) ? !(sameKeys(e, ["id", "kind", "slotId"]) && slotIds.has(e.slotId)) : !sameKeys(e, ["id", "kind"])) {
    errors.push("lastEvent has the wrong fields for its kind");
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Should `incoming` replace `current` on a reading client? Only when it is valid and strictly
 * newer, so duplicates, out-of-order updates and stale data from an ended session are ignored.
 */
export function isNewerSnapshot(current, incoming, deck) {
  if (!validatePublicSnapshot(incoming, deck).ok) return false;
  if (!isPlainObject(current) || !isRevision(current.revision)) return true;
  return incoming.revision > current.revision;
}

/** Split a snapshot's slots into the spread and the clarifier row. */
export function partitionSlots(snapshot) {
  const size = getLayout(snapshot.layoutId)?.positions.length ?? snapshot.slots.length;
  return { spread: snapshot.slots.slice(0, size), clarifiers: snapshot.slots.slice(size) };
}

/**
 * End an active reading using public data only. Used when the controller's private state is
 * gone (GM reload) or another GM recovers an abandoned session. Reveals nothing.
 */
export function abandonSnapshot(snapshot, ctx) {
  if (!isPlainObject(ctx) || !isIsoInstant(ctx.now)) return { ok: false, code: "INVALID_CONTEXT", message: "Abandon needs a valid time." };
  if (!validatePublicSnapshot(snapshot).ok) return { ok: false, code: "INVALID_SNAPSHOT", message: "The stored reading is not valid." };
  if (snapshot.phase !== "active") return { ok: false, code: "NOT_ACTIVE", message: "There is no active reading to abandon." };
  const revision = snapshot.revision + 1;
  return {
    ok: true,
    snapshot: deepFreeze({
      ...structuredClone(snapshot),
      revision,
      phase: "ended",
      publicQuestion: "",
      slots: clearedSlots(snapshot.slots),
      lastEvent: { id: `${snapshot.sessionId}:${revision}`, kind: "abandon" },
      updatedAt: ctx.now
    })
  };
}

/**
 * Build the content of a saved reading from a public snapshot: revealed cards only.
 * Reversed cards carry their reversed keywords and no upright significance; with significance
 * turned off, entries carry names and orientation only.
 */
export function projectArchive(snapshot, deck, ctx) {
  const check = validatePublicSnapshot(snapshot, deck);
  if (!check.ok) throw new Error(`Cannot archive an invalid snapshot: ${check.errors.join("; ")}`);
  if (snapshot.phase === "idle") throw new Error("There is no reading to archive.");
  if (!isPlainObject(ctx) || !isIsoInstant(ctx.now)) throw new Error("Archive needs a valid time.");
  const withMeaning = snapshot.presentation.showSignificance;
  const entries = snapshot.slots.filter((s) => s.revealed).map((slot) => {
    const card = deck.getCard(slot.cardId);
    const entry = { slotId: slot.id, label: slot.label, cardId: card.id, name: card.name, orientation: slot.orientation };
    if (withMeaning) {
      if (slot.orientation === "reversed") entry.keywords = [...card.reversedKeywords];
      else {
        entry.keywords = [...card.keywords];
        entry.significance = card.significance;
      }
    }
    return entry;
  });
  return deepFreeze({
    sessionId: snapshot.sessionId,
    question: snapshot.publicQuestion,
    deckId: deck.id,
    deckName: deck.name,
    deckVersion: snapshot.deckVersion,
    layoutId: snapshot.layoutId,
    savedAt: ctx.now,
    entries
  });
}
