import type { ContentPack } from '../core/types';
import { LOADOUT_SLOTS } from '../ui/ToolBar';

/**
 * Placeholder until the loadout screen exists: `?loadout=hayBale,mudBucket,rake` if every id is a
 * known tool, else the Tier 0 tools in pack order, repeated to fill 3 slots.
 */
export function defaultLoadout(pack: ContentPack): string[] {
  const fromUrl = new URLSearchParams(window.location.search).get('loadout')?.split(',') ?? [];
  if (fromUrl.length === LOADOUT_SLOTS && fromUrl.every((id) => pack.tools.some((t) => t.id === id))) return fromUrl;
  const ids = pack.tools.filter((t) => t.tier === 0).map((t) => t.id);
  return Array.from({ length: LOADOUT_SLOTS }, (_, i) => ids[i % ids.length]!);
}

/** `?seed=123` opens a quick heist straight away (no title, no save); null when absent. */
export function urlSeed(): number | null {
  const n = Number(new URLSearchParams(window.location.search).get('seed'));
  return Number.isInteger(n) && n > 0 ? n : null;
}
