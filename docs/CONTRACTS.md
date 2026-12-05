# CONTRACTS — v4 (2026-12-05)

Source of truth: `src/core/types.ts` (types) and `src/content/schema.ts` (runtime validation of content JSON). This page explains them. **Only the Lead edits these.** Need a change → `docs/handoff/<you>-to-L-contracts-<topic>.md`; the Lead bumps `CONTRACTS_VERSION` and notes it in `docs/LOG.md`.

## Who uses what

| Contract | Produced by | Consumed by |
|---|---|---|
| `EngineApi` (`newHeist`, `legalActions`, `step`, `heistResult`) | E (`src/core`, `src/rules`, `src/combat`) | C (scenes), Q (bots), Y (reads `HeistResult`) |
| `GameState`, `Entity`, `Intent`, `GameEvent` | E | C renders, Q asserts |
| `Action` | C (input), Q (bots) | E |
| `RuleDef`, `EnemyDef`, `ToolDef`, `RoomTemplate`, `DistrictDef`, `CountermeasureDef`, `TextPack` → `ContentPack` | K (`src/content/*.json`) | E, Y, C |
| `HeistResult`, `HeistStats` | E | Y (profile + bandit reward) |
| `PlayerProfile`, `BanditState`, `DossierEntry`, `SaveFile` | Y (`src/city`, `src/save`) | C (dossier UI), Q |
| `Rng` | E (`src/core/rng.ts`) | E, Y |

## Key decisions in v0

1. **Pure + immutable engine.** `step(state, action, pack)` returns a *new* `GameState` plus `GameEvent[]`; it never mutates the input. Bots can branch/replay; the client animates events.
2. **Determinism.** RNG state is `GameState.rngState` (a number). Same seed + same actions ⇒ identical states. No `Math.random()` in logic.
3. **One turn** = `movesLeft` steps (3, reduced by greed via `DistrictDef.greedThresholds`: 3→2→1) + one non-move action, any order, then `{kind:'endTurn'}`. Moves may be split.
4. **Intent is a promise.** Each enemy's `intent` is shown before the player acts. The enemy phase executes exactly that intent, unless a reaction during the player's turn changed it — then an `intentChanged` event fires first.
5. **Awareness:** `unaware → suspicious (investigate) → alert (chase)`.
6. **Heat** is 0..100 for the whole level.
7. **Reaction rules are data** (`rules.json`): `trigger` + `when` (tag queries on source/target, distance, awareness, fromBehind) → `then` (list of `Effect`). Higher `priority` runs first; `nullify` cancels lower-priority rules for the same pair (e.g. bees vs shield).
   **Dedupe (decided 2026-12-04, answers K-to-E-rules-decoy-animals):** within one step, if several rules would apply the same effect `kind` to the same entity, apply it once — highest `priority` wins, ties go to the rule listed first in `rules.json`.
   **Tool range (decided 2026-12-04, from C-03):** `ToolDef.range` is Manhattan distance from the player. Which tiles are valid targets is decided by the engine only: E exports `toolTargets(state, slot, pack): Vec2[]` from `src/core/index.ts` (E-05), and the client highlights exactly that list.
   **Rule semantics (approved 2026-12-04, K-04):** `fromBehind: true` = attacker is behind the target; `false` = attacker is NOT behind it; omitted = don't care. `slide.tiles` is a maximum: a slide stops early at a wall or an occupied tile (that is a collision → `onCollide`, applied to both). Rule #7 uses `onEnterTile` (the heavy thing enters a slippery tile) rather than `onPush`. Rule #8 is three non-overlapping rules (`rakeFromBehind`, `rakeFacing`, `rakeAwareGuard`) because there is no "else".
   **Engine semantics (blessed 2026-12-05):** the 16 decisions in `docs/handoff/done-E-to-L-contracts-rule-semantics.md` are official. In short: hearing = Manhattan ≤ min(noise radius, `hearingRange`); across trigger batches in one step the earlier batch wins; `everyTurn` fires at the start of the enemy phase; any reaction that changes an enemy that has not acted yet re-announces its intent first; lures reuse `chase` with any `targetId`; walls stop slides without a collision; the player never triggers `onEnterTile`; tile effects reach rules as transient `tile:x,y` sources; `knockedOut` is permanent; statuses tick once per enemy phase; a rake fail is a `caught` (no push-back); `push` moves only `heavy` objects and uses the action.
   **Detection & heat (blessed 2026-12-05):** the 8 decisions in `docs/handoff/done-E-to-L-contracts-detection.md` are official — sight checked after each player tile/action and each enemy act; at most one `spotted` per enemy per step; one awareness level per spotting (suspicious → investigate, alert → chase); an alert enemy that loses sight investigates the player's current tile once, then calms down; heat = Σ `heatOnSpot` clamped 0..100 (clerk adds heat when it presses the alarm, not on spotting); cameras add heat only; stunned/knocked-out enemies are blind; a guard that sees a decoy is lured to it for the tool's `params.turns`, outranking the chase.
   **Boss semantics (blessed 2026-12-05, E-13):** a `stunned` enemy counts as `unaware` for rule matching (so mud-slide → stun → rake from behind knocks out the Auditor); stunned enemies ignore noise. The district boss spawns in the final room of the plan unless the room already placed it via a legend char (one boss per room).
