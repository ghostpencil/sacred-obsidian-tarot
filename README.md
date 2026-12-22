# Sacred Obsidian — The Emperor's Tarot

A Foundry VTT module for a GM-led, synchronised tarot reading ceremony, using an original 78-card deck made for one campaign: 22 Major Arcana and 56 Minor Arcana in four suits (Sceptres, Chalices, Blades and Thrones). It works with any game system. Players watch the reading and the GM alone interprets it: the module has no game rules and generates no interpretations.

- Four spreads: Single Omen, Threefold, Four Cardinals (default), Five-Card Cross. Draw from the full deck (default) or the Major Arcana only; random or prepared draws, optional reversed cards, up to three clarifiers.
- Every player sees the same deal and reveals at the same moment. Prepared cards, their order and orientation stay in the GM's browser until each card is turned.
- Each player controls their own mute, volume and reduced motion. The module never touches Foundry's own audio settings.
- Save a reading to a journal entry players can read. Ending a reading clears the table for everyone; a GM setting decides whether it is saved first (ask, always or never).

## Install

In Foundry's **Add-on Modules → Install Module**, paste this manifest URL:

```
https://github.com/ghostpencil/sacred-obsidian-tarot/releases/latest/download/module.json
```

Or download the ZIP from [Releases](https://github.com/ghostpencil/sacred-obsidian-tarot/releases) and unpack it into `Data/modules/sacred-obsidian-tarot/`.

Tested on Foundry 14 build 371 (self-hosted) and in use on The Forge. It has not yet been verified in Safari. See [docs/RELEASE_VERIFICATION.md](docs/RELEASE_VERIFICATION.md).

## Use

See the [quick guide](docs/QUICK_GUIDE.md). In short: the GM opens the console from the **eye** icon in Token Controls (or **Shift+G**). Players reopen the stage from the **gem** icon (or **Shift+O**). The shortcuts also work when no scene is active.

## Development

- Unit tests: `npm test` (Node's built-in test runner, no dependencies).
- Live multi-client probes against a disposable Foundry world: `tests/integration/*.probe.mjs` (needs `playwright-core`; see `docs/STATUS.md`).
- Package: `python tools/build-release.py` (needs Pillow and Node).

Design and decisions: `docs/BEHAVIOR_CONTRACT.md`, `docs/ARCHITECTURE.md`, `docs/adr/ADR-0001-slice0-findings.md`.

## Licence and content

The **code** is under the MIT licence (see [LICENSE](LICENSE)).

The **card artwork, card names, keywords, significances and audio** under `assets/` are not covered by the MIT licence. All rights are reserved: you may install and use them with this module, but not redistribute or reuse them separately.

This is unofficial fan-made campaign material. It is not affiliated with, endorsed or licensed by Games Workshop or any other rights holder. Some card titles use terms associated with the Warhammer 40,000 setting. Those terms belong to their owners, and no claim is made to them.
