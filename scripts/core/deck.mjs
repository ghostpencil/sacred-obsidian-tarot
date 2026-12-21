// Deck manifest validation. The manifest is approved content: this module checks it and
// returns a frozen copy; it never rewrites names, meanings or paths.

import { deepFreeze, isNonEmptyString, isPlainObject } from "./util.mjs";

export const DECK_SCHEMA_VERSION = 1;
export const EFFECT_FAMILIES = Object.freeze(["divine", "martial", "psychic", "corruption", "fate", "death"]);

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Module-relative, forward slashes only, no traversal, no scheme, known image type.
const IMAGE_PATTERN = /^(?!\/)(?!.*(^|\/)\.\.?(\/|$))[A-Za-z0-9._\-/]+\.(png|webp)$/;

export class DeckError extends Error {
  constructor(problems) {
    super(`Invalid deck manifest: ${problems.join("; ")}`);
    this.name = "DeckError";
    this.problems = problems;
  }
}

const isStringList = (v) => Array.isArray(v) && v.length > 0 && v.every(isNonEmptyString);

/**
 * Validate a deck manifest and return a deeply frozen deck with a `getCard(id)` lookup.
 * @param {unknown} manifest Parsed deck.json
 * @throws {DeckError} listing every problem found
 */
export function validateDeck(manifest) {
  if (!isPlainObject(manifest)) throw new DeckError(["manifest must be an object"]);
  const problems = [];
  if (manifest.schemaVersion !== DECK_SCHEMA_VERSION) problems.push(`schemaVersion must be ${DECK_SCHEMA_VERSION}`);
  if (typeof manifest.id !== "string" || !ID_PATTERN.test(manifest.id)) problems.push("id must be a kebab-case string");
  for (const key of ["name", "version"]) if (!isNonEmptyString(manifest[key])) problems.push(`${key} must be a non-empty string`);
  if (typeof manifest.cardBack !== "string" || !IMAGE_PATTERN.test(manifest.cardBack)) problems.push("cardBack must be a safe relative image path");
  for (const key of ["imageWidth", "imageHeight"]) {
    if (!Number.isInteger(manifest[key]) || manifest[key] <= 0) problems.push(`${key} must be a positive integer`);
  }

  const cards = Array.isArray(manifest.cards) ? manifest.cards : [];
  if (cards.length === 0) problems.push("cards must be a non-empty array");
  const ids = new Set();
  const orders = new Set();
  cards.forEach((card, i) => {
    const at = `cards[${i}]`;
    if (!isPlainObject(card)) return problems.push(`${at} must be an object`);
    if (typeof card.id !== "string" || !ID_PATTERN.test(card.id)) problems.push(`${at}.id must be a kebab-case string`);
    else if (ids.has(card.id)) problems.push(`duplicate card id "${card.id}"`);
    else ids.add(card.id);
    if (!Number.isInteger(card.sortOrder)) problems.push(`${at}.sortOrder must be an integer`);
    else if (orders.has(card.sortOrder)) problems.push(`duplicate sortOrder ${card.sortOrder} at ${at}`);
    else orders.add(card.sortOrder);
    if (!isNonEmptyString(card.name)) problems.push(`${at}.name must be a non-empty string`);
    if (typeof card.image !== "string" || !IMAGE_PATTERN.test(card.image)) problems.push(`${at}.image must be a safe relative image path`);
    if (!isStringList(card.keywords)) problems.push(`${at}.keywords must be a non-empty list of strings`);
    if (!isStringList(card.reversedKeywords)) problems.push(`${at}.reversedKeywords must be a non-empty list of strings`);
    if (!isNonEmptyString(card.significance)) problems.push(`${at}.significance must be a non-empty string`);
    if (!EFFECT_FAMILIES.includes(card.suggestedEffectFamily)) problems.push(`${at}.suggestedEffectFamily must be one of ${EFFECT_FAMILIES.join(", ")}`);
  });
  if (problems.length) throw new DeckError(problems);

  const copy = structuredClone(manifest);
  copy.cards.sort((a, b) => a.sortOrder - b.sortOrder);
  const byId = new Map(copy.cards.map((c) => [c.id, c]));
  deepFreeze(copy);
  return Object.freeze({ ...copy, getCard: (id) => byId.get(id) });
}