8. **Tags** are a closed list (`TAGS` in types.ts): tool tags, enemy traits, and identity tags such as `guard`, `canine`, `chicken`. New tag = contracts change.
9. **Rooms** are ASCII; default legend in `schema.ts` (`#` wall, `.` floor, `+` door, `<` entry, `>` exit, `V` vault, `P` player, `$` loot, `g` mallGuard, `c` cctvCamera, `k` counterClerk). A template may add chars via `legend`.
10. **Countermeasures** are the 6 fixed ids in `COUNTERMEASURE_IDS`; each one declares which `ProfileFeature` it counters and its effects on room generation.
11. **Text** is keyed (`pool.key`), English by default, so it can be translated later. Every `nameKey`/`descKey`/`dossierLineKey` must exist (checked by `validate:content`).
12. **Save** is `SaveFile` with `schemaVersion` (`SAVE_SCHEMA_VERSION = 1`). localStorage behind try/catch with an in-memory fallback.

## The 8 core reaction rules → RuleDef sketch

For K and E to agree on. All 8 are now in `rules.json` (11 RuleDefs; see `docs/handoff/K-to-E-rules-3-8.md` for the engine test list).

| # | Design rule | trigger | when | then |
|---|---|---|---|---|
| 1 | animal + decoy → animals run to decoy | `onPlace` | source `any:[decoy]`, target `any:[animal]` | `lure target→source` |
| 2 | noise + guard in range → investigate | `onNoise` | source `any:[noise]`, target `all:[guard]` | `investigate target at source` |
| 3 | slippery + enemy walks on → slides 2 (hit enemy = both stunned) | `onEnterTile` | source `any:[slippery]`, target `none:[flying]` | `slide target 2, onCollide: stun` |
| 4 | sight block + cone → cone cut | `onSightCheck` | source `any:[sightBlock]` | `blockSight` |
| 5 | police dog + chicken → dog chases chicken | `everyTurn` | source `any:[chicken]`, target `all:[canine]` | `lure target→source` |
| 6 | bees + shield/drone → no effect | `onPlace` | source `all:[bee]`, target `any:[shield, flying]` | `nullify` (high priority) |
| 7 | heavy + pushed → slides over slippery | `onPush` | source `any:[heavy]` | `slide source …` |
| 8 | rake + unaware guard from behind → knocked out (facing → fail, lose a heart) | `onAttack` | target `all:[guard]`, `targetAwareness:[unaware]`, `fromBehind:true` | `knockOut target` (else rule: `loseHeart`) |

## Change log
- **v0 (2026-12-04)** — initial contracts (Lead, Phase 0).
- **v1 (2026-12-04)** — `DistrictDef.lootValue {min,max}` (each `$` rolled with the seeded RNG) and `DistrictDef.greedThresholds` (ascending; steps/turn = max(1, 3 − thresholds reached)); answers `E-to-L-contracts-loot`. `Entity.lifetime?` for temporary spawns (chickens, bees, decoys). Branch district: loot 80–150, thresholds [300, 600].
- **v2 (2026-12-05)** — answers `E-to-L-contracts-favourite-route`: `HeistOptions.favoriteRoutes?: string[]` (format `"f<floor>r<room>:<left|middle|right>"`, same as `HeistStats.routeChoices`; Y derives it from `PlayerProfile.routeCounts`, C passes it in C-06). New tag `sensor` for motion-sensor tile effects (E switches from `sourceId`). Both additive.
- **v3 (2026-12-05)** — `GameEvent` `tileEffectRemoved {pos, sourceId?}` (answers `E-to-L-contracts-tile-effect-removed`). Known `TileEffect.sourceId`s: `mudBucket` (slippery), `motionSensor` (tag `sensor`), `scent` (dog trail — client draws it faintly or not at all). Additive.
- **v4 (2026-12-05)** — `DistrictDef.vaultValue?` (branch 750; engine fallback 5 × lootValue.max) and `GameState.favoriteRoutes?` (copied from HeistOptions so later rooms can place routeGuards). E-11 heist-structure decisions blessed (`done-E-to-L-heist-structure.md`). Balance: branch `roomsPerFloor` 5–7 → 2–3.
