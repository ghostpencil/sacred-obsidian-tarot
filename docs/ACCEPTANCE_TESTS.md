# Acceptance matrix
Record actual build, role, browser, steps, expected/actual and evidence. Use synthetic fictional data and GM, Player A, Player B; additional GM where applicable.

| ID | Scenario | Expected |
|---|---|---|
| A01 | Load data and artwork (unit/package) | 22 unique valid IDs, all 23 images present/decode, same proportions, approved names/meanings unchanged |
| A02 | Fresh random draw (unit) | Unique identities, injected deterministic RNG, fresh deck each reading |
| A03 | Prepared duplicate/missing choices | Start denied until complete and unique |
| A04 | Reversals off/on | Off all upright; on respects choice/RNG; no orientation leak face-down |
| A05 | GM launcher vs ordinary player | GM controls; player only reopen/read-only stage |
| A06 | Player attempts direct storage write | Server denies ordinary account; no mutation |
| A07 | Player sends forged socket command/role | No mutation or fake authoritative reveal |
| A08 | GM draft/mode/private order | No public state, socket/log/DOM contains private selections; no draft effect |
| A09 | Begin single omen | All clients show back only; opens once, no scene/camera change |
| A10 | Four Cardinals start | 2x2 labels, concealed art/identity/orientation absent |
| A11 | All four layouts | Correct order/labels, responsive fallback and no clipping |
| A12 | Random vs prepared | Same public snapshot/ceremony; mode not shown |
| A13 | Reveal chosen slot | One commit, all clients same face/name/orientation; other slots concealed |
| A14 | Reveal Next | Next valid face-down slot in order |
| A15 | Reverse reveal | Art rotated, labels upright, reversed meaning |
| A16 | Significance off | Name/orientation only; no meaning in UI/archive |
| A17 | Random/prepared clarifier | New concealed slot; unused deck only; reveal like other cards |
| A18 | Clarifier cap/exhaustion | Further addition denied; unique IDs |
| A19 | Double click/stale revision | At most one commit per action; stale rejected |
| A20 | Write rejection | Last committed public/private state preserved; safe retry |
| A21 | Player dismisses/reopens | A local only; B unaffected; rehydrate quietly |
| A22 | Late join/refresh | Latest snapshot rendered quietly |
| A23 | Duplicate/out-of-order/stale ended data | Latest valid revision wins; no stale resurrection/duplicate cue |
| A24 | Live begin/reveal/clarifier | Each client plays cue exactly once; no double broadcast/local cue |
| A25 | GM browser refresh loses private order | Public stage remains; explicit archive/abandon/end; no secret regeneration |
| A26 | Other GM attempts control | Cannot advance original; explicit abandoned-session recovery |
| A27 | Player A mute/volume | Independent of B, no unrelated sound changes |
| A28 | Autoplay blocked/missing cue | Stage still works; understandable local fallback |
| A29 | Reduced motion/effects off | Immediate static reveal of same data; no flashes |
| A30 | Small/large viewports and keyboard | Operable controls, contain fit cards, text readable |
| A31 | Inspect revealed vs unrevealed | Revealed enlarged; concealed no details |
| A32 | Missing/invalid asset/schema | Safe fallback or blocked start; unrelated world intact |
| A33 | Save reading | Public journal only revealed IDs/labels/meaning, no hidden mode/notes |
| A34 | Repeat save | Update/no-op, no duplicate/unrelated changes |
| A35 | End with hidden slots | All stage closes/clears; own audio stops; no further reveal; archive intact |
| A36 | Subsequent reading | New ID/revision, fresh deck, old events ignored |
| A37 | Multiple launches | Focus/reuse singleton, no extra listeners |
| A38 | Other system/world or module inactive | No system/actor/scene/native Cards or audio side effects |
| A39 | Local/Forge fresh install | Package valid, references load, no external CDN |
| A40 | Projection inspection | Public fields strictly allowlisted; no private canary mode/order/notes |
| A41 | Performance | Record transfer, reveal timing on remote clients; no full PNG deck download on stage open or runaway timers |
| A42 | Disable/uninstall/re-enable | End before disabling; other data intact; journals persist; obsolete state handled |

All applicable tests must pass and owner approves real multiplayer evidence. State any untested version/role/path; never mark unverified as verified. Prototype cannot satisfy integration tests by itself.
