// Slice 0 live probe. Drives separate authenticated browser contexts (GM, Player A, Player B, GM2)
// against a DISPOSABLE Foundry world and records what the real server/client actually do.
//
//   PW_CORE=<path to playwright-core> CHROMIUM=<chrome.exe> node spike/slice0/probe.mjs
//
// Never point this at a campaign world: it creates users, a scene, a journal entry and a setting.

import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE ?? "playwright-core");
const BASE = process.env.FVTT_URL ?? "http://localhost:30123";
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "results.json");
const ID = "tarot-spike-mod";
const KEY = "activeReading";
const CANARY = "CANARY-PRIVATE-the-daemon-reversed-prepared";

const results = { startedAt: new Date().toISOString(), base: BASE, checks: {} };
const record = (name, data) => {
  results.checks[name] = data;
  console.log(`\n## ${name}\n${JSON.stringify(data, null, 1)}`);
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, headless: true });
const clients = {};

async function login(name, { expectSpike = true } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const frames = { sent: [], received: [] };
  const consoleErrors = [];
  page.on("websocket", (ws) => {
    ws.on("framesent", (f) => frames.sent.push(String(f.payload)));
    ws.on("framereceived", (f) => frames.received.push(String(f.payload)));
  });
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  await page.goto(`${BASE}/join`);
  await page.waitForSelector('select[name="userId"]');
  await page.selectOption('select[name="userId"]', { label: name });
  await page.click('button[name="join"]');
  await page.waitForURL(/\/game/, { timeout: 60000 });
  await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 90000 });
  if (expectSpike) await page.waitForFunction(() => globalThis.__spike?.ready === true, null, { timeout: 30000 });
  const c = { name, context, page, frames, consoleErrors };
  clients[name] = c;
  return c;
}
const logout = async (name) => {
  await clients[name]?.context.close();
  delete clients[name];
};
const ev = (c, fn, arg) => c.page.evaluate(fn, arg);
const getPublic = (c) => ev(c, ([i, k]) => game.settings.get(i, k), [ID, KEY]);
const settle = (ms = 700) => new Promise((r) => setTimeout(r, ms));

