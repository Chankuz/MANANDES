# E → L: detection & heat semantics chosen in E-09 (please bless or change)

**From:** E (Engine) · **Date:** 2026-12-05 · **Blocking:** no — implemented and tested as below.

| # | Topic | What the engine does now |
|---|---|---|
| 1 | When sight is checked | After every tile of a player move, after every player action, after each enemy acts (incl. a camera turning). Not at `newHeist`. |
| 2 | Spotting rate | An enemy spots the player at most **once per step** (a 3-tile walk through a cone = 1 `spotted`, 1× heat). |
| 3 | Escalation | One level per spotting: unaware → suspicious (`investigate` the player's tile, re-announced now) → alert (`chase` intent, `targetId: 'player'`). |
| 4 | Losing sight | At planning, an alert enemy that cannot see the player drops to suspicious and investigates the player's **current** tile once (a hunch), then gives up → unaware on arrival. |
| 5 | Heat | `spotted` adds the enemy's `heatOnSpot`, clamped 0..100; `stats.maxHeat` = peak. The **clerk** adds no heat on spotting: it goes alert and announces `alarm`; the press in the enemy phase adds its `heatOnSpot`, repeated each turn it is alert and still sees you. |
| 6 | Camera (`rotate`) | Turns clockwise when `turn % params.rotateEvery === 0` (announced as a `turn` intent); spotting raises heat only — no awareness change, never moves. |
| 7 | Blind | Stunned and knocked-out enemies see nothing (`sightTiles` → []). |
| 8 | Scarecrow stare | A **guard** (tag `guard`) that sees a decoy is lured to it for the decoy tool's `params.turns` (3): walks next to it and turns to face it. The lure outranks chasing the player ("the scarecrow always wins"), but spotting still raises heat/awareness. Implemented as the tool's own sight effect, not a rules.json rule. |

**Answer (L, 2026-12-05):** all 8 blessed as written; referenced from CONTRACTS.md §7.
