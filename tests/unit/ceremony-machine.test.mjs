import test from "node:test";
import assert from "node:assert/strict";
import { validateDeck } from "../../scripts/core/deck.mjs";
import {
  validateDraft, begin, reveal, revealNext, addClarifier, end, remainingCardIds,
  REVERSAL_CHANCES, DEFAULT_REVERSAL_CHANCE
} from "../../scripts/core/ceremony-machine.mjs";
import { APPROVED_IDS, LATER, MINOR_IDS, NOW, loadManifest, scripted, seeded } from "./helpers.mjs";

const deck = validateDeck(loadManifest());

// The tests below keep the Major-Arcana-only behaviour of 0.1.x as a regression suite; the full
// deck has its own section at the end.
const draft = (over = {}) => ({
  deckId: "sacred-obsidian",
  pool: "major",
  layoutId: "four-cardinals",
  publicQuestion: "What shadows lie along our path?",
  mode: "random",
  reversalsEnabled: false,
  reversalChance: "50", // the 0.1.x/0.2.0 behaviour; the chance setting has its own section
  showSignificance: true,
  effectsEnabled: true,
  soundsEnabled: true,
  selections: [],
  ...over
});
const prepared = (cards, over = {}) => draft({
  mode: "prepared",
  selections: cards.map((c, i) => {
    const [cardId, orientation = "upright"] = Array.isArray(c) ? c : [c];
    return { slotId: `s${i + 1}`, cardId, orientation };
  }),
  ...over
});
const ctx = (over = {}) => ({ sessionId: "sess-1", controllerId: "gm-1", baseRevision: 10, now: NOW, rng: seeded(1), ...over });
const started = (d = draft(), c = ctx()) => {
  const r = begin(d, deck, c);
  assert.equal(r.ok, true, r.message);
  return r.state;
};
const cmd = (state, extra = {}) => ({ sessionId: state.sessionId, revision: state.revision, ...extra });
const fails = (result, code) => {
  assert.equal(result.ok, false);
  assert.equal(result.code, code, result.message);
  assert.equal("state" in result, false, "a rejected command returns no state");
};

// ------------------------------------------------------------------ draft validation (B02, A03)

test("a default random draft is valid", () => {
  assert.deepEqual(validateDraft(draft(), deck), { ok: true, errors: [] });
});

test("draft rejects unknown deck, layout, mode and non-boolean toggles", () => {
  const codes = (d) => validateDraft(d, deck).errors.map((e) => e.code);
  assert.deepEqual(codes(draft({ deckId: "other" })), ["UNKNOWN_DECK"]);
  assert.deepEqual(codes(draft({ layoutId: "celtic" })), ["UNKNOWN_LAYOUT"]);
  assert.deepEqual(codes(draft({ mode: "rigged" })), ["INVALID_MODE"]);
  assert.deepEqual(codes(draft({ reversalsEnabled: "yes" })), ["INVALID_OPTION"]);
  assert.deepEqual(codes(draft({ publicQuestion: 5 })), ["INVALID_QUESTION"]);
  assert.deepEqual(codes(draft({ publicQuestion: "x".repeat(501) })), ["INVALID_QUESTION"]);
  assert.deepEqual(codes(draft({ publicQuestion: `  ${"x".repeat(500)}  ` })), [], "500 after trimming is allowed");
  assert.equal(validateDraft(null, deck).ok, false);
});

test("A03: prepared draft is blocked until every position has a unique known card", () => {
  const codes = (d) => validateDraft(d, deck).errors.map((e) => `${e.code}:${e.slotId ?? ""}`);
  assert.deepEqual(codes(prepared(["the-fool", "the-saint", "the-oath"])), ["MISSING_SELECTION:s4"]);
  assert.deepEqual(codes(prepared(["the-fool", "the-saint", "the-fool", "the-oath"])), ["DUPLICATE_CARD:s3"]);
  assert.deepEqual(codes(prepared(["the-fool", "the-saint", "not-a-card", "the-oath"])), ["UNKNOWN_CARD:s3"]);
  assert.deepEqual(codes(prepared(["the-fool", "the-saint", "the-oath", "the-warp"])), []);
});

