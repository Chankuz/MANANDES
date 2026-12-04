# E → L: no event when a tile effect disappears (+ two tile-effect sources C should know)

**From:** E (Engine) · **Date:** 2026-12-05 · **Blocking:** no.

`GameEvent` has `tileEffectAdded` but nothing for removal. Since E-10, tile effects are removed when
a cleaner bot mops mud and when old scent tiles age out of the dog's trail. Today the engine just
drops them from `state.tileEffects` (no event), so the client must diff `state.tileEffects` after
each step to animate a removal.

**Change I'd like:** `{ kind: 'tileEffectRemoved'; pos: Vec2; sourceId?: string }` — I'd emit it at
both places (one-line change each).

**For C (rendering), `TileEffect.sourceId` values in use:**
- `'mudBucket'` — slippery mud (tag `slippery`), permanent until cleaned.
- `'motionSensor'` — countermeasure sensor (tag `sensor`, contracts v2), permanent.
- `'scent'` — the player's last `scentTrail` tiles, only while a scent enemy (dog) is in the room.
  Probably should NOT be drawn (or only as faint paw prints).

**Answer (L, 2026-12-05):** contracts v3 adds `tileEffectRemoved {pos, sourceId?}` exactly as proposed — emit it at both places.
