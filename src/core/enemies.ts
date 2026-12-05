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
import { stun } from '../rules/effects';
import { cutPathsAt } from './tools';
import type { StepCtx } from './ctx';
import { enemyDefOf } from './defs';
import { checkSight } from './detection';
import { raiseHeat } from './heat';
import { DIR_VEC, addVec, dirBetween, samePos, tileAt } from './grid';
import { enemyBlocker, pathFor } from './pathing';
import { sightTiles } from './sight';
import { pick } from './rng';
import { DIRS, type ContentPack, type Dir, type EnemyDef, type Entity, type GameEvent, type GameState, type Intent, type Rng, type Vec2 } from './types';
import { enterTile, removeTileEffects } from './terrain';
import { enemiesOf, hasStatus, isKnockedOut, playerEntity } from './world';

function enemyDef(state: GameState, pack: ContentPack, e: Entity): EnemyDef {
  const def = enemyDefOf(state, pack, e.defId);
  if (!def) throw new Error(`unknown enemy def '${e.defId}' for '${e.id}'`);
  return def;
}

/** Behaviours that walk a back-and-forth patrol route (the cleaner patrols when idle). */
const PATROLLERS: ReadonlySet<string> = new Set(['patrol', 'fly', 'cleaner', 'boss']);

/** Enemies patrol floor and doors only — not the entry/exit tiles; ground units also not through objects. */
function patrolTileFor(state: GameState, e: Entity): (p: Vec2) => boolean {
  const blocked = enemyBlocker(state, e);
  return (p) => {
    const t = tileAt(state.grid, p);
    return (t === 'floor' || t === 'door') && (samePos(p, e.pos) || !blocked(p));
  };
}

/** Straight run of patrol tiles through `start` along one axis, ordered from the low end. */
function segment(ok: (p: Vec2) => boolean, start: Vec2, back: Dir, fwd: Dir): Vec2[] {
  let lo = start;
  while (ok(addVec(lo, DIR_VEC[back]))) lo = addVec(lo, DIR_VEC[back]);
  const out = [lo];
  for (let p = addVec(lo, DIR_VEC[fwd]); ok(p); p = addVec(p, DIR_VEC[fwd])) out.push(p);
  return out;
}

/**
 * Back-and-forth route along the guard's longer free axis (row or column; ties broken by the seed),
 * stored as a cycle: [a, b, c] → [a, b, c, b]. The starting direction at a mid-corridor spawn is
 * also seeded. Returns the cycle and the guard's index in it.
 */
function patrolRoute(state: GameState, e: Entity, rng: Rng): { route: Vec2[]; index: number } {
  const start = e.pos;
  const ok = patrolTileFor(state, e);
  const row = segment(ok, start, 'W', 'E');
  const col = segment(ok, start, 'N', 'S');
  const line = row.length === col.length ? pick(rng, [row, col]) : row.length > col.length ? row : col;
  if (line.length <= 1) return { route: [start], index: 0 };
  const route = [...line, ...line.slice(1, -1).reverse()];
  const candidates = route.flatMap((p, i) => (samePos(p, start) ? [i] : []));
  return { route, index: pick(rng, candidates) };
}

