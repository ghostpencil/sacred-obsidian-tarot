// Client-side view of the shared public snapshot.
//
// The store never talks to Foundry directly: it is given `readRaw` and `writeRaw` functions
// (backed by a world setting in production, by a fake in tests). It only ever exposes snapshots
// that pass strict validation, and only ever moves forward in revision.

import { isNewerSnapshot, validatePublicSnapshot } from "./public-projection.mjs";
import { deepFreeze, isPlainObject, isRevision } from "./util.mjs";

/** Structural equality of two JSON-like values, ignoring object key order. */
function sameContent(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameContent(v, b[i]));
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && sameContent(a[k], b[k]));
  }
  return false;
}

export function createSnapshotStore({ readRaw, writeRaw, deck }) {
  let current = null;
  let corrupt = false;
  const listeners = new Set();

  const validated = (raw) => (validatePublicSnapshot(raw, deck).ok ? deepFreeze(structuredClone(raw)) : null);

  const store = {
    /** The latest accepted snapshot (frozen), or null when stored data is unusable. */
    get current() { return current; },
    /** True when the last hydration found data that failed validation. */
    get corrupt() { return corrupt; },

    /** Adopt whatever is stored right now, quietly. Call once at startup. */
    hydrate() {
      current = validated(readRaw());
      corrupt = current === null;
      return current;
    },

    /** Re-read storage right now without changing `current`. Null if unusable. */
    readLive() {
      return validated(readRaw());
    },

    /** Highest revision known to storage, even if the stored snapshot is otherwise unusable. */
    baseRevision() {
      const raw = readRaw();
      return isPlainObject(raw) && isRevision(raw.revision) ? raw.revision : 0;
    },

    /**
     * Offer a snapshot that arrived from elsewhere. Accepted when valid and strictly newer;
     * subscribers are then told once. Returns whether it was accepted.
     *
     * `fromStorage` marks a value delivered by the storage's own change event. Two GMs can write
     * the same revision at the same instant; the server keeps the later write and delivers both
     * in that order, so a same-revision value from storage that differs in content replaces the
     * current one. Identical content (in any key order) is still a duplicate.
     */
    receive(raw, { fromStorage = false } = {}) {
      const newer = isNewerSnapshot(current, raw, deck);
      const laterSameRevision = !newer && fromStorage && current !== null && raw?.revision === current.revision
        && validatePublicSnapshot(raw, deck).ok && !sameContent(raw, current);
      if (!newer && !laterSameRevision) return false;
      const previous = current;
      current = deepFreeze(structuredClone(raw));
      corrupt = false;
      for (const listener of [...listeners]) {
        try { listener({ snapshot: current, previous }); } catch (err) { console.error("Sacred Obsidian Tarot | listener failed", err); }
      }
      return true;
    },

    /** Persist a new snapshot. Rejects (and stores nothing) if it is invalid or not an advance. */
    async write(snapshot) {
      const check = validatePublicSnapshot(snapshot, deck);
      if (!check.ok) throw new Error(`Refusing to publish an invalid snapshot: ${check.errors.join("; ")}`);
      if (snapshot.revision <= store.baseRevision()) throw new Error("Refusing to publish: revision does not advance.");
      await writeRaw(structuredClone(snapshot));
      store.receive(snapshot);
    },

    /** Listen for accepted live changes. Returns an unsubscribe function. */
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
  return store;
}
