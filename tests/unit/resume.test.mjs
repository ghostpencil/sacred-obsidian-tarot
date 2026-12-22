import test from "node:test";
import assert from "node:assert/strict";
import { validateDeck } from "../../scripts/core/deck.mjs";
import { idleSnapshot } from "../../scripts/core/public-projection.mjs";
import { createSnapshotStore } from "../../scripts/core/snapshot-store.mjs";
import { createCeremonyController } from "../../scripts/core/ceremony-controller.mjs";
import { NOW, loadManifest, seeded } from "./helpers.mjs";

// Owner decision 2026-12-21: a reading in progress is kept in the controlling GM's own browser
// after every change, so a reload or a new game session in that browser can resume it. Nothing
// private is ever written to shared storage.

const deck = validateDeck(loadManifest());
const draft = (over = {}) => ({ deckId: "sacred-obsidian", pool: "full", reversalChance: "33", layoutId: "threefold", publicQuestion: "Whither?", mode: "random", reversalsEnabled: true, showSignificance: true, effectsEnabled: true, soundsEnabled: true, selections: [], ...over });

/** A browser-local keep that round-trips through JSON, like localStorage. */
function browserKeep() {
  const box = { text: null, saves: 0 };
  return {
    box,
    save(states) { box.saves += 1; box.text = JSON.stringify(states); },
    load() { return box.text === null ? null : JSON.parse(box.text); },
    clear() { box.text = null; }
  };
}

function world() {
  const b = { raw: idleSnapshot(0), writes: [], failNext: null };
  const readRaw = () => b.raw;
  const writeRaw = async (value) => {
    if (b.failNext) { const e = b.failNext; b.failNext = null; throw e; }
    b.writes.push(JSON.stringify(value));
    b.raw = value;
  };
  let n = 0;
  const client = (userId, keep = browserKeep()) => {
    const store = createSnapshotStore({ readRaw, writeRaw, deck });
    store.hydrate();
    const controller = createCeremonyController({ store, deck, userId, keep, rng: seeded(5), now: () => NOW, newSessionId: () => `sess-${++n}` });
    return { store, controller, keep };
  };
  return { b, client };
}
const okay = (r) => { assert.equal(r.ok, true, `${r.code}: ${r.message}`); return r; };
const refused = (r, code) => { assert.equal(r.ok, false); assert.equal(r.code, code, r.message); };

test("a reload in the same browser resumes the reading with its hidden cards", async () => {
  const { client } = world();
  const first = client("gm-1");
  okay(await first.controller.begin(draft()));
  okay(await first.controller.reveal("s1"));
  const hidden = first.controller.privateView();

  const reloaded = client("gm-1", first.keep); // same browser, fresh page
  assert.equal(reloaded.controller.status().phase, "detached");
  assert.equal(reloaded.controller.canResume(), true);
  okay(await reloaded.controller.resume());
  assert.equal(reloaded.controller.status().phase, "controlling");
  assert.deepEqual(reloaded.controller.privateView(), hidden);
  okay(await reloaded.controller.reveal("s2"));
  assert.equal(reloaded.store.current.slots[1].revealed, true);
  assert.equal(reloaded.store.current.slots[1].cardId, hidden.slots[1].cardId);
});

test("every change is kept, not only Save", async () => {
  const { client } = world();
  const { controller, keep } = client("gm-1");
  okay(await controller.begin(draft()));
  okay(await controller.addClarifier());
  const kept = keep.load();
  assert.ok(kept.some((s) => s.slots.length === 4), "clarifier kept");
});