try {
  // ---------------------------------------------------------------- setup (idempotent)
  let gm = await login("Gamemaster", { expectSpike: false });
  const setup = await ev(gm, async (ID) => {
    const want = [
      ["PlayerA", CONST.USER_ROLES.PLAYER],
      ["PlayerB", CONST.USER_ROLES.PLAYER],
      ["GM2", CONST.USER_ROLES.GAMEMASTER]
    ];
    const created = [];
    for (const [name, role] of want) {
      if (!game.users.getName(name)) {
        await User.create({ name, role });
        created.push(name);
      }
    }
    const cfg = game.settings.get("core", "moduleConfiguration");
    const wasActive = !!game.modules.get(ID)?.active;
    if (!wasActive) await game.settings.set("core", "moduleConfiguration", { ...cfg, [ID]: true });
    return {
      core: { version: game.version, generation: game.release.generation, build: game.release.build },
      system: game.system.id,
      world: game.world.id,
      created,
      moduleWasActive: wasActive,
      users: game.users.map((u) => ({ name: u.name, role: u.role, isGM: u.isGM })),
      permissionSettingsModify: game.permissions.SETTINGS_MODIFY,
      rolesEnum: CONST.USER_ROLES
    };
  }, ID);
  record("00_environment", setup);
  await logout("Gamemaster");

  gm = await login("Gamemaster");
  let a = await login("PlayerA");
  let b = await login("PlayerB");

  // Reset to a known baseline, then clear logs on every client.
  await ev(gm, ([i, k]) => game.settings.set(i, k, { schemaVersion: 1, revision: 0, phase: "idle", slots: [] }), [ID, KEY]);
  await settle();
  for (const c of [gm, a, b]) await ev(c, () => { __spike.events.length = 0; __spike.socket.length = 0; });

  // ---------------------------------------------------------------- 01 GM write propagates
  const snap1 = {
    schemaVersion: 1, revision: 1, phase: "active", sessionId: "spike-001",
    slots: [
      { id: "s1", label: "Omen", revealed: true, cardId: "the-inquisitor", orientation: "upright" },
      { id: "s2", label: "Signifier", revealed: false }
    ],
    lastEvent: { id: "spike-001:1", kind: "reveal", slotId: "s1" }
  };
  await ev(gm, ([i, k, snap, canary]) => {
    // Private selection lives only in this browser's memory.
    __spike.privateState = { mode: "prepared", order: [{ slotId: "s2", cardId: canary }] };
    return game.settings.set(i, k, snap);
  }, [ID, KEY, snap1, CANARY]);
  await settle();
  const gmUserId = await ev(gm, () => game.user.id);
  const seen = {};
  for (const c of [gm, a, b]) {
    seen[c.name] = await ev(c, ([i, k]) => ({
      value: game.settings.get(i, k),
      liveEvents: __spike.events.map((e) => ({ revision: e.value.revision, userId: e.userId }))
    }), [ID, KEY]);
  }
  record("01_gm_write_propagates", {
    gmUserId,
    allEqual: [gm, a, b].every((c) => JSON.stringify(seen[c.name].value) === JSON.stringify(snap1)),
    liveEventsPerClient: Object.fromEntries(Object.entries(seen).map(([n, s]) => [n, s.liveEvents])),
    valueTypeOnPlayer: await ev(a, ([i, k]) => typeof game.settings.get(i, k), [ID, KEY])
  });

  // ---------------------------------------------------------------- 02 ordinary player write denied
  const forged = { schemaVersion: 1, revision: 999, phase: "active", sessionId: "FORGED", slots: [] };
  const denied = await ev(a, async ([i, k, forged]) => {
    const out = { role: game.user.role, isGM: game.user.isGM, canSettingsModify: game.user.can("SETTINGS_MODIFY") };
    const attempt = async (label, fn) => {
      try { out[label] = { resolved: true, result: JSON.stringify(await fn())?.slice(0, 300) }; }
      catch (e) { out[label] = { resolved: false, error: String(e?.message ?? e).slice(0, 300) }; }
    };
    const doc = game.settings.storage.get("world").getSetting(`${i}.${k}`);
    out.docExists = !!doc;
    const SI = foundry.helpers.SocketInterface;
    // (a) the public API
    await attempt("api_settings_set", () => game.settings.set(i, k, forged));
    // (b) document update, skipping nothing
    await attempt("doc_update", () => doc.update({ value: JSON.stringify(forged) }));
    // (c) raw server request that bypasses every client-side permission check
    await attempt("raw_socket_update", () => SI.dispatch("modifyDocument", {
      type: "Setting", action: "update",
      operation: { updates: [{ _id: doc.id, value: JSON.stringify(forged) }], diff: true, render: true, pack: null }
    }));
    // (d) raw create of a second document for the same key
    await attempt("raw_socket_create", () => SI.dispatch("modifyDocument", {
      type: "Setting", action: "create",
      operation: { data: [{ key: `${i}.${k}`, value: JSON.stringify(forged) }], render: true, pack: null }
    }));
    // (e) raw delete
    await attempt("raw_socket_delete", () => SI.dispatch("modifyDocument", {
      type: "Setting", action: "delete", operation: { ids: [doc.id], pack: null }
    }));
    // (f) forged module-socket "command" claiming GM authority
    game.socket.emit(`module.${i}`, { command: "reveal", claimedRole: "GAMEMASTER", claimedUser: "gm", snapshot: forged });
    out.localValueAfter = game.settings.get(i, k);
    return out;
  }, [ID, KEY, forged]);
  await settle(1000);
  const after = {};
  for (const c of [gm, a, b]) {
    after[c.name] = await ev(c, ([i, k]) => ({
      revision: game.settings.get(i, k).revision,
      sessionId: game.settings.get(i, k).sessionId,
      liveEventCount: __spike.events.length,
      moduleSocketReceived: __spike.socket
    }), [ID, KEY]);
  }
  record("02_player_write_denied", { attempts: denied, stateAfter: after });

  // ---------------------------------------------------------------- 03 late join hydrates quietly
  await logout("PlayerB");
  const snap2 = { ...snap1, revision: 2, slots: [snap1.slots[0], { id: "s2", label: "Signifier", revealed: true, cardId: "the-fool", orientation: "reversed" }], lastEvent: { id: "spike-001:2", kind: "reveal", slotId: "s2" } };
  await ev(gm, ([i, k, s]) => game.settings.set(i, k, s), [ID, KEY, snap2]);
  await settle();
  b = await login("PlayerB");
  record("03_late_join", await ev(b, () => ({
    readyRevision: __spike.readyValue.revision,
    liveEventsSinceLoad: __spike.events.length,
    eventsBeforeReady: __spike.eventsAtReady
  })));

  // ---------------------------------------------------------------- 04 player reload
  await a.page.reload();
  await a.page.waitForFunction(() => globalThis.__spike?.ready === true, null, { timeout: 90000 });
  record("04_player_reload", await ev(a, () => ({
    readyRevision: __spike.readyValue.revision,
    liveEventsSinceLoad: __spike.events.length
  })));

  // ---------------------------------------------------------------- 05 GM reload loses private memory only
  const beforeReload = await ev(gm, () => JSON.stringify(__spike.privateState));
  await gm.page.reload();
  await gm.page.waitForFunction(() => globalThis.__spike?.ready === true, null, { timeout: 90000 });
  record("05_gm_reload", {
    privateBeforeReloadPresent: beforeReload.includes(CANARY),
    privateAfterReload: await ev(gm, () => __spike.privateState),
    publicRevisionAfterReload: (await getPublic(gm)).revision,
    playersStillAt: [(await getPublic(a)).revision, (await getPublic(b)).revision]
  });

  // ---------------------------------------------------------------- 06 privacy canary sweep
  const sweep = {};
  for (const c of [a, b]) {
    const dom = await c.page.content();
    const mem = await ev(c, () => JSON.stringify({
      settings: [...game.settings.storage.get("world")].map((s) => s._source),
      local: Object.fromEntries(Object.entries(localStorage)),
      spike: { events: __spike.events, socket: __spike.socket, priv: __spike.privateState }
    }));
    sweep[c.name] = {
      inWebSocketReceived: c.frames.received.some((f) => f.includes(CANARY)),
      framesInspected: c.frames.received.length,
      inDom: dom.includes(CANARY),
      inClientMemoryDump: mem.includes(CANARY)
    };
  }
  sweep.gmSentFramesContainCanary = gm.frames.sent.some((f) => f.includes(CANARY));
  sweep.gmSentFramesInspected = gm.frames.sent.length;
  record("06_privacy_canary", sweep);

  // ---------------------------------------------------------------- 07 second GM can also write (documented limit)
  const gm2 = await login("GM2");
  const snap3 = { ...snap2, revision: 3, phase: "ended", lastEvent: { id: "spike-001:3", kind: "end" } };
  const gm2Write = await ev(gm2, async ([i, k, s]) => {
    try { await game.settings.set(i, k, s); return { resolved: true }; }
    catch (e) { return { resolved: false, error: String(e.message) }; }
  }, [ID, KEY, snap3]);
  await settle();
  record("07_second_gm", {
    gm2Write,
    revisions: { gm: (await getPublic(gm)).revision, a: (await getPublic(a)).revision, b: (await getPublic(b)).revision },
    lastWriterSeenByPlayerA: await ev(a, () => game.users.get(__spike.events.at(-1)?.userId)?.name)
  });

  // ---------------------------------------------------------------- 08 journal archive ownership
  const journal = await ev(gm, async (ID) => {
    const existing = game.journal.find((j) => j.getFlag(ID, "sessionId") === "spike-001");
    if (existing) await existing.delete();
    const plain = await JournalEntry.create({ name: "Spike default ownership" });
    const defaultOwnership = plain.ownership;
    await plain.delete();
    const entry = await JournalEntry.create({
      name: "Spike Reading <b>escaped?</b>",
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
      flags: { [ID]: { sessionId: "spike-001" } },
      pages: [{ name: "Reading", type: "text", text: { content: "<p>Omen — The Inquisitor (upright)</p>", format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML } }]
    });
    // repeat save = update same record
    await entry.pages.contents[0].update({ "text.content": "<p>Omen — The Inquisitor (upright)</p><p>Signifier — The Fool (reversed)</p>" });
    return { id: entry.id, defaultOwnershipWhenUnspecified: defaultOwnership, ownership: entry.ownership, pageOwnership: entry.pages.contents[0].ownership, count: game.journal.filter((j) => j.getFlag(ID, "sessionId") === "spike-001").length };
  }, ID);
  await settle();
  const journalPlayer = await ev(a, async (id) => {
    const j = game.journal.get(id);
    if (!j) return { visible: false };
    const page = j.pages.contents[0];
    const out = {
      visible: true,
      canObserve: j.testUserPermission(game.user, "OBSERVER"),
      isOwner: j.isOwner,
      pageCanObserve: page.testUserPermission(game.user, "OBSERVER"),
      pageText: page.text.content
    };
    try {
      await foundry.helpers.SocketInterface.dispatch("modifyDocument", {
        type: "JournalEntry", action: "update",
        operation: { updates: [{ _id: id, name: "PLAYER EDIT" }], diff: true, render: true, pack: null }
      });
      out.rawUpdate = "RESOLVED";
    } catch (e) { out.rawUpdate = `denied: ${String(e.message).slice(0, 200)}`; }
    try {
      await foundry.helpers.SocketInterface.dispatch("modifyDocument", {
        type: "JournalEntry", action: "delete", operation: { ids: [id], pack: null }
      });
      out.rawDelete = "RESOLVED";
    } catch (e) { out.rawDelete = `denied: ${String(e.message).slice(0, 200)}`; }
    return out;
  }, journal.id);
  await settle();
  record("08_journal", { gm: journal, playerA: journalPlayer, nameAfterOnGm: await ev(gm, (id) => game.journal.get(id)?.name, journal.id) });

  // ---------------------------------------------------------------- 09 scene controls (with and without a scene)
  const controlsProbe = () => ({
    hookArgs: __spike.hooks.at(-1) ?? null,
    hasCanvasScene: !!canvas?.scene,
    controlsRendered: !!ui.controls?.rendered,
    tools: Object.fromEntries(["tarotSpikeGm", "tarotSpikeReopen"].map((t) => [t, {
      registered: !!ui.controls?.controls?.tokens?.tools?.[t],
      visibleFlag: ui.controls?.controls?.tokens?.tools?.[t]?.visible,
      inDom: !!document.querySelector(`[data-tool="${t}"]`)
    }]))
  });
  const noScene = { gm: await ev(gm, controlsProbe), playerA: await ev(a, controlsProbe) };
  await ev(gm, async () => {
    let s = game.scenes.getName("Spike Blank");
    if (!s) s = await Scene.create({ name: "Spike Blank", width: 1000, height: 1000 });
    if (!s.active) await s.activate();
  });
  await settle(6000);
  const withScene = { gm: await ev(gm, controlsProbe), playerA: await ev(a, controlsProbe) };
  record("09_scene_controls", { noScene, withScene });

  // ---------------------------------------------------------------- 10 ApplicationV2 singleton + rerender on change
  const app1 = await ev(a, async () => {
    await __spike.openStage();
    await __spike.openStage();
    await new Promise((r) => setTimeout(r, 300));
    const el = document.getElementById("tarot-spike-stage");
    return {
      instances: [...foundry.applications.instances.values()].filter((x) => x.id === "tarot-spike-stage").length,
      domNodes: document.querySelectorAll("#tarot-spike-stage").length,
      revisionText: el?.querySelector('[data-spike="revision"]')?.textContent,
      modal: el?.tagName, hasCloseControl: !!el?.querySelector('[data-action="close"]')
    };
  });
  await ev(gm, ([i, k, s]) => game.settings.set(i, k, s), [ID, KEY, { ...snap3, revision: 4 }]);
  await settle(1000);
  const app2 = await ev(a, async () => {
    const el = document.getElementById("tarot-spike-stage");
    const rev = el?.querySelector('[data-spike="revision"]')?.textContent;
    await foundry.applications.instances.get("tarot-spike-stage")?.close();
    return { revisionTextAfterGmWrite: rev, closedLocally: !document.getElementById("tarot-spike-stage") };
  });
  record("10_application_v2", { open: app1, afterWrite: app2, playerBUnaffectedHasWindow: await ev(b, () => !!document.getElementById("tarot-spike-stage")) });

  // ---------------------------------------------------------------- 11 local audio
  const sentBefore = a.frames.sent.length;
  const audio = await ev(a, async (ID) => {
    const AH = foundry.audio.AudioHelper;
    const out = {
      lockedBeforeGesture: game.audio.locked,
      contexts: ["music", "environment", "interface"].filter((c) => !!game.audio[c]),
      coreVolumeSettings: ["globalPlaylistVolume", "globalAmbientVolume", "globalInterfaceVolume"].map((k) => [k, game.settings.get("core", k)])
    };
    const p = AH.play({ src: `modules/${ID}/reveal.ogg`, volume: 0.3, loop: false, channel: "interface" }, false);
    out.playReturns = p?.constructor?.name;
    const raced = await Promise.race([Promise.resolve(p).then((s) => ({ settled: true, type: s?.constructor?.name, playing: s?.playing })), new Promise((r) => setTimeout(() => r({ settled: false }), 1500))]);
    out.beforeGesture = raced;
    out.pendingQueue = game.audio.pending.length;
    return out;
  }, ID);
  await a.page.mouse.click(640, 360); // a real user gesture
  await settle(1200);
  audio.afterGesture = await ev(a, async (ID) => {
    const s = await foundry.audio.AudioHelper.play({ src: `modules/${ID}/reveal.ogg`, volume: 0.3, loop: false, channel: "interface" }, false);
    const info = { locked: game.audio.locked, type: s?.constructor?.name, playing: s?.playing, duration: s?.duration, hasStop: typeof s?.stop, hasFade: typeof s?.fade };
    await s?.stop?.();
    return info;
  }, ID);
  audio.playAudioSocketFramesSent = a.frames.sent.slice(sentBefore).filter((f) => f.includes("playAudio")).length;
  audio.coreVolumesUnchanged = JSON.stringify(await ev(a, () => ["globalPlaylistVolume", "globalAmbientVolume", "globalInterfaceVolume"].map((k) => [k, game.settings.get("core", k)]))) === JSON.stringify(audio.coreVolumeSettings);
  record("11_local_audio", audio);

  // ---------------------------------------------------------------- 12 client console errors
  record("12_console_errors", Object.fromEntries(Object.values(clients).map((c) => [c.name, c.consoleErrors.slice(0, 8)])));
} catch (err) {
  record("FATAL", { message: String(err?.stack ?? err) });
  process.exitCode = 1;
} finally {
  results.finishedAt = new Date().toISOString();
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  await browser.close();
}
