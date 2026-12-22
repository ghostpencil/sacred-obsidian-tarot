import test from "node:test";
import assert from "node:assert/strict";
import { validateDeck } from "../../scripts/core/deck.mjs";
import { begin, reveal, addClarifier, end } from "../../scripts/core/ceremony-machine.mjs";
import { projectPublic, projectArchive, abandonSnapshot, idleSnapshot } from "../../scripts/core/public-projection.mjs";
import { planCue, AMBIENT_CUE } from "../../scripts/core/cues.mjs";
import { DEFAULT_PREFS, normalizePrefs, cueVolume, motionAllowed } from "../../scripts/core/prefs.mjs";
import { renderArchiveHtml, archiveTitle, MAX_TITLE_LENGTH } from "../../scripts/core/archive-html.mjs";
import { createAssetPaths } from "../../scripts/core/asset-paths.mjs";
import { LATER, NOW, loadManifest, readJson, seeded } from "./helpers.mjs";

const deck = validateDeck(loadManifest());
const draft = (over = {}) => ({
  deckId: "sacred-obsidian", pool: "full", reversalChance: "33", layoutId: "threefold", publicQuestion: "Whither?", mode: "prepared", reversalsEnabled: true,
  showSignificance: true, effectsEnabled: true, soundsEnabled: true,
  selections: [
    { slotId: "s1", cardId: "the-inquisitor", orientation: "upright" }, // fate
    { slotId: "s2", cardId: "the-daemon", orientation: "reversed" }, // corruption
    { slotId: "s3", cardId: "the-reaper", orientation: "upright" } // death
  ],
  ...over
});
const start = (over) => begin(draft(over), deck, { sessionId: "sess-1", controllerId: "gm-1", baseRevision: 0, now: NOW, rng: seeded(1) }).state;
const cmd = (s, extra) => ({ sessionId: s.sessionId, revision: s.revision, ...extra });
const turn = (s, slotId) => reveal(s, cmd(s, { slotId }), { now: LATER }).state;

// ------------------------------------------------------------------ cues (A24, B03, B07)

test("begin plans one deal cue, starts ambience and a deal effect", () => {
  assert.deepEqual(planCue(idleSnapshot(0), projectPublic(start()), deck), { cue: "deal", ambient: "start", effect: { kind: "deal" } });
  assert.deepEqual(planCue(null, projectPublic(start()), deck).cue, "deal");
});

test("reveal plans the card's family cue and names the slot", () => {
  const s0 = start();
  const s1 = turn(s0, "s2");
  assert.deepEqual(planCue(projectPublic(s0), projectPublic(s1), deck), { cue: "corruption", ambient: "keep", effect: { kind: "reveal", slotId: "s2", family: "corruption" } });
  const s2 = turn(s1, "s3");
  assert.equal(planCue(projectPublic(s1), projectPublic(s2), deck).cue, "death");
});

test("every family used by the deck maps to a cue that exists in the audio catalog", () => {
  const cues = new Set(readJson("assets", "audio", "catalog.json").cues.map((c) => c.id));
  assert.ok(cues.has(AMBIENT_CUE));
  for (const card of deck.cards) {
    const s0 = begin(draft({ mode: "prepared", layoutId: "single-omen", selections: [{ slotId: "s1", cardId: card.id, orientation: "upright" }] }), deck, { sessionId: "x", controllerId: "g", baseRevision: 0, now: NOW, rng: seeded(1) }).state;
    const plan = planCue(projectPublic(s0), projectPublic(turn(s0, "s1")), deck);
    assert.ok(cues.has(plan.cue), `${card.id} -> ${plan.cue}`);
  }
});

test("a clarifier plans one deal cue for its slot", () => {
  const s0 = start();
  const s1 = addClarifier(s0, cmd(s0, { cardId: "the-warp" }), deck, { now: LATER, rng: seeded(1) }).state;
  assert.deepEqual(planCue(projectPublic(s0), projectPublic(s1), deck), { cue: "deal", ambient: "keep", effect: { kind: "deal", slotId: "c1" } });
});

test("end and abandon plan the closing cue and stop ambience", () => {
  const s0 = start();
  const ended = projectPublic(end(s0, cmd(s0), { now: LATER }).state);
  assert.deepEqual(planCue(projectPublic(s0), ended, deck), { cue: "close", ambient: "stop", effect: null });
  const abandoned = abandonSnapshot(projectPublic(s0), { now: LATER }).snapshot;
  assert.deepEqual(planCue(projectPublic(s0), abandoned, deck), { cue: "close", ambient: "stop", effect: null });
});

