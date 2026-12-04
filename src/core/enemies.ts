/**
 * Enemy setup, intent planning and the enemy phase.
 * All functions mutate the (already cloned) working state they are given; callers own the cloning.
 *
 * Intent is a promise: planIntents() announces each enemy's next move at the start of the player
 * turn, and runEnemyPhase() executes exactly that intent. (Later: reactions during the player
 * turn may replace an intent; they must emit 'intentChanged' when they do.)
 *
 * An enemy whose path reaches the player stops on the tile before and catches them
 * (src/combat/catch.ts); the executed move is then the announced path, truncated.
 * Enemies may share tiles with each other and with animals/loot; they never share the player's.
 */
import { catchPlayer } from '../combat/catch';
import { DIR_VEC, addVec, dirBetween, samePos, tileAt } from './grid';
import { findPath } from './pathing';
import { pick } from './rng';
import type { ContentPack, Dir, EnemyDef, Entity, GameEvent, GameState, Intent, Rng, Vec2 } from './types';
import { enemiesOf, playerEntity } from './world';

function enemyDef(pack: ContentPack, e: Entity): EnemyDef {
  const def = pack.enemies.find((d) => d.id === e.defId);
  if (!def) throw new Error(`unknown enemy def '${e.defId}' for '${e.id}'`);
  return def;
}

/** Guards patrol floor and doors only — they do not wander onto the entry/exit tiles. */
const isPatrolTile = (state: GameState, p: Vec2): boolean => {
  const t = tileAt(state.grid, p);
  return t === 'floor' || t === 'door';
};

/** Straight run of patrol tiles through `start` along one axis, ordered from the low end. */
function segment(state: GameState, start: Vec2, back: Dir, fwd: Dir): Vec2[] {
  let lo = start;
  while (isPatrolTile(state, addVec(lo, DIR_VEC[back]))) lo = addVec(lo, DIR_VEC[back]);
  const out = [lo];
  for (let p = addVec(lo, DIR_VEC[fwd]); isPatrolTile(state, p); p = addVec(p, DIR_VEC[fwd])) out.push(p);
  return out;
}

/**
 * Back-and-forth route along the guard's longer free axis (row or column; ties broken by the seed),
 * stored as a cycle: [a, b, c] → [a, b, c, b]. The starting direction at a mid-corridor spawn is
 * also seeded. Returns the cycle and the guard's index in it.
 */
function patrolRoute(state: GameState, start: Vec2, rng: Rng): { route: Vec2[]; index: number } {
  const row = segment(state, start, 'W', 'E');
  const col = segment(state, start, 'N', 'S');
  const line = row.length === col.length ? pick(rng, [row, col]) : row.length > col.length ? row : col;
  if (line.length <= 1) return { route: [start], index: 0 };
  const route = [...line, ...line.slice(1, -1).reverse()];
  const candidates = route.flatMap((p, i) => (samePos(p, start) ? [i] : []));
  return { route, index: pick(rng, candidates) };
}

/** Called once by newHeist after entities are spawned. Draws from `rng` in entity order. */
export function initEnemies(state: GameState, pack: ContentPack, rng: Rng): void {
  for (const e of enemiesOf(state)) {
    if (enemyDef(pack, e).behaviour !== 'patrol') continue;
    const { route, index } = patrolRoute(state, e.pos, rng);
    e.patrol = route;
    e.patrolIndex = index;
    if (route.length > 1) e.facing = dirBetween(e.pos, route[(index + 1) % route.length]!);
  }
}

function planIntent(state: GameState, e: Entity, def: EnemyDef, events: GameEvent[]): Intent {
  // Investigating: keep heading for the noise; on arrival (or if unreachable) give up → unaware.
  if (e.intent?.kind === 'investigate') {
    const target = e.intent.target;
    const path = samePos(e.pos, target) ? null : findPath(state, e.pos, target);
    if (path && path.length > 0) return { kind: 'investigate', target, path: path.slice(0, def.speed) };
    if (e.awareness === 'suspicious') {
      events.push({ kind: 'awarenessChanged', entityId: e.id, from: 'suspicious', to: 'unaware' });
      e.awareness = 'unaware';
    }
  }
  const route = e.patrol;
  if (def.behaviour === 'patrol' && route && route.length > 1 && def.speed > 0) {
    const i = e.patrolIndex ?? 0;
    const home = route[i]!;
    if (!samePos(e.pos, home)) {
      // off the route (after investigating): walk back to where it left
      const back = findPath(state, e.pos, home);
      return back && back.length ? { kind: 'move', path: back.slice(0, def.speed) } : { kind: 'wait' };
    }
    const path = Array.from({ length: def.speed }, (_, k) => ({ ...route[(i + k + 1) % route.length]! }));
    return { kind: 'move', path };
  }
  // Behaviours without engine support yet (rotate, scent, fly, ...) stand still.
  return { kind: 'wait' };
}

/** Set every enemy's intent for the coming player turn, emitting one 'intentChanged' per enemy. */
export function planIntents(state: GameState, pack: ContentPack, events: GameEvent[]): void {
  for (const e of enemiesOf(state)) {
    e.intent = planIntent(state, e, enemyDef(pack, e), events);
    events.push({ kind: 'intentChanged', entityId: e.id, intent: structuredClone(e.intent) });
  }
}

/** Walk `path` until it would enter the player's tile; then catch. Returns the steps actually taken. */
function walk(state: GameState, e: Entity, path: Vec2[], events: GameEvent[]): number {
  let steps = 0;
  for (const to of path) {
    if (samePos(to, playerEntity(state).pos)) {
      catchPlayer(state, e, events);
      return steps;
    }
    steps++;
    const from = e.pos;
    e.pos = { x: to.x, y: to.y };
    e.facing = dirBetween(from, to);
    events.push({ kind: 'moved', entityId: e.id, from, to: { ...e.pos } });
  }
  return steps;
}

/** Execute every enemy's announced intent, in entity order. Stops early if the player is lost. */
export function runEnemyPhase(state: GameState, _pack: ContentPack, events: GameEvent[]): void {
  for (const e of enemiesOf(state)) {
    if (state.phase === 'lost') return;
    const intent = e.intent;
    if (!intent) continue;
    switch (intent.kind) {
      case 'move': {
        const steps = walk(state, e, intent.path, events);
        const route = e.patrol;
        if (route && route.length > 1) {
          const next = ((e.patrolIndex ?? 0) + steps) % route.length;
          if (samePos(route[next]!, e.pos)) e.patrolIndex = next;
        }
        break;
      }
      case 'investigate':
      case 'chase':
        walk(state, e, intent.path, events);
        break;
      case 'turn':
        e.facing = intent.facing;
        events.push({ kind: 'turned', entityId: e.id, facing: intent.facing });
        break;
      case 'wait':
      case 'alarm':
      case 'stamp':
        // 'alarm' / 'stamp' arrive with heat and the boss; nothing to do yet.
        break;
    }
  }
}
