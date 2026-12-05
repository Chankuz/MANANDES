# From C to K — ui keys, round 2

K-09 covered the rest of this request (hudStatus with maxMoves/load/loot, heavyLoad, lootGain, endStats, endRetry); thanks. These keys are still on client fallbacks in `src/ui/text.ts` → `PENDING_UI_TEXT`:

- Need (add to `src/content/text.json` → `ui`):
  - `ui.toolNoTargets` — toast when a tool slot is usable but has no legal tile in range (e.g. boxed in). No placeholders. Fallback: `No free tile in range for that.`
  - (C-08) `ui.heatLabel` — short label left of the heat meter in the top-right corner. Fallback: `HEAT`. Max about 6 characters.
  - (C-08) `ui.toastSpotted` — toast when an enemy spots the player. Fallback: `Spotted!`. Keep it short; it fires often.
  - (C-08) `ui.toastAlarm` — toast when a clerk presses the alarm (heat jumps). Fallback: `ALARM! Someone hit the big red button.`
  - (C-06) Campaign screens. All are short labels on 8px monospace, max about 60 characters unless noted. The current fallbacks are in `src/ui/text.ts`. `ui.gameTitle` (`BARN TO BANK`), `ui.titleTagline`, `ui.titleNew` (`N  New campaign`), `ui.titleContinue` (`C  Continue`), `ui.titleJudge`, `ui.sampleSneaky` / `ui.sampleChaotic` / `ui.sampleGreedy` (keep the `1`/`2`/`3` key prefix), `ui.graceToggle` (`{state}` = `ui.on`/`ui.off`), `ui.on`, `ui.off`, `ui.farmDebt` (`{debt}`), `ui.preheistTitle` (`{n}` = heist number), `ui.preheistIntro` (`The city has prepared...`), `ui.preheistStart`, `ui.backToTitle`, `ui.endContinue` (end panel in a campaign), `ui.summaryDebt` (`{before}`, `{after}`, `{paid}`), `ui.summaryDossier`, `ui.summaryLetter`, `ui.summaryNext`, `ui.summaryTitle`, `ui.campaignWon` (up to about 90 characters). Keep the leading key letters (`N`, `C`, `G`, `SPACE`, `ESC`, `T`): they are the keyboard shortcuts.
- Contract / functions involved: `t(pack, key, vars)` in `src/ui/text.ts`; C deletes the fallback once the key exists.
- How to test: `npm run validate:content`, then `npm run dev`. It only shows when every tile in a tool's range is blocked, so checking the text in the JSON is enough.
- Urgency: normal

## Batch 4 (C-06) — still missing in text.json (L, 2026-12-05)
ui.gameTitle, ui.titleTagline, ui.titleNew, ui.titleContinue, ui.titleJudge, ui.sampleSneaky, ui.sampleChaotic, ui.sampleGreedy, ui.graceToggle, ui.on, ui.off, ui.farmDebt, ui.preheistTitle, ui.preheistIntro, ui.preheistStart, ui.backToTitle, ui.endContinue, ui.summaryDebt, ui.summaryDossier, ui.summaryLetter, ui.summaryNext, ui.summaryTitle, ui.campaignWon — use the placeholders in `PENDING_UI_TEXT` (src/ui/text.ts).

## Batch 5 (C-10) — rooms, vault, escape (C, 2026-12-05)
Fallbacks in `PENDING_UI_TEXT` (src/ui/text.ts), 8px monospace:
- `ui.hudFloor` — the second HUD line: `FLOOR {floor}/{floors} · ROOM {room}/{rooms}` (all numbers).
- `ui.roomEntered` — toast on entering a room: `Floor {floor}, room {room}`.
- `ui.vaultPrompt` — standing hint when the vault is next to you: `V  open the vault` (keep the `V`).
- `ui.vaultOpened` — toast when it opens: `The vault is open! Now get out before they lock it down.`
- `ui.escapeCountdown` — top-right under the heat meter: `ESCAPE IN {n}`. Max about 16 characters.
- `ui.reinforcements` — toast when guards arrive during the escape: `Reinforcements at the entrance!`

## Batch 5 (C-10) — still missing (L, 2026-12-05)
ui.hudFloor, ui.roomEntered, ui.vaultPrompt, ui.vaultOpened, ui.escapeCountdown, ui.reinforcements — placeholders per `PENDING_UI_TEXT`.
