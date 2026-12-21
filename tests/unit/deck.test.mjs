import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { validateDeck, DeckError, EFFECT_FAMILIES } from "../../scripts/core/deck.mjs";
import { APPROVED_IDS, DECK_DIR, ROOT, loadManifest, readJson } from "./helpers.mjs";

const clone = (v) => JSON.parse(JSON.stringify(v));
const problemsOf = (manifest) => {
  try {
    validateDeck(manifest);
  } catch (e) {
    assert.ok(e instanceof DeckError);
    return e.problems.join(" | ");
  }
  return "";
};

test("approved manifest validates with the 22 approved IDs in order", () => {
  const deck = validateDeck(loadManifest());
  assert.equal(deck.id, "sacred-obsidian");
  assert.equal(deck.version, "1.0.0");
  assert.deepEqual(deck.cards.map((c) => c.id), APPROVED_IDS);
  assert.equal(new Set(deck.cards.map((c) => c.id)).size, 22);
  assert.equal(deck.getCard("the-daemon").name, "The Daemon");
  assert.equal(deck.getCard("nope"), undefined);
});

test("validated deck preserves approved names and meanings verbatim", () => {
  const manifest = loadManifest();
  const deck = validateDeck(manifest);
  for (const src of manifest.cards) {
    const card = deck.getCard(src.id);
    for (const key of ["name", "image", "significance", "suggestedEffectFamily"]) assert.equal(card[key], src[key]);
    assert.deepEqual(card.keywords, src.keywords);
    assert.deepEqual(card.reversedKeywords, src.reversedKeywords);
  }
});

test("validated deck is deeply frozen", () => {
  const deck = validateDeck(loadManifest());
  assert.throws(() => { deck.cards[0].name = "x"; }, TypeError);
  assert.throws(() => { deck.cards.push({}); }, TypeError);
  assert.throws(() => { deck.cards[0].keywords.push("x"); }, TypeError);
});

test("validation does not mutate the manifest it was given", () => {
  const manifest = loadManifest();
  const before = JSON.stringify(manifest);
  validateDeck(manifest);
  assert.equal(JSON.stringify(manifest), before);
});

test("rejects non-object and wrong schema version", () => {
  assert.throws(() => validateDeck(null), DeckError);
  assert.throws(() => validateDeck([]), DeckError);
  const m = loadManifest();
  m.schemaVersion = 2;
  assert.match(problemsOf(m), /schemaVersion/);
});

test("rejects duplicate IDs and duplicate sort orders", () => {
  const a = loadManifest();
  a.cards[1].id = a.cards[0].id;
  assert.match(problemsOf(a), /duplicate card id "the-emperor"/);
  const b = loadManifest();
  b.cards[1].sortOrder = b.cards[0].sortOrder;
  assert.match(problemsOf(b), /duplicate sortOrder/);
});

test("rejects malformed card fields and reports every problem", () => {
  const m = loadManifest();
  m.cards[0].id = "The Emperor";
  m.cards[1].name = " ";
  m.cards[2].keywords = [];
  m.cards[3].reversedKeywords = ["ok", 5];
  m.cards[4].significance = "";
  m.cards[5].suggestedEffectFamily = "sparkles";
  const p = problemsOf(m);
  for (const expected of [/cards\[0\]\.id/, /cards\[1\]\.name/, /cards\[2\]\.keywords/, /cards\[3\]\.reversedKeywords/, /cards\[4\]\.significance/, /cards\[5\]\.suggestedEffectFamily/]) {
    assert.match(p, expected);
  }
});

test("rejects unsafe or non-relative image paths", () => {
  for (const bad of ["../secret.png", "/abs/the-fool.png", "https://cdn.example/x.png", "cards\\x.png", "cards/x.gif", ""]) {
    const m = loadManifest();
    m.cards[1].image = bad;
    assert.match(problemsOf(m), /cards\[1\]\.image/, `should reject ${JSON.stringify(bad)}`);
  }
  const m = loadManifest();
  m.cardBack = "../back.png";
  assert.match(problemsOf(m), /cardBack/);
});

test("rejects an empty deck and a card missing from the list", () => {
  const m = loadManifest();
  m.cards = [];
  assert.match(problemsOf(m), /cards/);
  const n = clone(loadManifest());
  n.cards[7] = null;
  assert.match(problemsOf(n), /cards\[7\]/);
});

test("effect families used by the deck all have an audio cue", () => {
  const cues = new Set(readJson("assets", "audio", "catalog.json").cues.map((c) => c.id));
  for (const family of EFFECT_FAMILIES) assert.ok(cues.has(family), `missing cue for ${family}`);
  for (const id of ["reveal", "deal", "close", "ambient-crystal"]) assert.ok(cues.has(id));
});

test("A01: every referenced image exists and is a 1024x1536 PNG; audio files exist", () => {
  const deck = validateDeck(loadManifest());
  const files = [deck.cardBack, ...deck.cards.map((c) => c.image)];
  assert.equal(files.length, 23);
  for (const rel of files) {
    const buf = fs.readFileSync(path.join(DECK_DIR, rel));
    assert.equal(buf.readUInt32BE(0), 0x89504e47, `${rel} is not a PNG`);
    assert.equal(buf.readUInt32BE(16), deck.imageWidth, `${rel} width`);
    assert.equal(buf.readUInt32BE(20), deck.imageHeight, `${rel} height`);
  }
  assert.equal(deck.imageWidth * 3, deck.imageHeight * 2, "2:3 aspect");
  for (const cue of readJson("assets", "audio", "catalog.json").cues) {
    const buf = fs.readFileSync(path.join(ROOT, "assets", "audio", cue.file));
    assert.equal(buf.toString("latin1", 0, 4), "OggS", `${cue.file} is not Ogg`);
  }
});
