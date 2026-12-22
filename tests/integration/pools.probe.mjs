// Live check of the deck pools (0.2.0, owner decision 2026-12-22): full 78-card deck by default,
// Major Arcana only on request. Real interface, separate GM and player clients.
//
//   PW_CORE=<path to playwright-core> CHROMIUM=<chrome.exe> node tests/integration/pools.probe.mjs
//
// DISPOSABLE WORLD ONLY: it runs readings on the shared table.

import path from "node:path";
import {
  CONSOLE, EVIDENCE, ID, STAGE, card, clearTable, clickConsole, createRun, deck, dialogClick, ev, fillDraft,
  gmConsole, openConsole, settle, stage
} from "./harness.mjs";

const run = createRun("pools");
const { check, login, clients } = run;
const MAJOR_NAMES = new Set(deck.cards.filter((c) => c.arcana !== "minor").map((c) => c.name));
const MINORS = deck.cards.filter((c) => c.arcana === "minor");
const options = (c, name) => ev(c, ([sel, n]) => {
  const s = document.querySelector(`${sel} [name="${n}"]`);
  return { values: [...s.options].map((o) => o.value), labels: [...s.options].map((o) => o.textContent.trim()), groups: [...s.querySelectorAll("optgroup")].map((g) => [g.label, g.children.length]) };
}, [CONSOLE, name]);
/** Places a needle appears in a client's page or in traffic received since `mark`. */
async function sightings(c, needles, mark) {
  const dom = await c.page.content();
  const frames = c.frames.slice(mark).join("\n");
  return needles.flatMap((n) => [["DOM", dom], ["frame", frames]].filter(([, text]) => text.includes(n)).map(([where]) => `${c.name} ${where}: ${n}`));
}

