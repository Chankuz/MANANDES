import type { ContentPack, TextPool } from '../core/types';

/** Text for a `pool.name` key from the content pack; falls back to the key so gaps are visible. */
export function textFor(pack: ContentPack, key: string): string {
  const pool = key.split('.')[0] as TextPool;
  return pack.text[pool]?.find((line) => line.key === key)?.text ?? key;
}