test("prepared draft rejects stray slots, repeated slots and bad orientations", () => {
  const codes = (d) => validateDraft(d, deck).errors.map((e) => e.code);
  const ok = prepared(["the-fool", "the-saint", "the-oath", "the-warp"]);
  assert.deepEqual(codes({ ...ok, selections: [...ok.selections, { slotId: "s9", cardId: "the-judge", orientation: "upright" }] }), ["UNKNOWN_SLOT"]);
  assert.deepEqual(codes({ ...ok, selections: [...ok.selections, { slotId: "s1", cardId: "the-judge", orientation: "upright" }] }), ["DUPLICATE_SLOT"]);
  assert.deepEqual(codes(prepared(["the-fool", ["the-saint", "sideways"], "the-oath", "the-warp"])), ["INVALID_ORIENTATION"]);
});

test("A04: a reversed prepared choice needs reversals enabled", () => {
  const d = prepared(["the-fool", ["the-saint", "reversed"], "the-oath", "the-warp"]);
  assert.deepEqual(validateDraft(d, deck).errors.map((e) => e.code), ["REVERSAL_NOT_ENABLED"]);
  assert.equal(validateDraft({ ...d, reversalsEnabled: true }, deck).ok, true);
});

// ------------------------------------------------------------------ begin (B03)

test("begin refuses an invalid draft and reports why", () => {
  const r = begin(prepared(["the-fool"]), deck, ctx());
  fails(r, "INVALID_DRAFT");
  assert.equal(r.errors.length, 3);
});

test("begin refuses a missing or malformed context", () => {
  fails(begin(draft(), deck, ctx({ sessionId: "" })), "INVALID_CONTEXT");
  fails(begin(draft(), deck, ctx({ controllerId: null })), "INVALID_CONTEXT");
  fails(begin(draft(), deck, ctx({ baseRevision: -1 })), "INVALID_CONTEXT");
  fails(begin(draft(), deck, ctx({ baseRevision: 1.5 })), "INVALID_CONTEXT");
  fails(begin(draft(), deck, ctx({ now: "yesterday" })), "INVALID_CONTEXT");
  fails(begin(draft(), deck, ctx({ rng: undefined })), "INVALID_CONTEXT");
});

test("begin creates an active session one revision above the base, all slots concealed", () => {
  const s = started();
  assert.equal(s.phase, "active");
  assert.equal(s.sessionId, "sess-1");
  assert.equal(s.controllerId, "gm-1");
  assert.equal(s.revision, 11);
  assert.equal(s.deckId, "sacred-obsidian");
  assert.equal(s.deckVersion, "2.0.0");
  assert.equal(s.layoutId, "four-cardinals");
  assert.equal(s.updatedAt, NOW);
  assert.deepEqual(s.lastEvent, { id: "sess-1:11", kind: "begin" });
  assert.deepEqual(s.slots.map((x) => [x.id, x.label, x.revealed]), [
    ["s1", "Preeminent Cardinal", false], ["s2", "Signifier", false], ["s3", "Opposition", false], ["s4", "Final Signifier", false]
  ]);
  assert.deepEqual(s.presentation, { showSignificance: true, effectsEnabled: true, soundsEnabled: true });
});

test("public question is trimmed; blank becomes empty", () => {
  assert.equal(started(draft({ publicQuestion: "  Whither?  " })).publicQuestion, "Whither?");
  assert.equal(started(draft({ publicQuestion: "   " })).publicQuestion, "");
});

test("A02: random draw follows the injected RNG and draws without replacement", () => {
  // 22 cards -> 21 shuffle draws; all zeros rotates the first card to the end.
  const rng = scripted(new Array(21).fill(0));
  const s = started(draft(), ctx({ rng }));
  assert.deepEqual(s.slots.map((x) => x.cardId), APPROVED_IDS.slice(1, 5));
  assert.equal(rng.used(), 21, "no orientation draws when reversals are off");
  assert.equal(new Set(s.slots.map((x) => x.cardId)).size, 4);
});

test("A02: same seed gives the same reading; each reading uses a fresh full deck", () => {
  const a = started(draft(), ctx({ rng: seeded(42) }));
  const b = started(draft(), ctx({ rng: seeded(42) }));
  assert.deepEqual(a.slots, b.slots);
  const rng = seeded(99);
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const s = started(draft({ layoutId: "five-card-cross" }), ctx({ rng, sessionId: `s-${i}` }));
    assert.equal(new Set(s.slots.map((x) => x.cardId)).size, 5);
    s.slots.forEach((x) => seen.add(x.cardId));
  }
  assert.equal(seen.size, 22, "no card is ever depleted across readings");
});