/** Called when a room is loaded (and for reinforcements: only `ids`). Draws from `rng` in entity order. */
export function initEnemies(state: GameState, pack: ContentPack, rng: Rng, ids?: readonly string[]): void {
  for (const e of enemiesOf(state)) {
    if (ids && !ids.includes(e.id)) continue;
    if (!PATROLLERS.has(enemyDef(state, pack, e).behaviour)) continue;
    const { route, index } = patrolRoute(state, e, rng);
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

/** The Auditor's "DENIED" stamps: blocking tile effects with this sourceId. */
export const STAMP = 'stamp';

/** Scent trail left by the player (src/core/turn.ts): tile effects with this sourceId. */
export const SCENT = 'scent';

/** Laser gates: on for cycleOn turns, then off ('disabled') for cycleOff; turn 1 starts on. */
function planLaser(e: Entity, def: EnemyDef, turn: number, events: GameEvent[]): Intent {
  const on = def.params?.cycleOn ?? 1;
  const off = def.params?.cycleOff ?? 0;
  const isOn = off <= 0 || (turn - 1) % (on + off) < on;
  const disabled = hasStatus(e, 'disabled');
  if (isOn && disabled) e.statuses = e.statuses.filter((st) => st.kind !== 'disabled');
  if (!isOn && !disabled) {
    const status = { kind: 'disabled' as const, turnsLeft: off };
    e.statuses = [...e.statuses, status];
    events.push({ kind: 'statusAdded', entityId: e.id, status: { ...status } });
  }
  return { kind: 'wait' };
}

/** Cleaner: nearest mud tile or heavy object (by path length). [] path = already there / next to it. */
function cleanerTarget(state: GameState, e: Entity): Vec2[] | null {
  const targets = [
    ...state.tileEffects.filter((t) => t.tags.includes('slippery')).map((t) => t.pos),
    ...Object.values(state.entities).filter((o) => o.kind === 'object' && o.tags.includes('heavy')).map((o) => o.pos),
  ];
  let best: Vec2[] | null = null;
  for (const t of targets) {
    const path = pathFor(state, e, t);
    if (path && (!best || path.length < best.length)) best = path;
  }
  return best;
}

/**
 * Patrol path of up to `speed` steps along the route. A ground unit stops in front of an obstacle
 * on its route; if the very next tile is blocked it turns back (patrolIndex jumps to the same tile
 * going the other way in the ping-pong cycle), so a hay bale bounces guards instead of freezing them.
 */
function patrolPath(state: GameState, e: Entity, route: Vec2[], speed: number): Vec2[] {
  const blocked = enemyBlocker(state, e);
  const L = route.length;
  let i = e.patrolIndex ?? 0;
  if (blocked(route[(i + 1) % L]!)) {
    i = (L - i) % L;
    e.patrolIndex = i;
  }
  const path: Vec2[] = [];
  while (path.length < speed) {
    const next = route[(i + 1) % L]!;
    if (blocked(next)) break;
    path.push({ ...next });
    i = (i + 1) % L;
  }
  return path;
}

/**
 * The Auditor ('boss'): on cooldown turns, if it has a focus — the lure it is drawn to, else the
 * player when it sees them or is hunting (suspicious/alert) — it announces a 'stamp' on up to
 * `stampCount` free tiles nearest the focus (within `stampRange` of itself; never entry/exit or an
 * occupied tile). Around the player that fences them in; around a lure it blocks its own path.
 */
function planStamp(state: GameState, pack: ContentPack, e: Entity, def: EnemyDef): Intent | null {
  const p = def.params ?? {};
  const cooldown = Math.max(1, p.stampCooldown ?? 2);
  if (state.turn % cooldown !== 0) return null;
  const lureId = e.statuses.find((st) => st.kind === 'lured')?.targetId;
  const me = playerEntity(state);
  const focus = (lureId ? state.entities[lureId]?.pos : undefined) ??
    (seesPlayer(state, pack, e) || e.awareness === 'suspicious' || e.awareness === 'alert' ? me.pos : undefined);
  if (!focus) return null;
  const range = p.stampRange ?? 5;
  const dist = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const tiles: Vec2[] = [];
  for (let y = 0; y < state.grid.height; y++) {
    for (let x = 0; x < state.grid.width; x++) {
      const t = { x, y };
      if (tileAt(state.grid, t) !== 'floor' && tileAt(state.grid, t) !== 'door') continue;
      if (dist(t, e.pos) > range || dist(t, focus) > 2 || samePos(t, focus)) continue;
      if (Object.values(state.entities).some((o) => samePos(o.pos, t))) continue;
      if (state.tileEffects.some((fx) => fx.blocksMovement && samePos(fx.pos, t))) continue;
      tiles.push(t);
    }
  }
  tiles.sort((a, b) => dist(a, focus) - dist(b, focus) || a.y - b.y || a.x - b.x);
  const chosen = tiles.slice(0, Math.max(1, Math.min(3, p.stampCount ?? 3)));
  return chosen.length ? { kind: 'stamp', tiles: chosen } : null;
}

function planIntent(state: GameState, pack: ContentPack, e: Entity, def: EnemyDef, events: GameEvent[]): Intent {
  if (def.behaviour === 'cycle') return planLaser(e, def, state.turn, events);
  if (isKnockedOut(e) || hasStatus(e, 'stunned')) return { kind: 'wait' };
  if (def.behaviour === 'boss') {
    const stampIntent = planStamp(state, pack, e, def);
    if (stampIntent) return stampIntent;
  }
  // Lured (a dog drawn to a chicken, a guard staring at a scarecrow): head for the lure, then face it.
  const lureId = e.statuses.find((st) => st.kind === 'lured')?.targetId;
  const lureTarget = lureId ? state.entities[lureId] : undefined;
  if (lureTarget) {
    const path = pathFor(state, e, lureTarget.pos);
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
      const path = pathFor(state, e, me.pos);
      if (path) return { kind: 'chase', targetId: me.id, path: path.slice(0, def.speed) };
    }
    events.push({ kind: 'awarenessChanged', entityId: e.id, from: 'alert', to: 'suspicious' });
    e.awareness = 'suspicious';
    const path = pathFor(state, e, me.pos);
    if (path && path.length) return { kind: 'investigate', target: { ...me.pos }, path: path.slice(0, def.speed) };
  }
  // Dogs follow the player's scent: any trail tile within smelling range → chase the player.
  if (def.behaviour === 'scent') {
    const range = def.params?.scentRange ?? def.hearingRange;
    const trail = state.tileEffects.filter((t) => t.sourceId === SCENT);
    if (trail.some((t) => Math.abs(t.pos.x - e.pos.x) + Math.abs(t.pos.y - e.pos.y) <= range)) {
      const me = playerEntity(state);
      const path = pathFor(state, e, me.pos);
      if (path) return { kind: 'chase', targetId: me.id, path: path.slice(0, def.speed) };
    }
    return { kind: 'wait' };
  }
  // Cleaners go for mud and hay first.
  if (def.behaviour === 'cleaner') {
    const path = cleanerTarget(state, e);
    if (path) return path.length ? { kind: 'move', path: path.slice(0, def.speed) } : { kind: 'wait' };
  }
  // Investigating: keep heading for the noise; on arrival (or if unreachable) give up → unaware.
  if (e.intent?.kind === 'investigate') {
    const target = e.intent.target;
    const path = samePos(e.pos, target) ? null : pathFor(state, e, target);
    if (path && path.length > 0) return { kind: 'investigate', target, path: path.slice(0, def.speed) };
    if (e.awareness === 'suspicious') {
      events.push({ kind: 'awarenessChanged', entityId: e.id, from: 'suspicious', to: 'unaware' });
      e.awareness = 'unaware';
    }
  }
  const route = e.patrol;
  if (PATROLLERS.has(def.behaviour) && route && route.length > 1 && def.speed > 0) {
    const i = e.patrolIndex ?? 0;
    const home = route[i]!;
    if (!samePos(e.pos, home)) {
      // off the route (after investigating): walk back to where it left
      const back = pathFor(state, e, home);
      return back && back.length ? { kind: 'move', path: back.slice(0, def.speed) } : { kind: 'wait' };
    }
    const path = patrolPath(state, e, route, def.speed);
    return path.length ? { kind: 'move', path } : { kind: 'wait' };
  }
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
      // [E-12] balance: the catcher sits out the next enemy phase (no catch-chains against a wall)
      if (s.phase !== 'lost') stun(ctx, e, 1);
      return steps;
    }
    steps++;
    const from = e.pos;
    e.pos = { x: to.x, y: to.y };
    e.facing = dirBetween(from, to);
    events.push({ kind: 'moved', entityId: e.id, from, to: { ...e.pos } });
    if (e.tags.includes('cleaner')) clean(ctx, e);
    else if (enterTile(ctx, e)) return steps;
  }
  return steps;
}

