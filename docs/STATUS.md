# Project status — resume here

Last updated: 2026-12-22. **v0.2.1 published on GitHub** (owner approved; reversal-chance setting, default 33%). Owner reports 0.2.0 working on The Forge. Earlier releases remain available for rollback. Read this first in a new session, then `CLAUDE.md`, `docs/BEHAVIOR_CONTRACT.md`, `docs/adr/ADR-0001-slice0-findings.md` and `docs/RELEASE_VERIFICATION.md`.

## Where things stand

| Slice | State |
|---|---|
| 0 Discovery | Done. ADR-0001 approved by owner (gate A) |
| 1 Core and unit tests | Done |
| 2 Multiplayer vertical slice | Built and passing locally; owner reports it working on The Forge (2026-12-22) |
| 3 Full ceremony | Done, passing locally |
| 4 Release | **v0.2.1 published** (owner approved): public repo https://github.com/ghostpencil/sacred-obsidian-tarot. Owner reports v0.2.0 working on The Forge (2026-12-22). **Still open**: Safari, listening to the effect cues |

Verified on Foundry **14.371** self-hosted, in headless Chromium 156, Firefox 150 and WebKit 26.4 (non-audio only), plus one earlier manual pass in real Chrome 159. Foundry installed the module from the public GitHub manifest URL and the probes pass on that copy. **The Forge** (the real target): the owner reports v0.2.0 working there in use (2026-12-22). That is the owner's report, not a scripted run; no probe has run against The Forge.

Last results (0.1.1, 2026-12-21): 150 unit tests; slice2 29/29, slice3 50/50, long-question 8/8 and slice4 33/33 (12 races) in Chromium; the same in Firefox (slice4 32/32); a manual pass in real Chrome. 0.1.0 results are in `docs/RELEASE_VERIFICATION.md`.

## 0.2.1 changes (reversal chance, owner decision 2026-12-22)

