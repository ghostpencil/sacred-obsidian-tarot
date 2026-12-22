// Shared helpers for the live multi-client checks. Each client is a separate browser context,
// so each has its own cookies, session and Foundry user.

import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const playwright = require(process.env.PW_CORE ?? "playwright-core");

// BROWSER=chromium (default; CHROMIUM may point at a specific chrome.exe), firefox or webkit.
// Firefox and WebKit use the builds Playwright installs for its own version. Playwright's WebKit
// on Windows is the WebKit engine, not Apple Safari.
export const ENGINE = process.env.BROWSER ?? "chromium";
const launchBrowser = () => {
  const type = playwright[ENGINE];
  if (!type) throw new Error(`Unknown BROWSER "${ENGINE}"`);
  return type.launch({ headless: true, executablePath: ENGINE === "chromium" ? process.env.CHROMIUM : undefined });
};

export const BASE = process.env.FVTT_URL ?? "http://localhost:30123";
export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const EVIDENCE = ENGINE === "chromium" ? path.join(HERE, "evidence") : path.join(HERE, "evidence", ENGINE);
export const ID = "sacred-obsidian-tarot";
export const KEY = "activeReading";
export const STAGE = "#sacred-obsidian-tarot-stage";
export const CONSOLE = "#sacred-obsidian-tarot-console";
export const deck = JSON.parse(fs.readFileSync(path.join(HERE, "..", "..", "assets", "decks", "sacred-obsidian", "deck.json"), "utf8"));
export const card = (id) => deck.cards.find((c) => c.id === id);
fs.mkdirSync(EVIDENCE, { recursive: true });

export function createRun(name) {
  const results = { name, engine: ENGINE, startedAt: new Date().toISOString(), base: BASE, checks: [] };
  const clients = {};
  let browser;

  function check(id, title, pass, detail = {}) {
    results.checks.push({ id, title, pass: !!pass, detail });
    console.log(`${pass ? "PASS" : "FAIL"}  ${id}  ${title}${pass ? "" : `\n      ${JSON.stringify(detail).slice(0, 1400)}`}`);
  }

  async function login(user, { module = true, viewport = { width: 1366, height: 768 }, spyAudio = false } = {}) {
    browser ??= await launchBrowser();
    results.browserVersion ??= `${ENGINE} ${browser.version()}`;
    const context = await browser.newContext({ viewport });
    if (ENGINE === "webkit") {
      // Playwright's Windows WebKit build has no BiquadFilterNode, and Foundry core stops loading
      // without it (Safari has it). Test-only stub so the engine's layout and logic can be checked;
      // audio results from such a run prove nothing.
      results.webkitAudioStub = true;
      await context.addInitScript(() => {
        const Base = globalThis.AudioNode ?? class AudioNode {};
        for (const name of ["AudioNode", "BiquadFilterNode", "ConvolverNode", "GainNode", "DynamicsCompressorNode", "AnalyserNode", "DelayNode", "StereoPannerNode", "PannerNode", "WaveShaperNode", "ChannelMergerNode", "ChannelSplitterNode", "OscillatorNode", "AudioBufferSourceNode", "MediaElementAudioSourceNode", "MediaStreamAudioSourceNode", "AudioScheduledSourceNode", "ConstantSourceNode", "IIRFilterNode", "AudioWorkletNode"]) {
          if (!globalThis[name]) globalThis[name] = class extends Base {};
        }
      });
    }
    const page = await context.newPage();
    const c = { name: user, context, page, frames: [], sent: [], requests: [], responses: [], errors: [] };
    page.on("websocket", (ws) => {
      ws.on("framereceived", (f) => c.frames.push(String(f.payload)));
      ws.on("framesent", (f) => c.sent.push(String(f.payload)));
    });
    page.on("request", (r) => c.requests.push(r.url()));
    page.on("response", (r) => c.responses.push({ url: r.url(), status: r.status(), bytes: Number(r.headers()["content-length"] ?? 0) }));
    page.on("console", (m) => m.type() === "error" && c.errors.push(m.text()));
    page.on("pageerror", (e) => c.errors.push(`pageerror: ${e.message}`));
    await page.goto(`${BASE}/join`);
    await page.waitForSelector('select[name="userId"]');
    await page.selectOption('select[name="userId"]', { label: user });
    await page.click('button[name="join"]');
    await page.waitForURL(/\/game/, { timeout: 60000 });
    await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 90000 });
    if (module) await page.waitForFunction((id) => !!game.modules.get(id)?.api, ID, { timeout: 30000 });
    await page.waitForTimeout(900); // let the module's async ready handler finish
    if (spyAudio) await installAudioSpy(c);
    clients[user] = c;
    return c;
  }

  async function logout(user) {
    await clients[user]?.context.close();
    delete clients[user];
  }

  async function finish(file) {
    results.finishedAt = new Date().toISOString();
    results.summary = { total: results.checks.length, passed: results.checks.filter((c) => c.pass).length };
    // Chromium keeps the historic file names; other engines get a suffix so runs don't overwrite.
    const out = ENGINE === "chromium" ? file : file.replace(/\.json$/, `-${ENGINE}.json`);
    fs.writeFileSync(path.join(HERE, out), JSON.stringify(results, null, 2));
    console.log(`\n${results.summary.passed}/${results.summary.total} checks passed`);
    await browser?.close();
    if (results.summary.passed !== results.summary.total) process.exitCode = 1;
  }

  return { results, clients, check, login, logout, finish };
}