test("another browser cannot resume: nothing private reaches shared storage", async () => {
  const { b, client } = world();
  const gm = client("gm-1");
  okay(await gm.controller.begin(draft({ mode: "prepared", selections: [
    { slotId: "s1", cardId: "the-inquisitor", orientation: "upright" },
    { slotId: "s2", cardId: "the-daemon", orientation: "reversed" },
    { slotId: "s3", cardId: "the-fallen-spire", orientation: "upright" }
  ] })));
  const elsewhere = client("gm-1"); // same GM, different computer: empty keep
  assert.equal(elsewhere.controller.canResume(), false);
  refused(await elsewhere.controller.resume(), "NO_RESUME");
  for (const canary of ["the-daemon", "the-fallen-spire", "reversed", "prepared"]) {
    assert.equal(b.writes.join("\n").includes(canary), false, `leaked ${canary}`);
  }
});

test("a kept reading that no longer matches the table is refused and forgotten", async () => {
  const { client } = world();
  const first = client("gm-1");
  okay(await first.controller.begin(draft()));
  const other = client("gm-2");
  okay(await other.controller.abandon());
  okay(await other.controller.begin(draft({ layoutId: "single-omen" })));

  const reloaded = client("gm-1", first.keep);
  assert.equal(reloaded.controller.canResume(), false);
  refused(await reloaded.controller.resume(), "NO_RESUME");
  assert.equal(first.keep.load(), null, "stale record removed");
});

test("a kept reading one step behind the table is refused (the table moved on elsewhere)", async () => {
  const { client } = world();
  const first = client("gm-1");
  okay(await first.controller.begin(draft()));
  const stale = JSON.parse(first.keep.box.text);
  okay(await first.controller.reveal("s1"));
  first.keep.box.text = JSON.stringify(stale);
  const reloaded = client("gm-1", first.keep);
  refused(await reloaded.controller.resume(), "NO_RESUME");
});

test("a crash between publishing and keeping still resumes: the pending step is kept first", async () => {
  const { client } = world();
  const first = client("gm-1");
  okay(await first.controller.begin(draft()));
  // Simulate the page dying right after the write: the keep never gets the after-write save.
  const realSave = first.keep.save;
  let calls = 0;
  first.keep.save = (states) => { calls += 1; if (calls === 1) realSave(states); };
  okay(await first.controller.reveal("s1"));
  const reloaded = client("gm-1", first.keep);
  okay(await reloaded.controller.resume());
  assert.equal(reloaded.controller.privateView().slots[0].revealed, true);
});

test("a failed write keeps the previous step only", async () => {
  const { b, client } = world();
  const { controller, keep } = client("gm-1");
  okay(await controller.begin(draft()));
  b.failNext = new Error("offline");
  refused(await controller.reveal("s1"), "WRITE_FAILED");
  const kept = keep.load();
  assert.equal(kept.length, 1);
  assert.equal(kept[0].slots[0].revealed, false);
});

test("End and Abandon forget the kept reading", async () => {
  const { client } = world();
  const a = client("gm-1");
  okay(await a.controller.begin(draft()));
  okay(await a.controller.end());
  assert.equal(a.keep.load(), null);
  okay(await a.controller.begin(draft()));
  okay(await a.controller.abandon());
  assert.equal(a.keep.load(), null);
});

test("another GM ending the reading makes this browser forget it", async () => {
  const { client } = world();
  const a = client("gm-1");
  okay(await a.controller.begin(draft()));
  const other = client("gm-2");
  okay(await other.controller.abandon());
  a.store.receive(other.store.current, { fromStorage: true });
  assert.equal(a.controller.status().phase, "idle");
  assert.equal(a.keep.load(), null);
});

test("corrupt or tampered kept data is refused without throwing", async () => {
  const { client } = world();
  const first = client("gm-1");
  okay(await first.controller.begin(draft()));
  const good = JSON.parse(first.keep.box.text);
  const bad = [
    "not json at all",
    JSON.stringify({ not: "a list" }),
    JSON.stringify([null]),
    JSON.stringify([{ ...good[0], slots: "x" }]),
    JSON.stringify([{ ...good[0], slots: good[0].slots.map((s) => ({ ...s, cardId: "the-nonexistent" })) }])
  ];
  for (const text of bad) {
    const keep = browserKeep();
    keep.load = () => JSON.parse(text);
    const reloaded = client("gm-1", keep);
    assert.equal(reloaded.controller.canResume(), false, text);
    refused(await reloaded.controller.resume(), "NO_RESUME");
  }
});

