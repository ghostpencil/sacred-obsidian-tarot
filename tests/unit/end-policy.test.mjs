import test from "node:test";
import assert from "node:assert/strict";
import { END_SAVE_CHOICES, DEFAULT_END_SAVE, endChoices } from "../../scripts/core/end-policy.mjs";

test("the GM preference has three values and defaults to asking", () => {
  assert.deepEqual([...END_SAVE_CHOICES], ["ask", "always", "never"]);
  assert.equal(DEFAULT_END_SAVE, "ask");
});

test("ask: with revealed cards the GM picks Save and End or End without Saving", () => {
  assert.deepEqual(endChoices("ask", true), { buttons: ["save", "end", "cancel"], default: "save" });
});

test("always: revealed cards are saved; the only way to end is Save and End", () => {
  assert.deepEqual(endChoices("always", true), { buttons: ["save", "cancel"], default: "save" });
});

test("never: nothing is offered to save", () => {
  assert.deepEqual(endChoices("never", true), { buttons: ["end", "cancel"], default: "end" });
});

test("with nothing revealed there is nothing to save, whatever the preference", () => {
  for (const pref of END_SAVE_CHOICES) assert.deepEqual(endChoices(pref, false), { buttons: ["end", "cancel"], default: "end" });
});

test("an unknown stored preference behaves as ask", () => {
  assert.deepEqual(endChoices("bogus", true), endChoices("ask", true));
  assert.deepEqual(endChoices(undefined, true), endChoices("ask", true));
});
