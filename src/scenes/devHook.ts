import type { CountermeasureId, GameState, SaveFile, TileKind } from '../core/types';

/**
 * Dev-only read access for manual debugging and browser checks (`window.__btb`). Scenes register
 * getters as they become active; in production builds this is a detached object nobody can see.
 */
export interface DevHook {
  /** current heist state (GameScene) — tests wait for this key to exist */
  state?: () => GameState;
  /** active scene key */
  scene?: () => string;
  /** campaign save as the active scene sees it */
  save?: () => SaveFile;
  /** countermeasures the city chose for the upcoming / current heist */
  cms?: () => CountermeasureId[];
  /** dev cheat: overwrite one tile of the current room (GameScene) */
  debugSetTile?: (x: number, y: number, tile: TileKind) => void;
  /** last summary: debt change and headline */
  summary?: () => { debtBefore: number; debtAfter: number; headlineKey: string; lineKeys: string[]; letterKey: string };
}

const detached: DevHook = {};

export function devHook(): DevHook {
  if (!import.meta.env.DEV) return detached;
  const w = window as Window & { __btb?: DevHook };
  return (w.__btb ??= {});
}
