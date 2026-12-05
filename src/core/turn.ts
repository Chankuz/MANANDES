/**
 * Player turn rules: legalActions, checkAction, step.
 *
 * One turn = up to `movesLeft` single orthogonal steps (may be split over several 'move'
 * actions) + at most ONE non-move action, in any order, then 'endTurn' (enemy phase runs,
 * then a fresh player turn starts).
 *
 * Walking onto loot picks it up (free); ending a move on '>' goes to the next room, or ends the
 * heist in the final room (src/core/escape.ts).
 *
 * Illegal actions THROW an IllegalActionError (never a silent no-op), so client/bot bugs
 * surface immediately. Callers that want to test first use `checkAction` (returns the reason
 * or null) or only pick from `legalActions`.
 *
 * step() never mutates its input: it works on a structuredClone.
 */
import { runAnimalPhase } from './animals';
import { fireRules } from '../rules/engine';
import { MOTION_SENSOR } from './countermeasures';
import { newCtx, type StepCtx } from './ctx';
import { enemyDefOf } from './defs';
import { checkSight } from './detection';
import { applyOpenVault, checkOpenVault, reachExit, tickEscape } from './escape';
import { raiseHeat } from './heat';
import { emitNoises } from './noise';
import { recordRouteChoice } from './route';
import { removeTileEffects } from './terrain';
import { SCENT, planIntents, runEnemyPhase, syncIntents } from './enemies';
import { DIR_VEC, addVec, dirBetween, isAdjacent, isWalkable, manhattan, samePos, tileAt } from './grid';
import { districtOf, stepsPerTurn } from './heist';
import { createRng } from './rng';
import { applyPush, applyUseTool, checkPush, checkUseTool, toolTargets } from './tools';
import { DIRS, type Action, type ContentPack, type Entity, type GameEvent, type GameState, type Phase, type StepResult, type Vec2 } from './types';
import { enemiesOf, isBlocked, playerEntity } from './world';

export class IllegalActionError extends Error {
  constructor(
    reason: string,
    readonly action: Action,
  ) {
    super(`illegal action '${action.kind}': ${reason}`);
    this.name = 'IllegalActionError';
  }
}

function checkMovePath(state: GameState, path: Vec2[]): string | null {
  if (path.length === 0) return 'path is empty';
  if (path.length > state.player.movesLeft) {
    return `path has ${path.length} steps but only ${state.player.movesLeft} steps are left this turn`;
  }
  let from = playerEntity(state).pos;
  for (const [i, to] of path.entries()) {
    if (!isAdjacent(from, to)) return `(${to.x},${to.y}) is not orthogonally adjacent to (${from.x},${from.y})`;
    if (!isWalkable(state.grid, to)) return `(${to.x},${to.y}) is not walkable`;
    if (isBlocked(state, to)) return `(${to.x},${to.y}) is occupied`;
    if (tileAt(state.grid, to) === 'exit' && i < path.length - 1) return 'path continues past the exit';
    from = to;
  }
  return null;
}

/** Why `action` is illegal in `state`, or null if it is legal. Same checks step() uses. */
export function checkAction(state: GameState, action: Action, pack: ContentPack): string | null {
  if (state.phase !== 'player') return `it is the ${state.phase} phase, not the player phase`;
  switch (action.kind) {
    case 'endTurn':
      return null;
    case 'move':
      return checkMovePath(state, action.path);
    default:
      if (state.player.actionUsed) return 'the one non-move action for this turn is already used';
      break;
  }
  switch (action.kind) {
    case 'pickup': {
      const target = state.entities[action.targetId];
      if (!target || target.kind !== 'loot') return `'${action.targetId}' is not loot`;
      if (manhattan(target.pos, playerEntity(state).pos) > 1) return `'${action.targetId}' is out of reach (max 1 tile)`;
      return null;
    }
    case 'useTool':
      return checkUseTool(state, action.slot, action.target, pack);
    case 'push':
      return checkPush(state, action.targetId, action.dir);
    case 'openVault':
      return checkOpenVault(state);
  }
}

