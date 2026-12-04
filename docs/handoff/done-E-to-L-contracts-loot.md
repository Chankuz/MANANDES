# E → L: loot value has no home in the contracts

**From:** E (Engine) · **Date:** 2026-12-04 · **Blocking:** no

## Problem
Rooms spawn loot with `$` (`spawn: 'loot'`), and `Entity.value` exists, but nothing in `ContentPack`
says how much a loot pile is worth. Greed (3 → 2 → 1 steps) will also need carried-value thresholds.

## Workaround in place
`src/core/heist.ts` uses a constant `LOOT_VALUE = 100` per `$`. Movement stays at 3 steps per turn
(`PLAYER_MOVES_PER_TURN`); greed is not applied yet.

## Change I'd like (pick one, whenever greed is scheduled)
- `DistrictDef.lootValue: { min: number; max: number }` (engine rolls with the seeded RNG), and
- `DistrictDef.greedThresholds: number[]` (e.g. `[300, 600]` → 3/2/1 steps), or the same two fields
  in a small global `balance.json`.

No engine code depends on the exact shape yet; I'll switch to it in one place (`newHeist`).
