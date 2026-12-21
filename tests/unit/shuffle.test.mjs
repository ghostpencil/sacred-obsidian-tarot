import test from "node:test";
import assert from "node:assert/strict";
import { randomInt, shuffle, randomOrientation } from "../../scripts/core/shuffle.mjs";
import { scripted, seeded } from "./helpers.mjs";

test("randomInt maps [0,1) onto 0..n-1", () => {
  assert.equal(randomInt(4, () => 0), 0);
  assert.equal(randomInt(4, () => 0.25), 1);
  assert.equal(randomInt(4, () => 0.999999), 3);
});

test("randomInt rejects a bad range or a misbehaving RNG", () => {
  assert.throws(() => randomInt(0, () => 0), RangeError);
  assert.throws(() => randomInt(2.5, () => 0), RangeError);
  for (const bad of [1, -0.1, NaN, "0.5", undefined, Infinity]) {
    assert.throws(() => randomInt(4, () => bad), RangeError, `rng value ${bad}`);
  }
  assert.throws(() => randomInt(4, null), TypeError);
});

test("shuffle is a deterministic Fisher-Yates over the injected RNG", () => {
  const input = ["a", "b", "c", "d"];
  // i=3: j=floor(0*4)=0 -> d b c a ; i=2: j=floor(.5*3)=1 -> d c b a ; i=1: j=floor(.99*2)=1 -> unchanged
  const rng = scripted([0, 0.5, 0.99]);
  assert.deepEqual(shuffle(input, rng), ["d", "c", "b", "a"]);
  assert.equal(rng.used(), 3);
  assert.deepEqual(input, ["a", "b", "c", "d"], "input untouched");
});

test("shuffle returns a permutation and handles tiny inputs", () => {
  const rng = seeded(7);
  const out = shuffle([1, 2, 3, 4, 5, 6, 7, 8], rng);
  assert.deepEqual([...out].sort((x, y) => x - y), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(shuffle([], rng), []);
  assert.deepEqual(shuffle(["x"], rng), ["x"]);
});

test("shuffle is unbiased: every permutation of 3 items appears about equally", () => {
  const rng = seeded(20261220);
  const counts = new Map();
  const N = 60000;
  for (let i = 0; i < N; i++) {
    const key = shuffle(["a", "b", "c"], rng).join("");
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  assert.equal(counts.size, 6);
  for (const [key, n] of counts) {
    assert.ok(Math.abs(n - N / 6) < N / 6 * 0.05, `${key} appeared ${n} times`);
  }
});

test("randomOrientation is an independent 50% draw", () => {
  assert.equal(randomOrientation(() => 0), "upright");
  assert.equal(randomOrientation(() => 0.4999), "upright");
  assert.equal(randomOrientation(() => 0.5), "reversed");
  assert.equal(randomOrientation(() => 0.99), "reversed");
});
