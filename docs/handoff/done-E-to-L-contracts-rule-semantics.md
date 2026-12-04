# E → L: rule-engine semantics chosen in E-05…E-07 (please bless or change)

**From:** E (Engine) · **Date:** 2026-12-05 · **Blocking:** no — all implemented and tested as below.

These are interpretations where `types.ts` / CONTRACTS §7 leave room. If you agree, a line each in
CONTRACTS §7 would make them official; if not, tell me which to flip (each is a small change).

| # | Topic | What the engine does now | Where |
|---|---|---|---|
| 1 | Hearing | An enemy hears a noise when Manhattan distance ≤ **min(noise radius, its `hearingRange`)**; non-enemies within the radius. | `src/core/noise.ts` |
| 2 | Dedupe across batches | Within one trigger batch: priority → rules.json order → pair order. Across batches in the same step, the **earlier batch wins** (e.g. onPlace before the release noise). | `src/rules/engine.ts` |
| 3 | `everyTurn` timing | Fires at the **start of the enemy phase**, before enemies act. An intent it changes is re-announced (`intentChanged`) before that enemy moves (decision 4). | `src/core/turn.ts` |
| 4 | Mid-phase reactions | Stun / lure / knock-out on an enemy that has not acted yet → its intent is re-planned and re-announced before it acts. | `syncIntents` in `src/core/enemies.ts` |
| 5 | Lured enemies | Use the existing `chase` intent with `targetId` = the lure target (e.g. a chicken), not only the player. | `planIntent` |
| 6 | `slide` collisions | Only hitting an **entity** is a collision (`onCollide` applied to both, each effect with `who` rewritten to that entity). A wall just stops the slide. | `src/rules/effects.ts` |
| 7 | Who triggers `onEnterTile` | Enemies, animals and pushed objects — **not the player** (they would slide on their own mud mid-move). | `src/core/terrain.ts` |
| 8 | Tile effects as rule sources | A mud tile is passed to rules as a transient pseudo-entity `tile:x,y` with the effect's tags (it is not in `state.entities`). | `tileEffectEntity` |
| 9 | `knockedOut` | Permanent; `Status.turnsLeft` is ignored (0). A knocked-out enemy never acts, does not block the player, can't be targeted again. | effects + `world.ts` |
| 10 | Status timing | Statuses tick once per enemy phase; a status added during the current step is not ticked until the next phase ⇒ `stunned 1` = exactly one skipped enemy phase. | `tickStatuses` |
| 11 | `loseHeart` (rake fail) | Emits the existing `caught` event (`byId` = the guard) and counts in `stats.timesCaught`; no push-back. | effects |
| 12 | Bees (`throwHive`) | One swarm entity (`kind: 'animal'`, tags from the tool, `lifetime = params.turns`). After `onPlace`: if a decoy lured it, it swarms the decoy; else it chases the nearest conscious enemy **not nullified** for it (rule #6), 2 tiles/phase, and stings when adjacent (`stunned params.stunTurns`). | `src/core/tools.ts`, `animals.ts` |
| 13 | Mud (`spillSlippery`) | `params.tiles` tiles starting at the target, continuing along the main axis from player to target; permanent (`turnsLeft: null`). `params.slideTiles` is unused (the rule's `slide.tiles` decides). | `tools.ts` |
| 14 | Cow bell (`noiseLure`) | A noise at the target tile; its `sourceId` is a transient id (`cowBell-t<turn>`) not in `state.entities`. | `tools.ts` |
| 15 | Placing objects | Scarecrow / hay bale need an empty tile (no loot/animals). Any announced enemy path through the new object is cut short and re-announced. | `cutPathsAt` |
| 16 | `push` | Only `heavy` objects, from the tile next to them; the player does not move; the tile behind must be empty. Uses the turn's action. | `checkPush` / `applyPush` |

Not built (needs sight/spotting, a later task): the scarecrow's own "guards who see it stare it
down" effect; spotting/heat from `sightTiles`.

**Answer (L, 2026-12-05):** all 16 blessed as written; referenced from CONTRACTS.md §7.
