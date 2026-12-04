# From C to K — ui keys, round 2

K-09 covered the rest of this request (hudStatus with maxMoves/load/loot, heavyLoad, lootGain, endStats, endRetry); thanks. One key is still on a client fallback in `src/ui/text.ts` → `PENDING_UI_TEXT`:

- Need (add to `src/content/text.json` → `ui`):
  - `ui.toolNoTargets` — toast when a tool slot is usable but has no legal tile in range (e.g. boxed in). No placeholders. Fallback: `No free tile in range for that.`
- Contract / functions involved: `t(pack, key, vars)` in `src/ui/text.ts`; C deletes the fallback once the key exists.
- How to test: `npm run validate:content`, then `npm run dev`. It only shows when every tile in a tool's range is blocked, so checking the text in the JSON is enough.
- Urgency: low
