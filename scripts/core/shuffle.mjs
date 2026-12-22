// Randomness for the ceremony. Every function takes the RNG as an argument (a function returning
// a number in [0, 1), like Math.random) so tests can inject a deterministic one.

/** Uniform integer in 0..n-1. */
export function randomInt(n, rng) {
  if (!Number.isInteger(n) || n <= 0) throw new RangeError("randomInt needs a positive integer range");
  if (typeof rng !== "function") throw new TypeError("randomInt needs an RNG function");
  const r = rng();
  if (typeof r !== "number" || !(r >= 0 && r < 1)) throw new RangeError("RNG must return a number in [0, 1)");
  return Math.floor(r * n);
}

/** Unbiased Fisher–Yates shuffle. Returns a new array; the input is not modified. */
export function shuffle(items, rng) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1, rng);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Independent orientation draw: reversed with probability `chance`, from one RNG value. The top
 * `chance` of [0, 1) is reversed, so at 50% this is the same split as the original coin flip.
 */
export function randomOrientation(rng, chance) {
  if (typeof chance !== "number" || !(chance > 0 && chance < 1)) throw new RangeError("Reversal chance must be a number between 0 and 1");
  if (typeof rng !== "function") throw new TypeError("randomOrientation needs an RNG function");
  const r = rng();
  if (typeof r !== "number" || !(r >= 0 && r < 1)) throw new RangeError("RNG must return a number in [0, 1)");
  return r >= 1 - chance ? "reversed" : "upright";
}
