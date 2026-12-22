// Slice 2 live multiplayer check. Drives separate authenticated browser sessions against a
// DISPOSABLE Foundry world with this module installed, through the real interface.
//
//   PW_CORE=<path to playwright-core> CHROMIUM=<chrome.exe> node tests/integration/slice2.probe.mjs
//
// Never point this at a campaign world: it creates users and runs readings.

import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const playwright = require(process.env.PW_CORE ?? "playwright-core");
const ENGINE = process.env.BROWSER ?? "chromium";
const BASE = process.env.FVTT_URL ?? "http://localhost:30123";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const EVIDENCE = path.join(HERE, "evidence");
fs.mkdirSync(EVIDENCE, { recursive: true });

const ID = "sacred-obsidian-tarot";
const KEY = "activeReading";
const deck = JSON.parse(fs.readFileSync(path.join(HERE, "..", "..", "assets", "decks", "sacred-obsidian", "deck.json"), "utf8"));
const CARD_IDS = deck.cards.map((c) => c.id);
const CARD_NAMES = deck.cards.map((c) => c.name);

const results = { startedAt: new Date().toISOString(), base: BASE, checks: [] };
function check(id, title, pass, detail = {}) {
  results.checks.push({ id, title, pass: !!pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${id}  ${title}${pass ? "" : `\n      ${JSON.stringify(detail)}`}`);
}

const browser = await playwright[ENGINE].launch({ executablePath: ENGINE === "chromium" ? process.env.CHROMIUM : undefined, headless: true });
results.engine = `${ENGINE} ${browser.version()}`;
const clients = {};

async function login(name, { module = true } = {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  const c = { name, context, page, frames: [], requests: [], errors: [] };
  page.on("websocket", (ws) => ws.on("framereceived", (f) => c.frames.push(String(f.payload))));
  page.on("request", (r) => c.requests.push(r.url()));
  // Firefox renders a logged Error object as the bare text "Error", so read its message instead.
  page.on("console", async (m) => {
    if (m.type() !== "error") return;
    const parts = await Promise.all(m.args().map((a) => a.evaluate((v) => (v instanceof Error ? `${v.name}: ${v.message}` : String(v))).catch(() => "")));
    c.errors.push(parts.filter(Boolean).join(" ") || m.text());
  });
  page.on("pageerror", (e) => c.errors.push(`pageerror: ${e.message}`));
  await page.goto(`${BASE}/join`);
  await page.waitForSelector('select[name="userId"]');
  await page.selectOption('select[name="userId"]', { label: name });
  await page.click('button[name="join"]');
  await page.waitForURL(/\/game/, { timeout: 60000 });
  await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 90000 });
  if (module) await page.waitForFunction((id) => !!game.modules.get(id)?.api, ID, { timeout: 30000 });
  await page.waitForTimeout(800); // let the module's async ready handler finish
  clients[name] = c;
  return c;
}
async function logout(name) {
  await clients[name]?.context.close();
  delete clients[name];
}
const ev = (c, fn, arg) => c.page.evaluate(fn, arg);
const settle = (ms = 900) => new Promise((r) => setTimeout(r, ms));
const snapshot = (c) => ev(c, ([i, k]) => game.settings.get(i, k), [ID, KEY]);

/** What a client's stage window currently shows. */
const stage = (c) => ev(c, () => {
  const el = document.getElementById("sacred-obsidian-tarot-stage");
  if (!el) return { open: false };
  return {
    open: true,
    question: el.querySelector(".sot-question")?.textContent ?? null,
    empty: el.querySelector(".sot-empty")?.textContent?.trim() ?? null,
    slots: [...el.querySelectorAll(".sot-slot")].map((li) => ({
      id: li.dataset.slotId,
      revealed: li.dataset.revealed,
      label: li.dataset.label,
      name: li.querySelector(".sot-name")?.textContent,
      img: li.querySelector("img")?.getAttribute("src")?.split("/").pop(),
      reversed: li.querySelector(".sot-card").classList.contains("sot-reversed")
    }))
  };
});
const gmConsole = (c) => ev(c, () => {
  const el = document.getElementById("sacred-obsidian-tarot-console");
  if (!el) return { open: false };
  return {
    open: true,
    status: el.querySelector(".sot-console")?.dataset.status,
    privateNames: [...el.querySelectorAll(".sot-private-slots .sot-name")].map((n) => n.textContent.trim()),
    actions: [...el.querySelectorAll("button[data-action]")].map((b) => b.dataset.action),
    warning: el.querySelector(".sot-warning")?.textContent ?? null
  };
});
const openConsole = async (c) => {
  await ev(c, (id) => game.modules.get(id).api.openConsole(), ID);
  await c.page.waitForSelector("#sacred-obsidian-tarot-console .sot-console", { timeout: 10000 });
};
const clickConsole = (c, action) => c.page.click(`#sacred-obsidian-tarot-console button[data-action="${action}"]`);
const confirmEnd = (c) => c.page.click('dialog.application button[data-action="end"]');
const confirmYes = (c) => c.page.click('dialog[open] button[data-action="yes"], .application.dialog button[data-action="yes"]');
async function beginReading(c, layoutId, question) {
  await openConsole(c);
  await c.page.selectOption("#sot-layout", layoutId);
  await c.page.fill("#sot-question", question);
  await clickConsole(c, "begin");
  await confirmYes(c);
  await settle(1500);
}
const leaks = (text) => [...CARD_IDS, ...CARD_NAMES].filter((needle) => text.includes(needle));
// Any card face (every Major and Minor Arcana image), never the shared back.
const faceRequests = (c) => c.requests.filter((u) => /\/(cards|runtime)\/(?!card-back\.)[a-z0-9-]+\.(png|webp)(\?|$)/.test(u)).map((u) => u.split("/").pop());
const worldCounts = (c) => ev(c, () => ({
  scenes: game.scenes.size, actors: game.actors.size, items: game.items.size, cards: game.cards.size,
  journal: game.journal.size, playlists: game.playlists.size, messages: game.messages.size, macros: game.macros.size
}));

try {
  // ------------------------------------------------------------ setup (idempotent)
  let gm = await login("Gamemaster", { module: false });
  const env = await ev(gm, async (ID) => {
    const want = [["PlayerA", 1], ["PlayerB", 1], ["TrustedC", 2], ["AssistantGM", 3], ["GM2", 4]];
    for (const [name, role] of want) if (!game.users.getName(name)) await User.create({ name, role });
    // Remove Slice 0 spike leftovers: they contain card IDs and would look like leaks below.
    const stale = [...game.settings.storage.get("world")].filter((s) => s.key.startsWith("tarot-spike-mod."));
    for (const s of stale) await s.delete();
    for (const j of game.journal.filter((j) => j.name.startsWith("Spike"))) await j.delete();
    const cfg = game.settings.get("core", "moduleConfiguration");
    const changed = cfg[ID] !== true || cfg["tarot-spike-mod"] === true;
    if (changed) await game.settings.set("core", "moduleConfiguration", { ...cfg, [ID]: true, "tarot-spike-mod": false });
    return {
      core: game.version, system: game.system.id, world: game.world.id, moduleConfigChanged: changed,
      moduleVersion: game.modules.get(ID)?.version ?? null,
      users: game.users.map((u) => `${u.name}:${u.role}`), settingsModifyRoles: game.permissions.SETTINGS_MODIFY
    };
  }, ID);
  results.environment = env;
  console.log("environment", JSON.stringify(env));
  check("ENV", "module is installed in the disposable world", env.moduleVersion !== null, env);
  await logout("Gamemaster");

  gm = await login("Gamemaster");
  // Clear any reading left over from an earlier run.
  if ((await snapshot(gm)).phase === "active") {
    await openConsole(gm);
    const s = await gmConsole(gm);
    if (s.actions.includes("abandon")) { await clickConsole(gm, "abandon"); await confirmEnd(gm); }
    else { await clickConsole(gm, "end"); await confirmEnd(gm); }
    await settle(1500);
  }
  const countsBefore = await worldCounts(gm);
  let a = await login("PlayerA");
  let b = await login("PlayerB");
  const startRevision = (await snapshot(gm)).revision;

  // ------------------------------------------------------------ A05 launcher and roles
  const tools = (c) => ev(c, () => ({
    consoleTool: !!document.querySelector('[data-tool="sacredObsidianConsole"]'),
    stageTool: !!document.querySelector('[data-tool="sacredObsidianStage"]')
  }));
  const gmTools = await tools(gm);
  const aTools = await tools(a);
  check("A05a", "GM sees both launchers; player sees only Reopen", gmTools.consoleTool && gmTools.stageTool && !aTools.consoleTool && aTools.stageTool, { gmTools, aTools });
  await ev(a, (id) => game.modules.get(id).api.openConsole(), ID);
  await settle(500);
  const aApi = await ev(a, (id) => ({ keys: Object.keys(game.modules.get(id).api), consoleOpen: !!document.getElementById("sacred-obsidian-tarot-console") }), ID);
  check("A05b", "player calling the console API gets no console; API exposes no controller", !aApi.consoleOpen && aApi.keys.sort().join() === "openConsole,openStage", aApi);

  // ------------------------------------------------------------ A09 begin single omen
  await gm.page.click('[data-tool="sacredObsidianConsole"]');
  await gm.page.waitForSelector("#sacred-obsidian-tarot-console .sot-console");
  check("A37", "launcher opens one console; second launch reuses it", (await ev(gm, async (id) => {
    game.modules.get(id).api.openConsole();
    await new Promise((r) => setTimeout(r, 300));
    return document.querySelectorAll("#sacred-obsidian-tarot-console").length;
  }, ID)) === 1);
  // Traffic before this point belongs to earlier readings: the ended tombstone each client
  // receives at login legitimately lists that reading's revealed cards.
  const beginMark = { PlayerA: a.frames.length, PlayerB: b.frames.length };
  await beginReading(gm, "single-omen", "What waits beyond the veil?");
  const gmPrivate1 = (await gmConsole(gm)).privateNames;
  const begun = { gm: await stage(gm), a: await stage(a), b: await stage(b) };
  const backOnly = (s) => s.open && s.slots.length === 1 && s.slots[0].revealed === "false" && /^card-back\./.test(s.slots[0].img) && s.slots[0].label === "Omen";
  check("A09", "begin opens the stage on every client showing one card back", backOnly(begun.gm) && backOnly(begun.a) && backOnly(begun.b) && begun.a.question === "What waits beyond the veil?", begun);
  const snap1 = await snapshot(a);
  check("A36a", "new reading has a new session and the next revision", snap1.phase === "active" && snap1.revision === startRevision + 1, { startRevision, revision: snap1.revision });

  // ------------------------------------------------------------ A08 nothing private reached the players
  const privacy = {};
  for (const c of [a, b]) {
    const dom = await c.page.content();
    privacy[c.name] = {
      domLeaks: leaks(dom),
      frameLeaks: CARD_IDS.flatMap((id) => {
        const frame = c.frames.slice(beginMark[c.name]).find((f) => f.includes(id));
        return frame ? [`${id} … ${frame.slice(Math.max(0, frame.indexOf(id) - 70), frame.indexOf(id) + 40)}`] : [];
      }),
      faceImageRequests: faceRequests(c),
      snapshotSlotKeys: (await snapshot(c)).slots.map((s) => Object.keys(s).sort().join()),
      snapshotKeys: Object.keys(await snapshot(c)).sort().join()
    };
  }
  const clean = (p) => p.domLeaks.length === 0 && p.frameLeaks.length === 0 && p.faceImageRequests.length === 0 && p.snapshotSlotKeys.every((k) => k === "id,label,revealed");
  check("A08", "before reveal: no card identity in player DOM, WebSocket frames, image requests or snapshot", clean(privacy.PlayerA) && clean(privacy.PlayerB) && gmPrivate1.length === 1, { privacy, gmHasPrivateName: gmPrivate1.length === 1 });
  check("A40", "public snapshot keys are exactly the allowlist", privacy.PlayerA.snapshotKeys === "controllerId,deckId,deckVersion,lastEvent,layoutId,phase,presentation,publicQuestion,revision,schemaVersion,sessionId,slots,updatedAt", { keys: privacy.PlayerA.snapshotKeys });
  await a.page.screenshot({ path: path.join(EVIDENCE, "player-concealed.png") });

  // ------------------------------------------------------------ A21 local dismiss and reopen
  await ev(a, () => foundry.applications.instances.get("sacred-obsidian-tarot-stage").close());
  await settle(600);
  const dismissed = { a: (await stage(a)).open, b: (await stage(b)).open };
  await a.page.click('[data-tool="sacredObsidianStage"]');
  await settle(800);
  const reopened = await stage(a);
  check("A21", "Player A dismisses locally, Player B unaffected, A reopens to the same table", dismissed.a === false && dismissed.b === true && backOnly(reopened), { dismissed, reopened });

  // ------------------------------------------------------------ A06 / A07 forged player writes
  const forged = await ev(a, async ([ID, KEY, cardId]) => {
    const cur = game.settings.get(ID, KEY);
    const fake = { ...cur, revision: cur.revision + 1, slots: [{ ...cur.slots[0], revealed: true, cardId, orientation: "upright" }], lastEvent: { id: `${cur.sessionId}:${cur.revision + 1}`, kind: "reveal", slotId: "s1" } };
    const out = {};
    const attempt = async (label, fn) => { try { await fn(); out[label] = "RESOLVED"; } catch (e) { out[label] = `denied: ${String(e.message).slice(0, 90)}`; } };
    const doc = game.settings.storage.get("world").getSetting(`${ID}.${KEY}`);
    await attempt("settingsSet", () => game.settings.set(ID, KEY, fake));
    await attempt("rawUpdate", () => foundry.helpers.SocketInterface.dispatch("modifyDocument", { type: "Setting", action: "update", operation: { updates: [{ _id: doc.id, value: JSON.stringify(fake) }], diff: true, render: true, pack: null } }));
    await attempt("rawDelete", () => foundry.helpers.SocketInterface.dispatch("modifyDocument", { type: "Setting", action: "delete", operation: { ids: [doc.id], pack: null } }));
    game.socket.emit(`module.${ID}`, { command: "reveal", role: "GAMEMASTER", snapshot: fake });
    return out;
  }, [ID, KEY, CARD_IDS[0]]);
  await settle(1200);
  const afterForgery = { gm: await snapshot(gm), b: await stage(b), a: await stage(a) };
  check("A06", "server refuses a player's direct writes; nothing changes anywhere", Object.values(forged).every((v) => v.startsWith("denied")) && afterForgery.gm.revision === snap1.revision && backOnly(afterForgery.b) && backOnly(afterForgery.a), { forged, revision: afterForgery.gm.revision });
  check("A07", "forged socket command with a claimed GM role has no effect", afterForgery.gm.revision === snap1.revision && backOnly(afterForgery.b));

  // ------------------------------------------------------------ A13 / A14 reveal
  await clickConsole(gm, "revealNext");
  await settle(1500);
  const shown = { gm: await stage(gm), a: await stage(a), b: await stage(b) };
  const snap2 = await snapshot(b);
  const sameFace = shown.a.slots[0].name === gmPrivate1[0].replace(/ \(Reversed\)$/, "") && shown.b.slots[0].name === shown.a.slots[0].name && shown.gm.slots[0].name === shown.a.slots[0].name && shown.a.slots[0].img === shown.b.slots[0].img && shown.a.slots[0].revealed === "true";
  check("A13", "one reveal: every client shows the same face and name, matching the GM's private card", sameFace && snap2.revision === snap1.revision + 1, { gmPrivate: gmPrivate1, a: shown.a.slots, b: shown.b.slots, revision: snap2.revision });
  check("A41a", "player fetched exactly the one revealed face image", faceRequests(a).length === 1 && faceRequests(a)[0] === shown.a.slots[0].img, { requests: faceRequests(a) });
  await a.page.waitForTimeout(1500);
  await a.page.screenshot({ path: path.join(EVIDENCE, "player-revealed.png") });
  await gm.page.screenshot({ path: path.join(EVIDENCE, "gm-console-and-stage.png") });

  // ------------------------------------------------------------ A22 late join
  await logout("PlayerB");
  b = await login("PlayerB");
  const late = await stage(b);
  check("A22", "late join: stage opens on the current table without a new revision", late.open && late.slots[0]?.name === shown.a.slots[0].name && (await snapshot(b)).revision === snap2.revision, { late });

  // ------------------------------------------------------------ A35 end
  await clickConsole(gm, "end");
  await confirmEnd(gm);
  await settle(1500);
  const ended = { gm: (await stage(gm)).open, a: (await stage(a)).open, b: (await stage(b)).open, snap: await snapshot(a) };
  check("A35a", "End closes the stage on every client and leaves an ended tombstone", !ended.gm && !ended.a && !ended.b && ended.snap.phase === "ended" && ended.snap.lastEvent.kind === "end" && ended.snap.revision === snap2.revision + 1, ended);
  await a.page.click('[data-tool="sacredObsidianStage"]');
  await settle(600);
  const emptyStage = await stage(a);
  check("A35b", "reopening after End shows a safe empty state, not the old reading", emptyStage.open && emptyStage.slots.length === 0 && !!emptyStage.empty, emptyStage);
  await ev(a, () => foundry.applications.instances.get("sacred-obsidian-tarot-stage")?.close());

  // ------------------------------------------------------------ second reading: threefold
  const frameMark = { a: a.frames.length, b: b.frames.length }; // only traffic from this reading onward counts below
  const firstReadingCard = shown.a.slots[0].name;
  await beginReading(gm, "threefold", "Three roads");
  const three = await stage(a);
  check("A11", "Threefold shows three labelled backs in order", three.open && three.slots.map((s) => s.label).join() === "Past,Present,Possible Future" && three.slots.every((s) => s.revealed === "false"), three);
  const snap3 = await snapshot(a);
  check("A36b", "second reading: new session, higher revision", snap3.sessionId !== snap1.sessionId && snap3.revision === ended.snap.revision + 1, { session1: snap1.sessionId, session2: snap3.sessionId, revision: snap3.revision });

  // A19 double click
  await ev(gm, () => {
    const btn = document.querySelector('#sacred-obsidian-tarot-console button[data-action="revealNext"]');
    btn.click(); btn.click(); btn.click();
  });
  await settle(2000);
  const snap4 = await snapshot(a);
  check("A19", "triple click on Reveal Next commits exactly one reveal", snap4.revision === snap3.revision + 1 && snap4.slots.filter((s) => s.revealed).length === 1, { before: snap3.revision, after: snap4.revision, revealed: snap4.slots.filter((s) => s.revealed).length });

  // reveal a chosen slot out of order
  await gm.page.click('#sacred-obsidian-tarot-console button[data-action="reveal"][data-slot-id="s3"]');
  await settle(1500);
  const snap5 = await snapshot(b);
  check("A13b", "GM reveals a chosen slot out of order; the middle slot stays concealed", snap5.slots.map((s) => s.revealed).join() === "true,false,true" && Object.keys(snap5.slots[1]).sort().join() === "id,label,revealed", { slots: snap5.slots.map((s) => s.revealed) });
  const concealedCardName = (await gmConsole(gm)).privateNames[1].replace(/ \(Reversed\)$/, "");

  // ------------------------------------------------------------ A25 GM reload without a kept copy
  // Since 0.1.1 a reload in the same browser resumes (slice4 F04). Here the browser's kept copy is
  // removed first: the case of a GM on another computer, or one who cleared browser data.
  await ev(gm, (id) => Object.keys(localStorage).filter((k) => k.startsWith(`${id}.private.`)).forEach((k) => localStorage.removeItem(k)), ID);
  await gm.page.reload();
  await gm.page.waitForFunction((id) => globalThis.game?.ready === true && !!game.modules.get(id)?.api, ID, { timeout: 90000 });
  await settle(1500);
  await openConsole(gm);
  const detached = await gmConsole(gm);
  const playersKept = (await stage(a)).slots.map((s) => s.revealed).join();
  check("A25a", "after GM reload the console is detached: no reveal controls, no private names; players keep the table", detached.status === "detached" && detached.privateNames.length === 0 && !detached.actions.includes("reveal") && !detached.actions.includes("revealNext") && detached.actions.includes("abandon") && playersKept === "true,false,true" && (await snapshot(a)).revision === snap5.revision, { detached, playersKept });

  // ------------------------------------------------------------ A26 second GM and Assistant GM
  const gm2 = await login("GM2");
  await openConsole(gm2);
  const gm2Console = await gmConsole(gm2);
  check("A26a", "a second GM can watch but is offered no reveal controls", gm2Console.status === "detached" && !gm2Console.actions.includes("reveal") && (await stage(gm2)).open, gm2Console);
  await logout("GM2");

  await clickConsole(gm, "abandon");
  await confirmEnd(gm); // Abandon without Saving
  await settle(1500);
  const abandoned = { snap: await snapshot(a), a: (await stage(a)).open, b: (await stage(b)).open };
  const concealedCard = deck.cards.find((c) => c.name === concealedCardName);
  const needles = [concealedCard.name, concealedCard.id];
  const where = [];
  for (const [c, mark] of [[a, frameMark.a], [b, frameMark.b]]) {
    const dom = await c.page.content();
    const frames = c.frames.slice(mark).join("\n");
    for (const n of needles) {
      if (dom.includes(n)) where.push(`${c.name} DOM: …${dom.slice(Math.max(0, dom.indexOf(n) - 120), dom.indexOf(n) + 40)}`);
      if (frames.includes(n)) where.push(`${c.name} frame: …${frames.slice(Math.max(0, frames.indexOf(n) - 120), frames.indexOf(n) + 40)}`);
    }
  }
  const sameAsFirstReading = concealedCardName === firstReadingCard;
  check("A25b", "Abandon clears every client; the never-revealed card was never sent to players", abandoned.snap.phase === "ended" && abandoned.snap.lastEvent.kind === "abandon" && !abandoned.a && !abandoned.b && abandoned.snap.slots[1].revealed === false && where.length === 0, { lastEvent: abandoned.snap.lastEvent, slots: abandoned.snap.slots.map((s) => s.revealed), concealedCard: concealedCard.id, firstReadingCard, sameAsFirstReading, where });

  // ------------------------------------------------------------ roles: Trusted player and Assistant GM
  const trusted = await login("TrustedC");
  const trustedTry = await ev(trusted, async ([ID, KEY]) => {
    try { await game.settings.set(ID, KEY, { schemaVersion: 1, revision: 9999, phase: "idle" }); return "RESOLVED"; } catch (e) { return `denied: ${String(e.message).slice(0, 90)}`; }
  }, [ID, KEY]);
  check("A06b", "Trusted Player is also refused and has no console launcher", trustedTry.startsWith("denied") && !(await tools(trusted)).consoleTool, { trustedTry });
  await logout("TrustedC");

  const asst = await login("AssistantGM");
  const asstTools = await tools(asst);
  await beginReading(asst, "single-omen", "");
  const asstSnap = await snapshot(a);
  const asstStage = await stage(a);
  check("A05c", "Assistant GM has the console and can conduct a reading (owner decision)", asstTools.consoleTool && asstSnap.phase === "active" && asstStage.open && asstStage.slots.length === 1 && asstStage.question === null, { asstTools, phase: asstSnap.phase });
  await openConsole(gm);
  const gmWatching = await gmConsole(gm);
  check("A26b", "the full GM is detached from the Assistant's reading", gmWatching.status === "detached" && !gmWatching.actions.includes("reveal"), gmWatching);
  await clickConsole(asst, "end");
  await confirmEnd(asst);
  await settle(1500);
  check("A35c", "Assistant GM ends the reading for everyone", (await snapshot(a)).phase === "ended" && !(await stage(a)).open);
  await logout("AssistantGM");

  // ------------------------------------------------------------ A38 no side effects
  const countsAfter = await worldCounts(gm);
  check("A38", "no scenes, actors, items, cards, journals, playlists, chat messages or macros were created", JSON.stringify(countsAfter) === JSON.stringify(countsBefore), { countsBefore, countsAfter });

  // ------------------------------------------------------------ errors
  const noise = /screen resolution|lacks permission/;
  const errors = Object.fromEntries(Object.values(clients).map((c) => [c.name, c.errors.filter((e) => !noise.test(e)).slice(0, 6)]));
  check("ERR", "no unexpected console errors on any client", Object.values(errors).every((list) => list.length === 0), errors);
} catch (err) {
  check("FATAL", "probe ran to completion", false, { message: String(err?.stack ?? err).slice(0, 1500) });
} finally {
  results.finishedAt = new Date().toISOString();
  results.summary = { total: results.checks.length, passed: results.checks.filter((c) => c.pass).length };
  fs.writeFileSync(path.join(HERE, ENGINE === "chromium" ? "results-slice2.json" : `results-slice2-${ENGINE}.json`), JSON.stringify(results, null, 2));
  console.log(`\n${results.summary.passed}/${results.summary.total} checks passed`);
  await browser.close();
  if (results.summary.passed !== results.summary.total) process.exitCode = 1;
}
