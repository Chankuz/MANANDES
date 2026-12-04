/** Read-only queries over a GameState shared by turn rules, enemies and combat. */
import { isWalkable, samePos } from './grid';
import type { Entity, GameState, Vec2 } from './types';

export function playerEntity(state: GameState): Entity {
  const p = state.entities[state.player.entityId];
  if (!p) throw new Error('state has no player entity');
  return p;
}

export const enemiesOf = (state: GameState): Entity[] =>
  Object.values(state.entities).filter((e) => e.kind === 'enemy');

/** Can the player NOT stand on `p`? Walls, blocking tile effects, enemies and objects block; loot and animals do not. */
export function isBlocked(state: GameState, p: Vec2): boolean {
  if (!isWalkable(state.grid, p)) return true;
  if (state.tileEffects.some((t) => t.blocksMovement && samePos(t.pos, p))) return true;
  return Object.values(state.entities).some((e) => (e.kind === 'enemy' || e.kind === 'object') && samePos(e.pos, p));
}