/** Shortest walkable path (≤ movesLeft steps) from the player to `target`, or null. For click-to-move. */
export function pathTo(state: GameState, target: Vec2): Vec2[] | null {
  const start = playerEntity(state).pos;
  if (samePos(start, target)) return null;
  const key = (p: Vec2) => `${p.x},${p.y}`;
  const prev = new Map<string, Vec2 | null>([[key(start), null]]);
  let frontier = [start];
  for (let depth = 0; depth < state.player.movesLeft && frontier.length; depth++) {
    const next: Vec2[] = [];
    for (const p of frontier) {
      for (const d of DIRS) {
        const q = addVec(p, DIR_VEC[d]);
        if (prev.has(key(q)) || isBlocked(state, q)) continue;
        prev.set(key(q), p);
        if (samePos(q, target)) {
          const path = [q];
          for (let c = p; !samePos(c, start); c = prev.get(key(c))!) path.unshift(c);
          return path;
        }
        next.push(q);
      }
    }
    frontier = next;
  }
  return null;
}

/**
 * Legal actions in a stable order: single-step moves (N, E, S, W), pickups, pushes, openVault,
 * useTool (slot asc, targets row-major), endTurn.
 * Multi-step moves are also legal in step() but are not enumerated here (they are just
 * sequences of single steps); use pathTo for those.
 */
export function legalActions(state: GameState, pack: ContentPack): Action[] {
  if (state.phase !== 'player') return [];
  const actions: Action[] = [];
  const pos = playerEntity(state).pos;
  if (state.player.movesLeft > 0) {
    for (const d of DIRS) {
      const to = addVec(pos, DIR_VEC[d]);
      if (!isBlocked(state, to)) actions.push({ kind: 'move', path: [to] });
    }
  }
  if (!state.player.actionUsed) {
    for (const e of Object.values(state.entities)) {
      const a: Action = { kind: 'pickup', targetId: e.id };
      if (e.kind === 'loot' && checkAction(state, a, pack) === null) actions.push(a);
    }
    for (const e of Object.values(state.entities)) {
      for (const dir of DIRS) if (checkPush(state, e.id, dir) === null) actions.push({ kind: 'push', targetId: e.id, dir });
    }
    if (checkOpenVault(state) === null) actions.push({ kind: 'openVault' });
    state.player.loadout.forEach((_, slot) => {
      for (const target of toolTargets(state, slot, pack)) actions.push({ kind: 'useTool', slot, target });
    });
  }
  actions.push({ kind: 'endTurn' });
  return actions;
}

/** Motion sensors (countermeasure): stepping on one makes a noise there and raises heat. */
const SENSOR_NOISE_RADIUS = 4;
const SENSOR_HEAT = 10;
function stepOnSensor(ctx: StepCtx, p: Vec2): void {
  if (!ctx.s.tileEffects.some((t) => t.tags.includes('sensor') && samePos(t.pos, p))) return;
  const ping: Entity = { id: `${MOTION_SENSOR}:${p.x},${p.y}`, kind: 'object', defId: MOTION_SENSOR, pos: { ...p }, facing: 'S', tags: ['noise'], statuses: [] };
  raiseHeat(ctx.s, SENSOR_HEAT, ctx.events);
  emitNoises(ctx, [{ entity: ping, radius: SENSOR_NOISE_RADIUS }]);
}

/** Scent trail for dogs: the player's last `scentTrail` tiles, only while a scent enemy is around. */
function leaveScent(ctx: StepCtx, from: Vec2): void {
  const { s, pack } = ctx;
  const trail = Math.max(
    0,
    ...enemiesOf(s).map((e) => {
      const def = enemyDefOf(s, pack, e.defId);
      return def?.behaviour === 'scent' ? (def.params?.scentTrail ?? 0) : 0;
    }),
  );
  if (trail <= 0) return;
  s.tileEffects.push({ pos: { ...from }, tags: [], turnsLeft: null, sourceId: SCENT });
  const scent = s.tileEffects.filter((t) => t.sourceId === SCENT);
  const drop = new Set(scent.slice(0, Math.max(0, scent.length - trail)));
  removeTileEffects(s, (t) => drop.has(t), ctx.events);
}

