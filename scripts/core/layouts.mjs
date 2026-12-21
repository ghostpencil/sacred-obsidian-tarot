// Spread definitions. Labels are the approved proposals from docs/EXPERIENCE_DESIGN.md; they
// suggest connections only and carry no gameplay meaning.

import { deepFreeze } from "./util.mjs";

const layout = (id, name, labels) => ({ id, name, positions: labels.map((label, i) => ({ id: `s${i + 1}`, label })) });

export const LAYOUTS = deepFreeze([
  layout("single-omen", "Single Omen", ["Omen"]),
  layout("threefold", "Threefold", ["Past", "Present", "Possible Future"]),
  layout("four-cardinals", "Four Cardinals", ["Preeminent Cardinal", "Signifier", "Opposition", "Final Signifier"]),
  layout("five-card-cross", "Five-Card Cross", ["Situation", "Past", "Possible Future", "Influence", "Foundation"])
]);

export const DEFAULT_LAYOUT_ID = "four-cardinals";
export const MAX_CLARIFIERS = 3;

const BY_ID = new Map(LAYOUTS.map((l) => [l.id, l]));
export const getLayout = (id) => BY_ID.get(id);

/** Public slot descriptor for the nth clarifier (1-based). */
export function clarifierSlot(n) {
  if (!Number.isInteger(n) || n < 1 || n > MAX_CLARIFIERS) throw new RangeError(`clarifier number must be 1..${MAX_CLARIFIERS}`);
  return { id: `c${n}`, label: `Clarifier ${n}` };
}