export const ev = (c, fn, arg) => c.page.evaluate(fn, arg);
export const settle = (ms = 900) => new Promise((r) => setTimeout(r, ms));
export const snapshot = (c) => ev(c, ([i, k]) => game.settings.get(i, k), [ID, KEY]);

/** Record every call this client makes to Foundry's audio helper, without changing behaviour. */
export async function installAudioSpy(c) {
  await ev(c, () => {
    if (globalThis.__audioCalls) return;
    globalThis.__audioCalls = [];
    const AH = foundry.audio.AudioHelper;
    const original = AH.play;
    AH.play = function (data, socketOptions) {
      globalThis.__audioCalls.push({ file: String(data?.src).split("/").pop(), volume: data?.volume, loop: !!data?.loop, broadcast: !!socketOptions });
      return original.call(this, data, socketOptions);
    };
  });
}
export const audioCalls = (c) => ev(c, () => globalThis.__audioCalls.splice(0));

/** What a client's stage window currently shows. */
export const stage = (c) => ev(c, (sel) => {
  const el = document.querySelector(sel);
  if (!el) return { open: false };
  const text = (root, q) => root.querySelector(q)?.textContent?.trim() ?? null;
  return {
    open: true,
    layout: el.querySelector(".sot-stage")?.dataset.layout ?? null,
    reduced: el.querySelector(".sot-stage")?.classList.contains("sot-reduced"),
    question: text(el, ".sot-question"),
    empty: text(el, ".sot-empty"),
    unlock: !!el.querySelector('[data-action="enableSound"]'),
    clarifierHeading: text(el, ".sot-group-heading"),
    inspect: el.querySelector(".sot-inspect") ? { name: text(el, ".sot-inspect .sot-name"), label: text(el, ".sot-inspect .sot-position"), orientation: text(el, ".sot-inspect .sot-orientation"), keywords: text(el, ".sot-inspect .sot-keywords"), significance: text(el, ".sot-inspect .sot-significance") } : null,
    slots: [...el.querySelectorAll(".sot-slot")].map((li) => {
      const r = li.getBoundingClientRect();
      const cardEl = li.querySelector(".sot-card");
      const img = li.querySelector("img");
      return {
        id: li.dataset.slotId,
        group: li.parentElement.classList.contains("sot-clarifiers") ? "clarifiers" : "spread",
        revealed: li.dataset.revealed === "true",
        // Since 0.1.1 only the name is printed under a card; the position is its label/tooltip.
        label: li.dataset.label ?? null,
        name: text(li, ".sot-name"),
        orientation: text(li, ".sot-orientation"),
        keywords: text(li, ".sot-keywords"),
        revealable: cardEl.classList.contains("sot-revealable"),
        tooltip: cardEl.dataset.tooltip ?? null,
        img: img?.getAttribute("src")?.split("/").pop() ?? null,
        imgTransform: img ? getComputedStyle(img).transform : null,
        reversed: cardEl.classList.contains("sot-reversed"),
        missing: cardEl.classList.contains("sot-image-missing"),
        isButton: cardEl.tagName === "BUTTON",
        anim: [...li.classList].filter((cl) => cl.startsWith("sot-anim-")),
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        cardRect: (() => { const cr = cardEl.getBoundingClientRect(); return { w: Math.round(cr.width), h: Math.round(cr.height) }; })()
      };
    }),
    // The scrolling area: the table under the toolbar since 0.1.1, the whole window before.
    content: (() => { const sc = el.querySelector(".sot-table") ?? el.querySelector(".window-content"); const cr = sc.getBoundingClientRect(); return { x: Math.round(cr.x), y: Math.round(cr.y), w: Math.round(cr.width), h: Math.round(cr.height), scrollW: sc.scrollWidth, scrollH: sc.scrollHeight, clientW: sc.clientWidth, clientH: sc.clientHeight }; })()
  };
}, STAGE);

