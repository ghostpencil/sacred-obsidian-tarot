# Release verification: 0.1.0 (Slice 4, gate C)

Recorded 2026-12-20. This document covers local verification only. **Nothing here was run on The
Forge, in Apple Safari, or by a person listening to the audio.** Those items are listed at the
end and stay unverified until someone does them.

## Environment

| Item | Value |
|---|---|
| Foundry core | 14 build 371, self-hosted (`node main.mjs`), disposable world `tarot-spike` with stub system `spike-blank` |
| Accounts | Gamemaster, GM2, AssistantGM (Assistant GM), TrustedC (Trusted Player), PlayerA, PlayerB (Players); one browser context each |
| Chromium | 156.0.8078.4 (Playwright build 1248), headless |
| Firefox | 150.0.2 (Playwright build 1522), headless |
| WebKit | 26.4 (Playwright build 2287, Windows), headless. Not Safari: this build has no Web Audio, see below |
| Real browser | Chrome 159 via the Claude in Chrome extension: one manual pass in Slice 3; not repeated for Slice 4 (no visual changes) |
| Node | 25.8.2 (`node --test`) |

## Results

| Run | Chromium | Firefox | WebKit |
|---|---|---|---|
| Unit tests (`npm test`) | 137/137 | n/a | n/a |
| `slice2.probe.mjs`: authority, privacy, recovery | 29/29 | 29/29 | not run |
| `slice3.probe.mjs`: full ceremony | 49/49 | 49/49 | 43/49 (all 6 failures are audio, see below; run before the End-clears change) |
| `long-question.probe.mjs` | 8/8 | 8/8 | not run |
| `slice4.probe.mjs`: GM race, no scene and shortcuts, slow link, end-save preference, disable/re-enable | 25/25 | 24/24 (slow-link timing is Chromium-only) | not run |
| **Installed by Foundry from the public GitHub manifest URL**, then `slice3` + `slice4` | 49/49, 25/25 | — | — |
| Uninstalled, then world load (GM and player) | 2/2 (local-manifest install, before the End-clears change) | — | — |

Results files: `tests/integration/results-*.json`, kept locally only because they contain local machine paths (engine in the file name, Chromium unsuffixed). Screenshots: `tests/integration/evidence/` (`firefox/` and `webkit/` subfolders). All test data is fictional.

### WebKit

Playwright's Windows WebKit has no Web Audio API. Foundry core itself fails to load without it (`Can't find variable: BiquadFilterNode`). The harness stubs the missing classes for WebKit only. With that stub, every layout, privacy, keyboard, inspect, save, end and fallback check passed. The six failures (A28b, A24b, A27, A27b, A35, ERR) are all `AudioContext` missing. This says nothing about Safari's audio. It does show that the stage keeps working when a browser cannot play sound at all.

## Acceptance matrix

| ID | Result | Evidence |
|---|---|---|
| A01 | Pass | unit `deck.test.mjs`; package verifier decodes all 46 images at 1024×1536 and byte-compares the 23 PNGs with the approved originals |
| A02 | Pass | unit `shuffle`, `ceremony-machine` |
| A03 | Pass | slice3 A03a/A03b |
| A04 | Pass | slice3 A04 |
| A05 | Pass | slice2 A05a–c |
| A06 | Pass | slice2 A06, A06b (server refuses Player and Trusted Player writes) |
| A07 | Pass | slice2 A07 |
| A08 | Pass | slice2 A08, slice3 A08 |
| A09 | Pass | slice2 A09 |
| A10 | Pass | slice3 A10, A10b |
| A11 | Pass | slice2 A11, slice3 A11, A11b |
| A12 | Pass | slice3 A12 |
| A13 | Pass | slice2 A13, A13b; slice3 A13 |
| A14 | Pass | slice3 A14, A14b |
| A15 | Pass | slice3 A15 |
| A16 | Pass | slice3 A16, A16b |
| A17 | Pass | slice3 A17, A17b, A17c |
| A18 | Pass | slice3 A18 |
| A19 | Pass | slice2 A19; unit controller tests |
| A20 | Pass | unit `snapshot-store` (rejected write) |
| A21 | Pass | slice2 A21 |
| A22 | Pass | slice2 A22, slice3 A22 |
| A23 | Pass | unit `snapshot-store` (duplicate, out-of-order, reordered keys) |
| A24 | Pass (Chromium, Firefox) | slice3 A24a–e |
| A25 | Pass | slice2 A25a/b |
| A26 | Pass | slice2 A26a/b; slice4 R01/R02 (two GMs writing at the same instant, 10 of 10 races consistent) |
| A27 | Pass (Chromium, Firefox) | slice3 A27, A27b, A27c |
| A28 | Pass | slice3 A28, A28b |
| A29 | Pass | slice3 A29, A29b |
| A30 | Pass | slice3 A30a–d, long-question Q1–Q7 |
| A31 | Pass | slice3 A31, A31b, A31c |
| A32 | Pass | slice3 A32; unit corrupt-data tests |
| A33 | Pass | slice3 A33 |
| A34 | Pass | slice3 A34 |
| A35 | Pass | slice2 A35a–c, slice3 A35, A35b, A35c; slice4 E01–E05 (End and Abandon clear the table, revealed cards included; the GM's save preference Ask, Always or Never is honoured; a player joining afterwards receives no card) |
| A36 | Pass | slice2 A36a/b |
| A37 | Pass | slice2 A37 |
| A38 | Pass | slice2 A38, slice3 A38, slice4 D03/D07 |
| A39 | Pass (self-hosted) | slice3 A39; package installed by Foundry from the public GitHub manifest URL, files byte-identical to the build. **Forge not tested** |
| A40 | Pass | slice2 A40; unit projection allowlist tests |
| A41 | Pass (local, plus simulated slow link) | slice3 A41: a player downloads only the back and the revealed faces. slice4 T01 (150 ms latency, 4 Mbit/s): name appeared 29 ms after the GM's click, face image after 964 ms (379 KB WebP). **Real remote timing not measured** |
| A42 | Pass | slice4 D00–D08 (disable mid-reading, journal readable while disabled, re-enable, abandon, fresh reading); uninstall through Foundry setup, world loads cleanly; reinstall restores the module |

## Defect found and fixed in Slice 4

**Two GMs writing at the same instant left every client out of step with the server.** One GM revealed while another confirmed Abandon. Both writes carried the same revision, and the server kept the later one. Clients, though, accepted whichever arrived first and then ignored the second as "not newer". In 6 of 6 live races, the server held the ended reading while every client still showed it active, and the first GM's console believed it was still in control. Only a reload recovered.

Fix (`scripts/core/snapshot-store.mjs`, `scripts/foundry/public-state-store.mjs`): a value delivered by Foundry's own change event is in server order. A same-revision value from that source whose content differs therefore replaces the current one. Identical content, in any key order, is still ignored, so no cue repeats. Older revisions are still never accepted. Five unit tests cover this. Afterwards, 16 of 16 live races (6 + 10) ended with every client matching the server. In every live race the Abandon happened to reach the server last; the opposite order is covered by the unit tests only.

## Limitation found and addressed: no active scene

Foundry core ignores scene-control tool clicks while no canvas is ready (`client/applications/ui/scene-controls.mjs`, `#onChangeTool`: `if ( !canvas.ready ) return;`). With no active scene, the module's eye (GM console) and gem (reopen stage) toolbar buttons are visible but do nothing. New readings still open on every player's screen.

