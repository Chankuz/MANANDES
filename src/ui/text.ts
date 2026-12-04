import type { ContentPack, TextPool } from '../core/types';

/**
 * Keys the client uses that text.json does not have yet (requested in
 * docs/handoff/C-to-K-ui-keys.md). Used only while the key is missing; delete each
 * entry once the Content agent adds it.
 */
const PENDING_UI_TEXT: Record<string, string> = {
  'ui.hudStatus': 'TURN {turn}  ·  MOVES {moves}/{maxMoves}{load}  ·  HEARTS {hearts}/{maxHearts}  ·  LOOT {loot}  ·  seed {seed}',
  'ui.heavyLoad': ' (heavy load)',
  'ui.toastNoMoves': 'No moves left. SPACE ends the turn.',
  'ui.toolNoTargets': 'No free tile in range for that.',
  'ui.lootGain': '+{n}',
  'ui.endStats': 'Loot: {loot}   ·   Turns: {turns}',
  'ui.endRetry': 'R  try again',
};

/** Replaces `{name}` placeholders; unknown names are left as-is so gaps stay visible. */
export function fill(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

/** Text for a `pool.name` key from the content pack, with placeholders filled; falls back to the key. */
export function t(pack: ContentPack, key: string, vars?: Record<string, string | number>): string {
  const pool = key.split('.')[0] as TextPool;
  const line = pack.text[pool]?.find((l) => l.key === key)?.text ?? PENDING_UI_TEXT[key] ?? key;
  return fill(line, vars);
}
