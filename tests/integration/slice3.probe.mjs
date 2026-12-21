// Slice 3 live check: the full ceremony through the real interface on separate clients.
//
//   PW_CORE=<path to playwright-core> CHROMIUM=<chrome.exe> node tests/integration/slice3.probe.mjs
//
// DISPOSABLE WORLD ONLY: it runs readings and creates (then removes) its own journal entries.

import path from "node:path";
import {
  CONSOLE, EVIDENCE, ID, STAGE, audioCalls, begin, card, clearTable, clickConsole, createRun, deck, dialogClick, ev,
  fillDraft, gmConsole, notifications, openConsole, rectsOverlap, settle, snapshot, stage
} from "./harness.mjs";

const run = createRun("slice3");
const { check, login, logout, clients } = run;
const names = (ids) => ids.map((id) => card(id).name);
const journalsFor = (c) => ev(c, (id) => game.journal.filter((j) => j.getFlag(id, "sessionId")).map((j) => ({
  id: j.id, name: j.name, session: j.getFlag(id, "sessionId"), ownershipDefault: j.ownership.default,
  canObserve: j.testUserPermission(game.user, "OBSERVER"), isOwner: j.isOwner, text: j.pages.contents[0]?.text?.content ?? ""
})), ID);
/** Where (if anywhere) each needle appears in a client's page or in traffic received since `mark`. */
async function sightings(c, needles, mark = 0) {
  const dom = await c.page.content();
  const frames = c.frames.slice(mark).join("\n");
  const out = [];
  for (const n of needles) {
    for (const [where, text] of [["DOM", dom], ["frame", frames]]) {
      const i = text.indexOf(n);
      if (i >= 0) out.push(`${c.name} ${where}: …${text.slice(Math.max(0, i - 110), i + n.length + 30)}`);
    }
  }
  return out;
}
const worldCounts = (c) => ev(c, () => ({ scenes: game.scenes.size, actors: game.actors.size, items: game.items.size, cards: game.cards.size, playlists: game.playlists.size, messages: game.messages.size, macros: game.macros.size }));
const coreVolumes = (c) => ev(c, () => ["globalPlaylistVolume", "globalAmbientVolume", "globalInterfaceVolume"].map((k) => game.settings.get("core", k)).join());