test("GM toggles: sounds off plans no cue or ambience; effects off plans no effect", () => {
  const quiet = start({ soundsEnabled: false });
  assert.deepEqual(planCue(null, projectPublic(quiet), deck), { cue: null, ambient: "stop", effect: { kind: "deal" } });
  assert.equal(planCue(projectPublic(quiet), projectPublic(turn(quiet, "s1")), deck).cue, null);
  const still = start({ effectsEnabled: false });
  assert.deepEqual(planCue(null, projectPublic(still), deck), { cue: "deal", ambient: "start", effect: null });
  assert.equal(planCue(projectPublic(still), projectPublic(turn(still, "s1")), deck).effect, null);
});

test("nothing is planned without a usable snapshot or when nothing was active", () => {
  assert.deepEqual(planCue(null, null, deck), { cue: null, ambient: "stop", effect: null });
  assert.deepEqual(planCue(idleSnapshot(1), idleSnapshot(2), deck), { cue: null, ambient: "stop", effect: null });
  const s0 = start();
  const ended = projectPublic(end(s0, cmd(s0), { now: LATER }).state);
  assert.deepEqual(planCue(idleSnapshot(0), ended, deck), { cue: null, ambient: "stop", effect: null }, "no closing sound for a reading this client never saw");
});

// ------------------------------------------------------------------ local preferences (B04, B07, A27, A29)

test("preferences default to a quiet 30% and normalise bad input", () => {
  assert.deepEqual(DEFAULT_PREFS, { muted: false, volume: 0.3, reducedMotion: false });
  assert.deepEqual(normalizePrefs(undefined), DEFAULT_PREFS);
  assert.deepEqual(normalizePrefs("junk"), DEFAULT_PREFS);
  assert.deepEqual(normalizePrefs({ muted: 1, volume: 7, reducedMotion: "yes", extra: true }), { muted: false, volume: 1, reducedMotion: false });
  assert.deepEqual(normalizePrefs({ muted: true, volume: -3, reducedMotion: true }), { muted: true, volume: 0, reducedMotion: true });
  assert.equal(normalizePrefs({ volume: NaN }).volume, 0.3);
  assert.equal(normalizePrefs({ volume: 0.65 }).volume, 0.65);
});

test("cue volume follows the local slider; ambience is quieter; mute silences", () => {
  const prefs = normalizePrefs({ volume: 0.5 });
  assert.equal(cueVolume(prefs, "divine"), 0.5);
  assert.ok(cueVolume(prefs, AMBIENT_CUE) < cueVolume(prefs, "divine"));
  assert.ok(cueVolume(prefs, AMBIENT_CUE) > 0);
  assert.equal(cueVolume(normalizePrefs({ muted: true, volume: 1 }), "divine"), 0);
  assert.equal(cueVolume(normalizePrefs({ volume: 0 }), AMBIENT_CUE), 0);
});

test("A29: motion needs the GM's effects on, the player's preference off and no system reduced-motion", () => {
  const on = { effectsEnabled: true };
  assert.equal(motionAllowed(DEFAULT_PREFS, on, false), true);
  assert.equal(motionAllowed({ ...DEFAULT_PREFS, reducedMotion: true }, on, false), false);
  assert.equal(motionAllowed(DEFAULT_PREFS, on, true), false);
  assert.equal(motionAllowed(DEFAULT_PREFS, { effectsEnabled: false }, false), false);
  assert.equal(motionAllowed(DEFAULT_PREFS, undefined, false), false);
});

// ------------------------------------------------------------------ archive HTML (B05, A33)

test("archive title uses the question, else a dated default", () => {
  const snap = projectPublic(turn(start(), "s1"));
  assert.equal(archiveTitle(projectArchive(snap, deck, { now: LATER })), "Whither?");
  const untitled = projectPublic(turn(start({ publicQuestion: "" }), "s1"));
  assert.equal(archiveTitle(projectArchive(untitled, deck, { now: LATER })), "Sacred Obsidian Reading — 2026-12-20");
});

test("a long question is shortened for the journal entry name but printed whole in the page", () => {
  const long = "Why ".repeat(124) + "now?"; // 500 characters
  assert.equal(long.length, 500);
  const archive = projectArchive(projectPublic(turn(start({ publicQuestion: long }), "s1")), deck, { now: LATER });
  const title = archiveTitle(archive);
  assert.equal(title.length <= MAX_TITLE_LENGTH, true);
  assert.ok(title.endsWith("…"));
  assert.ok(long.startsWith(title.slice(0, -1)));
  assert.ok(renderArchiveHtml(archive).includes(long));
});

