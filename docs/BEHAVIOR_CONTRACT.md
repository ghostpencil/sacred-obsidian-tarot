# Behavior contract — v0.1 draft for implementation approval

## B01 Scope and launch
Standalone module, independent of game system and actor types. Use the approved Major Arcana. A GM-only launcher (scene control or supported equivalent, and callable GM macro API if useful) opens private controls. A player launcher opens only the current public reading, if any. Do not alter scenes, tokens, camera, actor data or native Cards stack behavior. Exactly one active ceremony per world in v0.1.

## B02 Setup / private draft
GM selects deck (only Sacred Obsidian ships initially; data-driven registry for future decks), spread, optional public question/title, random/prepared mode, optional reversals, show-significance toggle (on by default), effects enabled (on), sounds enabled (on). Draft remains local until Begin; only explicit public question is published.
- Random: unbiased shuffle of fresh deck per reading, draw without replacement. Injectable random function for deterministic tests. If reversals enabled, independent 50% orientation per selected face; default disabled.
- Prepared: GM picks a unique card for each spread position and orientation (upright default; reversal only when enabled). Private catalog. Missing/duplicate selections block Begin. Mode never appears to public clients.
- Prepared and random have identical deal/reveal experience. No intra-reading duplicates; no deck depletion across new readings.
- Draft revise/cancel has no public side effects.

## B03 Begin, deal and public stage
Use four layouts (see experience design). Begin with GM confirmation. Creates one uniquely identified ceremony and public snapshot with all initial positions concealed (one common back). Backs appear dealt sequentially as cosmetic effect; no logic depends on animation completion. GM reveals each concealed slot individually in any order; Reveal Next uses spread order. Players see a sizable nonmodal reading window on new ceremony and can dismiss locally, then Reopen Reading. Never changes scene or fullscreen mode.
- Only currently revealed identity and orientation may be broadcast. Concealed slots contain only public position identifiers and labels. No hidden DOM/preloaded private order, secrets or mode in public data. Static deck artwork/catalog is public by design; draw sequence must not be.
- Reveal is atomic: one deliberate action updates authoritative public state; all clients show same card face, name, optional upright/reversed keywords and significance. Reversed face rotates 180 degrees; label/orientation/meaning stay upright. Reverse text uses supplied reversedKeywords, not automatically upright narrative significance.
- Effect and sound optional, short, synchronized to reveal event. Temporarily disable competing clicks while commit pending; don't require animation completion to advance. Reveal idempotent; no reroll or accidental double action.

## B04 Participant experience
Players never see GM controls, draft choices, future draw identities, RNG state, mode or private notes. No world mutation controls. They may inspect a revealed card enlarged, mute/set local volume, enable reduced motion, dismiss/reopen stage, scroll to see entire spread. Names always visible. GM can disable significance globally. Unrevealed art/name/orientation absent from rendered DOM and public snapshot. Local dismiss/mute never changes other clients.
- All standard clients converge to latest committed revision; no independent random selection on each client. GM sees shared stage plus distinct private controls.
- Late join/reload hydrates authoritative snapshot and renders without replaying old sounds/animations. Reopen current stage quietly. End closes/clears ceremony on all clients, stops ceremony ambience and effects, leaves other Foundry audio untouched.

## B05 Clarifiers, closing, archive
GM may Add Clarifier up to 3 (or fewer if deck exhausted). Random choice from remaining cards or explicit private selection; no reuse. New face-down card in distinct row; same reveal. Mode remains private. Enforce max and valid remaining choices.
- Finish may happen before all cards revealed. Offer explicit Save Reading (only already-revealed public records), or End without save. Never reveal unturned cards on finish. During active reading save creates or updates a player-accessible journal entry: title/question and revealed positions, names, orientation and public meanings, deck version, timestamp. If significance disabled, archive respects that. No private data, hidden slots' identities, mode, GM notes; verify access. Duplicate save updates same record or no-op.
- New ceremony uses fresh deck after end/explicit abandon. Confirm end when discarding active reading. End never deletes existing journal documents.

## B06 Authority and privacy
One GM controller per reading. Standard players read, never write. Other GMs view but cannot operate until controller ends or explicit abandoned-session recovery ends it. Validate local controller role. Confirm Foundry server authorization for authoritative document/setting; never accept arbitrary player socket commands or trust a field claiming role/sender. Not tamper-resistant against malicious admin or concurrent privileged GMs. Use browser memory only for GM draft/private order (no world setting, shared journal, flags, compendium, logs).
- GM browser refresh/disconnect may lose private prepared order. Other clients retain last public snapshot. If controller cannot safely resume with intact private state, explicit Abandon Reading (never silently regenerate, expose or invent unrevealed order). Can archive revealed cards then end. No secret persistence in v0.1. No external server/services.

## B07 Accessibility and performance
Names/meanings semantic text, not solely embedded art. Keyboard-operable controls and logical focus. Readable at 1280×720 and larger; responsive and scrollable on smaller screens. Card faces fit 2:3; no overlap/cropping. Reduced motion selected means static; no strobe, flashing or shaking. Respect browser reduced-motion and audio autoplay; show local Enable Sound when needed. Default module mix quiet, local mute/volume. Stop/fade own audio when ending/dismissing; visuals work if sound fails. Missing images safe fallback; no future order indicated by asset request sequence. Lazy-load new reveals; optimize runtime media without altering approved source PNGs.

## B08 Failure / lifecycle
Serialize GM transitions, validate active session ID, revision, allowed action, slot and unused IDs. Reject stale/duplicate/pending commands; publish valid snapshots only. Handle invalid deck/state, missing assets, render failure, client disconnect, setting write rejection, unsupported core and module disable. On failed write preserve last committed public and private state. No automatic reveal after reconnect. Stale updates must not resurrect ended sessions or regress revision. Subscribe once, cleanup, singleton window. Do not show corrupt/obsolete reading; concise safe empty/error state.
