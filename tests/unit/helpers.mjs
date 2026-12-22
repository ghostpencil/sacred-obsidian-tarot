import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const DECK_DIR = path.join(ROOT, "assets", "decks", "sacred-obsidian");
export const readJson = (...parts) => JSON.parse(fs.readFileSync(path.join(ROOT, ...parts), "utf8"));
export const loadManifest = () => readJson("assets", "decks", "sacred-obsidian", "deck.json");

/** The 22 approved IDs in manifest order. Changing these needs owner approval. */
export const APPROVED_IDS = [
  "the-emperor", "the-fool", "the-psyker", "the-saint", "the-inquisitor", "the-confessor",
  "the-oath", "the-crusader", "the-astartes", "the-hermit", "the-wheel-of-fate", "the-judge",
  "the-martyr", "the-reaper", "the-alchemist", "the-daemon", "the-fallen-spire",
  "the-astronomican", "the-warp", "the-golden-dawn", "the-harbinger", "the-imperium"
];

export const SUIT_IDS = ["sceptres", "chalices", "blades", "thrones"];
export const RANK_IDS = ["ace", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "page", "knight", "queen", "king"];
/** The 56 approved Minor Arcana IDs in manifest order (owner approval 2026-12-22): suit by suit, ace to king. */
export const MINOR_IDS = SUIT_IDS.flatMap((suit) => RANK_IDS.map((rank) => `${rank}-of-${suit}`));

/** RNG that returns the given values in order and throws if asked for more. */
export function scripted(values) {
  let i = 0;
  const rng = () => {
    if (i >= values.length) throw new Error("scripted RNG exhausted");
    return values[i++];
  };
  rng.used = () => i;
  return rng;
}

/** Small seeded PRNG (mulberry32) for repeatable statistical tests. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const NOW = "2026-12-20T18:00:00.000Z";
export const LATER = "2026-12-20T18:05:00.000Z";
