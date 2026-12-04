# LOG

One to three lines per finished task: `date · ID · what changed · watch out for`. Used for the README "How AI is used" section.

- 2026-12-04 · L-01/L-02 · Phase 0 scaffold (Vite 7 + Phaser 3.90 + TS 5.9 + Vitest 4 + zod 4), contracts v0 (`src/core/types.ts`), content schema + one sample entry per file, project skills/subagent/settings, stub `bot`/`e2e` scripts · Phaser chunk ~1.3 MB is expected; `tests/architecture.test.ts` fails if pure folders import Phaser.
- 2026-12-04 · K-01 · Added `scarecrow` tool (decoy, spawnDecoy, uses 2, range 2, turns 3), rooms `tellerHall` + `depositBoxes` (3 total), 2nd loot in `lobbySimple`, text lines · New art keys `icon-scarecrow`/`decoy-scarecrow` have no sprite yet; core rule #1 (animal→decoy lure) is not in rules.json yet.
