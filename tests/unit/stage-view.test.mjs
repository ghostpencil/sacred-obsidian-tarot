import test from "node:test";
import assert from "node:assert/strict";
import { validateDeck } from "../../scripts/core/deck.mjs";
import { begin, reveal, addClarifier, end } from "../../scripts/core/ceremony-machine.mjs";
import { projectPublic, idleSnapshot } from "../../scripts/core/public-projection.mjs";
import { createAssetPaths } from "../../scripts/core/asset-paths.mjs";
import { buildStageView } from "../../scripts/ui/stage-view.mjs";
import { LATER, NOW, loadManifest, seeded } from "./helpers.mjs";

const deck = validateDeck(loadManifest());
const paths = createAssetPaths("modules/x/deck", deck);
const start = (over = {}) => begin({
  deckId: "sacred-obsidian", pool: "full", reversalChance: "33", layoutId: "threefold", publicQuestion: "Whither?", mode: "prepared", reversalsEnabled: true,
  showSignificance: true, effectsEnabled: true, soundsEnabled: true,
  selections: [
    { slotId: "s1", cardId: "the-inquisitor", orientation: "upright" },
    { slotId: "s2", cardId: "the-daemon", orientation: "reversed" },
    { slotId: "s3", cardId: "the-fallen-spire", orientation: "upright" }
  ],
  ...over
}, deck, { sessionId: "sess-1", controllerId: "gm-1", baseRevision: 0, now: NOW, rng: seeded(1) }).state;
const state = start();
const cmd = (s, extra) => ({ sessionId: s.sessionId, revision: s.revision, ...extra });
const turn = (s, slotId) => reveal(s, cmd(s, { slotId }), { now: LATER }).state;

test("no active reading gives an empty view", () => {
  for (const snap of [null, idleSnapshot(3), projectPublic(end(state, cmd(state), { now: LATER }).state)]) {
    assert.deepEqual(buildStageView(snap, deck, paths), { active: false, question: "", groups: [] });
  }
});

test("A09/A10: a fresh reading shows only backs; no name, face image, meaning or orientation exists in the view", () => {
  const view = buildStageView(projectPublic(state), deck, paths);
  assert.equal(view.active, true);
  assert.equal(view.layoutId, "threefold");
  assert.equal(view.question, "Whither?");
  assert.equal(view.back, "modules/x/deck/cards/card-back.png");
  assert.equal(view.groups.length, 1);
  for (const slot of view.groups[0].slots) assert.deepEqual(Object.keys(slot).sort(), ["id", "label", "revealed"]);
  const json = JSON.stringify(view);
  for (const card of deck.cards) {
    for (const secret of [card.name, card.image, card.significance, card.keywords[0], card.reversedKeywords[0]]) {
      assert.equal(json.includes(secret), false, `view contains ${secret}`);
    }
  }
});

test("A13: an upright revealed slot shows face, name, family, keywords and significance; the rest stay bare", () => {
  const [a, b, c] = buildStageView(projectPublic(turn(state, "s1")), deck, paths).groups[0].slots;
  const card = deck.getCard("the-inquisitor");
  assert.deepEqual(a, {
    id: "s1", label: "Past", revealed: true, name: "The Inquisitor",
    image: "modules/x/deck/cards/the-inquisitor.png", fallbackImage: "modules/x/deck/cards/the-inquisitor.png",
    reversed: false, family: "fate", keywords: card.keywords.join(" · "), significance: card.significance
  });
  assert.deepEqual(b, { id: "s2", label: "Present", revealed: false });
  assert.deepEqual(c, { id: "s3", label: "Possible Future", revealed: false });
});

test("A15: a reversed card shows reversed keywords and no upright significance", () => {
  const slot = buildStageView(projectPublic(turn(state, "s2")), deck, paths).groups[0].slots[1];
  const card = deck.getCard("the-daemon");
  assert.equal(slot.reversed, true);
  assert.equal(slot.keywords, card.reversedKeywords.join(" · "));
  assert.equal("significance" in slot, false);
  assert.equal(JSON.stringify(slot).includes(card.keywords[0]), false);
});

test("A16: with significance off a revealed slot carries name and orientation only", () => {
  const s = start({ showSignificance: false });
  const slot = buildStageView(projectPublic(turn(turn(s, "s1"), "s2")), deck, paths).groups[0].slots[0];
  assert.deepEqual(Object.keys(slot).sort(), ["fallbackImage", "family", "id", "image", "label", "name", "revealed", "reversed"]);
});

test("runtime derivatives are used for display with the original as fallback", () => {
  const webp = createAssetPaths("modules/x/deck", deck, { derivatives: { "cards/the-inquisitor.png": "runtime/the-inquisitor.webp" } });
  const slot = buildStageView(projectPublic(turn(state, "s1")), deck, webp).groups[0].slots[0];
  assert.equal(slot.image, "modules/x/deck/runtime/the-inquisitor.webp");
  assert.equal(slot.fallbackImage, "modules/x/deck/cards/the-inquisitor.png");
});

test("clarifiers form a second group", () => {
  const s = addClarifier(state, cmd(state, { cardId: "the-warp" }), deck, { now: LATER, rng: seeded(1) }).state;
  const view = buildStageView(projectPublic(s), deck, paths);
  assert.deepEqual(view.groups.map((g) => [g.kind, g.slots.length]), [["spread", 3], ["clarifiers", 1]]);
  assert.deepEqual(view.groups[1].slots[0], { id: "c1", label: "Clarifier 1", revealed: false });
});
