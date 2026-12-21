# Changelog

## 0.1.0 — unreleased

First implementation release.

- GM-led reading ceremony with the 22 approved Sacred Obsidian Major Arcana: Single Omen, Threefold, Four Cardinals (default) and Five-Card Cross; random or prepared draw; optional reversals; up to three clarifiers.
- Synchronised player stage: face-down deal, reveal, reversed display, keywords and significance (optional), enlarged view, keyboard access, per-player mute, volume and reduced motion, quiet late join.
- Prepared choices, private order and orientations stay in the conducting GM's browser until revealed; only an allowlisted public snapshot is shared, through one world setting that only Assistant GM and above can write.
- Save Reading to a player-readable journal entry (revealed cards only); End, Abandon and recovery after a GM reload.
- Original procedural audio cues (draft) and WebP runtime images, with the approved PNGs kept as the fallback.
- When two GMs write at the same instant, every client now settles on the value the server kept.
- Ending or abandoning a reading clears the table for everyone: the stored state keeps no card and no question afterwards. A world setting, **When a reading ends** (Ask each time, Always save to the journal, Never save), decides whether the revealed cards are saved to the journal first.
- Keyboard shortcuts **Shift+O** (reopen the stage) and **Shift+G** (GM console), which work even when no scene is active; both can be changed in Configure Controls.

Verified on Foundry 14.371 (self-hosted). Not yet verified on The Forge.