test("A04: reversals off means all upright; on draws one orientation per dealt card", () => {
  assert.ok(started(draft(), ctx({ rng: seeded(5) })).slots.every((x) => x.orientation === "upright"));
  const rng = scripted([...new Array(21).fill(0), 0.9, 0.1, 0.5, 0.49]);
  const s = started(draft({ reversalsEnabled: true }), ctx({ rng }));
  assert.deepEqual(s.slots.map((x) => x.orientation), ["reversed", "upright", "reversed", "upright"]);
  assert.equal(rng.used(), 25);
});

test("prepared mode uses exactly the chosen cards and orientations and never touches the RNG", () => {
  const rng = scripted([]);
  const d = prepared(["the-inquisitor", ["the-daemon", "reversed"], "the-fallen-spire", "the-astronomican"], { reversalsEnabled: true });
  const s = started(d, ctx({ rng }));
  assert.deepEqual(s.slots.map((x) => [x.cardId, x.orientation]), [
    ["the-inquisitor", "upright"], ["the-daemon", "reversed"], ["the-fallen-spire", "upright"], ["the-astronomican", "upright"]
  ]);
  assert.equal(rng.used(), 0);
});

test("prepared selections may be given in any order", () => {
  const d = prepared(["the-fool", "the-saint", "the-oath", "the-warp"]);
  d.selections.reverse();
  assert.deepEqual(started(d).slots.map((x) => x.cardId), ["the-fool", "the-saint", "the-oath", "the-warp"]);
});

test("all four layouts begin with the right number of unique cards", () => {
  for (const [layoutId, n] of [["single-omen", 1], ["threefold", 3], ["four-cardinals", 4], ["five-card-cross", 5]]) {
    const s = started(draft({ layoutId }));
    assert.equal(s.slots.length, n);
    assert.equal(new Set(s.slots.map((x) => x.cardId)).size, n);
  }
});

test("state is deeply frozen and begin does not mutate the draft", () => {
  const d = prepared(["the-fool", "the-saint", "the-oath", "the-warp"]);
  const before = JSON.stringify(d);
  const s = started(d);
  assert.equal(JSON.stringify(d), before);
  assert.throws(() => { s.revision = 0; }, TypeError);
  assert.throws(() => { s.slots[0].revealed = true; }, TypeError);
  assert.throws(() => { s.presentation.showSignificance = false; }, TypeError);
});

// ------------------------------------------------------------------ reveal (B03, A13, A14, A19)

test("A13: reveal turns exactly one slot and advances the revision by one", () => {
  const s0 = started();
  const r = reveal(s0, cmd(s0, { slotId: "s3" }), { now: LATER });
  assert.equal(r.ok, true);
  const s1 = r.state;
  assert.deepEqual(s1.slots.map((x) => x.revealed), [false, false, true, false]);
  assert.equal(s1.revision, s0.revision + 1);
  assert.deepEqual(s1.lastEvent, { id: "sess-1:12", kind: "reveal", slotId: "s3" });
  assert.equal(s1.updatedAt, LATER);
  assert.deepEqual(s1.slots.map((x) => [x.cardId, x.orientation]), s0.slots.map((x) => [x.cardId, x.orientation]), "no reroll");
  assert.deepEqual(s0.slots.map((x) => x.revealed), [false, false, false, false], "previous state untouched");
});

test("slots can be revealed in any order", () => {
  let s = started();
  for (const slotId of ["s4", "s1", "s3", "s2"]) s = reveal(s, cmd(s, { slotId }), { now: LATER }).state;
  assert.ok(s.slots.every((x) => x.revealed));
  assert.equal(s.revision, 15);
});

test("A19: a repeated reveal is rejected and changes nothing", () => {
  const s0 = started();
  const first = cmd(s0, { slotId: "s1" });
  const s1 = reveal(s0, first, { now: LATER }).state;
  fails(reveal(s1, first, { now: LATER }), "STALE_REVISION");
  fails(reveal(s1, cmd(s1, { slotId: "s1" }), { now: LATER }), "ALREADY_REVEALED");
});

