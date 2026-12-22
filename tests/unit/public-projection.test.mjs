import test from "node:test";
import assert from "node:assert/strict";
import { validateDeck } from "../../scripts/core/deck.mjs";
import { begin, reveal, addClarifier, end } from "../../scripts/core/ceremony-machine.mjs";
import {
  PUBLIC_KEYS, projectPublic, validatePublicSnapshot, idleSnapshot, isNewerSnapshot,
  abandonSnapshot, partitionSlots, projectArchive
} from "../../scripts/core/public-projection.mjs";
import { LATER, NOW, loadManifest, readJson, seeded } from "./helpers.mjs";

const deck = validateDeck(loadManifest());
const ctx = { sessionId: "sess-1", controllerId: "gm-1", baseRevision: 3, now: NOW, rng: seeded(1) };
const cmd = (s, extra = {}) => ({ sessionId: s.sessionId, revision: s.revision, ...extra });
const preparedDraft = (over = {}) => ({
  deckId: "sacred-obsidian", pool: "full", reversalChance: "33", layoutId: "four-cardinals", publicQuestion: "What shadows lie along our path?",
  mode: "prepared", reversalsEnabled: true, showSignificance: true, effectsEnabled: true, soundsEnabled: true,
  selections: [
    { slotId: "s1", cardId: "the-inquisitor", orientation: "upright" },
    { slotId: "s2", cardId: "the-daemon", orientation: "reversed" },
    { slotId: "s3", cardId: "the-fallen-spire", orientation: "upright" },
    { slotId: "s4", cardId: "the-astronomican", orientation: "upright" }
  ],
  ...over
});
const startedState = (over) => begin(preparedDraft(over), deck, ctx).state;
const revealed = (state, ...slotIds) => slotIds.reduce((s, slotId) => reveal(s, cmd(s, { slotId }), { now: LATER }).state, state);

// ------------------------------------------------------------------ projection (B03, B06, A40)

test("A40: projection has exactly the allowlisted top-level keys", () => {
  const snap = projectPublic(startedState());
  assert.deepEqual(Object.keys(snap).sort(), [...PUBLIC_KEYS].sort());
  assert.deepEqual([...PUBLIC_KEYS].sort(), [
    "controllerId", "deckId", "deckVersion", "lastEvent", "layoutId", "phase", "presentation",
    "publicQuestion", "revision", "schemaVersion", "sessionId", "slots", "updatedAt"
  ]);
});

test("A10: concealed slots carry only id, label and revealed:false", () => {
  const snap = projectPublic(startedState());
  for (const slot of snap.slots) assert.deepEqual(Object.keys(slot).sort(), ["id", "label", "revealed"]);
  assert.ok(snap.slots.every((s) => s.revealed === false));
});

test("A13: a revealed slot adds only cardId and orientation; the others stay concealed", () => {
  const snap = projectPublic(revealed(startedState(), "s1"));
  assert.deepEqual(snap.slots[0], { id: "s1", label: "Preeminent Cardinal", revealed: true, cardId: "the-inquisitor", orientation: "upright" });
  assert.deepEqual(snap.slots.slice(1).map((s) => Object.keys(s).sort().join()), ["id,label,revealed", "id,label,revealed", "id,label,revealed"]);
});

test("the projection matches the handoff fixture's shape", () => {
  const fixture = readJson("fixtures", "public-active.json");
  const snap = projectPublic(revealed(startedState(), "s1"));
  assert.deepEqual(Object.keys(snap).sort(), Object.keys(fixture).sort());
  assert.deepEqual(Object.keys(snap.presentation).sort(), Object.keys(fixture.presentation).sort());
  assert.deepEqual(Object.keys(snap.lastEvent).sort(), Object.keys(fixture.lastEvent).sort());
  assert.deepEqual(snap.slots, fixture.slots);
  assert.equal(validatePublicSnapshot(fixture).ok, true);
});

test("A08/A40: no private canary reaches the public snapshot", () => {
  const state = revealed(startedState(), "s1");
  const json = JSON.stringify(projectPublic(state));
  for (const canary of ["the-daemon", "the-fallen-spire", "the-astronomican", "reversed", "prepared", "mode", "reversalsEnabled", "selections", "random"]) {
    assert.equal(json.includes(canary), false, `leaked ${canary}`);
  }
  assert.ok(json.includes("the-inquisitor"));
});