- World setting `reversalChance` (`"25"` | `"33"` | `"50"`, default `"33"`; `REVERSAL_CHANCES` in `ceremony-machine.mjs`). The draft must carry it (`INVALID_REVERSAL_CHANCE`); the private state keeps it so clarifiers use the chance the reading began with; a kept state without it (0.2.0 and earlier) draws at 50%. `randomOrientation(rng, chance)` reverses when the RNG value is in the top `chance` of [0, 1), so 50% matches the old split. Never in the public snapshot. Like every world setting its value reaches all clients; it reveals no card. The console label reads "Allow reversed cards (N%)" and re-renders when the setting changes.
- Default behaviour change: random reversals drop from 50% to 33% (owner decision, after comparing with physical-deck practice).
- Probe fix: `slice2.probe.mjs` counted only `the-*` face images, so with the full-deck default its A41a check (and the before-reveal "no face fetched" check) missed Minor Arcana. It now matches any face except the back.
- Checked: 180 unit tests; Chromium: pools 16/16 (adds R01–R04: setting registered, console label follows it, an ordinary player's write is refused by the server, chance absent from the snapshot), slice2 29/29, slice3 50/50, long-question 8/8, slice4 33/33; Firefox: pools 16/16, slice2 29/29.

## 0.2.0 changes (Minor Arcana, owner decisions 2026-12-22)

- **Deck 2.0.0: 78 cards.** The 56 supplied Minor Arcana records were appended verbatim after the 22 majors (sortOrder 22–77); majors are byte-identical to deck 1.0.0 (`fixtures/deck-1.0.0.json` pins them in a test). Minor records carry `arcana: "minor"`, `suit`, `rank`, `traditionalEquivalent`; majors have no `arcana` and count as major. Edition "Major and Minor Arcana", description updated (owner approved). Text, keywords, meanings and effect families ship exactly as supplied (owner decision; only existing sounds are used).
- **Pools.** `POOLS = ["full", "major"]`, default `full` (owner decision). The draft must name one (`INVALID_POOL`); random draws, prepared choices (`CARD_NOT_IN_POOL`) and clarifiers use it; the private state keeps `pool`, never projected or archived. A kept state without `pool` (0.1.x) is treated as major. Resume refuses an unknown pool.
- **Console.** New **Deck** select under Spread; prepared and clarifier lists use `<optgroup>`s: Major Arcana, then each suit ace to king (`cardGroups`).
- **Images (owner decision: option a).** Minor PNG originals are git-ignored and not packaged; they live in the working tree at `assets/decks/sacred-obsidian/cards/*-of-<suit>.png` (copied from the owner's package, checksums verified) and nowhere else in the repo. `runtime.json` lists them in `originalsNotPackaged`; the stage then has no PNG fallback for them (a failed WebP shows the name frame). `build-runtime-images.py` now keeps existing derivatives unless `--force`. Package: 149 files, 104.7 MB.
- Deck version 1.0.0 → 2.0.0 means a reading begun on 0.1.x cannot be resumed after updating (it can be saved or abandoned): the release notes say to finish readings first.
- Checked: 168 unit tests; live in Chromium: slice2 29/29, slice3 50/50, long-question 8/8, slice4 33/33, new `pools.probe.mjs` 12/12; Firefox: pools 12/12, slice3 50/50; release build/verify; console checked in real Chrome.
- Owner reports it working on The Forge (2026-12-22). Not checked: Safari.

## 0.1.2 changes

- **New ambience** (owner decision and audition, 2026-12-21): `assets/audio/ambient-crystal.ogg` is now the owner's Suno track "Vibrating Crystals" (Pro plan, owner holds rights). The untouched MP3 is kept locally in `source-audio/`, git-ignored because it embeds the owner's Suno account name (checksum pinned in the script; the shipped Ogg carries no tags). `python tools/build-ambient.py` rebuilds the loop: cut at 27 s, last 3 s equal-power crossfaded onto the start, -3.8 dB to about -20 LUFS like the old drone, Ogg Vorbis q5, 48 kHz. The seam has a ~9 dB "breath" the owner accepted. `tools/generate-audio.py` no longer writes the ambient and keeps its catalog entry. Same file name, so no code changed. Checked: 150 unit tests, release build/verify (MP3 not in the ZIP), slice3 50/50 in Chromium.

## 0.1.1 changes (owner's first table test, 2026-12-21)

- **Console close button fixed.** `#run` disabled every button in the window, header included, and the re-render never redraws the header. It now disables only `.sot-console` buttons and re-enables them in `finally`.
- **Click to reveal** (owner decision): the conducting GM's face-down stage cards are buttons (`revealCard` → `controller.reveal`). `controller.controls(sessionId)` is true from the moment a step is being published, because the stage renders during the write, before control is adopted.
- **Names only under cards** (owner decision). Position is in `data-label`, the tooltip and the enlarged view; orientation, keywords and significance are in the enlarged view. `.sot-table` is the scroll area (`PARTS.scrollable` keeps its position across reveals); the toolbar and enlarged view stay fixed. Narrow windows wrap smaller cards.
- **Resume** (owner decisions: this GM browser only; keep every step automatically). `scripts/foundry/private-keep.mjs` stores the private state in `localStorage` (`sacred-obsidian-tarot.private.<world>.<user>`). The controller saves `[previous, next]` before each write and `[next]` after it, so a crash mid-write still resumes. It resumes only if the kept state projects to exactly what the table shows, and forgets the copy on End, Abandon, or when another GM ends the reading. Ready auto-resumes; the detached console also has a Resume button.
- **Finding, 2026-12-21, Foundry 14.371:** a player's client received a GM-only (`ownership.default: 0`) journal entry with its flags, and a GM's `scope: "user"` setting, both at world load and via a `Setting` `get` socket request. Nothing private may be stored in any Foundry document or setting.
- **Race fix:** when an Abandon and a newer Reveal arrive back to back, the stage's close finished after the reopen. Live changes are now handled one at a time, and reopening waits for a pending close. This was the first live occurrence of "Reveal reaches the server last".

## Slice 4 changes

- **Bug fixed:** two GMs writing at the same instant left clients disagreeing with the server. `snapshot-store.receive(raw, { fromStorage: true })` now lets a same-revision value from Foundry's onChange replace the current one when its content differs.
- **End clears the table** (owner decision): ended and abandoned states keep the outline only, with no cards and no question; validation enforces it. World setting `endSave` (`ask` | `always` | `never`) decides saving to the journal first, for both End and Abandon (`scripts/core/end-policy.mjs`, `scripts/foundry/gm-settings.mjs`).
- **Shortcuts** (owner decision): Shift+O reopens the stage and Shift+G opens the GM console. They work with no active scene, where core ignores toolbar clicks.
- PNGs stay in the package (owner decision).
- `tools/build-release.py` builds and verifies `dist/sacred-obsidian-tarot-v<version>.zip` and `dist/module.json`.
- `README.md` (public), `LICENSE` (MIT code; `assets/` all rights reserved), `CHANGELOG.md`, `docs/QUICK_GUIDE.md`, `docs/RELEASE_VERIFICATION.md`; the handoff README moved to `docs/HANDOFF.md`.
- Probes take `BROWSER=chromium|firefox|webkit`; new `tests/integration/slice4.probe.mjs` (`RACES=n` sets the race count).

## Releasing a new version

1. Bump `version` and the `download` URL's tag in `module.json`, then update `CHANGELOG.md`.
2. Run `npm test` and the live probes.
3. Run `python tools/build-release.py`.
4. Commit and push, then `gh release create v<version> dist/sacred-obsidian-tarot-v<version>.zip dist/module.json`. The manifest URL always points at the latest release.

Git identity for this repo is set locally to the GitHub no-reply address. Keep it that way.

## Owner decisions so far

- Target: The Forge, latest stable Foundry (14.371 at the time).
- Architecture per ADR-0001: one world-scope setting holds the public snapshot; native `onChange` is the only live signal; no module socket; private state in GM browser memory only.
- Assistant GMs get the GM console and recovery, same as full Gamemasters.
- Public question limit: 500 characters. Journal entry names are shortened to 80; the full question is in the page body. On the stage, a question over 120 characters is cut to two lines with an ellipsis and a per-player "Show full question" / "Show less" control.
- Forge check happens at the end, not per slice.
- Use the Claude in Chrome extension for local visual checks alongside the scripted probes.
- Hosting: public GitHub repo `ghostpencil/sacred-obsidian-tarot` with release assets. Licence: MIT for code, `assets/` all rights reserved. Commits use the GitHub no-reply email. Public repo leaves out raw test logs, spike results, the prototype and `dist/`; the GM's first name is not used in public docs. Publish as is, despite Warhammer 40,000 terms in card names (README disclaims affiliation).
- No-scene launcher: yes (keyboard shortcuts). Keep the PNGs in the package. End clears the table, saving per GM preference.
- 2026-12-21: only the card name under each card; scroll when the reading outgrows the window; GM can click a face-down card to reveal it; a reading in progress is kept automatically in the GM's own browser and resumes there, including in a later session.

## Open questions for the owner

1. Visual sign-off on the WebP runtime copies. Deleting `assets/decks/sacred-obsidian/runtime.json` reverts to the PNGs.
2. Nobody has listened to the audio mix in play. The owner auditioned the new ambient loop on its own (2026-12-21); the effect cues are still unheard drafts.
3. The stage shows keywords only; significance text is in the enlarged view. Acceptable?

## Not yet tested

Safari; audible audio; real remote-network timing; upgrading from 0.1.0 to 0.1.1 through Foundry's Update button; resume across a real server restart (tested across page reloads only).

## How to run things

Unit tests: `npm test`. Package: `python tools/build-release.py [--manifest-url URL --download-url URL]` (needs Pillow and Node).

Live checks need the disposable Foundry instance (never the real data folder, which holds v11 worlds):

```
cd "%LOCALAPPDATA%\Programs\Foundry Virtual Tabletop\resources\app"
node main.mjs --dataPath=D:/foundry-tarot-spike-data --port=30123 --noupnp --headless --world=tarot-spike --hostname=localhost
```

It takes about 20 seconds to start. After stopping it, wait about 15 seconds before restarting, or it refuses with a stale lock. The repo is junctioned into it as `Data\modules\sacred-obsidian-tarot`, so code changes are live after a browser reload. Install tests remove and recreate that junction (`cmd /c rmdir` removes the link only; `mklink /J` restores it). Accounts (no passwords): Gamemaster, GM2, AssistantGM, TrustedC, PlayerA, PlayerB. Stop the server when finished.

```
set PW_CORE=<dir>\node_modules\playwright-core
set CHROMIUM=%LOCALAPPDATA%\ms-playwright\chromium-1248\chrome-win64\chrome.exe
set BROWSER=chromium            (or firefox / webkit)
node tests/integration/slice2.probe.mjs
node tests/integration/slice3.probe.mjs
node tests/integration/long-question.probe.mjs
node tests/integration/slice4.probe.mjs
node tests/integration/pools.probe.mjs
```

`playwright-core` 1.60.0 is in a temporary folder. If it is gone, reinstall it with `npm install playwright-core@1.60.0` in any scratch directory, then `npx playwright-core install firefox webkit`. Run the probes one after another, not together (they share accounts).

Rebuild WebP copies: `python tools/build-runtime-images.py` (needs Pillow; originals are verified unchanged).

## Layout

- `scripts/core/` pure logic, no Foundry: deck, shuffle, layouts, ceremony-machine (private state), public-projection, snapshot-store, ceremony-controller, cues, prefs, archive-html, asset-paths
- `scripts/foundry/` adapters: bootstrap, authority, public-state-store, prefs-store, audio, journal-archive
- `scripts/ui/` stage-view (pure), player-stage, gm-controller; `templates/`, `styles/ceremony.css`, `lang/en.json`
- `tests/unit/` Node test runner; `tests/integration/` live probes, `harness.mjs`, `evidence/` screenshots, `results-*.json`
- `tools/` build-runtime-images, build-release, audio generation; `dist/` built package
- `spike/slice0/` the discovery probe and its results (not production)

## Known pitfall: never re-render the stage on audio unlock

A player's first key press unlocks browser audio. Re-rendering the stage at that moment replaces the focused control between keydown and keypress and swallows the press. `bootstrap.mjs` therefore only removes the Enable Sound button from the page.

## Known test pitfalls

- Privacy checks must only count traffic from the start of the reading under test. The saved journal footer prints the deck name ("…The Emperor's Tarot"), which produced false "leak" failures before the checks were tightened. (Ended readings no longer carry cards, so the old "tombstone at login" cause is gone.)
- With the end-save preference on Always there is no "End without Saving" button, so `clearTable` would jam. slice4 resets the preference to Ask at start.
- Race tests must dispatch clicks in-page. If the other GM's write lands first, the console legitimately redraws without the button being clicked.
- Firefox logs a rejected write as a bare "Error"; read the error's message before filtering.
