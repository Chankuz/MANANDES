# E → K: what the engine expects from the `auditor` def (K-13)

**From:** E · **Date:** 2026-12-05 · **Blocking:** no — engine tested against a fixture with exactly this shape.

```json
{
  "id": "auditor",
  "tags": ["guard", "boss"],
  "behaviour": "boss",
  "sightRange": 4, "hearingRange": 4, "speed": 1, "heatOnSpot": 15,
  "params": { "stampCount": 3, "stampCooldown": 2, "stampTurns": 2, "stampRange": 5 }
}
```
- **Tag `guard` is required** for the knock-out path: rule #8 `rakeFromBehind` targets `all:[guard]`.
  With it, no new rule is needed (a stunned enemy counts as unaware, see E-to-L-boss). If you'd rather keep
  the boss out of `guard` (e.g. so `noiseDrawsGuards` doesn't pull it), add a rake rule targeting `all:[boss]`.
- params (all optional, defaults shown): `stampCount` 3 (clamped 1–3), `stampCooldown` 2 (stamps when
  `turn % cooldown === 0`), `stampTurns` 2 (player turns a stamp blocks), `stampRange` 5 (max tiles from the boss).
- Set `"bossId": "auditor"` on the district to spawn it in the final room (next to the vault if the room has one).