test("A08: extra private fields bolted onto state are never copied", () => {
  const state = { ...startedState(), gmNotes: "CANARY-NOTES", rngSeed: 1234, slots: startedState().slots.map((s) => ({ ...s, note: "CANARY-SLOT" })) };
  const json = JSON.stringify(projectPublic(state));
  assert.equal(json.includes("CANARY"), false);
  assert.equal(json.includes("rngSeed"), false);
});

test("A12: random and prepared readings of the same cards project identically", () => {
  const preparedSnap = projectPublic(revealed(startedState(), "s1", "s2"));
  const asRandom = { ...revealed(startedState(), "s1", "s2"), mode: "random" };
  assert.deepEqual(projectPublic(asRandom), preparedSnap);
});

test("A35: an ended reading still hides its unturned cards", () => {
  const s = revealed(startedState(), "s1");
  const snap = projectPublic(end(s, cmd(s), { now: LATER }).state);
  assert.equal(snap.phase, "ended");
  assert.deepEqual(snap.lastEvent, { id: "sess-1:6", kind: "end" });
  assert.equal(JSON.stringify(snap).includes("the-daemon"), false);
});

test("End clears the table: an ended snapshot keeps the outline but no card and no question", () => {
  const s = revealed(startedState(), "s1", "s2");
  const snap = projectPublic(end(s, cmd(s), { now: LATER }).state);
  assert.equal(validatePublicSnapshot(snap, deck).ok, true);
  assert.equal(snap.publicQuestion, "");
  assert.deepEqual(snap.slots.map((x) => x.id), ["s1", "s2", "s3", "s4"]);
  assert.ok(snap.slots.every((x) => x.revealed === false && Object.keys(x).length === 3));
  const json = JSON.stringify(snap);
  for (const gone of ["the-inquisitor", "the-daemon", "What shadows"]) assert.equal(json.includes(gone), false, `still holds ${gone}`);
});

test("an ended snapshot that still carries a card or a question is invalid", () => {
  const active = projectPublic(revealed(startedState(), "s1"));
  const base = { ...active, phase: "ended", publicQuestion: "", slots: active.slots.map(({ id, label }) => ({ id, label, revealed: false })) };
  assert.equal(validatePublicSnapshot(base, deck).ok, true);
  assert.equal(validatePublicSnapshot({ ...base, slots: active.slots }, deck).ok, false);
  assert.equal(validatePublicSnapshot({ ...base, publicQuestion: "Kept" }, deck).ok, false);
});

test("projection is frozen and independent of the private state object", () => {
  const snap = projectPublic(startedState());
  assert.throws(() => { snap.slots[0].revealed = true; }, TypeError);
  assert.throws(() => { snap.extra = 1; }, TypeError);
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(snap))), JSON.stringify(snap), "plain JSON round-trips");
});

test("clarifiers appear as concealed slots after the spread", () => {
  const s0 = startedState();
  const s1 = addClarifier(s0, cmd(s0, { cardId: "the-warp" }), deck, { now: LATER, rng: seeded(1) }).state;
  const snap = projectPublic(s1);
  assert.deepEqual(snap.slots.at(-1), { id: "c1", label: "Clarifier 1", revealed: false });
  const parts = partitionSlots(snap);
  assert.deepEqual(parts.spread.map((s) => s.id), ["s1", "s2", "s3", "s4"]);
  assert.deepEqual(parts.clarifiers.map((s) => s.id), ["c1"]);
});

// ------------------------------------------------------------------ snapshot validation (B08, A23, A32)

test("every snapshot the machine can produce validates", () => {
  let s = startedState();
  assert.equal(validatePublicSnapshot(projectPublic(s), deck).ok, true);
  s = revealed(s, "s2");
  s = addClarifier(s, cmd(s), deck, { now: LATER, rng: seeded(4) }).state;
  s = revealed(s, "c1");
  assert.deepEqual(validatePublicSnapshot(projectPublic(s), deck), { ok: true, errors: [] });
  s = end(s, cmd(s), { now: LATER }).state;
  assert.equal(validatePublicSnapshot(projectPublic(s), deck).ok, true);
  assert.equal(validatePublicSnapshot(idleSnapshot(0)).ok, true);
});

test("idle snapshot is minimal", () => {
  assert.deepEqual(idleSnapshot(7), { schemaVersion: 1, revision: 7, phase: "idle" });
});