try {
  const gm = await login("Gamemaster");
  await clearTable(gm);
  const a = await login("PlayerA");

  // ================================================================ defaults
  await openConsole(gm);
  const pool = await options(gm, "pool");
  const chosen = await ev(gm, (sel) => document.querySelector(`${sel} [name="pool"]`).value, CONSOLE);
  check("P01", "the console offers Full deck (default) and Major Arcana only, with their sizes", chosen === "full" && pool.values.join() === "full,major" && pool.labels.join("|") === "Full deck (78 cards)|Major Arcana only (22 cards)", { chosen, pool });

  // ================================================================ prepared reading from the full deck
  const PICKS = [["s1", "ace-of-blades"], ["s2", "the-fool"], ["s3", "queen-of-chalices", true], ["s4", "ten-of-thrones"], ["s5", "page-of-sceptres"]];
  await fillDraft(gm, { layoutId: "five-card-cross", pool: "full", mode: "prepared", reversals: true, picks: PICKS });
  const picker = await options(gm, "pick-s1");
  check("P02", "the prepared picker lists all 78 cards grouped: Major Arcana, then each suit", picker.values.length === 79 && JSON.stringify(picker.groups) === JSON.stringify([["Major Arcana", 22], ["Sceptres", 14], ["Chalices", 14], ["Blades", 14], ["Thrones", 14]]), picker.groups);

  const mark = a.frames.length;
  await clickConsole(gm, "begin");
  await dialogClick(gm, "yes");
  await settle(2000);
  const dealt = await stage(a);
  const hidden = PICKS.flatMap(([, id]) => [id, card(id).name]);
  const leaks = await sightings(a, [...hidden, '"pool"', '"prepared"'], mark);
  check("P03", "player sees five backs; no chosen card, pool or draw mode reaches the player before revelation", dealt.open && dealt.slots.length === 5 && dealt.slots.every((s) => !s.revealed) && leaks.length === 0, { leaks, slots: dealt.slots.map((s) => s.img) });

  const clarifiers = await options(gm, "clarifierCard");
  check("P04", "the clarifier list offers the 73 unused cards of the full deck, grouped", clarifiers.values.length === 1 + 78 - 5 && clarifiers.groups.length === 5 && !PICKS.some(([, id]) => clarifiers.values.includes(id)), { count: clarifiers.values.length, groups: clarifiers.groups });

  await clickConsole(gm, "reveal", '[data-slot-id="s1"]');
  await settle(1500);
  await clickConsole(gm, "reveal", '[data-slot-id="s3"]');
  await settle(1500);
  const shown = await stage(a);
  const art = await ev(a, (sel) => [...document.querySelectorAll(`${sel} .sot-slot[data-revealed="true"] img`)].map((i) => ({ src: i.getAttribute("src").split("/").pop(), w: i.naturalWidth, h: i.naturalHeight, done: i.complete })), STAGE);
  const s1 = shown.slots.find((s) => s.id === "s1");
  const s3 = shown.slots.find((s) => s.id === "s3");
  check("P05", "revealed minor cards show their name, orientation and full-size WebP art on the player", s1.name === "Ace of Blades" && !s1.reversed && s3.name === "Queen of Chalices" && s3.reversed && art.length === 2 && art.every((i) => i.src.endsWith(".webp") && i.done && i.w === 1024 && i.h === 1536) && !shown.slots.some((s) => s.missing), { s1, s3, art });
  const stillHidden = await sightings(a, ["ten-of-thrones", "Ten of Thrones", "page-of-sceptres", "the-fool"], mark);
  check("P06", "cards still face down stay unknown to the player after other reveals", stillHidden.length === 0, stillHidden);

  await a.page.click(`${STAGE} .sot-slot[data-slot-id="s1"] .sot-card`);
  await settle(600);
  const view = (await stage(a)).inspect;
  const ace = card("ace-of-blades");
  check("P07", "the enlarged view of a minor card gives its keywords and significance as approved", view?.name === "Ace of Blades" && view.keywords === ace.keywords.join(" · ") && view.significance === ace.significance, view);
  await a.page.screenshot({ path: path.join(EVIDENCE, "pools-minor-inspect.png") });
  await a.page.click(`${STAGE} [data-action="closeInspect"]`);
  await settle(400);

  await clickConsole(gm, "end");
  await dialogClick(gm, "end");
  await settle(1500);

  // ================================================================ Major Arcana only
  await fillDraft(gm, { layoutId: "five-card-cross", pool: "major", mode: "random", reversals: true });
  await clickConsole(gm, "begin");
  await dialogClick(gm, "yes");
  await settle(2000);
  const majorClarifiers = await options(gm, "clarifierCard");
  check("P08", "Major Arcana only: the clarifier list offers just the 17 unused Major Arcana", majorClarifiers.values.length === 1 + 22 - 5 && JSON.stringify(majorClarifiers.groups) === JSON.stringify([["Major Arcana", 17]]), majorClarifiers);
  for (let i = 0; i < 3; i++) { await clickConsole(gm, "addClarifier"); await settle(1200); }
  for (let i = 0; i < 8; i++) { await clickConsole(gm, "revealNext"); await settle(1000); }
  const majors = await stage(a);
  const names = majors.slots.map((s) => s.name);
  check("P09", "Major Arcana only: all five cards and three random clarifiers are Major Arcana, none repeated", names.length === 8 && names.every((n) => MAJOR_NAMES.has(n)) && new Set(names).size === 8, names);
  const privateNames = (await gmConsole(gm)).privateNames.map((n) => n.replace(/ \(Reversed\)$/, ""));
  check("P10", "the player's table matches the GM's private order", JSON.stringify(privateNames) === JSON.stringify(names), { privateNames, names });
  await clickConsole(gm, "end");
  await dialogClick(gm, "end");
  await settle(1500);

  // ================================================================ full deck random: minors come up
  let minorSeen = 0;
  for (let i = 0; i < 4 && minorSeen === 0; i++) {
    await fillDraft(gm, { layoutId: "five-card-cross", pool: "full", mode: "random" });
    await clickConsole(gm, "begin");
    await dialogClick(gm, "yes");
    await settle(1800);
    const names5 = (await gmConsole(gm)).privateNames;
    minorSeen += names5.filter((n) => MINORS.some((m) => m.name === n)).length;
    await clickConsole(gm, "end");
    await dialogClick(gm, "end");
    await settle(1200);
  }
  check("P11", "full deck random draws include Minor Arcana (none in five cards happens about once in 800 readings; the probe tries up to four)", minorSeen > 0, { minorSeen });

  // ================================================================ reversal chance setting (0.2.1)
  const chanceSetting = () => ev(gm, (id) => game.settings.get(id, "reversalChance"), ID);
  const reversalsLabel = () => ev(gm, (sel) => document.querySelector(`${sel} [name="reversalsEnabled"]`)?.parentElement.textContent.trim(), CONSOLE);
  await ev(gm, (id) => game.settings.set(id, "reversalChance", "33"), ID); // a failed run may have left another value
  await openConsole(gm);
  await settle(500);
  const registered = await ev(gm, (id) => { const s = game.settings.settings.get(`${id}.reversalChance`); return { default: s.default, scope: s.scope, config: s.config, choices: Object.keys(s.choices) }; }, ID);
  check("R01", "the reversal chance is a world setting offering 25/33/50%, default 33%, shown beside the console's reversal box", registered.default === "33" && registered.scope === "world" && registered.config && registered.choices.join() === "25,33,50" && (await reversalsLabel()) === "Allow reversed cards (33%)", { registered, label: await reversalsLabel() });
  await ev(gm, (id) => game.settings.set(id, "reversalChance", "25"), ID);
  await settle(800);
  check("R02", "changing the setting updates the open console", (await reversalsLabel()) === "Allow reversed cards (25%)", { label: await reversalsLabel() });
  const errorsBefore = a.errors.length;
  const playerTry = await ev(a, async (id) => { try { await game.settings.set(id, "reversalChance", "50"); return "accepted"; } catch (e) { return `refused: ${e.message}`; } }, ID);
  await settle(800);
  // Foundry may log the server's refusal on the player's console; set those aside so ERR only
  // counts errors from elsewhere, and keep them in this check's detail.
  const refusalLog = a.errors.splice(errorsBefore);
  check("R03", "an ordinary player cannot change the reversal chance (the server keeps the GM's value)", (await chanceSetting()) === "25" && (await ev(a, (id) => game.settings.get(id, "reversalChance"), ID)) === "25", { playerTry, refusalLog, gm: await chanceSetting() });
  await fillDraft(gm, { layoutId: "five-card-cross", pool: "full", mode: "random", reversals: true });
  await clickConsole(gm, "begin");
  await dialogClick(gm, "yes");
  await settle(1800);
  const live = await ev(a, (id) => game.settings.get(id, "activeReading"), ID);
  check("R04", "a reading with reversals begins at the chosen chance, and the chance is not in the public snapshot", live?.phase === "active" && !JSON.stringify(live).includes("reversalChance") && !JSON.stringify(live).includes('"25"'), { keys: Object.keys(live ?? {}) });
  await clickConsole(gm, "end");
  await dialogClick(gm, "end");
  await settle(1200);
  await ev(gm, (id) => game.settings.set(id, "reversalChance", "33"), ID);

  const noise = /screen resolution|lacks permission|Failed to load resource|ERR_FAILED/;
  const errors = Object.fromEntries(Object.values(clients).map((c) => [c.name, c.errors.filter((e) => !noise.test(e)).slice(0, 6)]));
  check("ERR", "no unexpected console errors on any client", Object.values(errors).every((list) => list.length === 0), errors);
} catch (err) {
  check("FATAL", "probe ran to completion", false, { message: String(err?.stack ?? err).slice(0, 1500) });
} finally {
  await run.finish("results-pools.json");
}
