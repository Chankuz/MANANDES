/**
 * Enemy setup, intent planning and the enemy phase.
 * All functions mutate the (already cloned) working state they are given; callers own the cloning.
 *
 * Intent is a promise: planIntents() announces each enemy's next move at the start of the player
 * turn, and runEnemyPhase() executes exactly that intent. A reaction that invalidates an intent
 * (stun, lure, knock-out — see ctx.replan) re-announces it via 'intentChanged' before the enemy acts.
 * Entering a tile effect (mud) can slide the enemy; the rest of its path is then dropped.
 *
 * An enemy whose path reaches the player stops on the tile before and catches them
 * (src/combat/catch.ts); the executed move is then the announced path, truncated.
 * Enemies may share tiles with each other and with animals/loot; they never share the player's.
 */
import { catchPlayer } from '../combat/catch';
import type { StepCtx } from './ctx';
import { enemyDefOf } from './defs';
import { checkSight } from './detection';
import { raiseHeat } from './heat';
import { DIR_VEC, addVec, dirBetween, samePos, tileAt } from './grid';
import { findPath } from './pathing';
import { sightTiles } from './sight';
import { pick } from './rng';
import { DIRS, type ContentPack, type Dir, type EnemyDef, type Entity, type GameEvent, type GameState, type Intent, type Rng, type Vec2 } from './types';
import { enterTile } from './terrain';
import { enemiesOf, hasStatus, isKnockedOut, playerEntity } from './world';

function enemyDef(state: GameState, pack: ContentPack, e: Entity): EnemyDef {
  const def = enemyDefOf(state, pack, e.defId);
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
    if (enemyDef(state, pack, e).behaviour !== 'patrol') continue;
    const { route, index } = patrolRoute(state, e.pos, rng);
    e.patrol = route;
    e.patrolIndex = index;
    if (route.length > 1) e.facing = dirBetween(e.pos, route[(index + 1) % route.length]!);
  }
}

const clockwise = (d: Dir): Dir => DIRS[(DIRS.indexOf(d) + 1) % DIRS.length]!;

function seesPlayer(state: GameState, pack: ContentPack, e: Entity): boolean {
  const me = playerEntity(state).pos;
  return sightTiles(state, pack, e.id).some((p) => samePos(p, me));
}

function planIntent(state: GameState, pack: ContentPack, e: Entity, def: EnemyDef, events: GameEvent[]): Intent {
  if (isKnockedOut(e) || hasStatus(e, 'stunned')) return { kind: 'wait' };
  // Lured (a dog drawn to a chicken, a guard staring at a scarecrow): head for the lure, then face it.
  const lureId = e.statuses.find((st) => st.kind === 'lured')?.targetId;
  const lureTarget = lureId ? state.entities[lureId] : undefined;
  if (lureTarget) {
    const path = findPath(state, e.pos, lureTarget.pos);
    if (path && path.length === 0 && !samePos(e.pos, lureTarget.pos)) {
      const facing = dirBetween(e.pos, lureTarget.pos);
      if (Math.abs(e.pos.x - lureTarget.pos.x) + Math.abs(e.pos.y - lureTarget.pos.y) === 1 && facing !== e.facing) {
        return { kind: 'turn', facing };
      }
    }
    return path ? { kind: 'chase', targetId: lureTarget.id, path: path.slice(0, def.speed) } : { kind: 'wait' };
  }
  // Cameras sweep clockwise every `rotateEvery` turns; they never move.
  if (def.behaviour === 'rotate') {
    const every = def.params?.rotateEvery ?? 0;
    return every > 0 && state.turn % every === 0 ? { kind: 'turn', facing: clockwise(e.facing) } : { kind: 'wait' };
  }
  // Clerks press the alarm every turn they are alert and can see the player.
  if (def.behaviour === 'stationaryAlarm') {
    return e.awareness === 'alert' && seesPlayer(state, pack, e) ? { kind: 'alarm' } : { kind: 'wait' };
  }
  // Alert: chase while the player is in sight; lose sight → suspicious, check where they went.
  if (e.awareness === 'alert') {
    const me = playerEntity(state);
    if (seesPlayer(state, pack, e)) {
      const path = findPath(state, e.pos, me.pos);
      if (path) return { kind: 'chase', targetId: me.id, path: path.slice(0, def.speed) };
    }
    events.push({ kind: 'awarenessChanged', entityId: e.id, from: 'alert', to: 'suspicious' });
    e.awareness = 'suspicious';
    const path = findPath(state, e.pos, me.pos);
    if (path && path.length) return { kind: 'investigate', target: { ...me.pos }, path: path.slice(0, def.speed) };
  }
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
    e.intent = planIntent(state, pack, e, enemyDef(state, pack, e), events);
    events.push({ kind: 'intentChanged', entityId: e.id, intent: structuredClone(e.intent) });
  }
}

/** Re-plan and re-announce the intent of every enemy a reaction invalidated (ctx.replan). */
export function syncIntents(ctx: StepCtx): void {
  for (const id of ctx.replan) {
    const e = ctx.s.entities[id];
    if (!e || e.kind !== 'enemy') continue;
    e.intent = planIntent(ctx.s, ctx.pack, e, enemyDef(ctx.s, ctx.pack, e), ctx.events);
    ctx.events.push({ kind: 'intentChanged', entityId: e.id, intent: structuredClone(e.intent) });
  }
  ctx.replan.clear();
}

/**
 * Walk `path` until it would enter the player's tile (then catch) or a tile reaction moves the
 * enemy (a slide; the rest of the path is dropped). Returns the path steps actually taken.
 */
function walk(ctx: StepCtx, e: Entity, path: Vec2[]): number {
  const { s, events } = ctx;
  let steps = 0;
  for (const to of path) {
    if (samePos(to, playerEntity(s).pos)) {
      catchPlayer(s, e, events);
      return steps;
    }
    steps++;
    const from = e.pos;
    e.pos = { x: to.x, y: to.y };
    e.facing = dirBetween(from, to);
    events.push({ kind: 'moved', entityId: e.id, from, to: { ...e.pos } });
    if (enterTile(ctx, e)) return steps;
  }
  return steps;
}

/** Execute every enemy's announced intent, in entity order. Stops early if the player is lost. */
export function runEnemyPhase(ctx: StepCtx): void {
  const { s: state, events } = ctx;
  for (const e of enemiesOf(state)) {
    if (state.phase === 'lost') return;
    syncIntents(ctx);
    if (isKnockedOut(e) || hasStatus(e, 'stunned')) continue;
    const intent = e.intent;
    if (!intent) continue;
    switch (intent.kind) {
      case 'move': {
        const steps = walk(ctx, e, intent.path);
        const route = e.patrol;
        if (route && route.length > 1) {
          const next = ((e.patrolIndex ?? 0) + steps) % route.length;
          if (samePos(route[next]!, e.pos)) e.patrolIndex = next;
        }
        break;
      }
      case 'investigate':
      case 'chase':
        walk(ctx, e, intent.path);
        break;
      case 'turn':
        e.facing = intent.facing;
        events.push({ kind: 'turned', entityId: e.id, facing: intent.facing });
        break;
      case 'alarm':
        raiseHeat(state, enemyDef(state, ctx.pack, e).heatOnSpot, events);
        break;
      case 'wait':
      case 'stamp':
        // 'stamp' arrives with the boss.
        break;
    }
    checkSight(ctx);
  }
}