test("validation rejects junk, wrong schema, unknown keys and bad phases", () => {
  const good = () => JSON.parse(JSON.stringify(projectPublic(revealed(startedState(), "s1"))));
  const bad = (mutate, pattern) => {
    const snap = good();
    mutate(snap);
    const r = validatePublicSnapshot(snap, deck);
    assert.equal(r.ok, false, `expected rejection for ${pattern}`);
    assert.match(r.errors.join(" | "), pattern);
  };
  for (const junk of [null, undefined, "x", 5, []]) assert.equal(validatePublicSnapshot(junk).ok, false);
  bad((s) => { s.schemaVersion = 2; }, /schemaVersion/);
  bad((s) => { s.mode = "prepared"; }, /unexpected key "mode"/);
  bad((s) => { s.phase = "paused"; }, /phase/);
  bad((s) => { s.revision = -1; }, /revision/);
  bad((s) => { s.revision = 1.5; }, /revision/);
  bad((s) => { delete s.sessionId; }, /sessionId/);
  bad((s) => { s.publicQuestion = 5; }, /publicQuestion/);
  bad((s) => { s.presentation.showSignificance = "yes"; }, /presentation/);
  bad((s) => { s.presentation.secret = true; }, /presentation/);
  bad((s) => { s.updatedAt = "soon"; }, /updatedAt/);
  bad((s) => { s.lastEvent.kind = "explode"; }, /lastEvent/);
  bad((s) => { s.layoutId = "celtic"; }, /layoutId/);
});

test("validation rejects malformed, leaky or inconsistent slots", () => {
  const good = () => JSON.parse(JSON.stringify(projectPublic(revealed(startedState(), "s1"))));
  const bad = (mutate, pattern) => {
    const snap = good();
    mutate(snap);
    const r = validatePublicSnapshot(snap, deck);
    assert.equal(r.ok, false, `expected rejection for ${pattern}`);
    assert.match(r.errors.join(" | "), pattern);
  };
  bad((s) => { s.slots[1].cardId = "the-daemon"; }, /slots\[1\]/); // concealed slot carrying an identity
  bad((s) => { s.slots[1].orientation = "reversed"; }, /slots\[1\]/);
  bad((s) => { delete s.slots[0].cardId; }, /slots\[0\]/);
  bad((s) => { s.slots[0].orientation = "sideways"; }, /slots\[0\]/);
  bad((s) => { s.slots[0].note = "x"; }, /slots\[0\]/);
  bad((s) => { s.slots[2].id = "s1"; }, /duplicate slot id/);
  bad((s) => { s.slots.pop(); }, /slots/); // fewer slots than the layout
  bad((s) => { s.slots[1] = { id: "s2", label: "Signifier", revealed: true, cardId: "the-inquisitor", orientation: "upright" }; }, /duplicate card/);
  bad((s) => { s.slots[0].cardId = "not-in-deck"; }, /unknown card/);
  bad((s) => { for (let i = 1; i <= 4; i++) s.slots.push({ id: `c${i}`, label: `Clarifier ${i}`, revealed: false }); }, /clarifier/);
  bad((s) => { s.deckId = "other"; }, /deckId/);
});

test("A23: only a valid, strictly newer revision replaces the current snapshot", () => {
  const s1 = startedState();
  const older = projectPublic(s1);
  const newer = projectPublic(revealed(s1, "s1"));
  assert.equal(isNewerSnapshot(older, newer), true);
  assert.equal(isNewerSnapshot(newer, older), false, "out-of-order update ignored");
  assert.equal(isNewerSnapshot(newer, newer), false, "duplicate ignored");
  assert.equal(isNewerSnapshot(null, older), true, "first hydration accepted");
  assert.equal(isNewerSnapshot(older, { ...newer, mode: "prepared" }), false, "invalid incoming ignored");
  assert.equal(isNewerSnapshot(older, null), false);
  // an ended tombstone cannot be resurrected by a stale active snapshot
  const tomb = projectPublic(end(s1, cmd(s1), { now: LATER }).state);
  assert.equal(isNewerSnapshot(tomb, older), false);
});

// ------------------------------------------------------------------ abandon (B06, A25, A26)

test("A25: abandon ends a reading from public data alone, revealing nothing", () => {
  const snap = projectPublic(revealed(startedState(), "s1"));
  const r = abandonSnapshot(snap, { now: LATER });
  assert.equal(r.ok, true);
  assert.equal(r.snapshot.phase, "ended");
  assert.equal(r.snapshot.revision, snap.revision + 1);
  assert.deepEqual(r.snapshot.lastEvent, { id: `sess-1:${snap.revision + 1}`, kind: "abandon" });
  assert.deepEqual(r.snapshot.slots, snap.slots.map(({ id, label }) => ({ id, label, revealed: false })), "the table is cleared");
  assert.equal(r.snapshot.publicQuestion, "");
  assert.equal(JSON.stringify(r.snapshot).includes("the-inquisitor"), false);
  assert.equal(r.snapshot.updatedAt, LATER);
  assert.equal(validatePublicSnapshot(r.snapshot, deck).ok, true);
});