test("reveal rejects wrong session, stale or future revision, unknown slot and bad time", () => {
  const s = started();
  fails(reveal(s, { sessionId: "other", revision: s.revision, slotId: "s1" }, { now: LATER }), "WRONG_SESSION");
  fails(reveal(s, { sessionId: s.sessionId, revision: s.revision - 1, slotId: "s1" }, { now: LATER }), "STALE_REVISION");
  fails(reveal(s, { sessionId: s.sessionId, revision: s.revision + 1, slotId: "s1" }, { now: LATER }), "STALE_REVISION");
  fails(reveal(s, cmd(s, { slotId: "s9" }), { now: LATER }), "UNKNOWN_SLOT");
  fails(reveal(s, cmd(s, { slotId: "toString" }), { now: LATER }), "UNKNOWN_SLOT");
  fails(reveal(s, cmd(s), { now: LATER }), "UNKNOWN_SLOT");
  fails(reveal(s, cmd(s, { slotId: "s1" }), { now: 12345 }), "INVALID_CONTEXT");
  fails(reveal(s, null, { now: LATER }), "INVALID_COMMAND");
  fails(reveal(null, cmd(s, { slotId: "s1" }), { now: LATER }), "NO_SESSION");
});

test("A14: Reveal Next follows spread order, skipping slots already turned", () => {
  let s = started();
  s = reveal(s, cmd(s, { slotId: "s2" }), { now: LATER }).state;
  const order = [];
  for (;;) {
    const r = revealNext(s, cmd(s), { now: LATER });
    if (!r.ok) { fails(r, "NOTHING_TO_REVEAL"); break; }
    order.push(r.state.lastEvent.slotId);
    s = r.state;
  }
  assert.deepEqual(order, ["s1", "s3", "s4"]);
});

// ------------------------------------------------------------------ clarifiers (B05, A17, A18)

test("A17: a random clarifier adds one concealed slot from the unused cards", () => {
  const s0 = started(prepared(["the-emperor", "the-fool", "the-psyker", "the-saint"]));
  // 18 remain in deck order; 0.5 -> index 9 of the remaining list
  const rng = scripted([0.5]);
  const r = addClarifier(s0, cmd(s0), deck, { now: LATER, rng });
  assert.equal(r.ok, true, r.message);
  const c = r.state.slots.at(-1);
  assert.deepEqual([c.id, c.label, c.revealed, c.orientation], ["c1", "Clarifier 1", false, "upright"]);
  assert.equal(c.cardId, remainingCardIds(s0, deck)[9]);
  assert.equal(rng.used(), 1);
  assert.equal(r.state.revision, s0.revision + 1);
  assert.deepEqual(r.state.lastEvent, { id: "sess-1:12", kind: "clarifier", slotId: "c1" });
});

test("A17: an explicit clarifier uses the chosen unused card and never the RNG", () => {
  const s0 = started(prepared(["the-emperor", "the-fool", "the-psyker", "the-saint"], { reversalsEnabled: true }));
  const rng = scripted([]);
  const r = addClarifier(s0, cmd(s0, { cardId: "the-warp", orientation: "reversed" }), deck, { now: LATER, rng });
  assert.deepEqual([r.state.slots.at(-1).cardId, r.state.slots.at(-1).orientation], ["the-warp", "reversed"]);
  fails(addClarifier(r.state, cmd(r.state, { cardId: "the-warp" }), deck, { now: LATER, rng }), "CARD_ALREADY_USED");
  fails(addClarifier(r.state, cmd(r.state, { cardId: "the-fool" }), deck, { now: LATER, rng }), "CARD_ALREADY_USED");
  fails(addClarifier(r.state, cmd(r.state, { cardId: "nope" }), deck, { now: LATER, rng }), "UNKNOWN_CARD");
  fails(addClarifier(r.state, cmd(r.state, { cardId: "the-judge", orientation: "sideways" }), deck, { now: LATER, rng }), "INVALID_ORIENTATION");
});

test("clarifier orientation: random draw only when reversals are enabled; reversed choice refused otherwise", () => {
  const on = started(draft({ reversalsEnabled: true }), ctx({ rng: seeded(3) }));
  const rng = scripted([0, 0.7]);
  assert.equal(addClarifier(on, cmd(on), deck, { now: LATER, rng }).state.slots.at(-1).orientation, "reversed");
  assert.equal(rng.used(), 2);
  const off = started();
  fails(addClarifier(off, cmd(off, { cardId: remainingCardIds(off, deck)[0], orientation: "reversed" }), deck, { now: LATER, rng: scripted([]) }), "REVERSAL_NOT_ENABLED");
});

