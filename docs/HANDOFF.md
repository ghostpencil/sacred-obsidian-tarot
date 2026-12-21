# Sacred Obsidian — The Emperor's Tarot
## Foundry VTT module handoff • v0.1 • 2026-12-20

The art is approved. Build a system-agnostic Foundry VTT add-on module that lets the GM conduct an immersive, synchronized, staged Tarot reading with the 22 original Sacred Obsidian Major Arcana cards. Players are spectators, not card-game participants. The GM alone interprets the symbols and decides their narrative significance.

**Status:** Project specification, complete approved deck, original synthesized draft sound effects, and an interactive offline experience prototype. Not an installable Foundry module or a tested live Foundry integration.

## Start
1. Extract the ZIP into a new project directory and initialize a Git repository if desired.
2. Open prototype/index.html locally to experience the design. This is an offline, single-browser reference prototype, not a multiplayer implementation.
3. Open the directory in Claude Code and ask it to read CLAUDE.md and every document in docs/.
4. Confirm the exact Foundry core version the GM uses and run Slice 0. Pause for owner approval of architecture before production implementation.
5. Build in small test-driven slices, then test against a real disposable Foundry world with an ordinary player account and multiple clients. Do not deploy to the campaign until acceptance is complete.

## Proposed project identity
- ID: sacred-obsidian-tarot
- Title: **Sacred Obsidian — The Emperor's Tarot**
- First implementation release: 0.1.0
- System-agnostic (no dependency on Legend in the Mist or other game systems)
- Initially support the actual Foundry v13/v14 core build the GM uses; confirm and test before claiming additional versions.

## Included
- CLAUDE.md: development guardrails and owner approval gates
- docs/BEHAVIOR_CONTRACT.md: authoritative behavior and state requirements
- docs/EXPERIENCE_DESIGN.md: layouts, player/GM flows, visual and audio direction
- docs/ARCHITECTURE.md: proposed adapter and persistence/privacy model
- docs/IMPLEMENTATION_PLAN.md: slices and release process
- docs/ACCEPTANCE_TESTS.md: tests required before deployment
- docs/REFERENCES.md: API references verified during discovery
- docs/HANDOFF_VALIDATION.md: verification results and limits
- assets/decks/sacred-obsidian/: the approved deck.json and unaltered 23 PNG assets
- assets/audio/: synthesized draft sound cues with audio catalog
- prototype/: offline browser UI reference (does not start a Foundry world)
- tools/generate-audio.py: deterministic synthesis/build script
- tools/test-prototype.py: offline Chromium smoke test to run when Playwright browser binaries are available
- tools/test-prototype-state.cjs: passing Node state smoke tests with a mocked DOM
- fixtures/: illustrative public and private state contracts

Suggested Claude Code prompt:
> Read CLAUDE.md and all documents in docs/. Inspect the approved artwork and exercise prototype/index.html. Start with Slice 0 only: verify the actual target Foundry core, prove public world state synchronization and GM-only writes across separate GM/player sessions, validate the safe private-preparation strategy, and present your architecture decision and test plan for approval. Do not implement production code until I approve the plan.

The artwork and card significances are original campaign-specific interpretations. Do not claim official licensing or canonical meanings. The software must not replace the GM's human interpretation with generated narrative.
