import test from "node:test";
import assert from "node:assert/strict";
import { LAYOUTS, DEFAULT_LAYOUT_ID, MAX_CLARIFIERS, getLayout, clarifierSlot } from "../../scripts/core/layouts.mjs";

test("four layouts with the approved labels in spread order", () => {
  const labels = Object.fromEntries(LAYOUTS.map((l) => [l.id, l.positions.map((p) => p.label)]));
  assert.deepEqual(labels, {
    "single-omen": ["Omen"],
    "threefold": ["Past", "Present", "Possible Future"],
    "four-cardinals": ["Preeminent Cardinal", "Signifier", "Opposition", "Final Signifier"],
    "five-card-cross": ["Situation", "Past", "Possible Future", "Influence", "Foundation"]
  });
});

test("slot IDs are s1..sN and unique within a layout", () => {
  for (const layout of LAYOUTS) {
    assert.deepEqual(layout.positions.map((p) => p.id), layout.positions.map((_, i) => `s${i + 1}`));
  }
});

test("Four Cardinals is the default; lookups are safe", () => {
  assert.equal(DEFAULT_LAYOUT_ID, "four-cardinals");
  assert.equal(getLayout("threefold").positions.length, 3);
  assert.equal(getLayout("nope"), undefined);
  assert.equal(getLayout("constructor"), undefined);
});

test("clarifier slots are c1..c3 with numbered labels", () => {
  assert.equal(MAX_CLARIFIERS, 3);
  assert.deepEqual(clarifierSlot(1), { id: "c1", label: "Clarifier 1" });
  assert.deepEqual(clarifierSlot(3), { id: "c3", label: "Clarifier 3" });
  assert.throws(() => clarifierSlot(4), RangeError);
  assert.throws(() => clarifierSlot(0), RangeError);
});

test("layout data is frozen", () => {
  assert.throws(() => { LAYOUTS[0].positions[0].label = "x"; }, TypeError);
  assert.throws(() => { LAYOUTS.push({}); }, TypeError);
});
