// Per-player presentation preferences. These live in a client-scope setting (this browser only)
// and never affect another client or Foundry's own audio settings.

import { AMBIENT_CUE } from "./cues.mjs";

export const DEFAULT_PREFS = Object.freeze({ muted: false, volume: 0.3, reducedMotion: false });
const AMBIENT_RATIO = 0.4; // ambience sits well under the cues

export function normalizePrefs(raw) {
  const src = raw !== null && typeof raw === "object" ? raw : {};
  const volume = typeof src.volume === "number" && Number.isFinite(src.volume) ? Math.min(1, Math.max(0, src.volume)) : DEFAULT_PREFS.volume;
  return { muted: src.muted === true, volume, reducedMotion: src.reducedMotion === true };
}

/** Playback volume (0..1) for a cue under these preferences. */
export function cueVolume(prefs, cueId) {
  if (prefs.muted) return 0;
  return cueId === AMBIENT_CUE ? prefs.volume * AMBIENT_RATIO : prefs.volume;
}

/** Animation is allowed only if the GM enabled effects and neither the player nor the OS asked for less motion. */
export function motionAllowed(prefs, presentation, systemPrefersReducedMotion) {
  return presentation?.effectsEnabled === true && !prefs.reducedMotion && !systemPrefersReducedMotion;
}
