/** Enemy/animal pathfinding: deterministic BFS (neighbour order N, E, S, W). */
import { DIR_VEC, addVec, isWalkable, samePos } from './grid';
import { DIRS, type GameState, type Vec2 } from './types';

/** Tiles an enemy cannot path through: walls, objects (decoys, hay) and blocking tile effects. The player is NOT avoided (walking into them is a catch). */
export function blocksEnemy(state: GameState, p: Vec2): boolean {
  if (!isWalkable(state.grid, p)) return true;
  if (state.tileEffects.some((t) => t.blocksMovement && samePos(t.pos, p))) return true;
  return Object.values(state.entities).some((e) => e.kind === 'object' && samePos(e.pos, p));
}

/**
 * Shortest path from `from` to `to` (excluding `from`), [] if already there, null if unreachable.
 * `to` itself may be a blocked tile (e.g. a scarecrow): the path then ends next to it.
 */
export function findPath(state: GameState, from: Vec2, to: Vec2, blocked: (p: Vec2) => boolean = (p) => blocksEnemy(state, p)): Vec2[] | null {
  if (samePos(from, to)) return [];
  const key = (p: Vec2) => `${p.x},${p.y}`;
  const prev = new Map<string, Vec2 | null>([[key(from), null]]);
  const queue: Vec2[] = [from];
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]!;
    for (const d of DIRS) {
      const q = addVec(p, DIR_VEC[d]);
      if (prev.has(key(q))) continue;
      const isGoal = samePos(q, to);
      if (blocked(q) && !(isGoal && isWalkable(state.grid, q))) continue;
      prev.set(key(q), p);
      if (isGoal) {
        const path: Vec2[] = blocked(q) ? [] : [q];
        for (let c = p; !samePos(c, from); c = prev.get(key(c))!) path.unshift(c);
        return path;
      }
      queue.push(q);
    }
  }
  return null;
}
