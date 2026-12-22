import test from "node:test";
import assert from "node:assert/strict";
import { validateDeck } from "../../scripts/core/deck.mjs";
import { begin, reveal, end } from "../../scripts/core/ceremony-machine.mjs";
import { projectPublic, idleSnapshot } from "../../scripts/core/public-projection.mjs";
import { createSnapshotStore } from "../../scripts/core/snapshot-store.mjs";
import { LATER, NOW, loadManifest, seeded } from "./helpers.mjs";

const deck = validateDeck(loadManifest());
const draft = { deckId: "sacred-obsidian", pool: "full", reversalChance: "33", layoutId: "threefold", publicQuestion: "", mode: "random", reversalsEnabled: false, showSignificance: true, effectsEnabled: true, soundsEnabled: true, selections: [] };
const s1 = begin(draft, deck, { sessionId: "sess-1", controllerId: "gm-1", baseRevision: 0, now: NOW, rng: seeded(1) }).state;
const s2 = reveal(s1, { sessionId: "sess-1", revision: 1, slotId: "s1" }, { now: LATER }).state;
const s3 = end(s2, { sessionId: "sess-1", revision: 2 }, { now: LATER }).state;
const [p1, p2, p3] = [s1, s2, s3].map(projectPublic);

/** Fake of the Foundry setting: holds one raw value; writes can be made to fail. */
function backing(initial = idleSnapshot(0)) {
  const b = { raw: initial, writes: [], failNext: null };
  b.readRaw = () => b.raw;
  b.writeRaw = async (value) => {
    if (b.failNext) { const e = b.failNext; b.failNext = null; throw e; }
    b.writes.push(value);
    b.raw = value;
  };
  return b;
}
const make = (b = backing()) => ({ b, store: createSnapshotStore({ readRaw: b.readRaw, writeRaw: b.writeRaw, deck }) });

test("hydrate adopts a valid stored snapshot without notifying anyone", () => {
  const { store } = make(backing(JSON.parse(JSON.stringify(p2))));
  const events = [];
  store.subscribe((e) => events.push(e));
  assert.deepEqual(store.hydrate(), p2);
  assert.deepEqual(store.current, p2);
  assert.equal(events.length, 0, "hydration is quiet");
  assert.equal(store.corrupt, false);
});

test("A32: corrupt or obsolete stored data hydrates to a safe empty state", () => {
  for (const junk of [null, "x", { schemaVersion: 99, revision: 5, phase: "active" }, { ...p2, mode: "prepared" }]) {
    const { store } = make(backing(junk));
    assert.equal(store.hydrate(), null);
    assert.equal(store.current, null);
    assert.equal(store.corrupt, true);
  }
});

test("base revision survives corrupt data when a usable number is present", () => {
  assert.equal(make(backing({ schemaVersion: 99, revision: 41, phase: "x" })).store.baseRevision(), 41);
  assert.equal(make(backing("junk")).store.baseRevision(), 0);
  assert.equal(make(backing(JSON.parse(JSON.stringify(p2)))).store.baseRevision(), 2);
});

test("a live newer snapshot notifies subscribers once with previous and next", () => {
  const { store } = make();
  store.hydrate();
  const events = [];
  store.subscribe((e) => events.push(e));
  assert.equal(store.receive(JSON.parse(JSON.stringify(p1))), true);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].snapshot, p1);
  assert.equal(events[0].previous.phase, "idle");
  assert.throws(() => { store.current.revision = 9; }, TypeError, "current is frozen");
});

test("A23: duplicate, out-of-order and invalid updates are ignored", () => {
  const { store } = make();
  store.hydrate();
  const events = [];
  store.subscribe((e) => events.push(e));
  store.receive(p2);
  assert.equal(store.receive(p2), false, "duplicate");
  assert.equal(store.receive(p1), false, "older");
  assert.equal(store.receive({ ...p3, mode: "prepared" }), false, "invalid");
  assert.equal(store.receive(null), false);
  assert.equal(events.length, 1);
  assert.deepEqual(store.current, p2);
  store.receive(p3);
  assert.equal(store.receive(p1), false, "an ended reading is not resurrected");
  assert.equal(store.current.phase, "ended");
});

// Two GMs can both write revision N+1 at the same instant (one reveals, the other abandons).
// The server keeps the later write and broadcasts both in that order, so a same-revision value
// that comes from storage and differs must replace what this client accepted first.
const p2abandoned = Object.freeze({ ...JSON.parse(JSON.stringify(p2)), phase: "ended", publicQuestion: "", slots: p2.slots.map(({ id, label }) => ({ id, label, revealed: false })), updatedAt: LATER });