test("abandon refuses idle, ended or invalid snapshots", () => {
  const snap = projectPublic(startedState());
  const ended = abandonSnapshot(snap, { now: LATER }).snapshot;
  assert.equal(abandonSnapshot(ended, { now: LATER }).code, "NOT_ACTIVE");
  assert.equal(abandonSnapshot(idleSnapshot(4), { now: LATER }).code, "NOT_ACTIVE");
  assert.equal(abandonSnapshot({ ...snap, mode: "x" }, { now: LATER }).code, "INVALID_SNAPSHOT");
  assert.equal(abandonSnapshot(snap, { now: "never" }).code, "INVALID_CONTEXT");
});

// ------------------------------------------------------------------ archive (B05, A16, A33)

test("A33: archive lists only revealed cards with their public meanings", () => {
  const snap = projectPublic(revealed(startedState(), "s1", "s2"));
  const archive = projectArchive(snap, deck, { now: LATER });
  assert.deepEqual(Object.keys(archive).sort(), ["deckId", "deckName", "deckVersion", "entries", "layoutId", "question", "savedAt", "sessionId"]);
  assert.equal(archive.sessionId, "sess-1");
  assert.equal(archive.question, "What shadows lie along our path?");
  assert.equal(archive.deckVersion, "2.0.0");
  assert.equal(archive.savedAt, LATER);
  assert.equal(archive.entries.length, 2);
  const inquisitor = deck.getCard("the-inquisitor");
  assert.deepEqual(archive.entries[0], {
    slotId: "s1", label: "Preeminent Cardinal", cardId: "the-inquisitor", name: "The Inquisitor",
    orientation: "upright", keywords: [...inquisitor.keywords], significance: inquisitor.significance
  });
  const json = JSON.stringify(archive);
  for (const canary of ["the-fallen-spire", "the-astronomican", "prepared", "mode", "controllerId", "gm-1"]) {
    assert.equal(json.includes(canary), false, `leaked ${canary}`);
  }
});

test("A15: a reversed card archives its reversed keywords and no upright significance", () => {
  const snap = projectPublic(revealed(startedState(), "s2"));
  const [entry] = projectArchive(snap, deck, { now: LATER }).entries;
  const daemon = deck.getCard("the-daemon");
  assert.equal(entry.orientation, "reversed");
  assert.deepEqual(entry.keywords, [...daemon.reversedKeywords]);
  assert.equal("significance" in entry, false);
});

test("A16: with significance off the archive carries names and orientation only", () => {
  const snap = projectPublic(revealed(startedState({ showSignificance: false }), "s1", "s2"));
  for (const entry of projectArchive(snap, deck, { now: LATER }).entries) {
    assert.deepEqual(Object.keys(entry).sort(), ["cardId", "label", "name", "orientation", "slotId"]);
  }
});

test("archive of nothing revealed is empty; invalid input is refused", () => {
  assert.deepEqual(projectArchive(projectPublic(startedState()), deck, { now: LATER }).entries, []);
  assert.throws(() => projectArchive({ junk: true }, deck, { now: LATER }), /invalid/i);
  assert.throws(() => projectArchive(idleSnapshot(1), deck, { now: LATER }), /no reading/i);
});

test("an ended reading has nothing left to archive: saving must happen before End", () => {
  const s = revealed(startedState(), "s1");
  assert.equal(projectArchive(projectPublic(s), deck, { now: LATER }).entries.length, 1);
  assert.equal(projectArchive(projectPublic(end(s, cmd(s), { now: LATER }).state), deck, { now: LATER }).entries.length, 0);
});

test("the reading's deck pool stays private: never in the public snapshot or the archive", () => {
  for (const pool of ["full", "major"]) {
    const s = revealed(startedState({ pool }), "s1");
    assert.equal(s.pool, pool);
    const snap = projectPublic(s);
    assert.equal("pool" in snap, false);
    assert.equal(JSON.stringify(snap).includes(`"${pool}"`), false);
    assert.equal(JSON.stringify(projectArchive(snap, deck, { now: LATER })).includes(`"${pool}"`), false);
  }
});

test("the reversal chance stays private: never in the public snapshot", () => {
  const s = startedState({ reversalChance: "25" });
  assert.equal(s.reversalChance, "25");
  const snap = projectPublic(s);
  assert.equal("reversalChance" in snap, false);
  assert.equal(JSON.stringify(snap).includes("reversalChance"), false);
});