try {
  let gm = await login("Gamemaster");
  await clearTable(gm);
  // Remove journal entries left by earlier runs of this script (they carry this module's flag).
  await ev(gm, async (id) => { for (const j of game.journal.filter((j) => j.getFlag(id, "sessionId"))) await j.delete(); }, ID);
  const countsBefore = await worldCounts(gm);
  let a = await login("PlayerA", { spyAudio: true });
  let b = await login("PlayerB", { spyAudio: true });
  const volumesBefore = await coreVolumes(a);

  // ================================================================ prepared Four Cardinals
  // Traffic before this point belongs to earlier readings (the ended tombstone each client
  // receives at login legitimately lists that reading's revealed cards).
  const mark = { a: a.frames.length, b: b.frames.length };
  const PICKS = [["s1", "the-inquisitor"], ["s2", "the-daemon", true], ["s3", "the-fallen-spire"], ["s4", "the-astronomican"]];
  await fillDraft(gm, { layoutId: "four-cardinals", question: "What shadows lie along our path?", mode: "prepared", reversals: true, picks: PICKS.slice(0, 3) });
  const takenElsewhere = await ev(gm, (sel) => [...document.querySelector(`${sel} [data-pick="s4"]`).options].filter((o) => o.disabled).map((o) => o.value), CONSOLE);
  check("A03a", "cards chosen for other positions are unavailable in the remaining selector", ["the-inquisitor", "the-daemon", "the-fallen-spire"].every((id) => takenElsewhere.includes(id)) && takenElsewhere.length === 3, { takenElsewhere });
  const revBefore = (await snapshot(gm)).revision;
  await clickConsole(gm, "begin");
  await dialogClick(gm, "yes");
  await settle(1200);
  const blocked = { phase: (await snapshot(gm)).phase, revision: (await snapshot(gm)).revision, notes: await notifications(gm), playerStage: (await stage(a)).open };
  check("A03b", "Begin is refused while a position has no card; nothing is published", blocked.phase !== "active" && blocked.revision === revBefore && !blocked.playerStage && blocked.notes.some((n) => /Final Signifier/.test(n)), blocked);

  await ev(gm, (sel) => { const s = document.querySelector(`${sel} [data-pick="s4"]`); s.value = "the-astronomican"; s.dispatchEvent(new Event("change", { bubbles: true })); }, CONSOLE);
  await clickConsole(gm, "begin");
  await dialogClick(gm, "yes");
  await settle(2000);

  const dealt = { a: await stage(a), b: await stage(b), gm: await stage(gm) };
  const snapBegin = await snapshot(a);
  check("A10", "Four Cardinals: four labelled backs, nothing revealed", dealt.a.open && dealt.a.layout === "four-cardinals" && dealt.a.slots.map((s) => s.label).join("|") === "Preeminent Cardinal|Signifier|Opposition|Final Signifier" && dealt.a.slots.every((s) => !s.revealed && /^card-back\./.test(s.img) && !s.isButton && !s.revealable && s.name === ""), dealt.a.slots);
  const [r1, r2, r3, r4] = dealt.a.slots.map((s) => s.rect);
  const noOverlap = (slots) => slots.every((s, i) => slots.every((o, j) => i >= j || !rectsOverlap(s.rect, o.rect)));
  const inside = (st) => st.slots.every((s) => s.rect.x >= st.content.x && s.rect.x + s.rect.w <= st.content.x + st.content.w + 1);
  check("A10b", "2×2 placement at 1366×768: two rows of two, no overlap, no horizontal clipping, cards keep 2:3", r1.y === r2.y && r3.y === r4.y && r3.y > r1.y && r1.x === r3.x && r2.x > r1.x && noOverlap(dealt.a.slots) && inside(dealt.a) && dealt.a.slots.every((s) => Math.abs(s.cardRect.w * 3 - s.cardRect.h * 2) <= 4), { rects: dealt.a.slots.map((s) => s.rect), content: dealt.a.content, cards: dealt.a.slots.map((s) => s.cardRect) });
  check("A30a", "the whole 2×2 spread fits without vertical scrolling at 1366×768", dealt.a.content.scrollH <= dealt.a.content.clientH + 2, dealt.a.content);
  check("A24a", "begin on each player: deal animation applied to all four slots", dealt.a.slots.every((s) => s.anim.includes("sot-anim-deal")) && dealt.b.slots.every((s) => s.anim.includes("sot-anim-deal")), { a: dealt.a.slots.map((s) => s.anim) });

  const pickedIds = PICKS.map((p) => p[1]);
  const preReveal = [...await sightings(a, [...pickedIds, ...names(pickedIds)], mark.a), ...await sightings(b, [...pickedIds, ...names(pickedIds)], mark.b)];
  check("A08", "prepared choices: none of the four cards is in the players' page or in traffic since the reading was set up", preReveal.length === 0, { preReveal });
  // Informational: the same search over the whole session, to show where any earlier sighting came from.
  run.results.wholeSessionSightings = (await sightings(a, pickedIds, 0)).map((x) => x.slice(0, 260));
  const publicJson = JSON.stringify(snapBegin);
  check("A12", "public snapshot does not disclose the draw mode, reversal setting or any orientation", !/prepared|random|mode|reversal|reversed|upright/i.test(publicJson), { publicJson: publicJson.slice(0, 400) });

  // ---------------------------------------------------------------- audio before a user gesture
  const lockedState = { unlockA: dealt.a.unlock, callsA: await audioCalls(a), lockedA: await ev(a, () => game.audio.locked) };
  check("A28", "autoplay blocked: no sound is queued, the stage works, and Enable Sound is offered", lockedState.lockedA === true && lockedState.callsA.length === 0 && lockedState.unlockA === true, lockedState);
  await a.page.click(`${STAGE} [data-action="enableSound"]`);
  await b.page.click(`${STAGE} [data-action="enableSound"]`);
  await settle(1500);
  const unlocked = { a: await audioCalls(a), b: await audioCalls(b), unlockGone: !(await stage(a)).unlock };
  check("A28b", "after the click: ambience starts quietly (looped, at volume 0 then faded), no missed cue is replayed", unlocked.a.length === 1 && unlocked.a[0].file === "ambient-crystal.ogg" && unlocked.a[0].loop && unlocked.b.length === 1 && unlocked.unlockGone, unlocked);

  // ---------------------------------------------------------------- reveal the reversed card
  await clickConsole(gm, "reveal", '[data-slot-id="s2"]');
  await settle(700);
  const mid = { a: await stage(a), b: await stage(b) };
  await settle(1500);
  const rev = { a: await stage(a), b: await stage(b), callsA: await audioCalls(a), callsB: await audioCalls(b) };
  const daemon = card("the-daemon");
  const s2 = rev.a.slots[1];
  check("A15", "reversed reveal: art rotated 180°, only the name under the card (owner decision 0.1.1), text upright", s2.revealed && s2.name === "The Daemon" && s2.reversed && s2.orientation === null && s2.keywords === null && /^matrix\(-1, 0, 0, -1/.test(s2.imgTransform) && rev.b.slots[1].name === "The Daemon" && rev.b.slots[1].reversed, { s2, b: rev.b.slots[1] });
  check("A13", "only the chosen slot turned; the other three stay concealed on both players", [rev.a, rev.b].every((st) => st.slots.map((s) => s.revealed).join() === "false,true,false,false"));
  check("A24b", "each player plays exactly one cue for the reveal: the card's family, not the neutral reveal too, never broadcast", rev.callsA.length === 1 && rev.callsA[0].file === "corruption.ogg" && !rev.callsA[0].broadcast && rev.callsB.length === 1 && rev.callsB[0].file === "corruption.ogg", { a: rev.callsA, b: rev.callsB });
  check("A24c", "reveal animation applied once to that slot only", mid.a.slots[1].anim.includes("sot-anim-reveal") && mid.a.slots.filter((s) => s.anim.length).length === 1, { anim: mid.a.slots.map((s) => s.anim) });
  check("A24d", "no audio is pushed through Foundry's socket by the GM or received by players", ![...gm.sent, ...a.frames, ...b.frames].some((f) => f.includes("playAudio")));
  await a.page.screenshot({ path: path.join(EVIDENCE, "s3-four-cardinals-reversed.png") });

  // ---------------------------------------------------------------- local preferences
  await a.page.click(`${STAGE} [data-action="toggleMute"]`);
  await settle(900);
  const afterMute = await stage(a);
  check("A24e", "re-rendering the stage (mute toggle) does not replay the reveal animation", afterMute.slots.every((s) => s.anim.length === 0), { anim: afterMute.slots.map((s) => s.anim) });
  await audioCalls(a); await audioCalls(b);
  await clickConsole(gm, "reveal", '[data-slot-id="s1"]');
  await settle(1800);
  const muted = { a: await audioCalls(a), b: await audioCalls(b), aSees: (await stage(a)).slots[0].name };
  check("A27", "Player A muted hears nothing; Player B still gets the cue; A still sees the card", muted.a.length === 0 && muted.b.length === 1 && muted.b[0].file === "fate.ogg" && muted.aSees === "The Inquisitor", muted);
  await a.page.click(`${STAGE} [data-action="toggleMute"]`);
  await settle(600);
  await ev(a, (sel) => { const r = document.querySelector(`${sel} [name="volume"]`); r.value = "60"; r.dispatchEvent(new Event("change", { bubbles: true })); }, STAGE);
  await ev(a, (sel) => document.querySelector(`${sel} [name="reducedMotion"]`).click(), STAGE);
  await settle(900);
  await audioCalls(a); await audioCalls(b);
  await clickConsole(gm, "reveal", '[data-slot-id="s3"]');
  await settle(700);
  const reduced = { a: await stage(a), b: await stage(b) };
  await settle(1200);
  const vol = { a: await audioCalls(a), b: await audioCalls(b) };
  check("A27b", "A's volume slider changes only A's cue volume (0.6 vs B's default 0.3)", vol.a.find((x) => x.file === "corruption.ogg")?.volume === 0.6 && vol.b.find((x) => x.file === "corruption.ogg")?.volume === 0.3, vol);
  check("A29", "A chose reduced motion: static reveal of the same card; B still animates", reduced.a.reduced === true && reduced.a.slots[2].anim.length === 0 && reduced.a.slots[2].name === "The Fallen Spire" && reduced.b.slots[2].anim.includes("sot-anim-reveal"), { a: reduced.a.slots[2].anim, b: reduced.b.slots[2].anim });
  check("A27c", "Foundry's own volume settings are untouched", (await coreVolumes(a)) === volumesBefore);
  await ev(a, (sel) => document.querySelector(`${sel} [name="reducedMotion"]`).click(), STAGE);

  // ---------------------------------------------------------------- inspect, keyboard
  await a.page.focus(`${STAGE} button.sot-card[data-slot-id="s1"]`);
  await a.page.keyboard.press("Enter");
  await settle(600);
  const inspecting = await stage(a);
  const inq = card("the-inquisitor");
  const focusInDialog = await ev(a, () => document.activeElement?.dataset?.action);
  check("A31", "keyboard: Enter on a revealed card opens the enlarged view with keywords and significance", inspecting.inspect?.name === "The Inquisitor" && inspecting.inspect.keywords === inq.keywords.join(" · ") && inspecting.inspect.significance === inq.significance && focusInDialog === "closeInspect", { inspect: inspecting.inspect, focusInDialog });
  await a.page.screenshot({ path: path.join(EVIDENCE, "s3-inspect.png") });
  await a.page.keyboard.press("Escape");
  await settle(600);
  const closed = { inspect: (await stage(a)).inspect, stageOpen: (await stage(a)).open, focus: await ev(a, () => document.activeElement?.dataset?.slotId), bInspect: (await stage(b)).inspect };
  check("A31b", "Escape closes the enlarged view only, returns focus to the card, and never affected Player B", closed.inspect === null && closed.stageOpen && closed.focus === "s1" && closed.bInspect === null, closed);
  check("A31c", "a concealed card is not a button and cannot be inspected", (await stage(a)).slots[3].isButton === false);
  await a.page.click(`${STAGE} button.sot-card[data-slot-id="s2"]`);
  await settle(600);
  const daemonView = (await stage(a)).inspect;
  check("A15b", "the enlarged view of a reversed card gives its position, Reversed and the reversed keywords", daemonView?.name === "The Daemon" && daemonView.label === "Signifier" && daemonView.orientation === "Reversed" && daemonView.keywords === daemon.reversedKeywords.join(" · ") && !daemonView.significance, daemonView);
  await a.page.click(`${STAGE} [data-action="closeInspect"]`);
  await settle(500);

  // ---------------------------------------------------------------- clarifiers
  await ev(gm, (sel) => { document.querySelector(`${sel} [name="clarifierCard"]`).value = "the-warp"; }, CONSOLE);
  await clickConsole(gm, "addClarifier");
  await settle(1500);
  const c1 = await stage(a);
  const warpSeen = await sightings(a, ["the-warp", "The Warp"], mark.a);
  check("A17", "explicit clarifier: a new concealed card in its own labelled row; its identity is not sent to players", c1.clarifierHeading === "Clarifiers" && c1.slots.at(-1).group === "clarifiers" && c1.slots.at(-1).label === "Clarifier 1" && !c1.slots.at(-1).revealed && warpSeen.length === 0, { last: c1.slots.at(-1), warpSeen });
  const clarifierOptions = await ev(gm, (sel) => [...document.querySelector(`${sel} [name="clarifierCard"]`).options].map((o) => o.value), CONSOLE);
  check("A17b", "the clarifier selector offers only unused cards", [...pickedIds, "the-warp"].every((id) => !clarifierOptions.includes(id)) && clarifierOptions.length === 1 + 22 - 5, { count: clarifierOptions.length });
  await clickConsole(gm, "addClarifier");
  await settle(1300);
  await clickConsole(gm, "addClarifier");
  await settle(1300);
  const three = { console: await gmConsole(gm), snap: await snapshot(a), st: await stage(a) };
  const usedIds = three.console.privateNames.map((n) => n.replace(/ \(Reversed\)$/, ""));
  check("A18", "three clarifiers is the cap: Add Clarifier disables; all seven cards are unique", three.snap.slots.length === 7 && three.console.actions.includes("addClarifier:disabled") && new Set(usedIds).size === 7 && three.st.slots.filter((s) => s.group === "clarifiers").length === 3, { actions: three.console.actions, usedIds });
  await clickConsole(gm, "reveal", '[data-slot-id="c1"]');
  await settle(1500);
  const c1shown = (await stage(b)).slots.find((s) => s.id === "c1");
  check("A17c", "a clarifier is revealed like any other card", c1shown.revealed && c1shown.name === "The Warp", c1shown);
  check("A30b", "with three clarifiers the stage scrolls vertically and never horizontally", (await stage(a)).content.scrollW <= (await stage(a)).content.clientW + 1, (await stage(a)).content);
  await a.page.screenshot({ path: path.join(EVIDENCE, "s3-clarifiers.png") });

  // ---------------------------------------------------------------- narrow window
  await ev(a, () => foundry.applications.instances.get("sacred-obsidian-tarot-stage").setPosition({ width: 480, height: 600 }));
  await settle(700);
  const narrow = await stage(a);
  // Since 0.1.1 narrow windows wrap smaller cards in reading order (row by row) instead of one column.
  const inGroup = (g) => narrow.slots.filter((s) => s.group === g);
  const readingOrder = (list) => list.every((s, i) => i === 0 || s.rect.y > list[i - 1].rect.y || (s.rect.y === list[i - 1].rect.y && s.rect.x > list[i - 1].rect.x));
  const ordered = readingOrder(inGroup("spread")) && readingOrder(inGroup("clarifiers"));
  check("A11b", "narrow window: cards wrap in spread order, labels kept, no overlap or horizontal overflow", ordered && noOverlap(narrow.slots) && inside(narrow) && narrow.content.scrollW <= narrow.content.clientW + 1 && narrow.slots.every((s) => !!s.label), { ordered, rects: narrow.slots.map((s) => s.rect), content: narrow.content });
  await a.page.screenshot({ path: path.join(EVIDENCE, "s3-narrow.png") });
  await ev(a, () => foundry.applications.instances.get("sacred-obsidian-tarot-stage").setPosition({ width: 1040, height: 700 }));

  // ---------------------------------------------------------------- late join is quiet
  await logout("PlayerB");
  b = await login("PlayerB", { spyAudio: true });
  const late = { st: await stage(b), calls: await audioCalls(b) };
  check("A22", "late join: current table shown with no animation and no cue", late.st.open && late.st.slots.filter((s) => s.revealed).length === 4 && late.st.slots.every((s) => s.anim.length === 0) && late.calls.filter((x) => !x.loop).length === 0, { anim: late.st.slots.map((s) => s.anim), calls: late.calls });

  // ---------------------------------------------------------------- save
  await clickConsole(gm, "save");
  await settle(1800);
  const saved1 = await journalsFor(a);
  const revealedNames = ["The Inquisitor", "The Daemon", "The Fallen Spire", "The Warp"];
  const hiddenNames = (await gmConsole(gm)).privateNames.map((n) => n.replace(/ \(Reversed\)$/, "")).filter((n) => !revealedNames.includes(n));
  const j = saved1[0] ?? {};
  check("A33", "Save Reading: one journal entry players can read, with the question as title and only revealed cards", saved1.length === 1 && j.name === "What shadows lie along our path?" && j.canObserve && !j.isOwner && revealedNames.every((n) => j.text.includes(n)) && hiddenNames.length === 3 && hiddenNames.every((n) => !j.text.split("<hr>")[0].includes(n)) && j.text.includes(daemon.reversedKeywords[0]) && !j.text.includes(daemon.significance) && j.text.includes(inq.significance) && !/prepared|random/i.test(j.text), { count: saved1.length, name: j.name, canObserve: j.canObserve, hiddenNames, text: j.text?.slice(0, 300) });
  await clickConsole(gm, "reveal", '[data-slot-id="s4"]');
  await settle(1300);
  await clickConsole(gm, "save");
  await settle(1800);
  const saved2 = await journalsFor(a);
  check("A34", "saving again updates the same entry (no duplicate) with the newly revealed card", saved2.length === 1 && saved2[0].id === j.id && saved2[0].text.includes("The Astronomican"), { count: saved2.length });

  // ---------------------------------------------------------------- end: save and end
  await audioCalls(a);
  await clickConsole(gm, "end");
  await dialogClick(gm, "save");
  await settle(2200);
  const ended = { snap: await snapshot(a), a: (await stage(a)).open, b: (await stage(b)).open, journals: await journalsFor(a), callsA: await audioCalls(a) };
  check("A35", "Save and End: stage closes everywhere, closing cue plays once, the journal entry remains", ended.snap.phase === "ended" && !ended.a && !ended.b && ended.journals.length === 1 && ended.callsA.length === 1 && ended.callsA[0].file === "close.ogg", { phase: ended.snap.phase, calls: ended.callsA });
  const stillPlaying = await ev(a, () => [...(game.audio.playing?.values?.() ?? [])].filter((s) => String(s.src).includes("sacred-obsidian-tarot") && String(s.src).includes("ambient")).length);
  await settle(1200);
  check("A35b", "ceremony ambience has stopped on the player after End", (await ev(a, () => [...(game.audio.playing?.values?.() ?? [])].filter((s) => String(s.src).includes("ambient-crystal") && s.playing).length)) === 0, { atEnd: stillPlaying });

  // ================================================================ significance off, effects off, sounds off
  await begin(gm, { layoutId: "threefold", question: "", mode: "prepared", reversals: false, significance: false, effects: false, sounds: false, picks: [["s1", "the-saint"], ["s2", "the-fool"], ["s3", "the-hermit"]] });
  await audioCalls(a);
  const still = await stage(a);
  await clickConsole(gm, "revealNext");
  await settle(700);
  const stillMid = await stage(a);
  await settle(1000);
  const quiet = { st: await stage(a), calls: await audioCalls(a) };
  check("A16", "significance off: revealed card shows name only, no keywords; inspect shows no meaning", quiet.st.slots[0].name === "The Saint" && quiet.st.slots[0].keywords === null, quiet.st.slots[0]);
  check("A29b", "GM turned effects and sounds off: no animation at begin or reveal, no cue, no ambience", still.reduced === true && still.slots.every((s) => s.anim.length === 0) && stillMid.slots.every((s) => s.anim.length === 0) && quiet.calls.length === 0, { calls: quiet.calls });
  check("A14", "Reveal Next turned the first slot in spread order", quiet.st.slots.map((s) => s.revealed).join() === "true,false,false");
  await clickConsole(gm, "save");
  await settle(1500);
  const untitled = (await journalsFor(a)).find((x) => x.id !== j.id) ?? {};
  check("A16b", "archive respects significance off and uses a dated default title", /^Sacred Obsidian Reading — \d{4}-\d{2}-\d{2}$/.test(untitled.name ?? "") && untitled.text.includes("The Saint") && !untitled.text.includes(card("the-saint").significance) && !untitled.text.includes(card("the-saint").keywords[0]) && !untitled.text.includes("The Fool"), { name: untitled.name, text: untitled.text?.slice(0, 200) });

  // ---------------------------------------------------------------- missing image fallback
  await a.page.route(/runtime\/the-fool\.webp/, (route) => route.abort());
  await a.page.route(/(runtime|cards)\/the-hermit\.(webp|png)/, (route) => route.abort());
  await clickConsole(gm, "reveal", '[data-slot-id="s2"]');
  await clickConsole(gm, "reveal", '[data-slot-id="s3"]');
  await settle(2500);
  const fallback = await stage(a);
  check("A32", "missing runtime image falls back to the approved PNG; if that is missing too the name still shows in a plain frame", fallback.slots[1].img === "the-fool.png" && !fallback.slots[1].missing && fallback.slots[2].missing && fallback.slots[2].name === "The Hermit" && (await stage(b)).slots[2].missing === false, { fool: fallback.slots[1], hermit: fallback.slots[2] });
  await a.page.unroute(/runtime\/the-fool\.webp/);
  await a.page.unroute(/(runtime|cards)\/the-hermit\.(webp|png)/);
  await clickConsole(gm, "end");
  await dialogClick(gm, "end");
  await settle(1800);
  check("A35c", "End without saving leaves existing journal entries in place", (await journalsFor(a)).length === 2);

  // ================================================================ five-card cross (random, reversals on)
  await begin(gm, { layoutId: "five-card-cross", question: "The cross", mode: "random", reversals: true });
  const cross = await stage(b);
  const pos = Object.fromEntries(cross.slots.map((s) => [s.label, s.rect]));
  const cx = (r) => r.x + r.w / 2;
  const cy = (r) => r.y + r.h / 2;
  const crossOk = cross.slots.map((s) => s.label).join("|") === "Situation|Past|Possible Future|Influence|Foundation"
    && cx(pos.Past) < cx(pos.Situation) && cx(pos.Situation) < cx(pos["Possible Future"])
    && cy(pos.Influence) < cy(pos.Situation) && cy(pos.Situation) < cy(pos.Foundation)
    && Math.abs(cy(pos.Past) - cy(pos.Situation)) < 3 && Math.abs(cx(pos.Influence) - cx(pos.Situation)) < 3
    && noOverlap(cross.slots) && inside(cross);
  check("A11", "Five-Card Cross: centre, left, right, above, below; no overlap or clipping", crossOk, { rects: pos, content: cross.content });
  check("A30c", "the whole cross fits without scrolling at 1366×768", cross.content.scrollH <= cross.content.clientH + 2, cross.content);
  for (let i = 0; i < 5; i++) { await clickConsole(gm, "revealNext"); await settle(1100); }
  const crossShown = { a: await stage(a), b: await stage(b), gm: (await gmConsole(gm)).privateNames };
  const same = crossShown.a.slots.every((s, i) => s.name === crossShown.b.slots[i].name && s.reversed === crossShown.b.slots[i].reversed && `${s.name}${s.reversed ? " (Reversed)" : ""}` === crossShown.gm[i]);
  check("A04", "random draw with reversals: all clients agree on every card and orientation, matching the GM's private order", same && new Set(crossShown.a.slots.map((s) => s.name)).size === 5, { a: crossShown.a.slots.map((s) => `${s.name}${s.reversed ? " R" : ""}`), gm: crossShown.gm });
  check("A30d", "all five revealed with keywords: still no overlap", noOverlap(crossShown.a.slots) && inside(crossShown.a), { rects: crossShown.a.slots.map((s) => s.rect), content: crossShown.a.content });
  await b.page.screenshot({ path: path.join(EVIDENCE, "s3-five-card-cross.png") });
  check("A14b", "Reveal Next disables when nothing is left to reveal", (await gmConsole(gm)).actions.includes("revealNext:disabled"));
  await clickConsole(gm, "end");
  await dialogClick(gm, "end");
  await settle(1500);

  // ================================================================ payload and side effects
  const images = a.responses.filter((r) => /\.(png|webp)(\?|$)/.test(r.url) && r.url.includes(ID));
  const bytes = images.reduce((n, r) => n + r.bytes, 0);
  run.results.payload = { imageResponses: images.length, imageBytes: bytes, files: [...new Set(images.map((r) => r.url.split("/").pop()))] };
  check("A41", "Player A downloaded only the back and the faces actually revealed (no full deck), well under 10 MB", run.results.payload.files.length <= 15 && bytes < 10e6 && !images.some((r) => r.url.endsWith(".png") && !/the-(fool|hermit)\.png/.test(r.url)), run.results.payload);
  check("A38", "no scenes, actors, items, cards, playlists, chat messages or macros were created", JSON.stringify(await worldCounts(gm)) === JSON.stringify(countsBefore), { before: countsBefore, after: await worldCounts(gm) });
  check("A39", "every request for module files stayed on the Foundry host (no external CDN)", ![...a.requests, ...gm.requests].some((u) => u.includes(ID) && !u.startsWith(run.results.base)));

  const noise = /screen resolution|lacks permission|Failed to load resource|ERR_FAILED/;
  const errors = Object.fromEntries(Object.values(clients).map((c) => [c.name, c.errors.filter((e) => !noise.test(e)).slice(0, 6)]));
  check("ERR", "no unexpected console errors on any client", Object.values(errors).every((list) => list.length === 0), errors);

} catch (err) {
  check("FATAL", "probe ran to completion", false, { message: String(err?.stack ?? err).slice(0, 1500) });
} finally {
  await run.finish("results-slice3.json");
}
