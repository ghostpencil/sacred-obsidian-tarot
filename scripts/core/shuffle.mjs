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

/** Independent 50% orientation draw. */
export function randomOrientation(rng) {
  return randomInt(2, rng) === 0 ? "upright" : "reversed";
}
