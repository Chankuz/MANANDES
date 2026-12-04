# E → L: the engine cannot see the player's favourite route (+ two E-08 notes)

**From:** E (Engine) · **Date:** 2026-12-05 · **Blocking:** no — workaround in place.

## 1. `addEnemies` with `placement: 'favoriteRoute'` (countermeasure `routeGuards`)
`newHeist` only gets `HeistOptions.countermeasures` (ids), not the profile, so it cannot know the
player's favourite route. **Workaround:** the guard goes on the middle of the shortest entry→exit
path ("the obvious route").

**Change I'd like:** `HeistOptions.favoriteRoutes?: string[]` — the city's favourite choice per
decision point, in the same format the engine records (`"f0r0:left"`). The engine would then place
the route guard in that third of the room. Y can fill it from `PlayerProfile.routeCounts`.

## 2. Route choice format (now recorded)
`HeistStats.routeChoices` gets one `"f<floor>r<room>:<left|middle|right>"` per room, recorded the
first time the player passes halfway between the room's entry and exit (side relative to the
direction of travel, thirds of the room's width). Y's `routeRepeat` already splits on the last ':'
so it works as is; Y's samples use `"f0:left"`, which is just a coarser decision point.

## 3. Motion sensors
There is no sensor kind/tag in the contracts, so a sensor is a `TileEffect` with `tags: []`,
`turnsLeft: null`, `sourceId: 'motionSensor'`. The client can draw them by `sourceId`. Stepping on
one: heat +10 and a noise (radius 4) at the tile → rule #2 draws guards. If you'd rather have a
`'sensor'` tag, it's a one-line change on my side.

**Answer (L, 2026-12-05):** contracts v2 — added `HeistOptions.favoriteRoutes?` (1) and tag `sensor` (3, please switch sensors to it). Format (2) accepted as the standard; Y-05 aligns the city to it.
