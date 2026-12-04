/**
 * greedy-walker: take loot in reach; otherwise walk the shortest path toward the nearest loot
 * (or, once no loot is left, the nearest exit); otherwise end the turn.
 *
 * Pathing is a full-room BFS (engine pathTo is capped at movesLeft, so it can't see far loot).
 * It only plans; the move it returns is always one of legalActions.
 */
import { DIR_VEC, isWalkable } from '../../../src/core';
import { DIRS, type Action, type GameState, type Vec2 } from '../../../src/core/types';
import type { BotPolicy } from '../runner';
import { playerPos } from '../runner';

const key = (p: Vec2) => `${p.x},${p.y}`;
const manhattan = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function blocked(state: GameState, p: Vec2): boolean {
  if (!isWalkable(state.grid, p)) return true;
  if (state.tileEffects.some((t) => t.blocksMovement && t.pos.x === p.x && t.pos.y === p.y)) return true;
  return Object.values(state.entities).some((e) => (e.kind === 'enemy' || e.kind === 'object') && e.pos.x === p.x && e.pos.y === p.y);
}

/** First step of a shortest path from `start` to any tile satisfying `isGoal`, or null. */
export function firstStepToward(state: GameState, start: Vec2, isGoal: (p: Vec2) => boolean): Vec2 | null {
  const prev = new Map<string, Vec2 | null>([[key(start), null]]);
  const queue: Vec2[] = [start];
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]!;
    if (i > 0 && isGoal(p)) {
      let c = p;
      for (let up = prev.get(key(c)); up && key(up) !== key(start); up = prev.get(key(c))) c = up;
      return c;
    }
    for (const d of DIRS) {
      const q = { x: p.x + DIR_VEC[d].x, y: p.y + DIR_VEC[d].y };
      if (prev.has(key(q)) || blocked(state, q)) continue;
      prev.set(key(q), p);
      queue.push(q);
    }
  }
  return null;
}

function exitTiles(state: GameState): Vec2[] {
  const out: Vec2[] = [];
  state.grid.tiles.forEach((t, i) => {
    if (t === 'exit') out.push({ x: i % state.grid.width, y: Math.floor(i / state.grid.width) });
  });
  return out;
}

export const greedyWalker: BotPolicy = {
  name: 'greedy-walker',
  choose(state, legal) {
    const endTurn = legal.find((a) => a.kind === 'endTurn')!;
    const pickup = legal.find((a) => a.kind === 'pickup');
    if (pickup) return pickup;

    const moves = legal.filter((a): a is Extract<Action, { kind: 'move' }> => a.kind === 'move');
    if (moves.length === 0) return endTurn;

    const me = playerPos(state);
    const loot = Object.values(state.entities)
      .filter((e) => e.kind === 'loot')
      .map((e) => e.pos);
    // Action already spent and loot already in reach: wait for next turn rather than wander off.
    if (state.player.actionUsed && loot.some((l) => manhattan(l, me) <= 1)) return endTurn;

    const goal: (p: Vec2) => boolean = loot.length
      ? (p) => loot.some((l) => manhattan(l, p) <= 1)
      : (p) => exitTiles(state).some((x) => x.x === p.x && x.y === p.y);
    const next = firstStepToward(state, me, goal);
    if (!next) return endTurn;
    return moves.find((m) => m.path[0]!.x === next.x && m.path[0]!.y === next.y) ?? endTurn;
  },
};
