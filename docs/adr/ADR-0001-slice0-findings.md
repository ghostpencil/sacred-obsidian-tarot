# ADR-0001 — Slice 0 findings and architecture decision

Status: **approved by owner 2026-12-20 (gate A)** — Slice 1 may start. Owner decisions since: Assistant GMs are offered the GM launcher and abandoned-session recovery, same as full Gamemasters (decision 6); public question limit is 500 characters (first set to 160, raised by the owner the same day); journal entry names are shortened to 80 characters with the full question in the page body.
Date: 2026-12-20

## 1. What was tested, and on what

| Item | Value |
|---|---|
| Foundry core | **14.371** (generation 14, build 371, stable), the copy installed on the development machine |
| Server | Run headless on Node 25.8.2 from the installed app, `localhost:30123`, UPnP off |
| Data | Isolated folder `D:\foundry-tarot-spike-data` (own Config/Data/Logs). The real Foundry data folder and its two v11 worlds were only read, never opened or written |
| World / system | Disposable world `tarot-spike` on an empty stub system `spike-blank` (no game system involved) |
| Accounts | Gamemaster (GM), PlayerA and PlayerB (role PLAYER), GM2 (second full GM) |
| Clients | Four separate Chromium 1248 headless sessions, one per account, driven by `spike/slice0/probe.mjs` |
| Evidence | `spike/slice0/results.json` (raw output of the run) |

The spike module (`spike/slice0/module/`) is a throwaway probe, not production code.

**Target (owner, 2026-12-20):** The Forge, latest stable Foundry. foundryvtt.com/releases lists 14.371 (2026-11-26) as the newest stable, so the tested build matches the target build. The tests below ran self-hosted; **nothing has been run on Forge yet.**

Forge-specific points to prove before gate B is accepted:
- Install path: Forge Import Wizard or a custom manifest URL (no Bazaar listing without owner approval).
- Asset URLs: Forge serves module files from its own asset CDN, so every image, audio and template path must be module-relative and resolved through Foundry, never hard-coded to the game origin.
- Payload: 65.8 MB of source PNGs counts against Forge storage and player download time, which makes the Slice 3 WebP derivatives more valuable.
- Accounts: Forge signs players in with Forge accounts, so the scripted `/join` login in `probe.mjs` will probably not work there. Expect a short manual console checklist on a disposable Forge world (GM write seen by a player; player write refused) rather than the automated run.
- Which core build the Forge game is actually set to; Forge lets each game choose.

## 2. Findings

| # | Question | Result on 14.371 |
|---|---|---|
| F1 | Does a GM write to a world-scope setting reach every client? | Yes. One `game.settings.set` produced exactly one `onChange` on GM, PlayerA and PlayerB, each with the identical object and the writer's user ID as third argument |
| F2 | Can an ordinary player write it? | No, and the **server** refuses. Five routes tried from PlayerA: `game.settings.set`, `Setting#update`, and raw `modifyDocument` update / create / delete requests that skip all client-side checks. All rejected with `User PlayerA lacks permission to … Setting`. Value and revision unchanged on every client; no client received a change event |
| F3 | Who can write? | `SETTINGS_MODIFY` is granted to roles 3 and 4 (Assistant GM, Gamemaster) by default. It is a world-configurable permission, so a world could grant it lower |
| F4 | Are module sockets safe as commands? | No. A PlayerA message on `module.<id>` claiming GM role was delivered to the GM and PlayerB. The handler received a sender ID that was not the GM's (not cross-checked against PlayerA's ID in this run), but any player can emit |
| F5 | Late join | PlayerB logged in after revision 2 was written: value present at `ready`, zero change events fired |
| F6 | Player reload | Same: latest value at `ready`, zero change events |
| F7 | GM reload | In-memory private state is gone; public snapshot unchanged on all clients |
| F8 | Private state leakage | A canary string held only in GM browser memory was absent from every WebSocket frame the GM sent (96), every frame the players received (124 / 67), the players' DOM, their settings store and localStorage |
| F9 | Second GM | GM2 could overwrite the setting. No native single-controller lock exists |
| F10 | Journal archive | Entry created with `ownership.default = OBSERVER`: PlayerA can see the entry and read the page text (page ownership inherits, `-1`). PlayerA's raw update and delete were refused by the server. Without an explicit ownership the default is `0` (players cannot see it). Updating the same page a second time left one entry |
| F11 | Scene-control launcher | In v14 `getSceneControlButtons` receives an **object keyed by control name**, tools are also an object. A tool with `visible: game.user.isGM` was absent for PlayerA (not registered, not in DOM); an always-visible tool rendered for both |
| F12 | ApplicationV2 + Handlebars | Works. Opening twice gave one instance and one DOM node; it re-rendered to the new revision after a GM write; closing on PlayerA did not affect PlayerB |
| F13 | Local audio | `foundry.audio.AudioHelper.play(data, false)` plays locally and sends no `playAudio` socket frame. Before a user gesture `game.audio.locked` is true and playback is queued, not rejected; after a click it returned a playing `Sound` with `stop` and `fade`. Core volume settings unchanged |

