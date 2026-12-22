// The GM controller: owns the private ceremony state in memory and publishes public snapshots.
//
// One command runs at a time. Each command re-reads shared state, computes the next private
// state with the pure machine, writes the public projection, and only after the write is
// confirmed adopts the new private state. A failed write changes nothing.
//
// The private state lives in this closure and, optionally, in `keep`: storage that belongs to
// this GM's browser alone (never shared Foundry storage, which every client receives). It is
// never logged or placed on a shared object. Owner decision 2026-12-21: keep every step so a
// reload or a later session in the same browser can resume.

import * as machine from "./ceremony-machine.mjs";
import { abandonSnapshot, projectPublic } from "./public-projection.mjs";
import { POOLS } from "./deck.mjs";
import { ORIENTATIONS, deepFreeze, isNonEmptyString, isPlainObject, sameContent } from "./util.mjs";

const refuse = (code, message) => ({ ok: false, code, message });

const NO_KEEP = Object.freeze({ save() {}, load() { return null; }, clear() {} });

/** A kept private state is usable only if it is well formed and projects to exactly `live`. */
function matchesTable(state, live, deck) {
  if (!isPlainObject(state) || !isNonEmptyString(state.sessionId) || state.phase !== "active") return false;
  if (!live || live.phase !== "active" || live.sessionId !== state.sessionId) return false;
  if (state.deckId !== deck.id || state.deckVersion !== deck.version || !machine.MODES.includes(state.mode)) return false;
  if (!POOLS.includes(machine.readingPool(state))) return false;
  if (state.reversalChance !== undefined && !machine.isReversalChance(state.reversalChance)) return false;
  if (!Array.isArray(state.slots) || !state.slots.every((s) => isPlainObject(s) && typeof s.revealed === "boolean"
    && typeof s.cardId === "string" && deck.getCard(s.cardId) && ORIENTATIONS.includes(s.orientation))) return false;
  try {
    return sameContent(projectPublic(state), live);
  } catch {
    return false;
  }
}

export function createCeremonyController({ store, deck, userId, keep = NO_KEEP, rng = Math.random, now = () => new Date().toISOString(), newSessionId }) {
  let secret = null; // private machine state for the reading this client controls
  let pending = null; // the step being published right now, adopted only once it is confirmed
  let busy = false;

  // The keep is a convenience: if browser storage fails, the reading carries on unkept.
  const kept = {
    save(states) { try { keep.save(states); } catch { /* unkept */ } },
    load() { try { const v = keep.load(); return Array.isArray(v) ? v : []; } catch { return []; } },
    clear() { try { keep.clear(); } catch { /* nothing to forget */ } }
  };

  /** Forget the private state once the shared reading is no longer the one it belongs to. */
  function prune() {
    const snap = store.current;
    if (secret && (!snap || snap.phase !== "active" || snap.sessionId !== secret.sessionId)) {
      secret = null;
      kept.clear();
    }
  }

  /** The kept state matching the table right now, if any. */
  function findResumable() {
    const live = store.readLive();
    return kept.load().find((state) => matchesTable(state, live, deck)) ?? null;
  }

  /** Publish a step. The step is kept before the write so a crash mid-write can still resume. */
  async function commit(next) {
    if (next.phase === "active") kept.save(secret ? [secret, next] : [next]);
    pending = next;
    let failed;
    try {
      failed = await publish(projectPublic(next));
    } finally {
      pending = null;
    }
    if (failed) {
      if (secret) kept.save([secret]);
      else kept.clear();
      return failed;
    }
    secret = next.phase === "active" ? next : null;
    if (secret) kept.save([secret]);
    else kept.clear();
    return null;
  }

  async function exclusive(task) {
    if (busy) return refuse("BUSY", "Another action is still being confirmed.");
    busy = true;
    try { return await task(); } finally { busy = false; }
  }

  async function publish(snapshot) {
    try {
      await store.write(snapshot);
      return null;
    } catch (err) {
      return refuse("WRITE_FAILED", err?.message ?? String(err));
    }
  }

  /** Run one machine transition against the reading this client controls. */
  function transition(apply) {
    return exclusive(async () => {
      prune();
      if (!secret) return refuse("NOT_CONTROLLER", "This client is not controlling an active reading.");
      const live = store.readLive();
      if (!live || live.sessionId !== secret.sessionId || live.revision !== secret.revision || live.phase !== "active") {
        return refuse("CONFLICT", "The shared reading changed elsewhere. Nothing was written.");
      }
      const result = apply(secret, { sessionId: secret.sessionId, revision: secret.revision }, { now: now(), rng });
      if (!result.ok) return result;
      return (await commit(result.state)) ?? { ok: true };
    });
  }

  return {
    /** {phase: "idle" | "controlling" | "detached", busy, ownedByMe?} */
    status() {
      prune();
      const snap = store.current;
      if (!snap || snap.phase !== "active") return { phase: "idle", busy };
      if (secret) return { phase: "controlling", busy };
      return { phase: "detached", busy, ownedByMe: snap.controllerId === userId };
    },

    /** The private state, for the controlling GM's own console only. Never share or log it. */
    privateView() {
      prune();
      return secret;
    },

    begin(draft) {
      return exclusive(async () => {
        if (store.readLive()?.phase === "active") return refuse("ACTIVE_READING_EXISTS", "A reading is already active. End or abandon it first.");
        const result = machine.begin(draft, deck, { sessionId: newSessionId(), controllerId: userId, baseRevision: store.baseRevision(), now: now(), rng });
        if (!result.ok) return result;
        secret = null;
        return (await commit(result.state)) ?? { ok: true };
      });
    },

    /**
     * True when this client conducts the reading `sessionId`, including while its first step is
     * still being published (the stage draws it during the write, before control is adopted).
     */
    controls(sessionId) {
      if (pending?.phase === "active" && pending.sessionId === sessionId) return true;
      prune();
      return secret !== null && secret.sessionId === sessionId;
    },

    /** True when this browser kept the hidden cards of the reading now on the table. */
    canResume() {
      if (secret) return false;
      return findResumable() !== null;
    },

    /** Take back control of the reading on the table from what this browser kept. */
    resume() {
      return exclusive(async () => {
        prune();
        if (secret) return { ok: true };
        const state = findResumable();
        if (!state) {
          kept.clear(); // whatever was kept belongs to a reading no longer on the table
          return refuse("NO_RESUME", "This browser has no kept copy of the reading on the table.");
        }
        secret = deepFreeze(structuredClone(state));
        kept.save([secret]);
        return { ok: true };
      });
    },

    reveal: (slotId) => transition((state, cmd, ctx) => machine.reveal(state, { ...cmd, slotId }, ctx)),
    revealNext: () => transition((state, cmd, ctx) => machine.revealNext(state, cmd, ctx)),
    addClarifier: (choice = {}) => transition((state, cmd, ctx) => machine.addClarifier(state, { ...cmd, cardId: choice.cardId, orientation: choice.orientation }, deck, ctx)),
    end: () => transition((state, cmd, ctx) => machine.end(state, cmd, ctx)),

    /**
     * End the active reading using public data only: for a controller that lost its private
     * state, or another GM recovering an abandoned session. Reveals nothing.
     */
    abandon() {
      return exclusive(async () => {
        const live = store.readLive();
        if (!live || live.phase !== "active") return refuse("NOT_ACTIVE", "There is no active reading to abandon.");
        const result = abandonSnapshot(live, { now: now() });
        if (!result.ok) return result;
        const failed = await publish(result.snapshot);
        if (failed) return failed;
        secret = null;
        kept.clear();
        return { ok: true };
      });
    }
  };
}
