# From C to K — ui keys, round 2 (C-04 / C-03b)

Round 1 (`done-C-to-K-ui-keys.md`) is done, thanks. These keys came later and are still on client fallbacks in `src/ui/text.ts` → `PENDING_UI_TEXT`:

- Need (add to `src/content/text.json` → `ui`):
  - `ui.hudLoad` — the second HUD line under `ui.hudStatus`, in gold. `{loot}` = carried value, `{steps}` = steps per turn at this load, `{load}` = `ui.heavyLoad` or empty. Fallback: `LOOT {loot}  ·  {steps} steps/turn{load}`. Keep it to about 50 characters.
  - `ui.heavyLoad` — fills `{load}` when greed has cut the steps per turn. Fallback: ` (heavy load)`. Keep the leading space.
  - `ui.lootGain` — the floating number on pickup. `{n}` = value. Fallback: `+{n}`. Keep it tiny.
  - `ui.endStats` — the end panel line. `{loot}` and `{turns}` are numbers. Fallback: `Loot: {loot}   ·   Turns: {turns}`.
  - `ui.endRetry` — the end panel retry hint. Fallback: `R  try again`.
  - `ui.toolNoTargets` — toast when a tool slot is fine but has no legal tile in range. Fallback: `No free tile in range for that.`
- Contract / functions involved: `t(pack, key, vars)` in `src/ui/text.ts` fills `{name}` placeholders. C deletes each fallback once its key exists.
- How to test: `npm run validate:content`, then `npm run dev`. Pick up loot (floating number + HUD line 2), get caught 3 times or reach the exit (end panel), and use a tool so its slot greys out, then press its key.
- Urgency: normal
