// This player's own presentation preferences, kept in a client-scope setting: stored in this
// browser only, never sent to the server or other clients.

import { DEFAULT_PREFS, normalizePrefs } from "../core/prefs.mjs";
import { MODULE_ID } from "./constants.mjs";

const KEY = "localPrefs";
const listeners = new Set();

export function registerPrefsSetting() {
  game.settings.register(MODULE_ID, KEY, {
    name: "Local presentation preferences",
    scope: "client",
    config: false,
    type: Object,
    default: { ...DEFAULT_PREFS },
    onChange: () => listeners.forEach((fn) => fn(getPrefs()))
  });
}

export const getPrefs = () => normalizePrefs(game.settings.get(MODULE_ID, KEY));
export const setPrefs = (patch) => game.settings.set(MODULE_ID, KEY, normalizePrefs({ ...getPrefs(), ...patch }));
export const onPrefsChange = (fn) => listeners.add(fn);