/** Laser gates: walking through one while it is on trips it ('spotted' + its heatOnSpot). */
function tripLaser(ctx: StepCtx, p: Vec2): void {
  const { s, pack, events } = ctx;
  for (const e of enemiesOf(s)) {
    if (!e.tags.includes('laser') || !samePos(e.pos, p) || e.statuses.some((st) => st.kind === 'disabled') || ctx.spotted.has(e.id)) continue;
    ctx.spotted.add(e.id);
    events.push({ kind: 'spotted', byId: e.id, targetId: s.player.entityId });
    s.stats.timesSpotted += 1;
    raiseHeat(s, enemyDefOf(s, pack, e.defId)?.heatOnSpot ?? 0, events);
  }
}

/** Take one loot pile: adds to carried value and stats, removes the entity. */
function takeLoot(s: GameState, loot: Entity, events: GameEvent[]): void {
  const value = loot.value ?? 0;
  delete s.entities[loot.id];
  s.player.carriedValue += value;
  s.stats.lootTaken += value;
  events.push({ kind: 'lootTaken', entityId: loot.id, value }, { kind: 'removed', entityId: loot.id });
}

export function step(state: GameState, action: Action, pack: ContentPack): StepResult {
  const reason = checkAction(state, action, pack);
  if (reason !== null) throw new IllegalActionError(reason, action);

  const s = structuredClone(state);
  const ctx = newCtx(s, pack, createRng(s.rngState));
  const events = ctx.events;
  const player = playerEntity(s);

  switch (action.kind) {
    case 'move':
      for (const to of action.path) {
        const from = player.pos;
        player.pos = { x: to.x, y: to.y };
        player.facing = dirBetween(from, to);
        events.push({ kind: 'moved', entityId: player.id, from, to: { ...player.pos } });
        // auto-pickup: walking onto '$' takes it and does not use the turn's action
        for (const e of Object.values(s.entities)) {
          if (e.kind === 'loot' && samePos(e.pos, to)) takeLoot(s, e, events);
        }
        leaveScent(ctx, from);
        stepOnSensor(ctx, to);
        tripLaser(ctx, to);
        recordRouteChoice(s, to);
        checkSight(ctx); // walking through a cone gets you seen
      }
      s.player.movesLeft -= action.path.length;
      if (tileAt(s.grid, player.pos) === 'exit') {
        reachExit(ctx); // next room, or escaped
        checkSight(ctx);
      }
      break;

    case 'openVault':
      applyOpenVault(ctx);
      checkSight(ctx);
      break;

    case 'pickup':
      takeLoot(s, s.entities[action.targetId]!, events);
      s.player.actionUsed = true;
      break;

    case 'useTool':
      applyUseTool(ctx, action.slot, action.target);
      checkSight(ctx);
      break;

    case 'push':
      applyPush(ctx, action.targetId, action.dir);
      checkSight(ctx);
      break;

    case 'endTurn':
      s.phase = 'enemy';
      events.push({ kind: 'phaseChanged', from: 'player', to: 'enemy' });
      // 'everyTurn' rules (e.g. dogs chase chickens) at the start of the enemy phase; any intent
      // they change is re-announced before that enemy acts
      fireRules(ctx, 'everyTurn', Object.values(s.entities).map((e) => ({ source: e, targets: Object.values(s.entities) })));
      syncIntents(ctx);
      runEnemyPhase(ctx);
      if ((s.phase as Phase) !== 'lost') runAnimalPhase(ctx);
      tickEscape(ctx); // vault alarm countdown + reinforcements
      s.stats.turns += 1;
      if ((s.phase as Phase) === 'lost') break; // caught with no hearts left; phaseChanged already emitted
      s.turn += 1;
      // greed is applied at the start of a turn, from the value carried now
      s.player.movesLeft = stepsPerTurn(districtOf(pack, s.districtId), s.player.carriedValue);
      s.player.actionUsed = false;
      planIntents(s, pack, events);
      ctx.replan.clear();
      s.phase = 'player';
      events.push({ kind: 'phaseChanged', from: 'enemy', to: 'player' });
      break;

    default:
      // checkAction already rejected everything else.
      throw new IllegalActionError('unhandled action', action);
  }
  // reactions during the player's step (spotting, stuns, knock-outs) re-announce intents now
  if (action.kind !== 'endTurn' && s.phase === 'player') syncIntents(ctx);
  // [B-02] a heist that ends mid-turn (escape, a fatal rake miss) still played that turn
  if (s.phase === 'won' || s.phase === 'lost') s.stats.turns = s.turn;
  s.rngState = ctx.rng.state();
  return { state: s, events };
}
