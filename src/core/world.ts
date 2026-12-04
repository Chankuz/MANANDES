/** Read-only queries over a GameState shared by turn rules, enemies and combat. */
import { isWalkable, samePos } from './grid';
import type { Entity, GameState, Status, Vec2 } from './types';

export function playerEntity(state: GameState): Entity {
  const p = state.entities[state.player.entityId];
  if (!p) throw new Error('state has no player entity');
  return p;
}

export const enemiesOf = (state: GameState): Entity[] =>
  Object.values(state.entities).filter((e) => e.kind === 'enemy');

export const hasStatus = (e: Entity, kind: Status['kind']): boolean => e.statuses.some((st) => st.kind === kind);
export const isKnockedOut = (e: Entity): boolean => hasStatus(e, 'knockedOut');

export const entitiesAt = (state: GameState, p: Vec2): Entity[] =>
  Object.values(state.entities).filter((e) => samePos(e.pos, p));

/**
 * Can the player NOT stand on `p`? Walls, blocking tile effects, objects and (conscious) enemies
 * block; loot, animals, knocked-out enemies and laser gates (you walk through the beam) do not.
 */
export function isBlocked(state: GameState, p: Vec2): boolean {
  if (!isWalkable(state.grid, p)) return true;
  if (state.tileEffects.some((t) => t.blocksMovement && samePos(t.pos, p))) return true;
  return entitiesAt(state, p).some((e) => e.kind === 'object' || (e.kind === 'enemy' && !isKnockedOut(e) && !e.tags.includes('laser')));
}
