// Slice 4 live check: the paths left untested by Slices 2–3.
//
//   PW_CORE=<path to playwright-core> CHROMIUM=<chrome.exe> [BROWSER=firefox] node tests/integration/slice4.probe.mjs
//
// DISPOSABLE WORLD ONLY: it races two GMs, deactivates and restores scenes, disables and
// re-enables this module, and creates (then removes) its own journal entries.

import path from "node:path";
import {
  CONSOLE, ENGINE, EVIDENCE, ID, STAGE, begin, clearTable, clickConsole, createRun, deck, dialogClick, ev,
  gmConsole, openConsole, settle, snapshot, stage
} from "./harness.mjs";

const run = createRun("slice4");
const { check, login, logout, clients } = run;
const RACES = Number(process.env.RACES ?? 6);
const deckIds = () => deck.cards.map((c) => c.id);

const ourJournals = (c) => ev(c, (id) => game.journal.filter((j) => j.getFlag(id, "sessionId")).map((j) => ({ id: j.id, name: j.name, canObserve: j.testUserPermission(game.user, "OBSERVER") })), ID);
const worldCounts = (c) => ev(c, () => ({ scenes: game.scenes.size, actors: game.actors.size, items: game.items.size, cards: game.cards.size, playlists: game.playlists.size, messages: game.messages.size, macros: game.macros.size, journal: game.journal.size, users: game.users.size }));
const launcherTools = (c) => ev(c, () => [...document.querySelectorAll("#scene-controls [data-tool]")].map((b) => b.dataset.tool).filter((t) => t.startsWith("sacredObsidian")));

/** Does what this client shows agree with the value the server holds? */
async function agreement(c) {
  const server = await snapshot(c);
  const st = await stage(c);
  const shown = st.open ? st.slots.map((s) => s.revealed).join() : "closed";
  const expected = server.phase === "active" ? server.slots.map((s) => s.revealed).join() : "closed";
  return { client: c.name, serverPhase: server.phase, serverRevision: server.revision, expected, shown, ok: shown === expected };
}

async function setModuleActive(gm, active) {
  await ev(gm, async ([id, on]) => {
    const cfg = foundry.utils.deepClone(game.settings.get("core", "moduleConfiguration"));
    cfg[id] = on;
    await game.settings.set("core", "moduleConfiguration", cfg);
  }, [ID, active]);
  await settle(1000);
}

