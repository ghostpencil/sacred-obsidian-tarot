# Project status — resume here

Last updated: 2026-12-20, Slice 4 local work done. Read this first in a new session, then `CLAUDE.md`, `docs/BEHAVIOR_CONTRACT.md`, `docs/adr/ADR-0001-slice0-findings.md` and `docs/RELEASE_VERIFICATION.md`.

## Where things stand

| Slice | State |
|---|---|
| 0 Discovery | Done. ADR-0001 approved by owner (gate A) |
| 1 Core and unit tests | Done |
| 2 Multiplayer vertical slice | Built and passing locally. Owner deferred the Forge check to the end, so gate B is not formally closed |
| 3 Full ceremony | Done, passing locally |
| 4 Release | **Local work done** (owner said "let's continue" after the Slice 4 question). Acceptance matrix passes locally; package built, installed from a manifest URL, uninstalled. **Gate C open**: Forge, Safari, listening and owner decisions remain. Nothing published |

Verified on Foundry **14.371** self-hosted, in headless Chromium 156, Firefox 150 and WebKit 26.4 (non-audio only), plus one earlier manual pass in real Chrome 159. **Nothing has been run on The Forge**, which is the real target.

Last results: 129 unit tests; slice2 29/29, slice3 49/49, long-question 8/8 and slice4 17/17 in Chromium; the same in Firefox (slice4 16/16); slice3 43/49 in WebKit (audio only); installed package slice3 49/49 and slice4 17/17. Details in `docs/RELEASE_VERIFICATION.md`.

## Slice 4 changes

- **Bug fixed:** two GMs writing at the same instant left clients disagreeing with the server. `snapshot-store.receive(raw, { fromStorage: true })` now lets a same-revision value from Foundry's onChange replace the current one when its content differs.
- `tools/build-release.py` builds and verifies `dist/sacred-obsidian-tarot-v<version>.zip` and `dist/module.json`.
- `docs/QUICK_GUIDE.md` (also shipped in the ZIP), `CHANGELOG.md`, `docs/RELEASE_VERIFICATION.md`.
- Probes take `BROWSER=chromium|firefox|webkit`; new `tests/integration/slice4.probe.mjs` (`RACES=n` sets the race count).

## Owner decisions so far

- Target: The Forge, latest stable Foundry (14.371 at the time).
- Architecture per ADR-0001: one world-scope setting holds the public snapshot; native `onChange` is the only live signal; no module socket; private state in GM browser memory only.
- Assistant GMs get the GM console and recovery, same as full Gamemasters.
- Public question limit: 500 characters. Journal entry names are shortened to 80; the full question is in the page body. On the stage, a question over 120 characters is cut to two lines with an ellipsis and a per-player "Show full question" / "Show less" control.
- Forge check happens at the end, not per slice.
- Use the Claude in Chrome extension for local visual checks alongside the scripted probes.

## Open questions for the owner

1. **Hosting** for the release (`module.json` + ZIP need public https URLs for the Forge). Also `authors`, `url` and `license` for `module.json`. Publishing needs owner approval.
2. **No active scene:** core ignores toolbar clicks with no canvas, so the eye and gem launchers do nothing. Macros work and are documented. Add a launcher that doesn't need the canvas (for example a configurable keybinding)?
3. Package includes the 69 MB of approved PNGs as fallback (ZIP 78.9 MB). Keep, or ship WebP only (about 10 MB, losing the fallback)?
4. Visual sign-off on the WebP runtime copies. Deleting `assets/decks/sacred-obsidian/runtime.json` reverts to the PNGs.
5. Nobody has listened to the audio mix.
6. Should the last ended reading's revealed cards be cleared from the world setting at End? They currently stay until the next reading begins (already public data).
7. The stage shows keywords only; significance text is in the enlarged view. Acceptable?

## Not yet tested

Forge install and behaviour; Safari; audible audio; real remote-network timing; upgrading from 0.1.0 to a later version; a live race where the Reveal (not the Abandon) reaches the server last (unit-tested only).

## How to run things

Unit tests: `npm test`. Package: `python tools/build-release.py [--manifest-url URL --download-url URL]` (needs Pillow and Node).

Live checks need the disposable Foundry instance (never the real data folder, which holds v11 worlds):

```
cd "%LOCALAPPDATA%\Programs\Foundry Virtual Tabletop\resources\app"
node main.mjs --dataPath=D:/foundry-tarot-spike-data --port=30123 --noupnp --headless --world=tarot-spike --hostname=localhost
```

It takes about 20 seconds to start. After stopping it, wait about 15 seconds before restarting, or it refuses with a stale lock. The repo is junctioned into it as `Data\modules\sacred-obsidian-tarot`, so code changes are live after a browser reload. The install test removed and recreated that junction (`cmd /c rmdir` removes the link only; `mklink /J` restores it). Accounts (no passwords): Gamemaster, GM2, AssistantGM, TrustedC, PlayerA, PlayerB. Stop the server when finished.

```
set PW_CORE=<dir>\node_modules\playwright-core
set CHROMIUM=%LOCALAPPDATA%\ms-playwright\chromium-1248\chrome-win64\chrome.exe
set BROWSER=chromium            (or firefox / webkit)
node tests/integration/slice2.probe.mjs
node tests/integration/slice3.probe.mjs
node tests/integration/long-question.probe.mjs
node tests/integration/slice4.probe.mjs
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

- Privacy checks must only count traffic from the start of the reading under test. Every client receives the previous ended reading's revealed cards at login, and the saved journal footer prints the deck name ("…The Emperor's Tarot"); both produced false "leak" failures before the checks were tightened.
- Race tests must dispatch clicks in-page. If the other GM's write lands first, the console legitimately redraws without the button being clicked.
- Firefox logs a rejected write as a bare "Error"; read the error's message before filtering.
