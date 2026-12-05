/**
 * Tile effects (mud, ...) and the 'onEnterTile' trigger. The tile effect is the rule *source*
 * (a transient pseudo-entity carrying the effect's tags), the entity that entered is the target.
 * The player never triggers onEnterTile (they do not slide on their own mud).
 */
import { fireRules } from '../rules/engine';
import type { StepCtx } from './ctx';
import { samePos } from './grid';
import type { Entity, GameEvent, GameState, TileEffect } from './types';

export function tileEffectEntity(t: TileEffect): Entity {
  return { id: `tile:${t.pos.x},${t.pos.y}`, kind: 'object', defId: t.sourceId ?? 'tileEffect', pos: { ...t.pos }, facing: 'S', tags: [...t.tags], statuses: [] };
}

/** Fire onEnterTile for `e` at its current tile. Returns true if a reaction moved it (e.g. a slide). */
export function enterTile(ctx: StepCtx, e: Entity): boolean {
  if (e.kind === 'player') return false;
  const here = ctx.s.tileEffects.filter((t) => samePos(t.pos, e.pos));
  if (here.length === 0) return false;
  const before = { ...e.pos };
  fireRules(ctx, 'onEnterTile', here.map((t) => ({ source: tileEffectEntity(t), targets: [e] })));
  return !samePos(before, e.pos);
}

/** Remove every tile effect matching `pred`, emitting 'tileEffectRemoved' for each (contracts v3). */
export function removeTileEffects(state: GameState, pred: (t: TileEffect) => boolean, events: GameEvent[]): void {
  const keep: TileEffect[] = [];
  for (const t of state.tileEffects) {
    if (!pred(t)) {
      keep.push(t);
      continue;
    }
    events.push({ kind: 'tileEffectRemoved', pos: { ...t.pos }, ...(t.sourceId !== undefined ? { sourceId: t.sourceId } : {}) });
  }
  state.tileEffects = keep;
}

/**
 * Timed tile effects (turnsLeft !== null) count down once per enemy phase and expire at 0. Effects
 * created during this step (`fresh`) skip their first tick, so turnsLeft N = N whole player turns.
 */
export function tickTileEffects(state: GameState, events: GameEvent[], fresh: ReadonlySet<TileEffect> = new Set()): void {
  for (const t of state.tileEffects) if (t.turnsLeft !== null && !fresh.has(t)) t.turnsLeft -= 1;
  removeTileEffects(state, (t) => t.turnsLeft !== null && t.turnsLeft <= 0, events);
}