test("A18: at most three clarifiers, all unique, revealed like any other card", () => {
  let s = started(draft(), ctx({ rng: seeded(8) }));
  const rng = seeded(9);
  for (let i = 1; i <= 3; i++) s = addClarifier(s, cmd(s), deck, { now: LATER, rng }).state;
  assert.deepEqual(s.slots.slice(4).map((x) => x.id), ["c1", "c2", "c3"]);
  assert.equal(new Set(s.slots.map((x) => x.cardId)).size, 7);
  fails(addClarifier(s, cmd(s), deck, { now: LATER, rng }), "CLARIFIER_LIMIT");
  const r = reveal(s, cmd(s, { slotId: "c2" }), { now: LATER });
  assert.equal(r.state.slots[5].revealed, true);
  // Reveal Next reaches clarifiers after the spread
  let t = s;
  const order = [];
  while (revealNext(t, cmd(t), { now: LATER }).ok) { t = revealNext(t, cmd(t), { now: LATER }).state; order.push(t.lastEvent.slotId); }
  assert.deepEqual(order, ["s1", "s2", "s3", "s4", "c1", "c2", "c3"]);
});

test("A18: clarifier refused when the deck is exhausted", () => {
  const tiny = validateDeck({ ...loadManifest(), cards: loadManifest().cards.slice(0, 4) });
  const b = begin(draft({ layoutId: "threefold" }), tiny, ctx({ rng: seeded(2) })).state;
  const one = addClarifier(b, cmd(b), tiny, { now: LATER, rng: seeded(1) }).state;
  assert.equal(new Set(one.slots.map((x) => x.cardId)).size, 4);
  fails(addClarifier(one, cmd(one), tiny, { now: LATER, rng: seeded(1) }), "DECK_EXHAUSTED");
});

test("begin refuses a layout larger than the deck", () => {
  const tiny = validateDeck({ ...loadManifest(), cards: loadManifest().cards.slice(0, 3) });
  fails(begin(draft(), tiny, ctx()), "INVALID_DRAFT");
});

test("clarifier rejects stale or foreign commands and a state from another deck", () => {
  const s = started();
  fails(addClarifier(s, { sessionId: "x", revision: s.revision }, deck, { now: LATER, rng: seeded(1) }), "WRONG_SESSION");
  fails(addClarifier(s, { sessionId: s.sessionId, revision: 1 }, deck, { now: LATER, rng: seeded(1) }), "STALE_REVISION");
  fails(addClarifier(s, cmd(s), deck, { now: LATER }), "INVALID_CONTEXT");
  const other = validateDeck({ ...loadManifest(), id: "other-deck" });
  fails(addClarifier(s, cmd(s), other, { now: LATER, rng: seeded(1) }), "DECK_MISMATCH");
});

// ------------------------------------------------------------------ end (B05, A35, A36)

test("A35: end may happen with hidden slots and never turns them", () => {
  let s = started();
  s = reveal(s, cmd(s, { slotId: "s1" }), { now: LATER }).state;
  const r = end(s, cmd(s), { now: LATER });
  assert.equal(r.ok, true);
  assert.equal(r.state.phase, "ended");
  assert.equal(r.state.revision, s.revision + 1);
  assert.deepEqual(r.state.lastEvent, { id: "sess-1:13", kind: "end" });
  assert.deepEqual(r.state.slots.map((x) => x.revealed), [true, false, false, false]);
});

test("nothing is allowed after end", () => {
  const s0 = started();
  const s = end(s0, cmd(s0), { now: LATER }).state;
  fails(reveal(s, cmd(s, { slotId: "s1" }), { now: LATER }), "NOT_ACTIVE");
  fails(revealNext(s, cmd(s), { now: LATER }), "NOT_ACTIVE");
  fails(addClarifier(s, cmd(s), deck, { now: LATER, rng: seeded(1) }), "NOT_ACTIVE");
  fails(end(s, cmd(s), { now: LATER }), "NOT_ACTIVE");
  fails(end(s0, { sessionId: "x", revision: s0.revision }, { now: LATER }), "WRONG_SESSION");
});

