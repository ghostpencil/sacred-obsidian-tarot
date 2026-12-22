import test from "node:test";
import assert from "node:assert/strict";
import { validateDeck } from "../../scripts/core/deck.mjs";
import { idleSnapshot } from "../../scripts/core/public-projection.mjs";
import { createSnapshotStore } from "../../scripts/core/snapshot-store.mjs";
import { createCeremonyController } from "../../scripts/core/ceremony-controller.mjs";
import { NOW, loadManifest, seeded } from "./helpers.mjs";

const deck = validateDeck(loadManifest());
const draft = (over = {}) => ({ deckId: "sacred-obsidian", pool: "full", reversalChance: "33", layoutId: "threefold", publicQuestion: "Whither?", mode: "random", reversalsEnabled: false, showSignificance: true, effectsEnabled: true, soundsEnabled: true, selections: [], ...over });

function world() {
  const b = { raw: idleSnapshot(0), writes: [], failNext: null, gate: null };
  const readRaw = () => b.raw;
  const writeRaw = async (value) => {
    if (b.gate) await b.gate;
    if (b.failNext) { const e = b.failNext; b.failNext = null; throw e; }
    b.writes.push(JSON.stringify(value));
    b.raw = value;
  };
  let n = 0;
  const client = (userId) => {
    const store = createSnapshotStore({ readRaw, writeRaw, deck });
    store.hydrate();
    const controller = createCeremonyController({ store, deck, userId, rng: seeded(11), now: () => NOW, newSessionId: () => `sess-${++n}` });
    return { store, controller };
  };
  return { b, client };
}
const okay = (r) => { assert.equal(r.ok, true, `${r.code}: ${r.message}`); return r; };
const refused = (r, code) => { assert.equal(r.ok, false); assert.equal(r.code, code, r.message); };

test("status is idle before any reading", () => {
  const { controller } = world().client("gm-1");
  assert.deepEqual(controller.status(), { phase: "idle", busy: false });
  assert.equal(controller.privateView(), null);
});

test("begin publishes a concealed snapshot and makes this GM the controller", async () => {
  const { b, client } = world();
  const { store, controller } = client("gm-1");
  okay(await controller.begin(draft()));
  assert.equal(store.current.phase, "active");
  assert.equal(store.current.controllerId, "gm-1");
  assert.equal(store.current.revision, 1);
  assert.ok(store.current.slots.every((s) => s.revealed === false));
  assert.equal(controller.status().phase, "controlling");
  assert.equal(controller.privateView().slots.length, 3);
  assert.equal(b.writes.length, 1);
});

test("A08: nothing written to shared state ever contains private data", async () => {
  const { b, client } = world();
  const { controller } = client("gm-1");
  okay(await controller.begin(draft({ mode: "prepared", reversalsEnabled: true, selections: [
    { slotId: "s1", cardId: "the-inquisitor", orientation: "upright" },
    { slotId: "s2", cardId: "the-daemon", orientation: "reversed" },
    { slotId: "s3", cardId: "the-fallen-spire", orientation: "upright" }
  ] })));
  okay(await controller.reveal("s1"));
  okay(await controller.addClarifier({ cardId: "the-warp" }));
  okay(await controller.end());
  const all = b.writes.join("\n");
  for (const canary of ["the-daemon", "the-fallen-spire", "the-warp", "prepared", "reversed", "mode", "selections"]) {
    assert.equal(all.includes(canary), false, `leaked ${canary}`);
  }
  assert.ok(all.includes("the-inquisitor"));
  assert.equal(b.writes.length, 4);
});

test("an invalid draft publishes nothing", async () => {
  const { b, client } = world();
  const { controller } = client("gm-1");
  refused(await controller.begin(draft({ layoutId: "celtic" })), "INVALID_DRAFT");
  assert.equal(b.writes.length, 0);
  assert.equal(controller.status().phase, "idle");
});

test("exactly one active reading: a second begin is refused, for this GM and any other", async () => {
  const { b, client } = world();
  const one = client("gm-1");
  const two = client("gm-2");
  okay(await one.controller.begin(draft()));
  refused(await one.controller.begin(draft()), "ACTIVE_READING_EXISTS");
  refused(await two.controller.begin(draft()), "ACTIVE_READING_EXISTS");
  assert.equal(b.writes.length, 1);
});

