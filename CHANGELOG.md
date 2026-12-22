# Changelog

## 0.2.1

- **Chance of a reversed card.** A new GM setting in **Configure Settings → Sacred Obsidian** sets how often a randomly drawn card or random clarifier comes up reversed when a reading allows reversals: **25%**, **33%** (the new default) or **50%** (the previous behaviour). The console shows the chance beside **Allow reversed cards**. Prepared and chosen cards still use their Reversed box, and a reading keeps the chance it began with.

## 0.2.0

- **The Minor Arcana.** 56 new cards in four suits: Sceptres (Wands), Chalices (Cups), Blades (Swords) and Thrones (Pentacles), Ace to King. The deck now has 78 cards; the 22 Major Arcana are unchanged.
- **Choose the deck for each reading.** The GM console has a new **Deck** choice: **Full deck** (the default) or **Major Arcana only**. Random draws, prepared choices and clarifiers all use it, and a reading keeps the deck it began with. Players are not told which was chosen.
- Prepared-card and clarifier lists are grouped: Major Arcana, then each suit from Ace to King.
- The Minor Arcana ship as WebP images only, which keeps the download near 105 MB.
- Finish or save any reading in progress before updating: a reading begun on 0.1.x cannot be resumed after the update and can only be saved or abandoned.

## 0.1.2

- **New ceremony ambience.** The procedural drone is replaced by "Vibrating Crystals", an instrumental crystal-resonance loop supplied by the module's owner, at the same quiet level under the reveal cues.

## 0.1.1

Fixes from the first table test.

- **The GM console's close button works again.** After Begin (or any console action) the window's close and menu buttons were left disabled.
- **Click a face-down card to reveal it.** On the conducting GM's stage, face-down cards can be clicked (or activated with Enter) to reveal them. Players' face-down cards stay inert.
- **More compact stage.** Only the card's name appears under each card. Position, orientation, keywords and significance are in the card's tooltip and its enlarged view. Spreads are narrower, and the table scrolls when a reading (with clarifiers, say) is larger than the window. The toolbar stays in place.
- **Readings survive a reload.** Every change to a reading in progress is kept in the conducting GM's own browser, so a refresh, a crash or a new game session in the same browser resumes it, hidden cards included. Nothing private is stored in the world: Foundry sends every client all world data, including GM-only journals and per-user settings, so those cannot hold hidden cards. From another computer or browser, the reading can still be saved and abandoned as before.
- When two GMs act at the same instant and the Reveal reaches the server after the Abandon, the stage now reopens on every client instead of staying closed.

## 0.1.0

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
