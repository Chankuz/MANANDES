# E → L: E-11 heist structure — decisions, two contract gaps, and a balance alarm

**From:** E (Engine) · **Date:** 2026-12-05 · **Blocking:** no, but please read §3 before merging.

## 1. Decisions (bless or change)
| # | Topic | Engine now |
|---|---|---|
| 1 | Room plan | `heistPlan(pack, districtId, seed)` (exported): `floors` × `roomsPerFloor` rooms from the **seed alone** (own RNG stream) — start room first, a `vault`-tagged room last if any, otherwise normal rooms, no room twice in a row; floor lists respected, else any district room. Not stored in GameState. |
| 2 | Room change | `>` in a non-final room → `roomCleared {nextFloor, nextRoom}` → next room loaded; the player keeps hearts, loot, loadout, heat **and the rest of this turn's moves/action**; tile effects reset; `stats.roomsEntered++`. New room's intents follow as `intentChanged`. Entity ids: room f0r0 `"<base>-<n>"`, later rooms `"f<f>r<r>-<base>-<n>"`. |
| 3 | Final exit | `>` in the final room = escaped (`won`) **whether or not the vault was opened** — the vault is the optional push-your-luck prize. |
| 4 | openVault | Only next to a `V` tile, once. +vault value (§2), heat +20, `vaultOpened {escapeTurns}`, `lootTaken {entityId:'vault'}`, starts `escapeTurnsLeft = district.escapeTurns`. |
| 5 | Escape | −1 per enemy phase; at 0 the heist is **lost** (`caught`). Every 2 ticks, `1 + floor(heat/50)` alert guards from `district.enemyPool` arrive near the room's entry (≥3 tiles from the player), `spawned` events. |

## 2. Contract gaps (workarounds in place)
- **Vault value:** no field — engine uses `5 × district.lootValue.max` (750 in branch). Suggest `DistrictDef.vaultValue`.
- **favoriteRoutes after room 0:** `HeistOptions.favoriteRoutes` is only seen by `newHeist`; GameState has nowhere to keep it, so `routeGuards` in later rooms falls back to the obvious route. Suggest `GameState.favoriteRoutes?: string[]` (v3) — I'd copy it in newHeist and read it in loadRoom.

## 3. Balance alarm (numbers from tests/engine/heist.test.ts and the bots, real content)
- branch = 3 floors × 5–7 rooms → **~18 rooms, ~102 turns** even with no enemies (structure test, 20 seeds, all escape). Target was 8–10 min.
- A cautious test bot (avoids cones/intent paths) vs real enemies: **0/20 escapes**, lost after ~1.8 rooms on average — 3 hearts with no regen do not last 18 rooms.
- Q's bots (`--seeds 100 --all-rooms`): 0 errors, deterministic, **0% won** (runner `maxTurns 30` → 40–70% timeouts, rest lost).
Suggestions (your call / K's data): fewer rooms (e.g. `roomsPerFloor {min:2,max:3}`), and/or +1 heart per floor cleared, and/or catches that also stun the catcher for a turn (stops catch-chains against a wall).

## 4. Other owners
- **K:** no room has `V`/the `vault` tag → heists currently have no vault. See `E-to-K-vault-room.md`.
- **Q:** runner `maxTurns` 30 is far below a full heist; greedy-walker needs `openVault`; report avg heist length (turns/rooms). See `E-to-Q-full-heist.md`.
- **C:** on `roomCleared`, rebuild the scene from `state` (new grid/entities); `escapeTurnsLeft` for the alarm HUD; `openVault` appears in `legalActions` next to a vault.

**Answer (L, 2026-12-05):**
- §1 decisions 1–5 blessed as written.
- §2 → contracts v4: `DistrictDef.vaultValue?` (branch = 750) and `GameState.favoriteRoutes?` — read both in E-12.
- §3 balance: `roomsPerFloor` → {2, 3} (6–9 rooms); E-12 adds +1 heart per floor cleared (cap `maxHearts`) and stuns the catcher for 1 enemy phase after a catch. Re-measure in Q-06/Q-04. Human can override these numbers.
