import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { validateDeck, DeckError, EFFECT_FAMILIES, POOLS, DEFAULT_POOL, poolCardIds, cardGroups } from "../../scripts/core/deck.mjs";
import { APPROVED_IDS, DECK_DIR, MINOR_IDS, ROOT, loadManifest, readJson } from "./helpers.mjs";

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

test("approved manifest validates with the 22 major then 56 minor approved IDs in order", () => {
  const deck = validateDeck(loadManifest());
  assert.equal(deck.id, "sacred-obsidian");
  assert.equal(deck.version, "2.0.0");
  assert.equal(deck.edition, "Major and Minor Arcana");
  assert.deepEqual(deck.cards.map((c) => c.id), [...APPROVED_IDS, ...MINOR_IDS]);
  assert.equal(new Set(deck.cards.map((c) => c.id)).size, 78);
  assert.deepEqual(deck.cards.map((c) => c.sortOrder), [...Array(78).keys()]);
  assert.equal(deck.getCard("the-daemon").name, "The Daemon");
  assert.equal(deck.getCard("queen-of-blades").name, "Queen of Blades");
  assert.equal(deck.getCard("nope"), undefined);
});

test("the 22 Major Arcana records are exactly those released in deck 1.0.0", () => {
  const released = readJson("fixtures", "deck-1.0.0.json");
  const current = loadManifest().cards.slice(0, 22);
  assert.deepEqual(current, released.cards);
  assert.equal(loadManifest().cardBack, released.cardBack);
});

test("each Minor Arcana card names its suit and rank consistently", () => {
  const traditional = { sceptres: "Wands", chalices: "Cups", blades: "Swords", thrones: "Pentacles" };
  const title = (s) => s[0].toUpperCase() + s.slice(1);
  const deck = validateDeck(loadManifest());
  for (const id of MINOR_IDS) {
    const card = deck.getCard(id);
    const [rank, , suit] = id.split("-");
    assert.deepEqual([card.arcana, card.suit, card.rank], ["minor", suit, rank], id);
    assert.equal(card.name, `${title(rank)} of ${title(suit)}`);
    assert.equal(card.traditionalEquivalent, `${title(rank)} of ${traditional[suit]}`);
    assert.equal(card.image, `cards/${id}.png`);
  }
  for (const id of APPROVED_IDS) assert.equal(deck.getCard(id).arcana, undefined, "major records are unchanged");
});

test("rejects a bad arcana, or a minor card without a known suit and rank", () => {
  const m = loadManifest();
  m.cards[0].arcana = "lesser";
  m.cards[30].suit = "coins";
  m.cards[31].rank = "jack";
  delete m.cards[32].suit;
  const p = problemsOf(m);
  for (const expected of [/cards\[0\]\.arcana/, /cards\[30\]\.suit/, /cards\[31\]\.rank/, /cards\[32\]\.suit/]) assert.match(p, expected);
  const n = loadManifest();
  n.cards[0].arcana = "major";
  assert.equal(problemsOf(n), "", "major may be stated explicitly");
});

test("pools: the full deck has all 78 cards, Major Arcana only the 22; full is the default", () => {
  const deck = validateDeck(loadManifest());
  assert.deepEqual(POOLS, ["full", "major"]);
  assert.equal(DEFAULT_POOL, "full");
  assert.deepEqual(poolCardIds(deck, "full"), [...APPROVED_IDS, ...MINOR_IDS]);
  assert.deepEqual(poolCardIds(deck, "major"), APPROVED_IDS);
  assert.equal(poolCardIds(deck, "minor"), null);
  assert.equal(poolCardIds(deck, "toString"), null);
});

test("card groups: Major Arcana first, then each suit ace to king", () => {
  const deck = validateDeck(loadManifest());
  const full = cardGroups(deck, "full");
  assert.deepEqual(full.map((g) => [g.id, g.cards.length]), [["major", 22], ["sceptres", 14], ["chalices", 14], ["blades", 14], ["thrones", 14]]);
  assert.deepEqual(full.flatMap((g) => g.cards.map((c) => c.id)), [...APPROVED_IDS, ...MINOR_IDS]);
  assert.deepEqual(cardGroups(deck, "major").map((g) => [g.id, g.cards.length]), [["major", 22]]);
  assert.deepEqual(cardGroups(deck, "major", new Set(["the-fool"])).map((g) => g.cards.length), [21], "excluded cards left out");
  assert.deepEqual(cardGroups(deck, "nope"), []);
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

/** Width and height of a lossy (VP8) or extended (VP8X) WebP. */
function webpSize(buf) {
  assert.equal(buf.toString("latin1", 0, 4) + buf.toString("latin1", 8, 12), "RIFFWEBP");
  const chunk = buf.toString("latin1", 12, 16);
  if (chunk === "VP8 ") return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (chunk === "VP8X") return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1];
  throw new Error(`unsupported WebP chunk ${chunk}`);
}

test("A01: every referenced image exists and is 1024x1536; minor PNGs are kept out of the package; audio files exist", () => {
  const deck = validateDeck(loadManifest());
  const runtime = readJson("assets", "decks", "sacred-obsidian", "runtime.json");
  const files = [deck.cardBack, ...deck.cards.map((c) => c.image)];
  assert.equal(files.length, 79);
  // Owner decision 2026-12-22: Minor Arcana ship as WebP only; their PNGs stay with the owner.
  assert.deepEqual(runtime.originalsNotPackaged, MINOR_IDS.map((id) => `cards/${id}.png`));
  for (const rel of files) {
    const derivative = runtime.derivatives[rel];
    assert.ok(derivative, `${rel} has a runtime derivative`);
    assert.deepEqual(webpSize(fs.readFileSync(path.join(DECK_DIR, derivative))), [deck.imageWidth, deck.imageHeight], derivative);
    const original = path.join(DECK_DIR, rel);
    if (!fs.existsSync(original)) {
      assert.ok(runtime.originalsNotPackaged.includes(rel), `${rel} is missing but is not an owner-kept original`);
      continue;
    }
    const buf = fs.readFileSync(original);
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
