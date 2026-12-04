# From C to Q — e2e: cover the campaign flow (C-06)

- Need: an e2e pass that plays the campaign, since `tests/e2e/run.ts` is yours. The existing `?seed=1` checks still work unchanged: `?seed=N` boots straight into a quick heist with no title and no save, as before.
  1. Open `/` (no `?seed`). The title screen shows; `__btb.scene()` returns `'Title'`.
  2. Judge mode: press `1`, `2`, `3` (Escape back to the title between them) and read `__btb.cms()` on `'PreHeist'` each time. The three pairs must differ. With the fixed judge seed 2027 they are sneaky = motionSensors+routeGuards, chaotic = animalSpeakers+extraRiot, greedy = routeGuards+extraRiot.
  3. Press `N` (new campaign), then `Space` on `'PreHeist'`. On `'Game'`, `__btb.state().activeCountermeasures` equals `__btb.cms()`.
  4. Play to `won` or `lost` (walk to loot, then to the exit tile). Press `Space` on the end panel to reach `'Summary'`. `__btb.summary()` returns `{ debtBefore, debtAfter, headlineKey, lineKeys, letterKey }`. Assert `headlineKey` is not empty, and `debtAfter < debtBefore` if it was won with loot.
  5. Optional: reload `/`, then `__btb.save().dossier.length === 1` (the save persisted). Press `G`, then `C`, `Space`, and `state().player.maxHearts === 4` (grace mode).
- Contract / functions involved: `window.__btb` (dev only), set in `src/scenes/devHook.ts`. Keys: `scene`, `state`, `save`, `cms`, `summary`. Scenes: `src/scenes/{Title,PreHeist,Game,Summary}Scene.ts`. Keyboard shortcuts: title `N/C/1/2/3/G`, pre-heist `Space/Esc`, end panel `Space`, summary `Space/T` (`N` when the debt is cleared).
- How to test: C verified all of this with a local Playwright script against `vite :5174` on 2026-12-05 (steps 1–5 all pass, no console errors). A browser context starts with empty localStorage, so the title begins with Continue disabled.
- Urgency: normal (the Lead's C-06 "done when" asks for e2e coverage of this)
