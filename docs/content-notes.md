# Content notes

One line per content entry: what it is and what it counters. Owner: Content agent (K).

- `mallGuard` — patrolling guard, 3-tile sight cone. Countered by noise/decoy lures, rake from behind.
- `cctvCamera` — fixed, turns every 2 turns (`params.rotateEvery`), 4-tile cone, +15 heat on spot. Countered by a hay bale in front of the lens (rule #4).
- `policeDog` — no sight; follows the last 4 tiles you walked (`params.scentTrail`), hears 3. Countered by chickens (rule #5).
- `counterClerk` — never moves; if it sees you it hits the alarm (+25 heat). Countered by staying out of sight or a decoy.
- `patrolDrone` — flies over obstacles, speed 3, 3-tile sight. Immune to bees (rule #6); dodge it or block sight.
- `riotCop` — guard with a shield, slow (speed 1). Bees do nothing (rule #6); rake from behind or slide it on mud.
- `cleanerBot` — cleans mud and removes hay bales; poor sight (2) but good hearing (5). Countered by a far noise lure (cow bell).
- `laserGate` — on 2 turns / off 2 turns (`params.cycleOn`/`cycleOff`), +20 heat if crossed while on. Countered by timing.
- `auditor` (boss, branch `bossId`) — tags `boss` + `guard` (chosen so rule #8 rake-from-behind and noise lures work, per the design: lure / mud-slide / rake from behind). Speed 1, sight 3, stamps 2 tiles (`stampCount`) every 2 phases (`stampCooldown`), blocked for 2 turns (`stampTurns`). Spawns as `A` on the approach to both vault chambers (mainVault (10,2), vaultCorridor (13,1)); inside the chamber it broke the cautious-bot regression floor. Countered by mud + rake, or opening the vault while it's stuck.
- `chickens` — 3 wandering noisy chickens. Draw guards (rule `noiseDrawsGuards`); dogs chase them.
- `scarecrow` — placed decoy (range 2, 2 uses); enemies that see it go to it for 3 turns (`params.turns`). Counters guards blocking a route and counter clerks; animals rush it (core rule #1, not yet in rules.json).
- `beehive` — thrown up to 4 tiles; bees chase the nearest enemy 3 turns and stun 1. Counters guards, clerks, dogs; useless vs `riotCop`/`patrolDrone` (rule #6). Bees also swarm a scarecrow (rule #1).
- `hayBale` — placed adjacent; blocks sight and can be pushed. Counters `cctvCamera` (rule #4); slides over mud (rule #7). `cleanerBot` removes it.
- `mudBucket` — 3 slippery tiles within 2; walkers slide 2 more, collisions stun both (rule #3). Counters `riotCop`, chasers; `cleanerBot` cleans it.
- `rake` — adjacent melee, no tags. Knocks out an unaware `guard` from behind (rule #8); facing = lose a heart.
- `cowBell` — noise lure up to 6 tiles away, weak (radius 3), 5 uses (design: reusable). Counters `cleanerBot`, pulls guards off a route.
- `lobbySimple` (room, start/tutorial, 11×7) — one guard patrols an open row; straight walk P→exit, 2 loot off the path. Teaches intent reading.
- `tellerHall` (room, normal, 17×9) — wall with a door splits the hall; 2 guards (one per half), loot in the 4 corners. Rewards lures that pull a guard off the door.
- `depositBoxes` (room, normal, 19×11) — enter bottom, exit top via a 1-wide corridor a guard patrols; box blocks give cover. Counters rushing the exit; wants a decoy or noise to clear the corridor.
- `staffEntrance` (room, start, 13×7) — two halves joined by one door; the guard's patrol row runs through it. Teaches timing a gap.
- `atmLobby` (room, start, 15×8) — first camera (`c`) in the open, guard behind a block. Teaches the hay bale vs camera (rule #4).
- `cashierRow` (room, normal, floors 0–1, 19×9) — 3 counter clerks behind a counter with gaps, loot behind them, a guard in the hall. Counters greed; wants a decoy or sneaking.
- `breakRoom` (room, normal, floors 0–1, 15×9) — cleaner bot (`b`) in the top room, guard patrolling the entry row, exit at the bottom. Mud/hay get cleaned here; a cow bell pulls the bot away.
- `managerOffice` (room, normal, floors 0–1, 15×9) — camera + clerk guarding the loot rooms, guard on the bottom row to the exit.
- `kennelOffice` (room, normal, floors 1–2, 17×9) — police dog (`d`) in a side office, guard in the main room. Chickens (rule #5).
- `atrium` (room, normal, floors 1–2, 19×11) — open hall with pillar pairs, patrol drone (`o`) + guard. Bees are useless; hay bales/pillars for cover.
- `checkpoint` (room, normal, floors 1–2, 17×9) — dividing wall with a laser gate (`L`) as the short cut; the long way round passes a riot cop (`r`). Timing vs mud.
- `mainVault` (room, vault, floor 2, 19×11) — vault chamber top-right with one gap; a riot cop patrols the row under the gap; camera on the left. P is 22 steps from the vault, the exit is 3 steps from it.
- `vaultCorridor` (room, vault, floor 2, 21×9) — laser gate (`L`) is the short cut through the dividing wall, the long way loops below; a riot cop patrols the row in front of the vault chamber. The exit is 1 step from the vault.
- `branch.enemyPool` (escape reinforcements) — mallGuard 3, policeDog 1, riotCop 1. Only enemies that can chase: cameras, clerks, lasers and cleaners would just stand at the entry.
- `routeGuards` (countermeasure, routeRepeat) — +1 mallGuard placed on the player's favourite route.
- `motionSensors` (countermeasure, stealth) — +2 sensors; sneaking past sight cones stops being free.
- `animalSpeakers` (countermeasure) — answers heavy animal use: animals are ignored.
- `extraCleaners` (countermeasure, terrainUse) — +1 cleanerBot that cleans mud and clears hay.
- `fastCameras` (countermeasure, blindSpots) — cctvCamera `rotateEvery` −1 (2 → 1), so blind-spot timing gets tight.
- `extraRiot` (countermeasure, loudGreedy) — +1 riotCop (shield, bees useless) for loud, greedy runs.
- `ui.*` lines for C: controlsHint, toastUnreachable, caught, heistWon, heistLost, usesLeft (`{n}` = number placeholder).
- `ui.hudStatus` (`{turn}` `{moves}` `{hearts}` `{maxHearts}` `{seed}`), `ui.toastNoMoves`; `ui.controlsHint` now lists 1-3 tool · ESC cancel (C-to-K-ui-keys).
- (K-09, C-04 batch) `ui.hudStatus` adds `{maxMoves}` `{load}` `{loot}`; `ui.heavyLoad` (fills `{load}`, keeps leading space), `ui.lootGain` (`{n}`), `ui.endStats` (`{loot}` `{turns}`), `ui.endRetry`.
- (K-10, C-08 batch) `ui.toolNoTargets`, `ui.heatLabel` (≤6 chars), `ui.toastSpotted` (short, fires often), `ui.toastAlarm`. No placeholders.
- (K-11, C-06 batch) 23 campaign-screen keys: title, judge samples, grace toggle (`{state}` = `ui.on`/`ui.off`), `ui.farmDebt` (`{debt}`), `ui.preheistTitle` (`{n}`), `ui.summaryDebt` (`{before}` `{after}` `{paid}`), `ui.campaignWon`. Leading key letters are shortcuts — keep them.
- (K-14, C-10 batch) `ui.hudFloor` (`{floor}` `{floors}` `{room}` `{rooms}`), `ui.roomEntered` (`{floor}` `{room}`), `ui.vaultPrompt` (keep `V`), `ui.vaultOpened`, `ui.escapeCountdown` (`{n}`, ≤16 chars), `ui.reinforcements`.
- `decoyDrawsAnimals` + `animalsFindDecoy` (rules) — core rule #1 in both placement orders: animals run to a decoy for 3 turns (scarecrow + chickens = guards watch a chicken party). No maxDistance, rooms are small.
- `mudSlides` (rule #3) — walkers on slippery slide 2, collision stuns 1; excludes `flying` and `heavy` (heavy is rule #7).
- `hayBlocksSight` (rule #4) — `sightBlock` cuts cones; counters cameras.
- `dogsChaseChickens` (rule #5) — everyTurn lure 1 turn (re-fires while chickens live), priority 20 so it beats other dog lures.
- `beesBounceOffShields` (rule #6) — nullify, priority 100; bees vs `shield`/`flying`.
- `heavySlidesOnMud` (rule #7) — onEnterTile slippery + heavy → slide 20 (stops at the first blocker). Uses onEnterTile, not the sketch's onPush, because onPush can't see the mud.
- `rakeFromBehind` / `rakeFacing` / `rakeAwareGuard` (rule #8) — knockout vs 2 non-overlapping fail cases (lose a heart + bark `barks.rakeFail`). Raking non-guards matches nothing.

## Text pools and `when` tags (K-08)
Counts: headlines 31, dossier 24, barks 42, bankLetters 6. A line with no `when` is generic (fits anywhere in its pool). Pickers choose among lines whose `when` tags all match.
- `headlines` — heist outcome `escaped` | `caught` | `abandoned` (= `HeistResult.outcome`); profile feature `routeRepeat` | `stealth` | `animalUse` | `terrainUse` | `blindSpots` | `loudGreedy`; `cm:<countermeasureId>` for the news the day a countermeasure lands.
- `dossier` — `cm:<countermeasureId>` (3 per countermeasure, including its `dossierLineKey`); no `when` = generic suspect notes.
- `barks` — `heistStart`, `spotted`, `caught`, `lootTaken`, `greedy`, `toolUsed:<toolId>` (all 7 tools), `takedown`, `rakeFail`, `lowHeart`, `escaped`, `lost`.
- `bankLetters` — `foreclosure` letter has no tag (the intro); `debtUpdate` (`{debt}`), `paymentReceived` (`{paid}`), `debtHalf`, `countermeasureAdded`, `debtCleared`. Placeholders use `{name}`, filled by `t(pack, key, vars)`.
- Vault room rule: the exit must be ≤ ~4 steps from the vault. With the vault's 750 carried, greed leaves 1 step/turn, and the countdown is 7 turns (`tests/engine/heist.test.ts` enforces that every seed escapes once enemies are removed). Put the danger on the way in, not on the way out.
- `barks` boss tags (K-13): `boss` (intro), `stamped`, `auditorDown` — spoken by the Auditor, not the farmer.
