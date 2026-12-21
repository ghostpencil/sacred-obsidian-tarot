// Module entry point: wires the pure core to Foundry.
//
// Nothing here touches scenes, tokens, actors, the camera, native Cards or Foundry's own audio
// settings and playlists.

import { createAssetPaths } from "../core/asset-paths.mjs";
import { createCeremonyController } from "../core/ceremony-controller.mjs";
import { planCue } from "../core/cues.mjs";
import { validateDeck } from "../core/deck.mjs";
import { defineGmController } from "../ui/gm-controller.mjs";
import { definePlayerStage } from "../ui/player-stage.mjs";
import { createAudioDirector } from "./audio.mjs";
import { canControl } from "./authority.mjs";
import { CONSOLE_APP_ID, DECK_PATH, MODULE_ID, STAGE_APP_ID, TEMPLATES } from "./constants.mjs";
import { registerGmSettings } from "./gm-settings.mjs";
import { getPrefs, onPrefsChange, registerPrefsSetting } from "./prefs-store.mjs";
import { createPrivateKeep } from "./private-keep.mjs";
import { createPublicStateStore, registerPublicStateSetting } from "./public-state-store.mjs";

// Module-scope only: deliberately not placed on `game`, `window` or the module API, because the
// controller holds the GM's private order.
const runtime = {
  deck: null,
  paths: null,
  store: null,
  controller: null,
  audio: null,
  Stage: null,
  Console: null,
  openStage,
  openConsole,
  onStageOpened,
  onStageClosed
};

const instance = (id) => foundry.applications.instances.get(id);
const soundsOn = () => runtime.store?.current?.phase === "active" && runtime.store.current.presentation.soundsEnabled;

// A close in progress. Two GMs acting at once can deliver an End and then a newer active value
// back to back; reopening while the window is still closing would be undone by that close.
let stageClosing = null;

function closeStage() {
  const stage = instance(STAGE_APP_ID);
  if (!stage) return Promise.resolve();
  const closing = Promise.resolve(stage.close()).catch(() => {}).finally(() => {
    if (stageClosing === closing) stageClosing = null;
  });
  stageClosing = closing;
  return closing;
}

/** Open (or focus) the shared stage. Resolves once it has rendered. */
async function openStage(effect = null) {
  if (!runtime.Stage) return null;
  if (stageClosing) await stageClosing;
  const app = instance(STAGE_APP_ID) ?? new runtime.Stage();
  if (effect) app.queueEffect(effect);
  await app.render({ force: true });
  // Foundry raises a force-rendered window just after the render promise settles; wait for that
  // so callers can order windows reliably.
  await new Promise((resolve) => setTimeout(resolve, 0));
  return app;
}

function openConsole() {
  if (!runtime.Console || !canControl(game.user)) {
    ui.notifications.warn(game.i18n.localize("SOT.Error.GmOnly"));
    return null;
  }
  const app = instance(CONSOLE_APP_ID) ?? new runtime.Console();
  app.render({ force: true });
  return app;
}

/** The stage became visible on this client: ambience may run while a reading is active. */
function onStageOpened() {
  if (soundsOn()) runtime.audio?.startAmbient();
}

/** The stage was dismissed or closed on this client: stop this client's ceremony audio. */
function onStageClosed() {
  runtime.audio?.stopAmbient();
}

/** React to an accepted live change. Hydration at load never comes through here. */
async function onLiveChange({ snapshot, previous }) {
  const stage = instance(STAGE_APP_ID);
  const consoleApp = instance(CONSOLE_APP_ID);
  const plan = planCue(previous, snapshot, runtime.deck);
  const wasWatching = stage?.rendered === true;
  if (consoleApp?.rendered) consoleApp.render();

  if (snapshot.phase !== "active") {
    // Ended or abandoned: clear the table on every client and silence our own audio.
    await runtime.audio.stopAll();
    if (wasWatching) runtime.audio.playCue(plan.cue);
    await closeStage();
  } else if (previous?.phase !== "active" || previous.sessionId !== snapshot.sessionId) {
    // A new reading has begun: everyone gets the stage.
    await openStage(plan.effect);
    if (consoleApp?.rendered) consoleApp.bringToFront(); // keep the GM's controls above the stage
    if (plan.ambient === "start") runtime.audio.startAmbient(); // also covers a stage that was already open
    runtime.audio.playCue(plan.cue);
  } else if (wasWatching) {
    // Same reading advanced: update in place. A player who dismissed the stage is left alone.
    stage.queueEffect(plan.effect);
    stage.render();
    runtime.audio.playCue(plan.cue);
  }
}

Hooks.once("init", () => {
  registerPublicStateSetting();
  registerPrefsSetting();
  registerGmSettings();
  registerKeybindings();
  runtime.Stage = definePlayerStage(runtime);
  if (game.modules.get(MODULE_ID)) {
    game.modules.get(MODULE_ID).api = Object.freeze({ openStage: () => void openStage(), openConsole: () => void openConsole() });
  }
});