export const gmConsole = (c) => ev(c, (sel) => {
  const el = document.querySelector(sel);
  if (!el) return { open: false };
  return {
    open: true,
    status: el.querySelector(".sot-console")?.dataset.status,
    privateNames: [...el.querySelectorAll(".sot-private-slots .sot-name")].map((n) => n.textContent.trim()),
    actions: [...el.querySelectorAll("button[data-action]")].map((b) => `${b.dataset.action}${b.disabled ? ":disabled" : ""}`),
    warning: el.querySelector(".sot-warning")?.textContent ?? null
  };
}, CONSOLE);

export async function openConsole(c) {
  await ev(c, (id) => game.modules.get(id).api.openConsole(), ID);
  await c.page.waitForSelector(`${CONSOLE} .sot-console`, { timeout: 10000 });
}
export const clickConsole = (c, action, extra = "") => c.page.click(`${CONSOLE} button[data-action="${action}"]${extra}`);
export const dialogClick = (c, action) => c.page.click(`dialog.application button[data-action="${action}"]`);
export const notifications = (c) => ev(c, () => [...document.querySelectorAll("#notifications .notification")].map((n) => n.textContent.trim()));

/** Fill the idle draft form. `picks` is [[slotId, cardId, reversed?], ...] for prepared mode. */
export async function fillDraft(c, { layoutId, pool, question = "", mode = "random", reversals = false, significance = true, effects = true, sounds = true, picks = [] }) {
  await openConsole(c);
  const set = async (name, want) => {
    const box = c.page.locator(`${CONSOLE} [name="${name}"]`);
    if ((await box.isChecked()) !== want) await box.click();
    await c.page.waitForTimeout(150);
  };
  await c.page.selectOption(`${CONSOLE} [name="layoutId"]`, layoutId);
  await c.page.waitForTimeout(250);
  if (pool) {
    await c.page.selectOption(`${CONSOLE} [name="pool"]`, pool);
    await c.page.waitForTimeout(250);
  }
  await c.page.selectOption(`${CONSOLE} [name="mode"]`, mode);
  await c.page.waitForTimeout(250);
  await set("reversalsEnabled", reversals);
  await c.page.waitForTimeout(250);
  await set("showSignificance", significance);
  await set("effectsEnabled", effects);
  await set("soundsEnabled", sounds);
  await c.page.fill(`${CONSOLE} [name="publicQuestion"]`, question);
  for (const [slotId, cardId, reversed] of picks) {
    await c.page.selectOption(`${CONSOLE} [data-pick="${slotId}"]`, cardId);
    if (reversed) await c.page.locator(`${CONSOLE} [name="rev-${slotId}"]`).check();
  }
}

export async function begin(c, draft) {
  await fillDraft(c, draft);
  await clickConsole(c, "begin");
  await dialogClick(c, "yes");
  await settle(1800);
}

/** End or abandon whatever reading is active, without saving. */
export async function clearTable(c) {
  if ((await snapshot(c)).phase !== "active") return;
  await openConsole(c);
  const s = await gmConsole(c);
  if (s.actions.some((a) => a.startsWith("abandon"))) { await clickConsole(c, "abandon"); await dialogClick(c, "end"); }
  else { await clickConsole(c, "end"); await dialogClick(c, "end"); }
  await settle(1800);
}

export const rectsOverlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
