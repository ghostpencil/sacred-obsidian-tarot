// Keeps the controlling GM's private reading in this browser's own storage, so a reload or a
// later session in the same browser can resume it.
//
// Not Foundry storage: tested on Foundry 14.371, every client receives world settings, user-scope
// settings and journal entries, including GM-only ones, so none of those can hold hidden cards.
// localStorage stays on this computer and is never sent anywhere.

import { MODULE_ID } from "./constants.mjs";

export function createPrivateKeep() {
  const key = `${MODULE_ID}.private.${game.world.id}.${game.user.id}`;
  return {
    save(states) { globalThis.localStorage?.setItem(key, JSON.stringify(states)); },
    load() {
      const text = globalThis.localStorage?.getItem(key);
      return text ? JSON.parse(text) : null;
    },
    clear() { globalThis.localStorage?.removeItem(key); }
  };
}
