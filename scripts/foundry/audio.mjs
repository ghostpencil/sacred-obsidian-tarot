// Local-only ceremony audio.
//
// Every sound is played on this client with AudioHelper.play(data, false): nothing is broadcast,
// so a cue can only come from this client reacting to a live revision. We keep references to
// our own sounds and stop only those; Foundry's playlists, ambient sounds and volume settings
// are never touched. Playback goes through Foundry's "interface" channel, so the player's own
// Foundry interface volume still applies on top of the module's local volume.

import { AMBIENT_CUE } from "../core/cues.mjs";
import { cueVolume } from "../core/prefs.mjs";
import { MODULE_ID } from "./constants.mjs";

const src = (cueId) => `modules/${MODULE_ID}/assets/audio/${cueId}.ogg`;
const AMBIENT_FADE_MS = 600;

export function createAudioDirector({ getPrefs }) {
  const cues = new Set();
  let ambient = null;
  let ambientWanted = false;

  const locked = () => game.audio?.locked !== false;

  async function playCue(cueId) {
    const volume = cueVolume(getPrefs(), cueId);
    // While the browser still blocks audio we skip the cue instead of queueing it, so nothing
    // stale plays later on the first click.
    if (!cueId || volume <= 0 || locked()) return;
    try {
      const sound = await foundry.audio.AudioHelper.play({ src: src(cueId), volume, loop: false, channel: "interface" }, false);
      if (!sound) return;
      cues.add(sound);
      sound.addEventListener?.("end", () => cues.delete(sound), { once: true });
      sound.addEventListener?.("stop", () => cues.delete(sound), { once: true });
    } catch (err) {
      console.warn("Sacred Obsidian Tarot | cue could not be played", cueId, err);
    }
  }

  async function startAmbient() {
    ambientWanted = true;
    const volume = cueVolume(getPrefs(), AMBIENT_CUE);
    if (ambient || volume <= 0 || locked()) return;
    try {
      const sound = await foundry.audio.AudioHelper.play({ src: src(AMBIENT_CUE), volume: 0, loop: true, channel: "interface" }, false);
      if (!sound) return;
      if (!ambientWanted || ambient) return void sound.stop();
      ambient = sound;
      sound.fade(volume, { duration: AMBIENT_FADE_MS, from: 0 });
    } catch (err) {
      console.warn("Sacred Obsidian Tarot | ambience could not be played", err);
    }
  }

  /** Fade out and stop the ambience without changing whether it is wanted. */
  async function haltAmbient() {
    const sound = ambient;
    ambient = null;
    if (!sound) return;
    try {
      await sound.fade(0, { duration: AMBIENT_FADE_MS });
      await sound.stop();
    } catch { /* already stopped */ }
  }

  function stopAmbient() {
    ambientWanted = false;
    return haltAmbient();
  }

  return {
    get locked() { return locked(); },
    get ambientWanted() { return ambientWanted; },
    playCue,
    startAmbient,
    stopAmbient,

    /** Stop every sound this module started. Nothing else in Foundry is affected. */
    async stopAll() {
      for (const sound of [...cues]) { try { sound.stop(); } catch { /* ignore */ } }
      cues.clear();
      await stopAmbient();
    },

    /** Apply a preference change to what is already playing. */
    applyPrefs() {
      const volume = cueVolume(getPrefs(), AMBIENT_CUE);
      if (ambient) {
        if (volume <= 0) haltAmbient(); // muted: silence it, but remember it is wanted
        else ambient.volume = volume;
      } else if (ambientWanted) startAmbient();
      if (getPrefs().muted) for (const sound of [...cues]) { try { sound.stop(); } catch { /* ignore */ } }
    },

    /** Called after the browser allows audio (first user gesture). */
    onUnlocked() {
      if (ambientWanted) startAmbient();
    }
  };
}
