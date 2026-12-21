# Development slices and owner gates

## Slice 0 — discovery (not started; owner gate A)
- Confirm actual Foundry core build and hosting. Disposable world with one GM, two ordinary players and second GM for takeover test. Do not test production campaign.
- Exercise prototype and read references. Prove one authoritative public state update from GM across clients and denied direct player write; prove late login/reload, no private selection leak. Inspect ApplicationV2, scene control, journal ownership and audio APIs.
- Record ADR with final transport/store, roles, private in-memory flow, layout/data constraints, audio/optimization strategy; exact compatible versions, proof and executable test plan. Owner approval before production.

## Slice 1 — core/data/tests
- Validate deck manifest, IDs, order, paths/decode. Test pure state machine and public projection first: shuffle injected RNG, prepared unique selection, reversal, clarifiers, reveal/rejection, finish/abandon, stale revision. Test invalid inputs and projection exact keys/redacted private canaries. Test archive projection. Node --test, syntax/manifest/asset validation.
- No gameplay consequences or generated narrative.

## Slice 2 — multiplayer vertical slice (owner gate B)
- System-agnostic launcher, authority/store adapter, minimal GM control and public stage showing single card back → GM reveal → both players same reveal → end. Late join/reload, local close/reopen. Serialized confirmed writes, native authorization, public-only data; no arbitrary socket commands.
- Test distinct player identities, unauthorized mutate, reconnect, duplicate event, end. Stop if privacy or authority fails. Owner reviews slice before polish.

## Slice 3 — full ceremony
- All spreads, prepared catalog, reversed display, significance, clarifiers, save/abandon. GM UI private.
- Player stage using approved artwork, responsive zoom, keyboard-accessible buttons, motion preferences, original audio families; quiet mix and fallback/autoplay, no old replay or interference.
- Runtime WebP derivatives optional after visual QA; retain approval PNGs. Measure payload and animation performance. Verify hosted install path, no external CDN.

## Slice 4 — release (owner gate C)
- Run complete unit and real multiplayer acceptance matrix. Record actual core builds, browsers, screenshots using fictional data, sanitized projection key-set evidence and results. Unit/demo only not release verification.
- Produce correct module.json with accurate versions + tested ZIP and release guide. Local install and activation; Forge Import Wizard or custom manifest URL with real approved public release assets. Verify fresh enable, disable/upgrade and no unrelated data changes. Never publish without owner approval.
- The GM's quick guide: activate, launch GM, prepare/random, default Four Cardinals, reveal, clarify, save/end; players dismiss/reopen/mute. End active reading before disable; saved journal persists. Owner authorizes production after acceptance.