/** Apply an announced stamp: each still-free tile blocks movement for `stampTurns` (2) player turns. */
function stamp(ctx: StepCtx, e: Entity, tiles: Vec2[]): void {
  const { s, events } = ctx;
  const turns = enemyDef(s, ctx.pack, e).params?.stampTurns ?? 2;
  for (const t of tiles) {
    if (Object.values(s.entities).some((o) => samePos(o.pos, t))) continue; // stepped onto since: spared
    const effect = { pos: { ...t }, tags: [], turnsLeft: turns, sourceId: STAMP, blocksMovement: true };
    s.tileEffects.push(effect);
    ctx.freshEffects.add(effect);
    events.push({ kind: 'tileEffectAdded', effect: structuredClone(effect) });
    cutPathsAt(ctx, t);
  }
}

/** Cleaner bot: mop the mud under it and haul away any heavy object next to it. */
function clean(ctx: StepCtx, e: Entity): void {
  const { s, events } = ctx;
  removeTileEffects(s, (t) => t.tags.includes('slippery') && samePos(t.pos, e.pos), events);
  for (const o of Object.values(s.entities)) {
    if (o.kind === 'object' && o.tags.includes('heavy') && Math.abs(o.pos.x - e.pos.x) + Math.abs(o.pos.y - e.pos.y) === 1) {
      delete s.entities[o.id];
      events.push({ kind: 'removed', entityId: o.id });
    }
  }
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
      case 'stamp':
        stamp(ctx, e, intent.tiles);
        break;
      case 'wait':
        break;
    }
    if (e.tags.includes('cleaner')) clean(ctx, e);
    checkSight(ctx);
  }
}