Source reading (`common/documents/setting.mjs`) agrees with F2/F3: world-scope setting create, update and delete all go through one permission function requiring `SETTINGS_MODIFY`.

## 3. Decision

1. **Transport and store:** one world-scope, non-config setting holding the allowlisted public snapshot, registered with type `Object`. Native `onChange` is the only live signal. End writes a tombstone at a higher revision.
2. **No module socket.** F1 makes an invalidation socket unnecessary and F4 shows it is an open channel. The production manifest will not declare `socket`.
3. **Authority:** the server's `SETTINGS_MODIFY` check is the authorization. The controller UI is shown only when `game.user.isGM`; that is presentation, not security.
4. **Permission guard:** at startup, if the world grants `SETTINGS_MODIFY` to a role below Assistant GM, warn the GM and refuse to begin a reading, since players could then write the public state.
5. **Private state:** GM browser memory only (F7, F8). After a GM reload the reading can only be archived and/or abandoned, never regenerated.
   *Amended 2026-12-21 (owner decision, v0.1.1):* the private state is also kept in the conducting GM's own browser storage (`localStorage`), so a reload or later session in that browser resumes it. It is still never stored in the world: on Foundry 14.371, players' clients received GM-only journal entries (with flags) and other users' `scope: "user"` settings. A different browser still can only archive and/or abandon.
6. **Single controller:** `controllerId` in the snapshot plus a live re-read and revision check before every write. This is a courtesy lock between trusted GMs, not a guarantee (F9). Assistant GMs are treated as GMs for viewing but the launcher is offered to them only if the owner wants that (question 3 below).
7. **Readers:** hydrate at `ready` quietly; animate and play a cue only for an `onChange` whose revision is higher than the last rendered one (F5, F6).
8. **Archive:** one `JournalEntry` with `ownership.default = OBSERVER`, a module flag carrying the session ID, one text page. Repeat save updates that entry.
9. **Launcher:** scene-control tools using the v14 object shape, GM tool with `visible: game.user.isGM` and a reopen tool for everyone, plus a `game.modules.get(id).api` entry for macros as a fallback when the scene controls are unavailable.
10. **UI:** `HandlebarsApplicationMixin(ApplicationV2)`, fixed application ID for the singleton.
11. **Audio:** `AudioHelper.play(data, false)` on each client, triggered by the revision change, so no broadcast and no double cue. Show "Enable Sound" while `game.audio.locked`.
12. **Compatibility claim:** `minimum 14`, `verified 14.371` and nothing else until another build is tested live.
13. **Art:** source PNGs total 65.8 MB (about 3 MB a card). Runtime WebP derivatives are recommended in Slice 3 after visual comparison; originals stay untouched.

## 4. Risks and open items

| Risk | Handling |
|---|---|
| Forge behaves differently from self-hosted 14.371 | Same core build, but hosting is unproven. Repeat the write/deny/late-join checks on a disposable Forge world before Slice 2 is accepted. v13 is out of scope |
| Assistant GM and Trusted Player roles not exercised | Add both accounts to the probe in Slice 2 |
| Launcher with no active scene or canvas disabled | Not tested: the fresh v14 world already had a scene. Macro/API fallback covers it; verify in Slice 2 |
| Two GMs writing at the same moment | Slice 4: tested live; clients had diverged from the server. Fixed: a same-revision value from the setting's onChange (server order) replaces the current one. See `docs/RELEASE_VERIFICATION.md` |
| Headless Chromium only | Slice 4: Firefox 150 full pass; WebKit 26.4 (Windows, no Web Audio) passes all non-audio checks; simulated slow link measured. Still no Safari, no audible check, no real remote timing |
| Foundry warns below 1366×768 | The contract's 1280×720 target is below core's own minimum; layout will be built for 1280×720 but core shows its warning there |
| Module disable/uninstall, obsolete snapshot on re-enable | Slice 4: tested and passing locally (slice4 D00–D08, uninstall via setup) |
| Snapshot schema drift | `schemaVersion` checked on read; unknown versions render the safe empty state |

## 5. Executable test plan

- **Unit (Slice 1, `node --test`):** manifest validation; shuffle with injected RNG; prepared-selection validation; reveal, clarifier, finish, abandon transitions; stale revision and duplicate rejection; public projection key allowlist with private canaries; archive projection.
- **Live (Slice 2 onward):** `spike/slice0/probe.mjs` becomes `tests/integration/` and is extended per acceptance IDs A05–A09, A13, A19–A26, A33–A36, A40 against the real module, with Assistant GM and Trusted Player accounts added.
- **Manual (gate C):** real browsers, audible audio, viewport and keyboard checks, Forge or chosen host install.

## 6. Reproducing the spike

```
cd "<Foundry install>\resources\app"
node main.mjs --dataPath=D:/foundry-tarot-spike-data --port=30123 --noupnp --headless --world=tarot-spike
# second terminal, from the repo
$env:PW_CORE="<path>\node_modules\playwright-core"; $env:CHROMIUM="<path>\chrome.exe"
node spike/slice0/probe.mjs
```

The disposable accounts have no passwords; run the server only while testing. `D:\foundry-tarot-spike-data` can be deleted at any time.
