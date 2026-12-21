// The GM controller: owns the private ceremony state in memory and publishes public snapshots.
//
// One command runs at a time. Each command re-reads shared state, computes the next private
// state with the pure machine, writes the public projection, and only after the write is
// confirmed adopts the new private state. A failed write changes nothing.
//
// The private state lives in this closure only. It is never written to storage, logged, or
// placed on a shared object.

import * as machine from "./ceremony-machine.mjs";
import { abandonSnapshot, projectPublic } from "./public-projection.mjs";

const refuse = (code, message) => ({ ok: false, code, message });

export function createCeremonyController({ store, deck, userId, rng = Math.random, now = () => new Date().toISOString(), newSessionId }) {
  let secret = null; // private machine state for the reading this client controls
  let busy = false;

  /** Forget the private state once the shared reading is no longer the one it belongs to. */
  function prune() {
    const snap = store.current;
    if (secret && (!snap || snap.phase !== "active" || snap.sessionId !== secret.sessionId)) secret = null;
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
      const failed = await publish(projectPublic(result.state));
      if (failed) return failed;
      secret = result.state.phase === "active" ? result.state : null;
      return { ok: true };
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
        const failed = await publish(projectPublic(result.state));
        if (failed) return failed;
        secret = result.state;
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
        return { ok: true };
      });
    }
  };
}