test("A36: the next reading starts above the ended revision with a fresh deck", () => {
  const first = started(prepared(["the-emperor", "the-fool", "the-psyker", "the-saint"]));
  const ended = end(first, cmd(first), { now: LATER }).state;
  const second = started(prepared(["the-emperor", "the-fool", "the-psyker", "the-saint"]), ctx({ sessionId: "sess-2", baseRevision: ended.revision }));
  assert.equal(second.revision, ended.revision + 1);
  assert.equal(second.sessionId, "sess-2");
  assert.equal(remainingCardIds(second, deck).length, 18);
  fails(reveal(second, cmd(first, { slotId: "s1" }), { now: LATER }), "WRONG_SESSION");
});

// ------------------------------------------------------------------ deck pools (owner decision 2026-12-22)

const full = (over = {}) => draft({ pool: "full", ...over });
const isMinor = (id) => MINOR_IDS.includes(id);

test("a draft must name a known pool", () => {
  const codes = (d) => validateDraft(d, deck).errors.map((e) => e.code);
  assert.deepEqual(codes(full()), []);
  assert.deepEqual(codes(draft({ pool: undefined })), ["INVALID_POOL"]);
  assert.deepEqual(codes(draft({ pool: "minor" })), ["INVALID_POOL"]);
  assert.deepEqual(codes(draft({ pool: "toString" })), ["INVALID_POOL"]);
});

test("the private state remembers the pool the reading was begun with", () => {
  assert.equal(started(full()).pool, "full");
  assert.equal(started().pool, "major");
});

test("full deck: random readings draw from all 78 cards, never repeating within a reading", () => {
  const rng = seeded(7);
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const s = started(full({ layoutId: "five-card-cross" }), ctx({ rng, sessionId: `f-${i}` }));
    assert.equal(new Set(s.slots.map((x) => x.cardId)).size, 5);
    s.slots.forEach((x) => seen.add(x.cardId));
  }
  assert.equal(seen.size, 78);
});

test("Major Arcana pool never deals or offers a minor card", () => {
  const rng = seeded(11);
  for (let i = 0; i < 200; i++) {
    let s = started(draft({ layoutId: "five-card-cross" }), ctx({ rng, sessionId: `m-${i}` }));
    for (let c = 0; c < 3; c++) s = addClarifier(s, cmd(s), deck, { now: LATER, rng }).state;
    assert.ok(!s.slots.some((x) => isMinor(x.cardId)), `reading ${i} dealt a minor card`);
  }
  const s = started();
  assert.deepEqual(remainingCardIds(s, deck), APPROVED_IDS.filter((id) => !s.slots.some((x) => x.cardId === id)));
});

test("full deck: remaining cards are the unused ones of all 78", () => {
  const s = started(prepared(["ace-of-sceptres", "the-fool", "king-of-thrones", "the-warp"], { pool: "full" }));
  const remaining = remainingCardIds(s, deck);
  assert.equal(remaining.length, 74);
  assert.ok(!remaining.includes("ace-of-sceptres") && !remaining.includes("the-fool"));
});

test("prepared: a minor card is accepted from the full deck and refused from Major Arcana", () => {
  const picks = ["ace-of-sceptres", "the-saint", "queen-of-blades", "the-warp"];
  assert.equal(validateDraft(prepared(picks, { pool: "full" }), deck).ok, true);
  assert.deepEqual(validateDraft(prepared(picks), deck).errors.map((e) => `${e.code}:${e.slotId}`), ["CARD_NOT_IN_POOL:s1", "CARD_NOT_IN_POOL:s3"]);
  assert.deepEqual(started(prepared(picks, { pool: "full" })).slots.map((x) => x.cardId), picks);
});

test("clarifiers: an explicit card must be in the reading's pool", () => {
  const m = started();
  fails(addClarifier(m, cmd(m, { cardId: "two-of-chalices" }), deck, { now: LATER, rng: scripted([]) }), "CARD_NOT_IN_POOL");
  const f = started(full());
  const r = addClarifier(f, cmd(f, { cardId: "two-of-chalices" }), deck, { now: LATER, rng: scripted([]) });
  assert.equal(r.state.slots.at(-1).cardId, "two-of-chalices");
});

