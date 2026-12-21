# Project status — resume here

Last updated: 2026-12-20, v0.1.0 published on GitHub. Read this first in a new session, then `CLAUDE.md`, `docs/BEHAVIOR_CONTRACT.md`, `docs/adr/ADR-0001-slice0-findings.md` and `docs/RELEASE_VERIFICATION.md`.

## Where things stand

| Slice | State |
|---|---|
| 0 Discovery | Done. ADR-0001 approved by owner (gate A) |
| 1 Core and unit tests | Done |
| 2 Multiplayer vertical slice | Built and passing locally. Owner deferred the Forge check to the end, so gate B is not formally closed |
| 3 Full ceremony | Done, passing locally |
| 4 Release | **v0.1.0 published** (owner approved): public repo https://github.com/ghostpencil/sacred-obsidian-tarot and release v0.1.0. **Gate C still open**: Forge, Safari, listening and visual sign-off remain |

Verified on Foundry **14.371** self-hosted, in headless Chromium 156, Firefox 150 and WebKit 26.4 (non-audio only), plus one earlier manual pass in real Chrome 159. Foundry installed the module from the public GitHub manifest URL and the probes pass on that copy. **Nothing has been run on The Forge**, which is the real target.

Last results: 137 unit tests; slice2 29/29, slice3 49/49, long-question 8/8 and slice4 25/25 in Chromium; the same in Firefox (slice4 24/24); GitHub-installed copy slice3 49/49 and slice4 25/25. Details in `docs/RELEASE_VERIFICATION.md`.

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

## Open questions for the owner

1. Visual sign-off on the WebP runtime copies. Deleting `assets/decks/sacred-obsidian/runtime.json` reverts to the PNGs.
2. Nobody has listened to the audio mix.
3. The stage shows keywords only; significance text is in the enlarged view. Acceptable?

## Not yet tested

Forge install and behaviour (manifest URL is ready); Safari; audible audio; real remote-network timing; upgrading from 0.1.0 to a later version; a live race where the Reveal (not the Abandon) reaches the server last (unit-tested only).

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
