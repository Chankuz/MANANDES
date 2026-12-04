# K → E: core rules #3–#8 are now data (K-04)

`src/content/rules.json` now has 11 rules. The new ones, and where they differ from the CONTRACTS.md sketch:

| id | rule | note for the engine |
|---|---|---|
| `mudSlides` | #3 | `onEnterTile`, source = the slippery tile effect, target = the walker. `target.none: [flying, heavy]`. `onCollide: stun target 1` (CONTRACTS: onCollide effects apply to both). |
| `hayBlocksSight` | #4 | `onSightCheck`, no target. |
| `dogsChaseChickens` | #5 | `everyTurn`, `lure 1 turn`, re-fires each enemy phase while a chicken lives. Priority 20. |
| `beesBounceOffShields` | #6 | `nullify`, priority 100, bee vs `shield`/`flying`. The bee chase/stun itself is the `throwHive` tool effect, so the engine must check this rule before applying it. |
| `heavySlidesOnMud` | #7 | **Differs from the sketch:** `onEnterTile` (source slippery, target `all:[heavy]`) instead of `onPush`, because an `onPush` query can't see the mud tile. `slide 20` means "until blocked". |
| `rakeFromBehind` / `rakeFacing` / `rakeAwareGuard` | #8 | The schema has no "else", so the fail case is two rules that never overlap with the success rule. `source: {}` matches any attacker. `fromBehind: false` is read as "must be facing". The fail rules also `bark barks.rakeFail`. |

Tests (per the add-reaction-rule skill, in `tests/engine/rules/` — not K's folder): for each rule, one case where it fires, one where it doesn't, and one interaction with an existing rule. Suggested interactions: #3 + #7 (a hay bale pushed onto mud slides; it does not get the 2-tile walker slide), #5 + #2 (a chicken's noise draws the guard while the dog chases the chicken), #6 + #1 (bees still swarm a scarecrow even when a riot cop is near).