test("reveal, reveal next and end advance one revision each and are published", async () => {
  const { store, controller } = world().client("gm-1");
  okay(await controller.begin(draft()));
  okay(await controller.reveal("s2"));
  assert.deepEqual(store.current.slots.map((s) => s.revealed), [false, true, false]);
  okay(await controller.revealNext());
  assert.deepEqual(store.current.slots.map((s) => s.revealed), [true, true, false]);
  assert.equal(store.current.slots[0].cardId, controller.privateView().slots[0].cardId);
  refused(await controller.reveal("s2"), "ALREADY_REVEALED");
  refused(await controller.reveal("s9"), "UNKNOWN_SLOT");
  assert.equal(store.current.revision, 3);
  okay(await controller.end());
  assert.equal(store.current.phase, "ended");
  assert.equal(store.current.revision, 4);
  assert.equal(controller.privateView(), null, "private order is dropped at end");
  assert.equal(controller.status().phase, "idle");
  refused(await controller.reveal("s3"), "NOT_CONTROLLER");
});

test("A19: commands issued while a write is pending are refused, not queued", async () => {
  const { b, client } = world();
  const { store, controller } = client("gm-1");
  okay(await controller.begin(draft()));
  let release;
  b.gate = new Promise((r) => { release = r; });
  const first = controller.reveal("s1");
  assert.equal(controller.status().busy, true);
  refused(await controller.reveal("s1"), "BUSY");
  refused(await controller.revealNext(), "BUSY");
  refused(await controller.end(), "BUSY");
  release();
  b.gate = null;
  okay(await first);
  assert.equal(controller.status().busy, false);
  assert.equal(store.current.revision, 2, "exactly one commit");
  assert.equal(b.writes.length, 2);
});

test("A20: a rejected write keeps the last committed public and private state; retry works", async () => {
  const { b, client } = world();
  const { store, controller } = client("gm-1");
  okay(await controller.begin(draft()));
  const before = controller.privateView();
  b.failNext = new Error("User lacks permission to update Setting");
  const r = await controller.reveal("s1");
  refused(r, "WRITE_FAILED");
  assert.match(r.message, /lacks permission/);
  assert.equal(controller.privateView(), before);
  assert.equal(store.current.revision, 1);
  assert.equal(controller.status().busy, false);
  okay(await controller.reveal("s1"));
  assert.equal(store.current.revision, 2);
});

test("a failed begin leaves no private state behind", async () => {
  const { b, client } = world();
  const { controller } = client("gm-1");
  b.failNext = new Error("offline");
  refused(await controller.begin(draft()), "WRITE_FAILED");
  assert.equal(controller.privateView(), null);
  assert.equal(controller.status().phase, "idle");
});

test("A25: after a GM reload the reading is detached; it can be abandoned, never resumed", async () => {
  const { client } = world();
  const before = client("gm-1");
  okay(await before.controller.begin(draft()));
  okay(await before.controller.reveal("s1"));
  const after = client("gm-1"); // same user, fresh browser memory
  assert.deepEqual(after.controller.status(), { phase: "detached", busy: false, ownedByMe: true });
  refused(await after.controller.reveal("s2"), "NOT_CONTROLLER");
  refused(await after.controller.revealNext(), "NOT_CONTROLLER");
  refused(await after.controller.end(), "NOT_CONTROLLER");
  okay(await after.controller.abandon());
  assert.equal(after.store.current.phase, "ended");
  assert.equal(after.store.current.lastEvent.kind, "abandon");
  assert.deepEqual(after.store.current.slots.map((s) => s.revealed), [false, false, false], "nothing extra revealed; the table is cleared");
  okay(await after.controller.begin(draft()));
  assert.equal(after.store.current.revision, 4);
});

test("A26: another GM cannot advance the reading but can explicitly recover it", async () => {
  const { client } = world();
  const one = client("gm-1");
  const two = client("gm-2");
  okay(await one.controller.begin(draft()));
  two.store.receive(one.store.current);
  assert.deepEqual(two.controller.status(), { phase: "detached", busy: false, ownedByMe: false });
  refused(await two.controller.reveal("s1"), "NOT_CONTROLLER");
  okay(await two.controller.abandon());
  // the original controller notices on its next action and does not overwrite the tombstone
  one.store.receive(two.store.current);
  refused(await one.controller.reveal("s1"), "NOT_CONTROLLER");
  assert.equal(one.controller.privateView(), null, "private order dropped once the session is gone");
});

test("a change made behind the controller's back is detected before writing", async () => {
  const { b, client } = world();
  const one = client("gm-1");
  const two = client("gm-2");
  okay(await one.controller.begin(draft()));
  okay(await two.controller.abandon()); // one has not received the change event yet
  const writes = b.writes.length;
  refused(await one.controller.reveal("s1"), "CONFLICT");
  assert.equal(b.writes.length, writes, "no write on conflict");
});

test("abandon is refused when nothing is active", async () => {
  const { controller } = world().client("gm-1");
  refused(await controller.abandon(), "NOT_ACTIVE");
});
