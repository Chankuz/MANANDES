# TASKS — work board

Maintained by the Lead. Agents may set **their own** tasks to `doing` / `review`. Only the Lead sets `done` (after merge + `integrate-and-verify`).
Status: `todo` → `doing` → `review` → `done` · Current tier: **Tier 0** · Current week: **1 (4–11 Dec)**

**Week 1 gate: MET 2026-12-04** (C-02 + Q-01 merged; bot 100 seeds deterministic, e2e clean). Was: playable on the grid (move + guard + intent arrows) and the bot passes the same seeds repeatably → then open Y (City) and K at full speed.

## Week 1

| ID | Task | Owner | Status | Waits for | Done when (checkable) |
|---|---|---|---|---|---|
| L-01 | Scaffold + scripts + CLAUDE.md | L | done | — | `npm run check` passes on the empty project |
| L-02 | Contracts v0 + schema | L | done | L-01 | typecheck passes, CONTRACTS.md complete |
| E-01 | Seeded RNG (`src/core/rng.ts`, implements `Rng`) + grid from a `RoomTemplate` + turn loop (≤3 steps + 1 action, then `endTurn`) | E | done | L-02 | tests: 4-step move rejected; second action in a turn rejected; same seed ⇒ same state |
| E-02 | One guard: patrol + intent shown before moving | E | done | E-01 | test: over 100 seeds the guard's executed move equals its announced intent every turn |
| C-01 | Phaser config 640×360, pixelArt, integer scaling on resize | C | done | L-01 | grid visible, not blurry; resizing the window stays crisp (screenshot in PR/LOG) |
| C-02 | Draw grid, click/WASD to move, show intent arrows (placeholder rectangles); build from engine `newHeist` state and retire `previewRoom()` (no second ASCII parser in render) | C | done | E-02, C-01 | playable: walk one turn, the guard moves along its arrow |
| K-01 | Sample data: mall guard, scarecrow, chickens + 3 ASCII rooms | K | done | L-02 | `npm run validate:content` passes |
| Q-01 | Headless runner + first bot + Playwright smoke test (replace stubs in `tools/bot/run.ts`, `tests/e2e/run.ts`) — Playwright uses local Chrome (`channel: 'chrome'`), no browser download | Q | done | E-02 | bot finishes a small run on 50 seeds; smoke test fails on any console error and passes on main |
| A-01 | Script comparing FLUX.2 klein 4B vs Z-Image Turbo with one prompt set | A | todo | — (machine idle) | 5 images per model + rows in ASSETS.md |
| A-02 | Placeholder-quality sprites for keys already in content: `enemy-mall-guard`, `animal-chicken`, `icon-chickens`, `decoy-scarecrow`, `icon-scarecrow` (32 px, palette-checked) | A | todo | A-01 | files in `public/assets/` named by key + rows in ASSETS.md |
| H-01 | **Human:** download backup model weights + note sources | human | todo | — | files on disk + links in ASSETS.md |
| H-02 | **Human:** ask Discord (must AI be in-game? reuse old code? scoring weights?) | human | todo | — | answers noted (or "no answer yet") in docs/LOG.md |
| H-03 | **Human:** Event Hub profile + create solo team | human | todo | — | checklist ticked |

## Backlog — week 2 (not started; Lead will split into tasks on 11 Dec)

- E: reaction-rule engine reading `rules.json` — rule #1 is now data (`decoyDrawsAnimals`, `animalsFindDecoy`); see `docs/handoff/K-to-E-rules-decoy-animals.md` (dedupe answered in CONTRACTS.md §7). K adds rules #3–#8 alongside.
- E: `spawnDecoy` (scarecrow) + `spawnAnimals` (chickens) tool effects.
- L: contracts v1 — add `DistrictDef.lootValue {min,max}` (rolled with seeded RNG) + `DistrictDef.greedThresholds number[]` (3→2→1 steps), answering `docs/handoff/E-to-L-contracts-loot.md`; E keeps `LOOT_VALUE = 100` until then. Do this before scheduling greed.
- C: pickup key/auto-pickup when standing on loot; move hardcoded UI strings (controls hint, toasts) into `text.json` `ui.*` keys (needs K lines).
- E: catching — guards currently walk through the player mid-path (C-02 note).
- K: more `start`-tagged rooms — today only `lobbySimple` is a start room, so every seed plays the same room (Q-01 note).
- K: `cctvCamera` + `counterClerk` enemy defs so rooms can use the `c` / `k` legend chars.

## Bugs (QA files them here, tagged with the owner)

| ID | Bug | Owner | Status | Seed / repro |
|---|---|---|---|---|
| B-01 | No favicon → Chrome logs a 404 console error on every load; e2e allow-lists `/favicon.ico` | C, Q | doing | any seed; `npm run e2e` with the allow-list removed. Fix: `<link rel="icon" href="data:,">` in index.html, then Q removes the allow-list |