test("archive HTML lists revealed cards with orientation and public meaning only", () => {
  const snap = projectPublic(turn(turn(start(), "s1"), "s2"));
  const html = renderArchiveHtml(projectArchive(snap, deck, { now: LATER }));
  assert.match(html, /Past/);
  assert.match(html, /The Inquisitor/);
  assert.match(html, /The Daemon/);
  assert.match(html, /Reversed/);
  assert.ok(html.includes(deck.getCard("the-inquisitor").significance));
  assert.ok(html.includes(deck.getCard("the-daemon").reversedKeywords[0]));
  assert.equal(html.includes(deck.getCard("the-daemon").significance), false, "no upright significance for a reversed card");
  for (const canary of ["The Reaper", "the-reaper", "prepared", "gm-1"]) assert.equal(html.includes(canary), false, `leaked ${canary}`);
  assert.match(html, /2\.0\.0/);
  assert.match(html, /2026-12-20/);
});

test("archive HTML escapes everything it prints", () => {
  const snap = projectPublic(turn(start({ publicQuestion: `<img src=x onerror="alert(1)"> & "quotes"` }), "s1"));
  const html = renderArchiveHtml(projectArchive(snap, deck, { now: LATER }));
  assert.equal(html.includes("<img"), false);
  assert.equal(html.includes("onerror=\""), false);
  assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &quot;quotes&quot;"));
});

test("A16: with significance off the archive HTML carries no meanings", () => {
  const snap = projectPublic(turn(start({ showSignificance: false }), "s1"));
  const html = renderArchiveHtml(projectArchive(snap, deck, { now: LATER }));
  const card = deck.getCard("the-inquisitor");
  assert.match(html, /The Inquisitor/);
  assert.equal(html.includes(card.significance), false);
  assert.equal(html.includes(card.keywords[0]), false);
});

test("an archive with nothing revealed says so", () => {
  const html = renderArchiveHtml(projectArchive(projectPublic(start()), deck, { now: LATER }));
  assert.match(html, /No cards were revealed/);
});

// ------------------------------------------------------------------ asset paths (B07)

test("asset paths use the approved PNGs by default", () => {
  const paths = createAssetPaths("modules/x/deck", deck);
  assert.equal(paths.back, "modules/x/deck/cards/card-back.png");
  assert.equal(paths.face("the-fool"), "modules/x/deck/cards/the-fool.png");
  assert.equal(paths.original("the-fool"), "modules/x/deck/cards/the-fool.png");
  assert.equal(paths.face("nope"), null);
});

test("runtime derivatives replace only the files they list; originals stay reachable", () => {
  const paths = createAssetPaths("modules/x/deck", deck, { derivatives: { "cards/the-fool.png": "runtime/the-fool.webp", "cards/card-back.png": "runtime/card-back.webp" } });
  assert.equal(paths.face("the-fool"), "modules/x/deck/runtime/the-fool.webp");
  assert.equal(paths.back, "modules/x/deck/runtime/card-back.webp");
  assert.equal(paths.face("the-saint"), "modules/x/deck/cards/the-saint.png");
  assert.equal(paths.original("the-fool"), "modules/x/deck/cards/the-fool.png");
});

test("a card whose original is not packaged has no fallback, so a failed image goes straight to the plain frame", () => {
  const paths = createAssetPaths("modules/x/deck", deck, {
    derivatives: { "cards/ace-of-blades.png": "runtime/ace-of-blades.webp", "cards/the-fool.png": "runtime/the-fool.webp" },
    originalsNotPackaged: ["cards/ace-of-blades.png"]
  });
  assert.equal(paths.face("ace-of-blades"), "modules/x/deck/runtime/ace-of-blades.webp");
  assert.equal(paths.original("ace-of-blades"), null);
  assert.equal(paths.original("the-fool"), "modules/x/deck/cards/the-fool.png");
  const odd = createAssetPaths("modules/x/deck", deck, { derivatives: {}, originalsNotPackaged: "cards/the-fool.png" });
  assert.equal(odd.original("the-fool"), "modules/x/deck/cards/the-fool.png", "a malformed list is ignored");
});

test("unsafe or malformed derivative entries are ignored", () => {
  for (const bad of [{ derivatives: { "cards/the-fool.png": "../../evil.webp" } }, { derivatives: { "cards/the-fool.png": "https://cdn.example/x.webp" } }, { derivatives: { "cards/the-fool.png": 5 } }, { derivatives: "x" }, null, "junk"]) {
    assert.equal(createAssetPaths("modules/x/deck", deck, bad).face("the-fool"), "modules/x/deck/cards/the-fool.png");
  }
});
