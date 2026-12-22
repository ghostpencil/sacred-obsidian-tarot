// The GM's world preferences, shown in Configure Settings to users who may change world
// settings (GMs and Assistant GMs):
// - what happens to revealed cards when a reading ends (ending clears the table for everyone, so
//   a revealed card survives only in a saved journal entry);
// - how often a randomly drawn card comes up reversed when a reading allows reversals. Like every
//   world setting, its value reaches all clients; it reveals no card.

import { DEFAULT_END_SAVE, END_SAVE_CHOICES } from "../core/end-policy.mjs";
import { DEFAULT_REVERSAL_CHANCE, REVERSAL_CHANCES, isReversalChance } from "../core/ceremony-machine.mjs";
import { CONSOLE_APP_ID, MODULE_ID } from "./constants.mjs";

const KEY = "endSave";
const CHANCE_KEY = "reversalChance";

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
  game.settings.register(MODULE_ID, CHANCE_KEY, {
    name: "SOT.Settings.ReversalChance.Name",
    hint: "SOT.Settings.ReversalChance.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: Object.fromEntries(Object.keys(REVERSAL_CHANCES).map((c) => [c, `SOT.Settings.ReversalChance.${c}`])),
    default: DEFAULT_REVERSAL_CHANCE,
    // The console shows the chance beside "Allow reversed cards".
    onChange: () => foundry.applications.instances.get(CONSOLE_APP_ID)?.render()
  });
}

/** The world's reversal chance key ("25", "33" or "50"), or the default if the stored value is unusable. */
export function getReversalChance() {
  const value = game.settings.get(MODULE_ID, CHANCE_KEY);
  return isReversalChance(value) ? value : DEFAULT_REVERSAL_CHANCE;
}

export const getEndSavePreference = () => game.settings.get(MODULE_ID, KEY);
