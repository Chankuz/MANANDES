# K → E: `auditor` boss data (K-13) — one extra param

`src/content/enemies.json` → `auditor`: tags `["boss", "guard"]`, behaviour `boss`, sightRange 3, hearingRange 4, speed 1, heatOnSpot 15.

`params`:
| name | value | meaning |
|---|---|---|
| `stampCount` | 2 | tiles stamped per stamp action (design: 1–3) |
| `stampCooldown` | 2 | enemy phases between stamps |
| `stampTurns` | 2 | **extra:** how long a stamped tile stays blocked (design: "unusable for 2 turns"). Use it as the `TileEffect` lifetime, or ignore it if E-13 hard-codes 2. |

Other notes:
- It has the `guard` tag on purpose: rule #8 (`rakeFromBehind` / fail rules) and `noiseDrawsGuards` apply, which matches the design (lure it, slide it on mud, then rake from behind). If the boss must not be one-shot by a rake, filter `boss` in the engine or tell K to drop `guard`.
- Spawned by legend char `A` in the vault rooms `mainVault` (10,2) and `vaultCorridor` (13,1), on the approach, outside the vault chamber. Inside the chamber (16,3)/(17,3) it made `heist.test.ts` regression floor fail (cautious+flee bot 0/20) while the boss is still a static enemy — revisit placement once E-13 lands. `branch.bossId = "auditor"`.
- Barks: `barks.auditorIntro` (when `boss`), `barks.auditorStamp` (`stamped`), `barks.auditorDown` (`auditorDown`).
