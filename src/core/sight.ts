/**
 * Sight cones (design: กรวยสายตา). Pure query — no spotting/heat yet (that is a later task).
 *
 * An enemy with sightRange R facing F sees the 90° cone in front of it: every tile at forward
 * distance 1..R with |sideways offset| <= forward distance, whose line from the enemy is not
 * blocked. A line is blocked by a wall, or by an entity for which the 'onSightCheck' rules yield
 * 'blockSight' (rule #4: a hay bale). The blocking tile itself is visible; tiles behind it are not.
 */
import { queryEffects } from '../rules/engine';
import { enemyDefOf } from './defs';
import { DIR_VEC, inBounds, samePos, tileAt } from './grid';
import type { ContentPack, Entity, GameState, Vec2 } from './types';

/** Integer line from a to b (exclusive of both ends). */
function between(a: Vec2, b: Vec2): Vec2[] {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  const out: Vec2[] = [];
  for (let i = 1; i < n; i++) {
    out.push({ x: Math.round(a.x + ((b.x - a.x) * i) / n), y: Math.round(a.y + ((b.y - a.y) * i) / n) });
  }
  return out;
}

/** Does anything at `p` stop sight lines (beyond being seen itself)? */
export function blocksSight(state: GameState, pack: ContentPack, p: Vec2): boolean {
  if (tileAt(state.grid, p) === 'wall') return true;
  return Object.values(state.entities).some(
    (e: Entity) => samePos(e.pos, p) && queryEffects(pack, 'onSightCheck', e).some((eff) => eff.kind === 'blockSight'),
  );
}

/** Tiles the enemy can see right now, row-major. [] for unknown ids, non-enemies, stunned/knocked-out enemies or sightRange 0. */
export function sightTiles(state: GameState, pack: ContentPack, enemyId: string): Vec2[] {
  const e = state.entities[enemyId];
  if (!e || e.kind !== 'enemy' || e.statuses.some((st) => st.kind === 'knockedOut' || st.kind === 'stunned')) return [];
  const range = enemyDefOf(state, pack, e.defId)?.sightRange ?? 0;
  const f = DIR_VEC[e.facing];
  const side = { x: -f.y, y: f.x };
  const seen: Vec2[] = [];
  for (let fwd = 1; fwd <= range; fwd++) {
    for (let lat = -fwd; lat <= fwd; lat++) {
      const p = { x: e.pos.x + f.x * fwd + side.x * lat, y: e.pos.y + f.y * fwd + side.y * lat };
      if (!inBounds(state.grid, p) || tileAt(state.grid, p) === 'wall') continue;
      if (between(e.pos, p).some((q) => blocksSight(state, pack, q))) continue;
      seen.push(p);
    }
  }
  return seen.sort((a, b) => a.y - b.y || a.x - b.x);
}
