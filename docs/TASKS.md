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
| A-02 | Placeholder-quality sprites for every `spriteKey`/`iconKey` in `src/content/*.json` (8 enemies + 7 tools + icons; list them with a script, don't hand-copy) (32 px, palette-checked) | A | todo | A-01 | files in `public/assets/` named by key + rows in ASSETS.md |
| H-01 | **Human:** download backup model weights + note sources | human | todo | — | files on disk + links in ASSETS.md |
| H-02 | **Human:** ask Discord (must AI be in-game? reuse old code? scoring weights?) | human | todo | — | answers noted (or "no answer yet") in docs/LOG.md |
| H-03 | **Human:** Event Hub profile + create solo team | human | todo | — | checklist ticked |

## Week 2 (pulled forward 2026-12-04 — human approved)

Order within each owner is top-down. Contracts are v1 (`lootValue`, `greedThresholds`, `Entity.lifetime`).

| ID | Task | Owner | Status | Waits for | Done when (checkable) |
|---|---|---|---|---|---|
| L-03 | Contracts v1: loot value + greed thresholds + `Entity.lifetime` | L | done | — | `npm run check` passes; CONTRACTS.md change log |
| E-03 | Catching + hearts + lose: an enemy whose move path reaches the player's tile stops on the tile before it; player loses 1 heart, `caught` event, player pushed 1 tile away from the enemy (or stays if blocked); 0 hearts ⇒ phase `lost`, `heistResult` outcome `caught`; `graceMode` ⇒ 4 hearts. Guards no longer walk through the player. | E | done | — | tests for each clause; intent-promise test still passes (a caught guard's move is the announced path truncated) |
| E-04 | Loot + greed + exit: walking onto `$` auto-picks it up (value rolled from `lootValue` with the seeded RNG; `pickup` action stays legal); steps/turn from `greedThresholds`; standing on `>` ⇒ phase `won`, `heistResult` outcome `escaped` with `lootValue` (single room for now — floors come later) | E | done | E-03 | tests: value within range and deterministic; 3/2/1 steps at the thresholds; exit ⇒ won; drop `LOOT_VALUE` |
| E-05 | Rules engine + chickens: `useTool` (slot, range, uses), `spawnAnimals` spawns N chickens (`lifetime`), chickens wander via seeded RNG and emit `noise` each turn; rules from `rules.json` evaluated on `onPlace` / `onNoise`; `investigate` effect sets guard `suspicious` + `investigate` intent; dedupe per CONTRACTS §7 | E | done | E-04 | tests in `tests/engine/rules/`: `noiseDrawsGuards` fires in range, does not fire out of hearing range / on non-guards; dedupe test; uses decrement and 0 uses rejected; exports `toolTargets(state, slot, pack)` (CONTRACTS §7) |
| E-06 | Scarecrow + rule #1: `spawnDecoy` (lifetime from params), `lure` effect; `decoyDrawsAnimals` + `animalsFindDecoy` both orders; interaction test: lured chickens still draw the guard (per `docs/handoff/K-to-E-rules-decoy-animals.md`) | E | done | E-05 | tests for both orders, not-firing case, interaction; handoff moved to `done-` |
| K-02 | Remaining Tier 0 enemy defs (8 total): `cctvCamera`, `policeDog`, `counterClerk`, `patrolDrone`, `riotCop`, `cleanerBot`, `laserGate` + name lines + content-notes | K | done | — | `validate:content` passes; 8 enemies |
| K-03 | Remaining Tier 0 tools (7 total): `beehive`, `hayBale`, `mudBucket`, `rake`, `cowBell` + name/desc lines | K | done | — | `validate:content` passes; 7 tools, all `uses: 2` except cow bell per design |
| K-04 | Rules #3–#8 as RuleDefs (see CONTRACTS.md table) | K | done | K-02, K-03 | `validate:content` passes; 9+ rules; each has a one-line description |
| K-05 | Rooms toward 10–12 total, incl. ≥2 more `start` rooms; may use new enemy chars via `legend` (e.g. `d` policeDog) | K | done | K-02 | `validate:content` passes; ≥3 start rooms; Q's `--all-rooms` bot run has 0 errors |
| K-06 | All 6 countermeasures + dossier lines + `ui.*` lines C needs (controls hint, unreachable toast, caught, won/lost) | K | done | — | `validate:content` passes; 6 countermeasures |
| C-03 | Tool bar: keys 1–3 select a loadout slot, highlight tiles within `ToolDef.range`, click sends `useTool`; show uses left; engine errors shown via toast | C | done | — | `npm run e2e` passes; screenshot with a slot selected |
| C-04 | Caught / hearts / won / lost feedback: react to `caught`, `phaseChanged`; simple end panel with R to retry; auto-pickup feedback (floating number) | C | done | E-03, E-04 | `npm run e2e` passes; screenshots of caught + won |
| C-05 | Move hardcoded UI strings to `text.json` `ui.*` keys | C | done | K-06 | no user-facing string literals in `src/scenes`/`src/ui` except debug |
| Y-01 | Save adapter: `SaveFile` load/save via localStorage behind try/catch, in-memory fallback, `schemaVersion` check + default save | Y | done | — | tests (vitest, fake storage): throwing storage still works; wrong schemaVersion ⇒ default; round-trip |
| Y-02 | Player profile: fold a `HeistResult` into `PlayerProfile`; derived features per `ProfileFeature` (route repeat, stealth, animal use, terrain use, blind spots, loud/greedy) as 0..1 scores | Y | done | Y-01 | tests with hand-made HeistResults |
| Y-03 | Bandit: Thompson sampling (Beta via seeded RNG) picks 2 of 6 countermeasures; priors weighted by profile features; reward update after a heist; 3 judge sample profiles (sneaky / chaotic / greedy) | Y | done | Y-02 | test: the 3 sample profiles pick different countermeasure pairs (≥80% of 200 seeds pick the matching counter) and the same seed ⇒ same pick |
| Q-02 | Remove the favicon allow-list from e2e (B-01) | Q | done | — | `npm run e2e` passes without the allow-list |
| E-07 | Rules #3–#8 in the engine per `docs/handoff/K-to-E-rules-3-8.md` and CONTRACTS §7 rule semantics (needs the matching tools: mud, hay bale, bees, rake; dog/camera/riot behaviour only as far as the rules need) | E | done | E-06 | rule tests: fires / does not fire / one interaction each; bot 0 errors |
| K-07 | UI keys from `docs/handoff/C-to-K-ui-keys.md` (`ui.hudStatus`, `ui.toastNoMoves`, controls hint with "1-3 tool · ESC cancel") | K | done | — | `validate:content` passes; handoff moved to `done-` |
| K-08 | Text pools (Tier 0, pulled forward): headlines ~30, dossier lines (≥2 per countermeasure + generic), farmer barks ~40 (tagged `when`: caught, greedy, lootTaken, toolUsed:<id>, escaped, lost…), bank letters ~6 (foreclosure + debt updates) | K | done | K-07 | `validate:content` passes; counts met; no real names/brands |
| Y-04 | Dossier + text picker (pure): `buildDossierEntry(save, result, chosen, pack, rng)` → `DossierEntry` (headline + lines picked from `text.json` pools by `when` tags derived from profile features, outcome and countermeasures, e.g. `cm:<id>`); `pickBark(pack, tags, rng)`; `bankLetterFor(debtBefore, debtAfter, pack)` | Y | done | K-08 tags (use content-notes) | tests: deterministic per seed; each chosen countermeasure contributes ≥1 dossier line; fallback line when no tag matches |
| E-08 | Apply countermeasures in `newHeist` (`HeistOptions.countermeasures` → `CountermeasureDef.effects`: addEnemies / addSensors / ignoreTag / modifyEnemy) + emit nothing new; `HeistStats` fields filled (routeChoices, toolUses, tagUses, noise, timesSpotted, maxHeat) so the city learns from real numbers | E | done | E-07 | tests per effect kind; bot 0 errors with random countermeasure pairs |
| E-09 | Sight + heat: sight cones (guard 3, camera 4; blocked by walls and `onSightCheck` rules), `spotted` → awareness suspicious → alert, alert = `chase` intent, heat 0..100 rises on spotted/alarm (`heatOnSpot`), camera `rotate`, clerk `stationaryAlarm`; scarecrow "guards who see it stare for 3 turns" (E-06 gap); fill `HeistStats.timesSpotted` / `maxHeat` | E | done | E-07 | tests per clause; intent promise still holds; bot 0 errors |
| E-10 | Remaining behaviours: dog `scent` (follows the player's last 4 tiles), drone `fly` (ignores obstacles, fast), cleaner (removes mud/hay), laser `cycle` | E | done | E-09 | tests per behaviour; all 11 rooms bot-clean |
| E-11 | Heist structure: 3 floors × rooms from `roomsPerFloor`, room-to-room via `>` (`roomCleared` event), vault room on the last floor, `openVault` → escape countdown (`escapeTurns`) with reinforcements by heat, exit on a different tile than entry | E | done | E-10 | a full heist is playable by the bot end to end; bot reports avg heist length |
| C-08 | Show detection: sight cones from `sightTiles` (tinted overlay; hay-cut visible), awareness icon over enemies (?, !), `spotted` flash, heat meter in the HUD, camera rotation, clerk `alarm` feedback; render all tool entities (bees, mud tiles, hay, scarecrow) distinctly | C | done | E-09 | e2e passes; screenshots: cone + suspicious + alert + heat > 0 |
| Q-04 | Balance pass after E-11: report heist length (target 8–10 min ≈ turns × est. seconds/turn), win/lose per bot, heat, greed reach; recommend numbers (threshold, heatOnSpot, sight, loot) as a handoff to L/K/E — don't change content | Q | todo | E-11 | `docs/qa-reports/` report with a recommendation table |
| Y-05 | `favoriteRoutes(profile, n)` → route keys in the v2 format for `HeistOptions.favoriteRoutes`; update sample profiles' `routeCounts` to the v2 `f<floor>r<room>:<side>` format | Y | done | — | tests; samples still pass Y-03 thresholds |
| E-12 | Contracts v4 reads (`vaultValue`, `GameState.favoriteRoutes`) + emit `tileEffectRemoved` (v3) + balance levers: +1 heart per floor cleared (cap maxHearts), catcher stunned 1 enemy phase after a catch | E | doing | E-11 | tests per clause; E's cautious test bot escapes ≥50% of 20 seeds with real enemies |
| K-12 | Vault rooms: ≥2 rooms tagged `vault` with a `V` tile, floors [2], per `docs/handoff/E-to-K-vault-room.md`; extend `branch.enemyPool` beyond mallGuard if reinforcements should vary | K | doing | K-11 | `validate:content` passes; every heistPlan seed ends in a vault room |
| Q-06 | Full-heist runner per `docs/handoff/E-to-Q-full-heist.md`: maxTurns ≥ 200, bots use `openVault` (greedy always, sneaky never, chaotic by RNG), report avg rooms / turns / escape-phase outcome per bot | Q | doing | E-11 | `npm run bot -- --seeds 100` 0 errors, deterministic, table incl. avg rooms & turns |
| C-10 | Room changes + vault: rebuild scene on `roomCleared` (new grid/entities, keep HUD), floor/room indicator, `openVault` (V key / button when legal), `vaultOpened` alarm + escape countdown in HUD, reinforcements `spawned` feedback | C | doing | E-11 | e2e passes; screenshots: room 2 after `>`, vault opened + countdown |
| C-06 | Campaign flow: load save → choose countermeasures (city) → heist → fold result + update bandit + save → summary screen (debt, dossier entry, headline) → next heist; judge mode: "load sample dossier" ×3 on the title screen; grace-mode toggle | C | done | Y-04, E-08 | e2e: play to won/lost, summary shows debt change + headline; judge sample changes the chosen countermeasures |
| K-09 | Second batch of UI keys from C-04 in `docs/handoff/C-to-K-ui-keys.md` (`ui.heavyLoad`, `ui.lootGain`, `ui.endStats`, `ui.endRetry`, + `ui.hudStatus` placeholders) | K | done | — | `validate:content` passes; handoff renamed to `done-` again |
| C-07 | Reconcile HUD with K-09: one status line using `ui.hudStatus` (`{maxMoves}`, `{load}`, `{loot}` filled), drop the `ui.hudLoad` second line, remove fallbacks for keys K-09 added; trim `C-to-K-ui-keys-2.md` to keys still missing (`ui.toolNoTargets`) | C | done | — | no fallback used except listed missing keys; e2e passes; screenshot |
| K-10 | UI keys in `docs/handoff/C-to-K-ui-keys-2.md`: `ui.toolNoTargets`, `ui.heatLabel`, `ui.toastSpotted`, `ui.toastAlarm` | K | done | — | `validate:content` passes; handoff renamed `done-` |
| K-11 | UI keys batch 4 (23 title / pre-heist / summary keys) listed in `docs/handoff/C-to-K-ui-keys-3.md` | K | done | — | `validate:content` passes; no missing keys vs `PENDING_UI_TEXT`; handoff `done-` |
| Q-05 | Campaign e2e per `docs/handoff/C-to-Q-e2e-campaign.md`: title → judge sample ×3 (cms differ) → heist to won/lost → summary shows debt change + headline → save persists across reload | Q | doing | C-06 | `npm run e2e` runs it and passes; no console errors |
| C-09 | Unit tests for `src/scenes/campaign.ts` in `tests/client/` (C now owns `tests/client/`); sensor (`sensor` tag) look; consume `tileEffectRemoved` once E emits it; placeholder looks for dog/drone/cleaner/laser on/off | C | doing | — | tests pass; screenshot of sensor + laser off/on |
| Q-03 | Bot invariants for catching/greed/win (hearts never < 0, phase transitions valid); sneaky + chaotic bots once tools exist | Q | done | E-05 | `npm run bot -- --seeds 100 --all-rooms` 0 errors, deterministic |

## Bugs (QA files them here, tagged with the owner)

| ID | Bug | Owner | Status | Seed / repro |
|---|---|---|---|---|
| B-03 | Greed is unreachable: max loot in a start room is 298 < first threshold 300 (C-03b, 2000 seeds). Already reachable in non-start rooms (Q-03: sneaky carried ≥300 on seed 9 --all-rooms); re-check with E-11 multi-room heists in Q-04 | E / Q | todo | any seed, single-room heist |
| B-02 | `stats.turns` is one behind `state.turn` when the heist is won (HUD/end panel show 5, engine stats 4) | E | done | seed 7, lobbySimple, walk to `>` with loot (C-04 note). Fix so `HeistResult.stats.turns` = turns actually played |
| B-01 | No favicon → Chrome logs a 404 console error on every load; e2e allow-lists `/favicon.ico` | C, Q | done | any seed; `npm run e2e` with the allow-list removed. Fix: `<link rel="icon" href="data:,">` in index.html, then Q removes the allow-list |
