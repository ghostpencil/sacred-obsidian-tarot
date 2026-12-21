// Slice 0 spike — disposable API probe. NOT production architecture.
// Everything is recorded on globalThis.__spike so a scripted browser can assert on it.

const ID = "tarot-spike-mod";
const KEY = "activeReading";
const spike = (globalThis.__spike = {
  id: ID,
  key: KEY,
  events: [], // onChange invocations (live propagation only)
  socket: [], // raw module-socket messages received (to show they carry no authority)
  hooks: [],
  readyValue: undefined, // value hydrated at ready, before any live event
  privateState: null, // GM browser memory only; must never appear on another client
  StageApp: null
});

Hooks.once("init", () => {
  game.settings.register(ID, KEY, {
    name: "Spike public snapshot",
    scope: "world",
    config: false,
    type: Object,
    default: { schemaVersion: 1, revision: 0, phase: "idle", slots: [] },
    onChange: (value, options, userId) => {
      spike.events.push({ at: Date.now(), value: foundry.utils.deepClone(value), userId });
      foundry.applications.instances.get("tarot-spike-stage")?.render();
    }
  });

  const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
  class StageApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      id: "tarot-spike-stage",
      window: { title: "Tarot Spike Stage", resizable: true },
      position: { width: 480, height: 320 }
    };
    static PARTS = { main: { template: `modules/${ID}/stage.hbs` } };
    async _prepareContext() {
      return game.settings.get(ID, KEY);
    }
  }
  spike.StageApp = StageApp;
  spike.openStage = () => {
    const existing = foundry.applications.instances.get("tarot-spike-stage");
    if (existing) return existing.render({ force: true });
    return new StageApp().render({ force: true });
  };
});

Hooks.once("ready", () => {
  spike.readyValue = foundry.utils.deepClone(game.settings.get(ID, KEY));
  spike.eventsAtReady = spike.events.length;
  game.socket.on(`module.${ID}`, (payload, senderId) => spike.socket.push({ payload, senderId }));
  spike.ready = true;
});

Hooks.on("getSceneControlButtons", (controls) => {
  spike.hooks.push({
    hook: "getSceneControlButtons",
    isArray: Array.isArray(controls),
    keys: Object.keys(controls)
  });
  const tokens = controls.tokens;
  if (!tokens?.tools) return;
  tokens.tools.tarotSpikeGm = {
    name: "tarotSpikeGm",
    title: "Tarot Spike (GM)",
    icon: "fa-solid fa-eye",
    order: Object.keys(tokens.tools).length,
    button: true,
    visible: game.user.isGM,
    onChange: () => spike.openStage()
  };
  tokens.tools.tarotSpikeReopen = {
    name: "tarotSpikeReopen",
    title: "Tarot Spike (Reopen)",
    icon: "fa-solid fa-cards-blank",
    order: Object.keys(tokens.tools).length,
    button: true,
    visible: true,
    onChange: () => spike.openStage()
  };
});