test("two GMs, same revision: the value that storage delivers last wins on every client", () => {
  const { store } = make();
  store.hydrate();
  store.receive(p1);
  const events = [];
  store.subscribe((e) => events.push(e));
  assert.equal(store.receive(JSON.parse(JSON.stringify(p2)), { fromStorage: true }), true);
  assert.equal(store.receive(JSON.parse(JSON.stringify(p2abandoned)), { fromStorage: true }), true, "the later write replaces the earlier one");
  assert.equal(store.current.phase, "ended");
  assert.equal(events.length, 2);
  assert.equal(events[1].previous.phase, "active");
});

test("same revision and same content from storage is a duplicate even if its keys come back reordered", () => {
  const { store } = make();
  store.hydrate();
  store.receive(p2, { fromStorage: true });
  const events = [];
  store.subscribe((e) => events.push(e));
  const reordered = Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(p2))).reverse());
  reordered.slots = reordered.slots.map((s) => Object.fromEntries(Object.entries(s).reverse()));
  assert.equal(store.receive(reordered, { fromStorage: true }), false);
  assert.equal(events.length, 0, "no second cue for the same state");
});

test("a same-revision value that does not come from storage never replaces the current one", async () => {
  const { store } = make();
  store.hydrate();
  store.receive(p2abandoned, { fromStorage: true }); // the other GM's write arrived first
  assert.equal(store.receive(JSON.parse(JSON.stringify(p2))), false, "a local echo is not authoritative");
  assert.equal(store.current.phase, "ended");
});

test("storage order never resurrects an older revision", () => {
  const { store } = make();
  store.hydrate();
  store.receive(p3, { fromStorage: true });
  assert.equal(store.receive(p2, { fromStorage: true }), false);
  assert.equal(store.receive(p1, { fromStorage: true }), false);
  assert.equal(store.current.phase, "ended");
});

test("after losing a same-revision race the writer does not re-assert its own snapshot", async () => {
  let raw = JSON.parse(JSON.stringify(p1));
  const deliver = (value) => { raw = value; store.receive(JSON.parse(JSON.stringify(value)), { fromStorage: true }); };
  // GM1's reveal (p2) is stored and echoed; before write() returns, storage also delivers GM2's
  // abandon of the same revision, which the server applied last.
  const store = createSnapshotStore({ readRaw: () => raw, writeRaw: async (value) => { deliver(value); deliver(p2abandoned); }, deck });
  store.hydrate();
  await store.write(p2);
  assert.equal(store.current.phase, "ended", "the server's final value stands");
});

test("unsubscribe stops notifications; a throwing listener does not block others", () => {
  const { store } = make();
  store.hydrate();
  const seen = [];
  const off = store.subscribe(() => seen.push("a"));
  store.subscribe(() => { throw new Error("boom"); });
  store.subscribe(() => seen.push("c"));
  store.receive(p1);
  off();
  store.receive(p2);
  assert.deepEqual(seen, ["a", "c", "c"]);
});

test("write persists a plain copy, then updates current and notifies once", async () => {
  const { b, store } = make();
  store.hydrate();
  const events = [];
  store.subscribe((e) => events.push(e));
  await store.write(p1);
  assert.deepEqual(b.writes, [p1]);
  assert.equal(Object.isFrozen(b.writes[0]), false, "the persisted value is a plain copy");
  assert.deepEqual(store.current, p1);
  assert.equal(events.length, 1);
  store.receive(JSON.parse(JSON.stringify(p1))); // Foundry's own onChange echo
  assert.equal(events.length, 1, "the echo of our own write is not a second event");
});

test("write refuses invalid or non-advancing snapshots and never touches storage", async () => {
  const { b, store } = make();
  store.hydrate();
  await store.write(p2);
  await assert.rejects(store.write({ ...p3, mode: "prepared" }), /invalid/i);
  await assert.rejects(store.write(p2), /revision/i);
  await assert.rejects(store.write(p1), /revision/i);
  assert.equal(b.writes.length, 1);
});

test("A20: a rejected write leaves current unchanged and notifies nobody", async () => {
  const { b, store } = make();
  store.hydrate();
  await store.write(p1);
  const events = [];
  store.subscribe((e) => events.push(e));
  b.failNext = new Error("User lacks permission to update Setting");
  await assert.rejects(store.write(p2), /lacks permission/);
  assert.deepEqual(store.current, p1);
  assert.equal(events.length, 0);
  await store.write(p2); // safe retry
  assert.deepEqual(store.current, p2);
});

test("readLive re-reads storage and validates it", () => {
  const b = backing();
  const { store } = make(b);
  store.hydrate();
  b.raw = JSON.parse(JSON.stringify(p2)); // changed behind our back by another GM
  assert.deepEqual(store.readLive(), p2);
  b.raw = { junk: true };
  assert.equal(store.readLive(), null);
});
