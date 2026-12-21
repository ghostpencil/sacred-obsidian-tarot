// Live check: a 500-character question on the stage header. DISPOSABLE WORLD ONLY.
//
//   PW_CORE=<path to playwright-core> CHROMIUM=<chrome.exe> node tests/integration/long-question.probe.mjs

import path from "node:path";
import { EVIDENCE, ID, STAGE, begin, clearTable, clickConsole, createRun, dialogClick, ev, settle, snapshot, stage } from "./harness.mjs";

const run = createRun("long-question");
const { check, login } = run;
const LONG = `${"What waits for us beyond the veil of the long night, and who shall answer for it? ".repeat(7)}`.slice(0, 500).trimEnd();
const header = (c) => ev(c, (sel) => {
  const h = document.querySelector(`${sel} .sot-question`);
  const btn = document.querySelector(`${sel} [data-action="toggleQuestion"]`);
  const lineHeight = parseFloat(getComputedStyle(h).lineHeight);
  return {
    lines: Math.round(h.getBoundingClientRect().height / lineHeight),
    truncated: h.scrollHeight > h.clientHeight + 1,
    // Unclamped text overflows its own line boxes by a few pixels (tall serif glyphs), so "shown in
    // full" is judged by the clamp being off and the box holding every line.
    clampOn: getComputedStyle(h).overflow === "hidden",
    fullTextInDom: h.textContent.length,
    toggle: btn ? { label: btn.textContent.trim(), expanded: btn.getAttribute("aria-expanded") } : null,
    focusOnToggle: document.activeElement === btn
  };
}, STAGE);

try {
  const gm = await login("Gamemaster");
  await clearTable(gm);
  const a = await login("PlayerA");
  const b = await login("PlayerB");

  await begin(gm, { layoutId: "four-cardinals", question: LONG });
  const snap = await snapshot(a);
  check("Q1", "a 500-character question is accepted and published in full", snap.phase === "active" && snap.publicQuestion.length === LONG.length, { length: snap.publicQuestion?.length });

  const clamped = { head: await header(a), st: await stage(a) };
  check("Q2", "on the stage it is cut to two lines with an ellipsis and a Show full question control; the full text stays in the page for screen readers", clamped.head.lines === 2 && clamped.head.truncated && clamped.head.fullTextInDom === LONG.length && clamped.head.toggle?.label === "Show full question" && clamped.head.toggle.expanded === "false", clamped.head);
  check("Q3", "the shortened header leaves the 2×2 spread fully visible without scrolling at 1366×768", clamped.st.content.scrollH <= clamped.st.content.clientH + 2, clamped.st.content);
  await a.page.screenshot({ path: path.join(EVIDENCE, "long-question-clamped.png") });

  // This Enter is PlayerA's first gesture on the page, so it also unlocks browser audio.
  await a.page.focus(`${STAGE} [data-action="toggleQuestion"]`);
  await a.page.keyboard.press("Enter");
  await settle(600);
  const open = { head: await header(a), st: await stage(a), b: await header(b) };
  check("Q4", "keyboard: Enter expands it in full for this player only, focus stays on the control, cards remain reachable by scrolling", open.head.lines > 2 && !open.head.clampOn && open.head.toggle?.label === "Show less" && open.head.toggle.expanded === "true" && open.head.focusOnToggle && open.b.lines === 2 && open.st.content.scrollW <= open.st.content.clientW + 1, { a: open.head, b: open.b, content: open.st.content });
  check("Q4b", "that first key press also unlocked audio and removed the Enable Sound prompt without swallowing the press", await ev(a, (sel) => game.audio.locked === false && !document.querySelector(`${sel} [data-action="enableSound"]`), STAGE));
  await a.page.screenshot({ path: path.join(EVIDENCE, "long-question-expanded.png") });

  await clickConsole(gm, "revealNext");
  await settle(1500);
  check("Q5", "the player's choice survives a reveal re-render", (await header(a)).toggle?.label === "Show less" && (await header(b)).lines === 2);

  await clickConsole(gm, "save");
  await settle(1500);
  const journal = await ev(a, (id) => game.journal.filter((j) => j.getFlag(id, "sessionId")).map((j) => ({ name: j.name, text: j.pages.contents[0].text.content })).at(-1), ID);
  check("Q6", "saved journal: entry name shortened to 80 characters with an ellipsis, full question in the page", journal.name.length <= 80 && journal.name.endsWith("…") && journal.text.includes(LONG), { name: journal.name, nameLength: journal.name.length });

  await clickConsole(gm, "end");
  await dialogClick(gm, "end");
  await settle(1500);
  await ev(gm, async (id) => { for (const j of game.journal.filter((j) => j.getFlag(id, "sessionId"))) await j.delete(); }, ID);

  await begin(gm, { layoutId: "single-omen", question: "A short question" });
  const short = await ev(a, (sel) => ({ toggle: !!document.querySelector(`${sel} [data-action="toggleQuestion"]`), clamped: document.querySelector(`${sel} .sot-question`).classList.contains("sot-clamped") }), STAGE);
  check("Q7", "a short question has no ellipsis and no toggle", !short.toggle && !short.clamped, short);
  await clickConsole(gm, "end");
  await dialogClick(gm, "end");
  await settle(1200);
} catch (err) {
  check("FATAL", "probe ran to completion", false, { message: String(err?.stack ?? err).slice(0, 1200) });
} finally {
  await run.finish("results-long-question.json");
}
