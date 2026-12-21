// What the GM is offered when ending (or abandoning) a reading, given their saved preference.
// Ending clears the table for everyone, so the revealed cards survive only in a journal entry.

export const END_SAVE_CHOICES = Object.freeze(["ask", "always", "never"]);
export const DEFAULT_END_SAVE = "ask";

/**
 * @param {string} preference "ask" | "always" | "never" (anything else behaves as "ask")
 * @param {boolean} hasRevealed whether any card is face up
 * @returns {{buttons: Array<"save"|"end"|"cancel">, default: "save"|"end"}}
 *   "save" means save to the journal, then end; "end" means end without saving.
 */
export function endChoices(preference, hasRevealed) {
  const pref = END_SAVE_CHOICES.includes(preference) ? preference : DEFAULT_END_SAVE;
  if (!hasRevealed || pref === "never") return { buttons: ["end", "cancel"], default: "end" };
  if (pref === "always") return { buttons: ["save", "cancel"], default: "save" };
  return { buttons: ["save", "end", "cancel"], default: "save" };
}