Hooks.once("ready", async () => {
  try {
    await foundry.applications.handlebars.loadTemplates(Object.values(TEMPLATES));
    const manifest = await foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(`${DECK_PATH}/deck.json`));
    runtime.deck = validateDeck(manifest);
  } catch (err) {
    console.error("Sacred Obsidian Tarot | deck could not be loaded; readings are unavailable", err);
    if (canControl(game.user)) runtime.Console = defineGmController(runtime);
    return;
  }

  // Optional map of smaller runtime images. Without it the approved PNGs are used directly.
  let runtimeImages = null;
  try {
    runtimeImages = await foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(`${DECK_PATH}/runtime.json`));
  } catch { /* not built: use the originals */ }
  runtime.paths = createAssetPaths(DECK_PATH, runtime.deck, runtimeImages);

  runtime.audio = createAudioDirector({ getPrefs });
  runtime.store = createPublicStateStore(runtime.deck);
  // One change at a time, in the order the server delivered them: an End followed at once by a
  // newer active value must close and then reopen, never the other way round.
  let changes = Promise.resolve();
  runtime.store.subscribe((change) => {
    changes = changes
      .then(() => onLiveChange(change))
      .catch((err) => console.error("Sacred Obsidian Tarot | could not update the stage", err));
  });

  onPrefsChange(() => {
    runtime.audio.applyPrefs();
    const stage = instance(STAGE_APP_ID);
    if (stage?.rendered) stage.render();
  });

  // When the browser first allows audio, start ambience if a reading is on screen. No cue is
  // replayed: anything that happened while audio was blocked stays silent.
  game.audio?.unlock?.then(() => {
    const stage = instance(STAGE_APP_ID);
    if (stage?.rendered) {
      if (soundsOn()) runtime.audio.startAmbient();
      // The unlocking gesture may be a key press on a stage control. Re-rendering here would
      // replace that control mid-keystroke and swallow the press, so only the prompt is removed.
      stage.element?.querySelector('[data-action="enableSound"]')?.remove();
    }
  });

  if (canControl(game.user)) {
    runtime.controller = createCeremonyController({
      store: runtime.store,
      deck: runtime.deck,
      userId: game.user.id,
      keep: createPrivateKeep(),
      newSessionId: () => foundry.utils.randomID(16)
    });
    runtime.Console = defineGmController(runtime);
    // This browser kept the reading on the table: take it back quietly after a reload.
    if (runtime.controller.canResume()) {
      const resumed = await runtime.controller.resume();
      if (resumed.ok) ui.notifications.info(game.i18n.localize("SOT.Console.Resumed"));
    }
  }

  // Late join or reload during a reading: show the current table quietly (no cue, no effect).
  if (runtime.store.current?.phase === "active") openStage();
});

/**
 * Keyboard shortcuts for both launchers. Foundry core ignores scene-control clicks while no scene
 * is on the canvas, and keybindings work regardless. Players and GMs can rebind or clear them in
 * Configure Controls.
 */
// Defaults avoid every core binding on Foundry 14 (core uses T, R, U, C, W, A, S, D, E, Q, F and
// Shift+C) and browser-reserved Ctrl+Shift combinations.
const KEY_STAGE = { key: "KeyO", modifiers: ["Shift"] };
const KEY_CONSOLE = { key: "KeyG", modifiers: ["Shift"] };

function registerKeybindings() {
  game.keybindings.register(MODULE_ID, "openStage", {
    name: "SOT.Keys.OpenStage",
    hint: "SOT.Keys.OpenStageHint",
    editable: [KEY_STAGE],
    onDown: () => { void openStage(); return true; }
  });
  game.keybindings.register(MODULE_ID, "openConsole", {
    name: "SOT.Keys.OpenConsole",
    hint: "SOT.Keys.OpenConsoleHint",
    editable: [KEY_CONSOLE],
    restricted: true, // Foundry checks game.user.isGM, which includes Assistant GMs
    onDown: () => { openConsole(); return true; }
  });
}

Hooks.on("getSceneControlButtons", (controls) => {
  const tools = controls?.tokens?.tools;
  if (!tools) return;
  const order = Object.keys(tools).length;
  tools.sacredObsidianConsole = {
    name: "sacredObsidianConsole",
    title: "SOT.Launcher.Console",
    icon: "fa-solid fa-eye",
    order,
    button: true,
    visible: canControl(game.user),
    onChange: () => openConsole()
  };
  tools.sacredObsidianStage = {
    name: "sacredObsidianStage",
    title: "SOT.Launcher.Stage",
    icon: "fa-solid fa-gem",
    order: order + 1,
    button: true,
    visible: true,
    onChange: () => openStage()
  };
});
