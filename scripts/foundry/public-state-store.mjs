// Binds the snapshot store to one world-scope Foundry setting.
//
// World settings are readable by every client and writable only by users the server allows
// (SETTINGS_MODIFY). The native onChange callback is the only live signal; this module uses no
// socket of its own.

import { idleSnapshot } from "../core/public-projection.mjs";
import { createSnapshotStore } from "../core/snapshot-store.mjs";
import { MODULE_ID, SETTING_KEY } from "./constants.mjs";

let liveStore = null;

/** Register the setting. Must run during the `init` hook. */
export function registerPublicStateSetting() {
  game.settings.register(MODULE_ID, SETTING_KEY, {
    name: "Active reading (public)",
    scope: "world",
    config: false,
    type: Object,
    default: idleSnapshot(0),
    // Server order is authoritative: see snapshot-store `receive`.
    onChange: (value) => liveStore?.receive(value, { fromStorage: true })
  });
}

/** Create the store once the deck is loaded and hydrate it quietly from the current value. */
export function createPublicStateStore(deck) {
  liveStore = createSnapshotStore({
    readRaw: () => game.settings.get(MODULE_ID, SETTING_KEY),
    writeRaw: (value) => game.settings.set(MODULE_ID, SETTING_KEY, value),
    deck
  });
  liveStore.hydrate();
  return liveStore;
}
