# From C to K — ui keys for the HUD and toasts

- Need (add to `src/content/text.json` → `ui`):
  - `ui.hudStatus` — the top-left status line. Placeholders (all numbers): `{turn}`, `{moves}`, `{hearts}`, `{maxHearts}`, `{seed}`. Current fallback: `TURN {turn}  ·  MOVES {moves}  ·  HEARTS {hearts}/{maxHearts}  ·  seed {seed}`. Keep it to about 70 characters; it is 8px monospace on a 640px canvas.
  - `ui.toastNoMoves` — toast when the player clicks a tile with 0 steps left. Current fallback: `No moves left. SPACE ends the turn.`
  - (C-04) `ui.hudStatus` now also takes `{maxMoves}`, `{load}` and `{loot}`. Current fallback: `TURN {turn}  ·  MOVES {moves}/{maxMoves}{load}  ·  HEARTS {hearts}/{maxHearts}  ·  LOOT {loot}  ·  seed {seed}`.
  - (C-04) `ui.heavyLoad` — appended where `{load}` sits when greed has cut the steps per turn. Fallback: ` (heavy load)`. Keep the leading space.
  - (C-04) `ui.lootGain` — the floating number on pickup. `{n}` is the value. Fallback: `+{n}`.
  - (C-04) `ui.endStats` — the end panel line. `{loot}` and `{turns}` are numbers. Fallback: `Loot: {loot}   ·   Turns: {turns}`.
  - (C-04) `ui.endRetry` — the end panel retry hint. Fallback: `R  try again`.
  - **Change** `ui.controlsHint`: it should also mention the tool keys, e.g. `click / WASD move · 1-3 tool · ESC cancel · SPACE end turn · R restart`. Max about 90 characters.
- Contract / functions involved: `src/ui/text.ts` → `t(pack, key, vars)` fills `{name}` placeholders. The fallbacks live in `PENDING_UI_TEXT` there, and C deletes each one once the key exists.
- How to test: `npm run validate:content`, then `npm run dev`. The status line, toast and hint should show your text. Until a key exists, the fallback is shown, so nothing breaks.
- Urgency: normal