try {
  let gm = await login("Gamemaster");
  // A previous failed run may have left the module disabled.
  if (!(await ev(gm, (id) => game.modules.get(id)?.active, ID))) {
    await setModuleActive(gm, true);
    await logout("Gamemaster");
    gm = await login("Gamemaster");
  }
  await ev(gm, (id) => game.settings.set(id, "endSave", "ask"), ID); // a failed run may have left another value
  await clearTable(gm);
  await ev(gm, async (id) => { for (const j of game.journal.filter((j) => j.getFlag(id, "sessionId"))) await j.delete(); }, ID);

  // ================================================================ two GMs at the same instant
  let gm2 = await login("GM2");
  let a = await login("PlayerA");
  const races = [];
  for (let i = 0; i < RACES; i++) {
    await begin(gm, { layoutId: "threefold", question: `Race ${i + 1}`, mode: "random" });
    await openConsole(gm2);
    await clickConsole(gm2, "abandon");
    await gm2.page.waitForSelector('dialog.application button[data-action="end"]');
    await openConsole(gm);
    // Fire both writes together: GM1 reveals while GM2 confirms Abandon.
    // Clicks are dispatched in-page with no actionability wait: if GM2's write lands first, GM1's
    // console legitimately redraws without a Reveal button, which is a valid race outcome.
    await Promise.all([
      ev(gm, (sel) => document.querySelector(`${sel} button[data-action="reveal"][data-slot-id="s1"]`)?.click(), CONSOLE),
      ev(gm2, () => document.querySelector('dialog.application button[data-action="end"]')?.click())
    ]);
    await settle(2500);
    const views = [await agreement(gm), await agreement(gm2), await agreement(a)];
    const gmStatus = (await gmConsole(gm)).status;
    races.push({ race: i + 1, views, gmStatus });
    console.log(`race ${i + 1}: gm=${gmStatus} ${views.map((v) => `${v.client}[server ${v.serverPhase} r${v.serverRevision}; shows ${v.shown}]`).join(" ")}`);
    await clearTable(gm);
    await clearTable(gm2);
    if ((await snapshot(gm)).phase === "active" || (await gmConsole(gm)).status !== "idle") {
      // Stuck: the console disagrees with the server. Recover by reloading both GMs.
      run.results.stuckAfterRace = { race: i + 1, server: (await snapshot(gm)).phase, console: (await gmConsole(gm)).status };
      console.log(`  stuck after race ${i + 1}: ${JSON.stringify(run.results.stuckAfterRace)}`);
      await logout("Gamemaster"); await logout("GM2");
      gm = await login("Gamemaster"); gm2 = await login("GM2");
      await clearTable(gm);
    }
  }
  run.results.races = races;
  const split = races.filter((r) => r.views.some((v) => !v.ok));
  check("R01", `two GMs writing at the same instant (${RACES} races): every client ends up showing what the server holds`, split.length === 0, { split: split.map((r) => ({ race: r.race, views: r.views })) });
  const winners = races.map((r) => r.views[0].serverPhase);
  run.results.raceWinners = winners;
  check("R02", "after each race the table can be cleared and a new reading begun (nobody is stuck)", (await snapshot(gm)).phase !== "active");
  await logout("GM2");

  // ================================================================ launcher without an active scene
  const sceneState = await ev(gm, () => ({ count: game.scenes.size, active: game.scenes.active?.id ?? null }));
  if (sceneState.active) await ev(gm, (id) => game.scenes.get(id).update({ active: false }), sceneState.active);
  await logout("PlayerA");
  a = await login("PlayerA");
  const noScene = { scenes: sceneState.count, activeNow: await ev(a, () => game.scenes.active?.id ?? null), viewed: await ev(a, () => canvas?.scene?.id ?? null), tools: await launcherTools(a), gmTools: await launcherTools(gm) };
  check("N01", "no active scene: the player still has the Open Stage launcher, the GM both launchers", noScene.activeNow === null && noScene.tools.includes("sacredObsidianStage") && !noScene.tools.includes("sacredObsidianConsole") && noScene.gmTools.includes("sacredObsidianConsole"), noScene);
  await a.page.screenshot({ path: path.join(EVIDENCE, "s4-no-scene-controls.png") });
  const clickError = await a.page.click('#scene-controls [data-tool="sacredObsidianStage"]', { timeout: 5000 }).then(() => null, (e) => String(e.message).split("\n").slice(0, 6).join(" | "));
  await settle(800);
  // Foundry core ignores every scene-control tool click while no canvas is ready
  // (client/applications/ui/scene-controls.mjs: `if ( !canvas.ready ) return;`). Recorded, not failed.
  run.results.knownLimitations = [{ id: "N02-core", note: "No active scene: core ignores scene-control clicks, so the toolbar launchers do nothing", stageOpenedByClick: (await stage(a)).open, clickError }];
  await ev(a, (id) => game.modules.get(id).api.openStage(), ID);
  await settle(800);
  const viaMacro = await stage(a);
  check("N02", "no active scene: the documented macro (module API openStage) opens the stage", viaMacro.open && !!viaMacro.empty, viaMacro);
  await ev(gm, (id) => game.modules.get(id).api.openConsole(), ID);
  await settle(600);
  check("N02b", "no active scene: the documented GM macro (module API openConsole) opens the console", (await gmConsole(gm)).open);

  // Keyboard shortcuts: the launcher that does not depend on the canvas.
  const closeApp = (c, id) => ev(c, (appId) => foundry.applications.instances.get(appId)?.close(), id);
  await closeApp(a, "sacred-obsidian-tarot-stage");
  await closeApp(gm, "sacred-obsidian-tarot-console");
  await settle(600);
  await ev(a, () => document.activeElement?.blur());
  await a.page.keyboard.press("Shift+KeyO");
  await settle(800);
  check("K01", "no active scene: Shift+O opens the stage for a player", (await stage(a)).open);
  await a.page.keyboard.press("Shift+KeyG");
  await settle(800);
  check("K02", "a player's Shift+G does not open the GM console", !(await ev(a, (sel) => !!document.querySelector(sel), CONSOLE)));
  await ev(gm, () => document.activeElement?.blur());
  await gm.page.keyboard.press("Shift+KeyG");
  await settle(800);
  check("K03", "no active scene: Shift+G opens the GM console", (await gmConsole(gm)).open);
  const bindings = await ev(a, (id) => ["openStage", "openConsole"].map((k) => game.keybindings.get(id, k).map((b) => [...(b.modifiers ?? []), b.key].join("+"))), ID);
  run.results.keybindings = bindings;
  await begin(gm, { layoutId: "single-omen", question: "No scene", mode: "random" });
  check("N03", "no active scene: a reading still reaches the player", (await stage(a)).open && (await stage(a)).slots.length === 1);
  await a.page.screenshot({ path: path.join(EVIDENCE, "s4-no-scene.png") });
  await clearTable(gm);
  if (sceneState.active) await ev(gm, (id) => game.scenes.get(id).update({ active: true }), sceneState.active);
  run.results.sceneState = sceneState;

  // ================================================================ slow connection: first face image
  if (ENGINE === "chromium") {
    await logout("PlayerA");
    a = await login("PlayerA");
    await begin(gm, { layoutId: "single-omen", question: "Slow line", mode: "random" });
    const cdp = await a.context.newCDPSession(a.page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    // Roughly a modest home connection seen from a remote server: 150 ms latency, 4 Mbit/s down.
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 4e6 / 8, uploadThroughput: 1e6 / 8 });
    await openConsole(gm);
    const t0 = Date.now();
    await clickConsole(gm, "revealNext");
    await a.page.waitForFunction((sel) => document.querySelector(`${sel} .sot-slot[data-revealed="true"]`), STAGE, { timeout: 15000 });
    const tText = Date.now() - t0;
    await a.page.waitForFunction((sel) => { const img = document.querySelector(`${sel} .sot-slot[data-revealed="true"] img`); return img?.complete && img.naturalWidth > 0; }, STAGE, { timeout: 30000 });
    const tImage = Date.now() - t0;
    const face = a.responses.filter((r) => r.url.includes(ID) && /\/runtime\/(?!card-back)/.test(r.url)).at(-1);
    run.results.slowLine = { revealToNameMs: tText, revealToImageMs: tImage, faceBytes: face?.bytes, face: face?.url.split("/").pop() };
    check("T01", "150 ms / 4 Mbit/s player: the card name appears within 1 s of the GM's click and the face image within 4 s", tText < 1000 && tImage < 4000, run.results.slowLine);
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await clearTable(gm);
  }

  // ================================================================ End clears the table; GM save preference
  const setEndPref = (v) => ev(gm, ([id, value]) => game.settings.set(id, "endSave", value), [ID, v]);
  const dialogActions = (c) => ev(c, () => [...document.querySelectorAll("dialog.application footer button[data-action], dialog.application .form-footer button[data-action]")].map((b) => `${b.dataset.action}:${b.textContent.trim()}`));
  const cleared = (snap) => snap.phase === "ended" && snap.publicQuestion === "" && snap.slots.every((s) => s.revealed === false && !("cardId" in s));
  const finishWith = async (pref, question, action, button) => {
    await setEndPref(pref);
    await begin(gm, { layoutId: "threefold", question, mode: "random" });
    await openConsole(gm);
    await clickConsole(gm, "revealNext");
    await settle(1200);
    const journalsBefore = (await ourJournals(a)).length;
    await clickConsole(gm, action);
    await gm.page.waitForSelector("dialog.application");
    const offered = await dialogActions(gm);
    await dialogClick(gm, button);
    await settle(2000);
    const journals = await ourJournals(a);
    return { offered, newJournals: journals.length - journalsBefore, journalNames: journals.map((j) => j.name), snap: await snapshot(a), stageOpen: (await stage(a)).open };
  };

  const always = await finishWith("always", "Always saved", "end", "save");
  check("E01", "preference Always: End offers only Save and End; the journal gets the reading; the table is cleared for everyone", always.offered.map((x) => x.split(":")[0]).join() === "save,cancel" && always.newJournals === 1 && always.journalNames.includes("Always saved") && cleared(always.snap) && !always.stageOpen, always);
  const never = await finishWith("never", "Never saved", "end", "end");
  check("E02", "preference Never: End offers no save; no journal is written; the table is cleared", never.offered.map((x) => x.split(":")[0]).join() === "end,cancel" && never.newJournals === 0 && cleared(never.snap), never);
  const ask = await finishWith("ask", "Asked and saved", "end", "save");
  check("E03", "preference Ask: End offers Save and End, End without Saving, Cancel; saving writes the journal; the table is cleared", ask.offered.map((x) => x.split(":")[0]).join() === "save,end,cancel" && ask.newJournals === 1 && cleared(ask.snap), ask);
  // Abandon follows the same preference (here: a GM who reloaded and lost the private order).
  await setEndPref("ask");
  await begin(gm, { layoutId: "threefold", question: "Abandoned but saved", mode: "random" });
  await openConsole(gm);
  await clickConsole(gm, "revealNext");
  await settle(1200);
  await logout("Gamemaster");
  gm = await login("Gamemaster");
  await openConsole(gm);
  const jBefore = (await ourJournals(a)).length;
  await clickConsole(gm, "abandon");
  await gm.page.waitForSelector("dialog.application");
  const abandonOffered = await dialogActions(gm);
  await dialogClick(gm, "save");
  await settle(2000);
  const abandoned = { offered: abandonOffered, newJournals: (await ourJournals(a)).length - jBefore, snap: await snapshot(a) };
  check("E04", "Abandon honours the preference too: Save and Abandon keeps the revealed card in the journal, then clears the table", abandoned.offered.map((x) => x.split(":")[0]).join() === "save,end,cancel" && /Save and Abandon/.test(abandoned.offered[0]) && abandoned.newJournals === 1 && cleared(abandoned.snap) && abandoned.snap.lastEvent.kind === "abandon", abandoned);
  await logout("PlayerA");
  a = await login("PlayerA");
  const fresh = a.frames.join("\n");
  check("E05", "a player joining after End receives no card from the ended reading", !deckIds().some((id) => fresh.includes(`"cardId":"${id}"`)), {});
  await ev(gm, async (id) => { for (const j of game.journal.filter((j) => j.getFlag(id, "sessionId"))) await j.delete(); }, ID);

  // ================================================================ 0.1.1 fixes from the owner's first test
  const keptKeys = (c) => ev(c, (id) => Object.keys(localStorage).filter((k) => k.startsWith(`${id}.private.`)), ID);
  const headerButtons = (c) => ev(c, (sel) => [...document.querySelectorAll(`${sel} .window-header button`)].map((b) => `${b.dataset.action}${b.disabled ? ":disabled" : ""}`), CONSOLE);
  await begin(gm, { layoutId: "five-card-cross", question: "Fixes", mode: "random", reversals: true });
  await openConsole(gm);
  const header = await headerButtons(gm);
  await gm.page.click(`${CONSOLE} .window-header [data-action="close"]`);
  await settle(900);
  check("F01", "after Begin the console's close button still works (it was left disabled in 0.1.0)", header.length > 0 && header.every((x) => !x.endsWith(":disabled")) && !(await ev(gm, (sel) => !!document.querySelector(sel), CONSOLE)), { header });

  const gmView = await stage(gm);
  const playerView = await stage(a);
  check("F02", "the conducting GM's face-down cards are clickable to reveal; a player's are not", gmView.slots.length === 5 && gmView.slots.every((s) => s.revealable) && playerView.slots.every((s) => !s.revealable && !s.isButton), { gm: gmView.slots.map((s) => s.revealable), player: playerView.slots.map((s) => s.isButton) });
  await gm.page.click(`${STAGE} .sot-revealable[data-slot-id="s2"]`);
  await settle(1500);
  await openConsole(gm);
  const privateAfterClick = (await gmConsole(gm)).privateNames;
  const seen = await stage(a);
  check("F03", "clicking a face-down card on the GM's stage reveals that card for everyone", seen.slots[1].revealed && `${seen.slots[1].name}${seen.slots[1].reversed ? " (Reversed)" : ""}` === privateAfterClick[1] && seen.slots.filter((s) => s.revealed).length === 1, { seen: seen.slots[1], gm: privateAfterClick[1] });
  check("F07", "under each card only its name: no position, orientation or keyword text", await ev(a, (sel) => document.querySelectorAll(`${sel} .sot-slot :is(.sot-position, .sot-orientation, .sot-keywords)`).length === 0 && [...document.querySelectorAll(`${sel} .sot-slot`)].every((li) => li.querySelectorAll("p").length === 1), STAGE));

  // Reload in the same browser: the reading resumes with the same hidden cards.
  const keysBefore = await keptKeys(gm);
  await gm.page.reload();
  await gm.page.waitForFunction((id) => game.ready === true && !!game.modules.get(id)?.api, ID, { timeout: 90000 });
  await settle(1500);
  await openConsole(gm);
  const resumed = await gmConsole(gm);
  check("F04", "a reload in the same browser resumes the reading with the same hidden cards", keysBefore.length === 1 && resumed.status === "controlling" && JSON.stringify(resumed.privateNames) === JSON.stringify(privateAfterClick), { keysBefore, status: resumed.status, names: resumed.privateNames });
  await clickConsole(gm, "revealNext");
  await settle(1500);
  check("F04b", "after resuming, Reveal Next works and face-down cards are still clickable", (await stage(a)).slots.filter((s) => s.revealed).length === 2 && (await stage(gm)).slots.filter((s) => s.revealable).length === 3);

  // A different browser (GM2 here) has no copy and cannot take over the hidden cards.
  gm2 = await login("GM2");
  await openConsole(gm2);
  const other = { console: await gmConsole(gm2), keys: await keptKeys(gm2), revealable: (await stage(gm2)).slots.filter((s) => s.revealable).length };
  const hiddenNow = resumed.privateNames.filter((_, i) => i !== 0 && i !== 1);
  const playerPage = await ev(a, () => document.body.innerHTML);
  check("F05", "another browser cannot resume: it sees the detached view, no hidden card reaches it or the player", other.console.status === "detached" && other.console.privateNames.length === 0 && other.keys.length === 0 && other.revealable === 0 && hiddenNow.every((n) => !playerPage.includes(n.replace(/ \(Reversed\)$/, ""))), other);
  await logout("GM2");
  await clickConsole(gm, "end");
  await dialogClick(gm, "end");
  await settle(1800);
  check("F06", "End forgets the kept copy in the GM's browser", (await keptKeys(gm)).length === 0 && (await snapshot(gm)).phase === "ended");

  // ================================================================ A42: disable and re-enable mid-reading
  await begin(gm, { layoutId: "threefold", question: "Left running before disable", mode: "random" });
  await clickConsole(gm, "revealNext");
  await settle(1200);
  await clickConsole(gm, "save");
  await settle(1500);
  const before = { counts: await worldCounts(gm), journals: await ourJournals(gm), snap: await snapshot(gm), playerStage: (await stage(a)).open };
  check("D00", "setup: a reading is active with one card revealed and saved to a journal", before.snap.phase === "active" && before.journals.length === 1 && before.playerStage, before);

  await setModuleActive(gm, false);
  for (const name of ["Gamemaster", "PlayerA"]) await logout(name);
  gm = await login("Gamemaster", { module: false });
  a = await login("PlayerA", { module: false });
  const off = {
    active: await ev(a, (id) => game.modules.get(id)?.active, ID),
    stageEl: await ev(a, (sel) => !!document.querySelector(sel), STAGE),
    consoleEl: await ev(gm, (sel) => !!document.querySelector(sel), CONSOLE),
    tools: [...await launcherTools(a), ...await launcherTools(gm)],
    counts: await worldCounts(gm),
    journalsPlayer: await ev(a, (jid) => { const j = game.journal.get(jid); return j ? { name: j.name, canObserve: j.testUserPermission(game.user, "OBSERVER"), text: j.pages.contents[0]?.text?.content?.length ?? 0 } : null; }, before.journals[0].id),
    storedSetting: await ev(gm, (key) => game.settings.storage.get("world").find((s) => s.key === key)?.value?.phase ?? null, `${ID}.activeReading`)
  };
  check("D01", "disabled: no stage, console or launchers on any client", off.active === false && !off.stageEl && !off.consoleEl && off.tools.length === 0, off);
  check("D02", "disabled: the saved journal is still there and the player can read it", off.journalsPlayer?.canObserve === true && off.journalsPlayer.text > 0, off.journalsPlayer);
  check("D03", "disabled: no world documents were added or removed", JSON.stringify(off.counts) === JSON.stringify(before.counts), { before: before.counts, after: off.counts });
  run.results.disabledStoredPhase = off.storedSetting;
  await ev(a, (jid) => game.journal.get(jid).sheet.render(true), before.journals[0].id);
  await settle(1200);
  const sheetOk = await ev(a, (jid) => !!document.querySelector(`[id$="${jid}"] .journal-entry-page, [id$="${jid}"] .journal-page-content, [id*="${jid}"]`), before.journals[0].id);
  check("D04", "disabled: the player can open the saved reading's journal sheet", sheetOk);
  await a.page.screenshot({ path: path.join(EVIDENCE, "s4-disabled-journal.png") });

  await setModuleActive(gm, true);
  for (const name of ["Gamemaster", "PlayerA"]) await logout(name);
  gm = await login("Gamemaster");
  a = await login("PlayerA");
  const back = { stage: await stage(a), console: (await openConsole(gm), await gmConsole(gm)), snap: await snapshot(a) };
  check("D05", "re-enabled: the reading left running shows again for players, quietly, with its revealed card", back.stage.open && back.snap.phase === "active" && back.stage.slots.filter((s) => s.revealed).length === 1, { open: back.stage.open, phase: back.snap.phase });
  check("D06", "re-enabled: the GM console treats it as abandoned (private order is gone) and offers Abandon only", back.console.status === "detached" && back.console.actions.some((x) => x.startsWith("abandon")) && !back.console.actions.some((x) => /^reveal/.test(x)) && back.console.privateNames.length === 0, back.console);
  await clickConsole(gm, "abandon");
  await dialogClick(gm, "end");
  await settle(1800);
  const after = { phase: (await snapshot(a)).phase, stage: (await stage(a)).open, journals: await ourJournals(a), counts: await worldCounts(gm) };
  check("D07", "re-enabled: Abandon clears the table everywhere; the journal and all other world data are intact", after.phase === "ended" && !after.stage && after.journals.length === 1 && JSON.stringify(after.counts) === JSON.stringify(before.counts), after);
  await begin(gm, { layoutId: "single-omen", question: "After re-enable", mode: "random" });
  check("D08", "re-enabled: a fresh reading works normally", (await stage(a)).open && (await gmConsole(gm)).status === "controlling");
  await clearTable(gm);
  await ev(gm, async (id) => { for (const j of game.journal.filter((j) => j.getFlag(id, "sessionId"))) await j.delete(); }, ID);

  const noise = /screen resolution|lacks permission|Failed to load resource|ERR_FAILED/;
  const errors = Object.fromEntries(Object.values(clients).map((c) => [c.name, c.errors.filter((e) => !noise.test(e)).slice(0, 6)]));
  check("ERR", "no unexpected console errors on any client", Object.values(errors).every((list) => list.length === 0), errors);
} catch (err) {
  check("FATAL", "probe ran to completion", false, { message: String(err?.stack ?? err).slice(0, 1500) });
} finally {
  // Never leave the disposable world with the module switched off.
  try {
    const c = Object.values(clients).find((x) => x.name === "Gamemaster") ?? await login("Gamemaster", { module: false });
    if (!(await ev(c, (id) => game.modules.get(id)?.active, ID))) await setModuleActive(c, true);
  } catch { /* reported above */ }
  await run.finish("results-slice4.json");
}
