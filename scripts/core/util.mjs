// Small shared helpers for the pure core. No Foundry or DOM access anywhere under scripts/core.

export const ORIENTATIONS = Object.freeze(["upright", "reversed"]);

export function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

export const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
export const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;
export const isRevision = (v) => Number.isSafeInteger(v) && v >= 0;

/** Structural equality of two JSON-like values, ignoring object key order. */
export function sameContent(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameContent(v, b[i]));
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && sameContent(a[k], b[k]));
  }
  return false;
}

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
/** True for a UTC ISO-8601 instant such as 2026-12-20T18:00:00Z. */
export const isIsoInstant = (v) => typeof v === "string" && ISO_INSTANT.test(v) && !Number.isNaN(Date.parse(v));
