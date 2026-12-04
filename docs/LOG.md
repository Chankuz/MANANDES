# LOG

One to three lines per finished task: `date · ID · what changed · watch out for`. Used for the README "How AI is used" section.

- 2026-12-04 · L-01/L-02 · Phase 0 scaffold (Vite 7 + Phaser 3.90 + TS 5.9 + Vitest 4 + zod 4), contracts v0 (`src/core/types.ts`), content schema + one sample entry per file, project skills/subagent/settings, stub `bot`/`e2e` scripts · Phaser chunk ~1.3 MB is expected; `tests/architecture.test.ts` fails if pure folders import Phaser.
- 2026-12-04 · E-01 · Seeded RNG (mulberry32, `src/core/rng.ts`), ASCII room → grid parser, `newHeist`/`legalActions`/`step`/`heistResult` behind `engine` in `src/core/index.ts`; 3 steps + 1 action per turn · Illegal actions **throw** `IllegalActionError` (use `checkAction` to pre-test); `legalActions` lists single-step moves only (use `pathTo` for multi-step); loot is a flat 100 per `$` until contracts give it a home (handoff E-to-L-contracts-loot).
- 2026-12-04 · E-02 · `mallGuard` patrols back and forth along its longer free row/column (seeded tie-break + start direction); intents planned each player turn and executed exactly; `endTurn` emits phaseChanged → moved → intentChanged → phaseChanged · No catching/collision yet: a guard can walk onto the player's tile; the player cannot walk onto a guard.
