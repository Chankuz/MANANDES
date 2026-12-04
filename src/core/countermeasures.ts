/**
 * Applies HeistOptions.countermeasures in newHeist (the city's answer to the player's habits).
 * - addEnemies: 'random' → a seeded free floor tile >= 4 from the player's spawn;
 *   'favoriteRoute' → if HeistOptions.favoriteRoutes names a side for this room (v2), the free
 *   floor tile in that third of the room nearest the halfway line; otherwise the middle of the
 *   shortest entry→exit path (the "obvious" route).
 * - addSensors: motion sensors = tile effects tagged 'sensor' (sourceId 'motionSensor') on seeded
 *   floor tiles >= 2 from the spawn; stepping on one makes noise + heat (src/core/turn.ts).
 * - ignoreTag / modifyEnemy: stored in state.activeCountermeasures and read live by the rules
 *   engine and enemyDefOf (src/core/defs.ts).
 */
import { findPath } from './pathing';
import { roomFrame, routePoint } from './route';
import { pick } from './rng';
import type { ContentPack, Entity, GameState, Rng, Vec2 } from './types';
import { isWalkable, manhattan, samePos } from './grid';
import { playerEntity } from './world';

export const MOTION_SENSOR = 'motionSensor';

function tilesOf(state: GameState, kind: string): Vec2[] {
  const out: Vec2[] = [];
  state.grid.tiles.forEach((t, i) => {
    if (t === kind) out.push({ x: i % state.grid.width, y: Math.floor(i / state.grid.width) });
  });
  return out;
}

function freeFloor(state: GameState, minFromPlayer: number): Vec2[] {
  const me = playerEntity(state).pos;
  return tilesOf(state, 'floor').filter(
    (p) =>
      manhattan(p, me) >= minFromPlayer &&
      !Object.values(state.entities).some((e) => samePos(e.pos, p)) &&
      !state.tileEffects.some((t) => samePos(t.pos, p)),
  );
}

/** Free floor tiles in the favourite third of the room (v2), nearest the halfway line first. */
function favouriteTiles(state: GameState, minFromPlayer: number, favoriteRoutes: readonly string[]): Vec2[] {
  const point = `${routePoint(state)}:`;
  const side = favoriteRoutes.find((r) => r.startsWith(point))?.slice(point.length);
  const frame = roomFrame(state);
  if (!side || !frame) return [];
  return freeFloor(state, minFromPlayer)
    .filter((p) => frame.side(p) === side)
    .sort((a, b) => Math.abs(frame.along(a) - 0.5) - Math.abs(frame.along(b) - 0.5) || a.y - b.y || a.x - b.x);
}

/** Free floor tiles on the shortest entry→exit path, middle first. */
function routeTiles(state: GameState, minFromPlayer: number): Vec2[] {
  const exit = tilesOf(state, 'exit')[0];
  if (!exit) return [];
  const me = playerEntity(state).pos;
  const path = findPath(state, me, exit, (p) => !isWalkable(state.grid, p)) ?? [];
  const free = new Set(freeFloor(state, minFromPlayer).map((p) => `${p.x},${p.y}`));
  const mid = (path.length - 1) / 2;
  return path
    .map((p, i) => ({ p, d: Math.abs(i - mid) }))
    .filter(({ p }) => free.has(`${p.x},${p.y}`))
    .sort((a, b) => a.d - b.d)
    .map(({ p }) => p);
}

export function applyCountermeasures(
  state: GameState,
  pack: ContentPack,
  rng: Rng,
  nextId: (base: string) => string,
  favoriteRoutes: readonly string[] = [],
): void {
  for (const id of state.activeCountermeasures) {
    const def = pack.countermeasures.find((c) => c.id === id);
    if (!def) throw new Error(`newHeist: unknown countermeasure '${id}'`);
    for (const eff of def.effects) {
      if (eff.kind === 'addEnemies') {
        const enemy = pack.enemies.find((e) => e.id === eff.enemyId);
        if (!enemy) throw new Error(`countermeasure ${id}: unknown enemy '${eff.enemyId}'`);
        for (let n = 0; n < eff.count; n++) {
          const fav = eff.placement === 'favoriteRoute' ? favouriteTiles(state, 4, favoriteRoutes) : [];
          const pool = eff.placement === 'favoriteRoute' ? (fav.length ? fav : routeTiles(state, 4)) : freeFloor(state, 4);
          const pos = eff.placement === 'favoriteRoute' ? pool[0] : pool.length ? pick(rng, pool) : undefined;
          if (!pos) continue; // no room for it — skip rather than break the heist
          const e: Entity = { id: nextId(enemy.id), kind: 'enemy', defId: enemy.id, pos: { ...pos }, facing: 'S', tags: [...enemy.tags], statuses: [], awareness: 'unaware' };
          state.entities[e.id] = e;
        }
      } else if (eff.kind === 'addSensors') {
        for (let n = 0; n < eff.count; n++) {
          const pool = freeFloor(state, 2);
          if (!pool.length) break;
          state.tileEffects.push({ pos: { ...pick(rng, pool) }, tags: ['sensor'], turnsLeft: null, sourceId: MOTION_SENSOR });
        }
      }
      // 'ignoreTag' and 'modifyEnemy' are read live (src/core/defs.ts)
    }
  }
}