At the owner's request, the module now registers two keyboard shortcuts that work without a canvas: **Shift+O** reopens the stage, and **Shift+G** opens the GM console (restricted to GMs and Assistant GMs). Neither collides with a core Foundry 14 binding or a browser-reserved combination, and both can be changed in Configure Controls. slice4 K01–K03 covers them. The macros in the quick guide remain an alternative.

## Owner decision implemented: End clears the table

Ending or abandoning a reading now publishes an ended state with the spread's outline only: no card identity, orientation or question. Validation refuses any ended state that still carries one. Saving happens before the table is cleared, governed by the world setting **When a reading ends**: Ask each time (default), Always save to the journal, or Never save.

## Package

`python tools/build-release.py` builds `dist/sacred-obsidian-tarot-v0.1.0.zip` (92 files, 78.9 MB, sha256 `f869870a65281acf1ff3a76b9f1314550847ac5e52dd5b037ad1083eb9a0757f`) and verifies it:
- every file is on an allowlist, with `module.json` at the ZIP root;
- every manifest reference, relative import and template path resolves, and there are no external URLs or imports;
- the deck has 22 unique ids, every image decodes at the approved size, and the PNGs are byte-identical to the originals;
- every audio file is Ogg;
- every script passes `node --check`.

A deliberately broken copy (stray file, truncated WebP, missing cue, syntax error) was rejected with all four problems named.

The package contains the 23 approved PNGs (69 MB) as fallback and source of truth beside the 9.5 MB of WebP copies. Players download only the WebP files they are shown. The PNGs only add to install size.

The PNGs stay in the package at the owner's request.

## Published (owner approved)

- Repository: https://github.com/ghostpencil/sacred-obsidian-tarot (public). Code is MIT; art, card texts and audio are all rights reserved (see `LICENSE`). Commits use the GitHub no-reply address. Raw test logs, spike results, the offline prototype and `dist/` are not committed.
- Release v0.1.0: https://github.com/ghostpencil/sacred-obsidian-tarot/releases/tag/v0.1.0, with `sacred-obsidian-tarot-v0.1.0.zip` and `module.json`.
- Manifest URL: `https://github.com/ghostpencil/sacred-obsidian-tarot/releases/latest/download/module.json`. Fetched anonymously (HTTP 200); the downloaded ZIP's hash equals the build.

## Not verified: needs the owner

1. **The Forge** (the real target): install from the manifest URL above, then a multiplayer session with real remote players.
2. **Apple Safari** on macOS or iOS (not available on this machine).
3. **Listening to the audio mix** (draft cues, never auditioned by a person).
4. **Visual sign-off of the WebP copies** against the PNGs.
5. **Upgrade path**: only one version exists, so upgrading from 0.1.0 to a later version is untested.
6. Owner decision still open: keywords-only on the stage, with significance in the enlarged view.

## Later: owner report on The Forge (2026-12-22)

The owner installed and used **v0.2.0 on The Forge** and reports that everything works. This is
the owner's report from real use, not a scripted run: the probes above have not been run against
The Forge. Item 1 above is closed on that basis; Safari and listening to the effect cues remain open.
