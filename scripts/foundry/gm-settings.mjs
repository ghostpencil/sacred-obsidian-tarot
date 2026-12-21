// The GM's world preference for what happens to revealed cards when a reading ends. Ending
// clears the table for everyone, so a revealed card survives only in a saved journal entry.
// Shown in Configure Settings to users who may change world settings (GMs and Assistant GMs).

import { DEFAULT_END_SAVE, END_SAVE_CHOICES } from "../core/end-policy.mjs";
import { MODULE_ID } from "./constants.mjs";

const KEY = "endSave";

export function registerGmSettings() {
  game.settings.register(MODULE_ID, KEY, {
    name: "SOT.Settings.EndSave.Name",
    hint: "SOT.Settings.EndSave.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: Object.fromEntries(END_SAVE_CHOICES.map((c) => [c, `SOT.Settings.EndSave.${c}`])),
    default: DEFAULT_END_SAVE
  });
}

export const getEndSavePreference = () => game.settings.get(MODULE_ID, KEY);
