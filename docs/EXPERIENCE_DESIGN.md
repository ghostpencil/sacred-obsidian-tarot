# Ceremony experience and art direction

Not a card-game screen. A quiet, deliberate, luminous divination ritual in a dark gothic space opera. The approved cards are the focal point. The GM supplies interpretation verbally; software provides atmosphere, symbols and pacing.

## Stage
Large centered nonmodal Foundry window, near-black charcoal backdrop with faint celestial gradients and discreet engravings. Palette #101019 obsidian, #20243F indigo, #514060 amethyst, #527F80 spectral teal, #A18B60 antique gold, #C2CDD4 ghostlight silver. Match artwork framing; no excessive decorations or redundant headings. Header: Sacred Obsidian, optional question, local sound/motion controls and close/reopen. Main: laid-out cards with position labels; after reveal show name, orientation if reversed, keywords/short significance. Click revealed card to enlarge full artwork and readable meaning. No unrevealed interaction. Do not darken, blur or recolor original art.
- GM console separate: preview prepared choices privately. Begin, Reveal Next, per-slot reveal, Add Clarifier, Save Reading, End. No private selectors in public HTML.
- Player: read-only stage with local mute/volume, reduced motion, inspect, dismiss/reopen. No focus stealing during reveal.
- Responsive layout uses cards as main visual evidence. Reflow on small window. Titles and borders stay visible.

## Spreads (proposed labels; not canonical meanings)
| Layout | Positions / visual placement |
|---|---|
| Single Omen | Center: Omen |
| Threefold | Left Past, center Present, right Possible Future |
| **Four Cardinals (default)** | Top left 1 Preeminent Cardinal, top right 2 Signifier, bottom left 3 Opposition, bottom right 4 Final Signifier |
| Five-Card Cross | Center 1 Situation, left 2 Past, right 3 Possible Future, top 4 Influence, bottom 5 Foundation |
| Clarifiers | Separate labeled wrapping row, up to 3 |

Positions suggest connections, not fixed gameplay effects. No automated interpretation. On smaller windows reflow into orderly cards and preserve labels/order. Four-card 2x2 and five-card cross no overlaps at desktop size; zoom/inspect for art detail.

## Animation vocabulary
1. Begin ~500–1000 ms veil fade and card backs arrive with 90–150 ms staggering. No logic depends on animation.
2. Reveal: ~200 ms edge glow, 450–650 ms 3D Y-axis flip, subtle 500–900 ms refractive aura fading; name and meaning fade in. Static instant fallback for reduced motion. Stable card dimensions.
3. Family accent restrained illumination, not full-screen strobe or shake.
4. End fade/close, stop own audio; dismiss is local.
5. Hydrate/rejoin quietly; only live new revision triggers animation/cue once. Do not replay on rerender.

## Original audio palette
Effect cues are draft procedural assets included for use; not final mastered sounds. The ambience is the owner's own track "Vibrating Crystals" (made with Suno on a Pro plan, owner holds the rights; approved 2026-12-21), looped and level-matched by `tools/build-ambient.py` from the untouched original, which the owner keeps locally in `source-audio/` (not in the repository or the package). Local playback triggered once by live public revision, not by both Foundry broadcast and local replay. GM sounds/effects toggles; every player's local volume/mute independent.

| Cue | File | Visual | Sound |
|---|---|---|---|
| Begin ambience | ambient-crystal.ogg | Faint table glow | Crystal-resonance loop with slow swells, instrumental (owner's Suno track) |
| Deal | deal.ogg | Slide | Crystal tick/shimmer |
| Neutral reveal | reveal.ogg | Wafer flip | Glass resonance |
| Divine | divine.ogg | Antique gold | Bell-like bloom |
| Martial | martial.ogg | Faint ember/steel | Soft metal impact |
| Psychic | psychic.ogg | Violet/spectral | Ethereal resonance |
| Corruption | corruption.ogg | Dark crimson | Dissonant granular rumble, not a jump scare |
| Fate | fate.ogg | Pale silver | Crystal chimes |
| Death | death.ogg | Cool mist | Hollow bell |
| End | close.ogg | Fade | Extinguishing resonance |

Play family cue OR neutral reveal fallback, not both by default. Ambient mix optional and quiet; fade ~0.4–0.8 sec. Stop on dismiss or end; no stale sounds on rejoin. Deal once per spread/clarifier, not N overlapping ticks. User activation may be needed. Default 30% local volume, ambience quieter than cues. Visual effects and audio independently toggled. No automatic sound on module enable.

## Prototype
Open prototype/index.html locally after extraction. One browser illustrates preparation, random/manual choices, GM-controlled reveal, spreads, clarifier, reverse orientation, controls, atmosphere and a completed-reading text summary. Player preview hides GM console locally; not separate authenticated client. No network / Foundry communication. Prototype is reference only and cannot test multiplayer permissions. Synthesized sound drafts are technically decoded/validated, not human auditioned/mastered.