test("a keep that throws never blocks the reading", async () => {
  const { client } = world();
  const keep = { save() { throw new Error("quota"); }, load() { throw new Error("denied"); }, clear() { throw new Error("denied"); } };
  const { controller } = client("gm-1", keep);
  okay(await controller.begin(draft()));
  okay(await controller.reveal("s1"));
  okay(await controller.end());
  assert.equal(controller.canResume(), false);
});

test("controls(): true for this GM's reading from the moment it is published, false elsewhere", async () => {
  const { b, client } = world();
  const gm = client("gm-1");
  const seen = [];
  gm.store.subscribe(({ snapshot }) => seen.push(gm.controller.controls(snapshot.sessionId)));
  okay(await gm.controller.begin(draft()));
  okay(await gm.controller.reveal("s1"));
  assert.deepEqual(seen, [true, true], "listeners run during the write, before control is adopted");
  const sessionId = gm.store.current.sessionId;
  assert.equal(gm.controller.controls(sessionId), true);
  assert.equal(gm.controller.controls("another"), false);

  const watcher = client("gm-2");
  assert.equal(watcher.controller.controls(sessionId), false);

  okay(await gm.controller.abandon());
  const lonely = client("gm-3");
  const before = b.raw;
  b.failNext = new Error("offline");
  refused(await lonely.controller.begin(draft()), "WRITE_FAILED");
  assert.equal(b.raw, before, "nothing written");
  assert.equal(lonely.controller.controls("sess-3"), false, "a failed begin controls nothing");
});

test("without a keep the controller behaves as before", async () => {
  const { b } = world();
  const store = createSnapshotStore({ readRaw: () => b.raw, writeRaw: async (v) => { b.raw = v; }, deck });
  store.hydrate();
  const controller = createCeremonyController({ store, deck, userId: "gm-1", rng: seeded(1), now: () => NOW, newSessionId: () => "s-x" });
  okay(await controller.begin(draft()));
  assert.equal(controller.canResume(), false);
});

test("a full-deck reading resumes with its pool, so clarifiers still come from all 78 cards", async () => {
  const { client } = world();
  const first = client("gm-1");
  okay(await first.controller.begin(draft({ mode: "prepared", selections: [
    { slotId: "s1", cardId: "ace-of-blades", orientation: "upright" },
    { slotId: "s2", cardId: "the-fool", orientation: "upright" },
    { slotId: "s3", cardId: "ten-of-thrones", orientation: "reversed" }
  ] })));
  const reloaded = client("gm-1", first.keep);
  okay(await reloaded.controller.resume());
  assert.equal(reloaded.controller.privateView().pool, "full");
  okay(await reloaded.controller.addClarifier({ cardId: "page-of-chalices" }));
  assert.equal(reloaded.controller.privateView().slots.at(-1).cardId, "page-of-chalices");
});

test("a kept reading naming an unknown pool is not resumed", async () => {
  const { client } = world();
  const first = client("gm-1");
  okay(await first.controller.begin(draft()));
  const kept = JSON.parse(first.keep.box.text);
  first.keep.box.text = JSON.stringify(kept.map((s) => ({ ...s, pool: "minor" })));
  const reloaded = client("gm-1", first.keep);
  assert.equal(reloaded.controller.canResume(), false);
});

test("a kept reading naming an unknown reversal chance is not resumed", async () => {
  const { client } = world();
  const first = client("gm-1");
  okay(await first.controller.begin(draft()));
  const kept = JSON.parse(first.keep.box.text);
  first.keep.box.text = JSON.stringify(kept.map((s) => ({ ...s, reversalChance: "90" })));
  assert.equal(client("gm-1", first.keep).controller.canResume(), false);
});
