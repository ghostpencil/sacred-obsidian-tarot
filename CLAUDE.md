# Claude Code project instructions

Implement the standalone Sacred Obsidian Tarot ceremony module, following docs/BEHAVIOR_CONTRACT.md and the plan-first, human-guided, TDD approach. The human owner approves material changes.

- Start with Slice 0. Pin actual Foundry version and prove native APIs in a disposable local world. Show owner findings, architecture decision, and risk analysis before production development.
- Read the approved deck manifest and use its 22 unique IDs exactly. Do not alter original PNGs, names or meanings without owner approval. No gameplay rules or automatic interpretations.
- Prefer vanilla JavaScript ES modules, native Foundry APIs, Handlebars/ApplicationV2, scoped CSS and Node's built-in test runner. No external servers, permanent canvas alterations, additional systems, AI services or mandatory third-party modules. No dependency on NPC Profiles.
- Own ceremony state as a pure state machine. Separate GM private selection from public snapshot. Do not publish prepared identities, order, reversals, draft modes or notes before revelation, including in logs/chat/socket payloads.
- Use Foundry's actual role checks; verify unauthorized ordinary-player writes to authoritative state fail server-side. Never use an unverified socket payload as an authoritative command or payload-provided role as authentication.
- Respect player volume/mute, reduced motion, focus, resize/reopen and browser autoplay policies; never force fullscreen or hijack Foundry's global audio settings.
- Prototype is visual/product guidance only, not production architecture. Implement integration test-first. The prototype simulates GM/public presentation in one browser and makes no privacy/security guarantee.
- No third-party copyrighted music, game artwork or voice clips. Use approved art and supplied draft original procedural audio unless owner approves new assets. Document provenance and derivatives.
- Convert only runtime derivatives to efficient WebP if beneficial, preserving original PNGs. Validate package and decoded media; never claim core compatibility without live testing.
- Do not publish to GitHub, Forge or Foundry marketplace, or modify production data without owner approval. Preserve campaign data on disable/removal.
- No live Foundry runtime? Stop at integration gate and report unverified paths. Do not present offline demos/mocks as multiplayer validation.