test("a reading kept by 0.1.x (no pool) carries on with the Major Arcana", () => {
  const { pool, ...old } = started();
  assert.equal(pool, "major");
  assert.equal(remainingCardIds(old, deck).length, 18);
  assert.ok(!remainingCardIds(old, deck).some(isMinor));
  fails(addClarifier(old, cmd(old, { cardId: "ace-of-blades" }), deck, { now: LATER, rng: scripted([]) }), "CARD_NOT_IN_POOL");
});

test("a spread larger than the chosen pool is refused", () => {
  const cards = loadManifest().cards;
  const small = validateDeck({ ...loadManifest(), cards: [...cards.slice(0, 3), ...cards.slice(22, 30)] });
  assert.deepEqual(validateDraft(draft({ deckId: small.id, layoutId: "five-card-cross" }), small).errors.map((e) => e.code), ["DECK_TOO_SMALL"]);
  assert.equal(validateDraft(full({ layoutId: "five-card-cross" }), small).ok, true);
});

// ------------------------------------------------------------------ reversal chance (owner decision 2026-12-22)

test("reversal chances on offer are 25%, 33% (one in three) and 50%; 33% is the default", () => {
  assert.deepEqual(Object.keys(REVERSAL_CHANCES), ["25", "33", "50"]);
  assert.deepEqual(Object.values(REVERSAL_CHANCES), [0.25, 1 / 3, 0.5]);
  assert.equal(DEFAULT_REVERSAL_CHANCE, "33");
});

test("a draft must name a known reversal chance", () => {
  const codes = (d) => validateDraft(d, deck).errors.map((e) => e.code);
  for (const ok of ["25", "33", "50"]) assert.deepEqual(codes(draft({ reversalChance: ok })), []);
  for (const bad of [undefined, "40", 0.33, "toString"]) assert.deepEqual(codes(draft({ reversalChance: bad })), ["INVALID_REVERSAL_CHANCE"], String(bad));
});

test("random reading: each card is reversed when its draw falls in the top `chance` of [0,1)", () => {
  const rng = scripted([...new Array(21).fill(0), 0.74, 0.75, 0.9, 0.2]);
  const s = started(draft({ reversalsEnabled: true, reversalChance: "25" }), ctx({ rng }));
  assert.deepEqual(s.slots.map((x) => x.orientation), ["upright", "reversed", "reversed", "upright"]);
  assert.equal(s.reversalChance, "25");
});

test("reversals off: the chance is ignored and every card is upright", () => {
  const s = started(draft({ reversalChance: "50" }), ctx({ rng: seeded(4) }));
  assert.ok(s.slots.every((x) => x.orientation === "upright"));
});

test("at 33%, about a third of randomly drawn cards come up reversed", () => {
  const rng = seeded(1234);
  let cards = 0;
  let reversed = 0;
  for (let i = 0; i < 3000; i++) {
    const s = started(draft({ pool: "full", layoutId: "five-card-cross", reversalsEnabled: true, reversalChance: "33" }), ctx({ rng, sessionId: `r-${i}` }));
    cards += s.slots.length;
    reversed += s.slots.filter((x) => x.orientation === "reversed").length;
  }
  assert.ok(Math.abs(reversed / cards - 1 / 3) < 0.015, `${reversed / cards}`);
});

test("a random clarifier uses the chance the reading began with", () => {
  const quarter = started(draft({ reversalsEnabled: true, reversalChance: "25" }), ctx({ rng: seeded(3) }));
  assert.equal(addClarifier(quarter, cmd(quarter), deck, { now: LATER, rng: scripted([0, 0.7]) }).state.slots.at(-1).orientation, "upright");
  const half = started(draft({ reversalsEnabled: true, reversalChance: "50" }), ctx({ rng: seeded(3) }));
  assert.equal(addClarifier(half, cmd(half), deck, { now: LATER, rng: scripted([0, 0.7]) }).state.slots.at(-1).orientation, "reversed");
});

test("a reading kept by 0.2.0 or earlier (no chance) keeps drawing at 50%", () => {
  const { reversalChance, ...old } = started(draft({ reversalsEnabled: true, reversalChance: "25" }), ctx({ rng: seeded(3) }));
  assert.equal(reversalChance, "25");
  assert.equal(addClarifier(old, cmd(old), deck, { now: LATER, rng: scripted([0, 0.6]) }).state.slots.at(-1).orientation, "reversed");
});
