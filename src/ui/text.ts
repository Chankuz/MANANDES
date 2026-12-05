import type { ContentPack, TextPool } from '../core/types';

/**
 * Keys the client uses that text.json does not have yet (requested in
 * docs/handoff/C-to-K-ui-keys-3.md). Used only while the key is missing; delete each
 * entry once the Content agent adds it.
 */
const PENDING_UI_TEXT: Record<string, string> = {
  // C-10 rooms, vault, escape
  'ui.hudFloor': 'FLOOR {floor}/{floors} · ROOM {room}/{rooms}',
  'ui.roomEntered': 'Floor {floor}, room {room}',
  'ui.vaultPrompt': 'V  open the vault',
  'ui.vaultOpened': 'The vault is open! Now get out before they lock it down.',
  'ui.escapeCountdown': 'ESCAPE IN {n}',
  'ui.reinforcements': 'Reinforcements at the entrance!',
  // C-06 campaign screens
  'ui.gameTitle': 'BARN TO BANK',
  'ui.titleTagline': 'They took the farm. You take the bank.',
  'ui.titleNew': 'N  New campaign',
  'ui.titleContinue': 'C  Continue',
  'ui.titleJudge': 'Judge mode: load a sample dossier',
  'ui.sampleSneaky': '1  Sneaky',
  'ui.sampleChaotic': '2  Chaotic (animals)',
  'ui.sampleGreedy': '3  Greedy',
  'ui.graceToggle': 'G  Grace mode (4 hearts): {state}',
  'ui.on': 'ON',
  'ui.off': 'OFF',
  'ui.farmDebt': 'Farm debt: {debt}',
  'ui.preheistTitle': 'Heist #{n}',
  'ui.preheistIntro': 'The city has prepared...',
  'ui.preheistStart': 'SPACE  start the heist',
  'ui.backToTitle': 'ESC  title',
  'ui.endContinue': 'SPACE  see what the city makes of it',
  'ui.summaryDebt': 'Farm debt: {before} -> {after}   (paid {paid})',
  'ui.summaryDossier': 'Added to your dossier:',
  'ui.summaryLetter': 'A letter from the bank:',
  'ui.summaryNext': 'SPACE  next heist',
  'ui.summaryTitle': 'T  title',
  'ui.campaignWon': 'The farm is yours again! The bank has nothing left to foreclose.',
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
