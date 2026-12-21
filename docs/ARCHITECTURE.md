# Architecture decision proposal

## Independent engine
Native Foundry Cards can manage decks, hands, piles and shuffle, but creating private prepared stacks introduces another data model and possible visibility issues. Prefer simple data-driven engine without native Cards document mutation in v0.1. Native Cards import optional future work. Deck has validated ID, name, path, keywords, significance, reversed keywords and effect family. New deck registry entries should need only assets/data.

## Production layout (proposed)
- module.json, package.json, lang/
- assets/decks/sacred-obsidian/deck.json, cards/
- assets/audio/ with validated runtime derivatives
- scripts/core/deck.mjs, shuffle.mjs, ceremony-machine.mjs, public-projection.mjs, layouts.mjs
- scripts/foundry/bootstrap.mjs, authority.mjs, public-state-store.mjs, journal-archive.mjs, audio.mjs
- scripts/ui/gm-controller.mjs, player-stage.mjs
- templates/gm-controller.hbs, player-stage.hbs; styles/ceremony.css
- tests/unit, tests/integration/manual; docs/releases; tools/packaging

## State and privacy
Private controller state = sessionId, controllerId, draft settings/mode, complete slot→card/orientation mapping, remaining IDs, in-memory transitions. Pure core receives explicit actions and injected RNG. Validate uniqueness/constraints. **Never serialize private state to world setting, socket, journal, chat, asset request, URL or diagnostics.** No shared Foundry Document even if UI hidden. Core produces allowlisted publicSnapshot derived only from revealed fields. Example fixtures included.

Public state persisted in non-config UI world-scope setting (candidate activeReading): schemaVersion, monotonically increasing revision across sessions, sessionId, phase (active/ended/idle), controllerId, deckId/version, layoutId, public question, presentation options, ordered slots, lastEvent (ID, kind, optional public slot ID), updated timestamp. Concealed slot: id, label, revealed:false; revealed slot: id, label, revealed:true, cardId, orientation. Rendering resolves data from public catalog. No private mode/future order. Don't put static deck into snapshot. End writes new-revision tombstone, not delete. Archive derives public snapshot only.
- Controller mutates through validated transitions; async serialized queue, disable competing controls until confirmed store write; validate revision/session and live authoritative read before commit. Compute candidate next state then persist then commit locally; on rejection preserve previous public/private state.
- Verify actual v13/v14 registered type, serialization, initial load, onChange propagation and server denial of ordinary-player direct setting writes. If native onChange not reliable, optional custom socket is **invalidation only**; re-read committed authoritative state, never execute socket commands or accept raw socket snapshot as truth. If ordinary players can mutate setting, choose GM-owned Foundry Document alternative with verified server denial. Client role checks alone not authorization.
- Public readers subscribe then hydrate latest snapshot with monotonic revision guard. Dedup revision/event IDs; reject stale/invalid schema. Newer valid live event triggers once; initial/reopen quiet. Missed events converge from snapshot.
- One active controller for trusted table. Simple client-side checks and native permissions are not distributed compare-and-swap for multiple privileged GMs; document limitation. Explicit abandoned-session recovery ends session without reconstructing hidden order. Never accept ordinary player request for GM privileged actions. Socket optional; verify manifest support if used.

## Native UI and archive
ApplicationV2 + Handlebars mixin in target version. Scene controls candidate for GM launcher and public reopen; v13/v14 signatures differ, spike before use. Standard window close/move/resize and scoped CSS, no patches. Default window large but nonmodal. Player stage derived exclusively from public snapshot. Private GM preview separate.
- Journal: supported JournalEntry + text/image pages; verify default Observer ownership and page inheritance with ordinary player. Escape title/question; known manifest text rendered safely. Save ID/public metadata flags only. Repeat updates same journal or no-op. No generic journal deletion.
- Local audio: version-supported AudioHelper or compatible local player. Avoid double cue (not broadcast and local). Per-client preferences and core channels; no global volume change. Cleanup own sounds only; honor autoplay.
- Assets: preserve source PNG, possible optimized same-aspect WebP derivatives after comparison. Validate references/decode. Progressive loading and CSS. No CDN.

## Spike findings required
Exact target runtime + installed version + hosting. Proof of native allowed/denied writes, live propagation, late join, GM browser reload; launcher API, ApplicationV2 lifecycle, journal ownership and local audio. No private contents in public payloads. Multi-GM recovery. Record chosen API and pinned compatibility. If authority/privacy cannot be established, stop and ask owner to revise approach.
