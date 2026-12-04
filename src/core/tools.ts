/**
 * useTool and push: validation (shared by checkAction, toolTargets and legalActions so they always
 * agree) and effects. ToolDef.range is Manhattan distance from the player (CONTRACTS §7).
 *
 * Effects: spawnAnimals (chickens), spawnDecoy (scarecrow), throwHive (bees), placeBlock (hay bale),
 * spillSlippery (mud), melee (rake → onAttack rules), noiseLure (cow bell).
 */
import { fireRules } from '../rules/engine';
import { lure } from '../rules/effects';
import type { StepCtx } from './ctx';
import { DIR_VEC, addVec, isWalkable, manhattan, samePos } from './grid';
import { emitNoises } from './noise';
import { enterTile } from './terrain';
import { DIRS, type ContentPack, type Dir, type Entity, type GameState, type ToolDef, type Vec2 } from './types';
import { entitiesAt, isBlocked, isKnockedOut, playerEntity } from './world';

function slotTool(state: GameState, slot: number, pack: ContentPack): { tool?: ToolDef; reason?: string } {
  const s = state.player.loadout[slot];
  if (!s) return { reason: `no tool in slot ${slot}` };
  const tool = pack.tools.find((t) => t.id === s.toolId);
  if (!tool) return { reason: `unknown tool '${s.toolId}'` };
  if (s.usesLeft <= 0) return { reason: `'${tool.id}' has no uses left` };
  return { tool };
}

const conscious = (e: Entity) => e.kind === 'enemy' && !isKnockedOut(e);

function targetProblem(state: GameState, tool: ToolDef, target: Vec2): string | null {
  const me = playerEntity(state).pos;
  if (manhattan(me, target) > tool.range) return `target is out of range (max ${tool.range})`;
  if (samePos(me, target)) return 'cannot target your own tile';
  if (!isWalkable(state.grid, target)) return 'target is not walkable';
  const here = entitiesAt(state, target);
  if (tool.effect === 'melee') return here.some(conscious) ? null : 'no enemy there to hit';
  if (isBlocked(state, target)) return 'target is occupied';
  // a placed object needs an empty tile (no loot or animals under it)
  if ((tool.effect === 'spawnDecoy' || tool.effect === 'placeBlock') && here.length > 0) return 'target is occupied';
  return null;
}

/** Why useTool(slot, target) is illegal (ignoring phase/actionUsed, which checkAction handles), or null. */
export function checkUseTool(state: GameState, slot: number, target: Vec2, pack: ContentPack): string | null {
  const { tool, reason } = slotTool(state, slot, pack);
  return tool ? targetProblem(state, tool, target) : reason!;
}

/**
 * Every tile where useTool for `slot` is legal right now, row-major. Empty if the slot can't be used
 * (no uses, not the player phase, action already used). The client highlights exactly this list.
 */
export function toolTargets(state: GameState, slot: number, pack: ContentPack): Vec2[] {
  if (state.phase !== 'player' || state.player.actionUsed) return [];
  const { tool } = slotTool(state, slot, pack);
  if (!tool) return [];
  const me = playerEntity(state).pos;
  const out: Vec2[] = [];
  for (let y = me.y - tool.range; y <= me.y + tool.range; y++) {
    for (let x = me.x - tool.range; x <= me.x + tool.range; x++) {
      if (targetProblem(state, tool, { x, y }) === null) out.push({ x, y });
    }
  }
  return out;
}

/** Why push(targetId, dir) is illegal (ignoring phase/actionUsed), or null. Only heavy objects next to the player move. */
export function checkPush(state: GameState, targetId: string, dir: Dir): string | null {
  const obj = state.entities[targetId];
  if (!obj || obj.kind !== 'object' || !obj.tags.includes('heavy')) return `'${targetId}' cannot be pushed`;
  const me = playerEntity(state).pos;
  if (!samePos(addVec(me, DIR_VEC[dir]), obj.pos)) return `'${targetId}' is not next to you in direction ${dir}`;
  const dest = addVec(obj.pos, DIR_VEC[dir]);
  if (!isWalkable(state.grid, dest) || entitiesAt(state, dest).length > 0) return 'nothing can move into the tile behind it';
  return null;
}

const animalsAt = (state: GameState, p: Vec2) =>
  Object.values(state.entities).some((e) => e.kind === 'animal' && samePos(e.pos, p));

/** `count` free tiles nearest to `from` (BFS N,E,S,W) that a new animal may stand on. */
function spawnTiles(state: GameState, from: Vec2, count: number): Vec2[] {
  const me = playerEntity(state).pos;
  const free = (p: Vec2) => !isBlocked(state, p) && !samePos(p, me) && !animalsAt(state, p);
  const key = (p: Vec2) => `${p.x},${p.y}`;
  const seen = new Set([key(from)]);
  const queue = [from];
  const out: Vec2[] = [];
  for (let i = 0; i < queue.length && out.length < count; i++) {
    const p = queue[i]!;
    if (free(p)) out.push(p);
    for (const d of DIRS) {
      const q = addVec(p, DIR_VEC[d]);
      if (seen.has(key(q)) || !isWalkable(state.grid, q)) continue;
      seen.add(key(q));
      queue.push(q);
    }
  }
  return out;
}

/**
 * A new obstacle at `p`: any enemy whose announced path goes through it stops before it instead.
 * Intent is a promise, so the shortened intent is re-announced now ('intentChanged').
 */
export function cutPathsAt(ctx: StepCtx, p: Vec2): void {
  for (const e of Object.values(ctx.s.entities)) {
    const intent = e.intent;
    if (e.kind !== 'enemy' || e.tags.includes('flying') || !intent || !('path' in intent)) continue;
    const i = intent.path.findIndex((q) => samePos(q, p));
    if (i < 0) continue;
    intent.path = intent.path.slice(0, i);
    ctx.events.push({ kind: 'intentChanged', entityId: e.id, intent: structuredClone(intent) });
  }
}

const othersThan = (s: GameState, e: Entity) => Object.values(s.entities).filter((o) => o.id !== e.id);

function spawn(ctx: StepCtx, e: Entity): Entity {
  ctx.s.entities[e.id] = e;
  ctx.events.push({ kind: 'spawned', entity: structuredClone(e) });
  return e;
}

function makeEntity(tool: ToolDef, id: string, kind: 'animal' | 'object', pos: Vec2, lifetime: number | undefined): Entity {
  return { id, kind, defId: tool.id, pos: { ...pos }, facing: 'S', tags: [...tool.tags], statuses: [], ...(lifetime !== undefined ? { lifetime } : {}) };
}

/** Main axis from the player toward the target (ties: horizontal). */
function throwDir(from: Vec2, to: Vec2): Dir {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'E' : 'W';
  return dy >= 0 ? 'S' : 'N';
}

/** Apply a validated useTool. Uses the turn's action and one use of the slot. */
export function applyUseTool(ctx: StepCtx, slot: number, target: Vec2): void {
  const { s, pack, events } = ctx;
  const slotState = s.player.loadout[slot]!;
  const tool = pack.tools.find((t) => t.id === slotState.toolId)!;
  const p = tool.params ?? {};
  const id = `${tool.id}-t${s.turn}`;
  slotState.usesLeft -= 1;
  s.player.actionUsed = true;
  s.stats.toolUses[tool.id] = (s.stats.toolUses[tool.id] ?? 0) + 1;
  for (const tag of tool.tags) s.stats.tagUses[tag] = (s.stats.tagUses[tag] ?? 0) + 1;
  events.push({ kind: 'toolUsed', toolId: tool.id, target: { ...target } });

  switch (tool.effect) {
    case 'spawnAnimals': {
      const spawned = spawnTiles(s, target, p.count ?? 1).map((pos, k) => spawn(ctx, makeEntity(tool, `${id}-${k + 1}`, 'animal', pos, p.turns)));
      fireRules(ctx, 'onPlace', spawned.map((e) => ({ source: e, targets: othersThan(s, e) })));
      // releasing them is loud: one burst per animal, counted once in the player's noise stat
      const radius = p.noiseRadius ?? 0;
      if (radius > 0) {
        s.stats.noise += radius;
        emitNoises(ctx, spawned.map((entity) => ({ entity, radius })));
      }
      break;
    }
    case 'spawnDecoy':
    case 'placeBlock': {
      const obj = spawn(ctx, makeEntity(tool, id, 'object', target, tool.effect === 'spawnDecoy' ? p.turns : undefined));
      cutPathsAt(ctx, obj.pos);
      fireRules(ctx, 'onPlace', [{ source: obj, targets: othersThan(s, obj) }]);
      break;
    }
    case 'throwHive': {
      const at = spawnTiles(s, target, 1)[0];
      if (!at) break;
      const bees = spawn(ctx, makeEntity(tool, id, 'animal', at, p.turns));
      // onPlace first: a decoy may lure the bees, and shield/flying targets nullify (rule #6)
      const nullified = fireRules(ctx, 'onPlace', [{ source: bees, targets: othersThan(s, bees) }]);
      if (!bees.statuses.some((st) => st.kind === 'lured')) {
        const quarry = Object.values(s.entities)
          .filter((e) => conscious(e) && !e.tags.includes('laser') && !nullified.has(`${bees.id}>${e.id}`))
          .sort((a, b) => manhattan(a.pos, bees.pos) - manhattan(b.pos, bees.pos))[0];
        if (quarry) lure(ctx, bees, quarry, p.turns ?? 3);
      }
      break;
    }
    case 'spillSlippery': {
      const d = DIR_VEC[throwDir(playerEntity(s).pos, target)];
      let pos = target;
      for (let k = 0; k < (p.tiles ?? 1) && isWalkable(s.grid, pos); k++, pos = addVec(pos, d)) {
        if (s.tileEffects.some((t) => samePos(t.pos, pos) && t.sourceId === tool.id)) continue;
        const effect = { pos: { ...pos }, tags: [...tool.tags], turnsLeft: null, sourceId: tool.id };
        s.tileEffects.push(effect);
        events.push({ kind: 'tileEffectAdded', effect: structuredClone(effect) });
      }
      break;
    }
    case 'melee': {
      const victim = entitiesAt(s, target).find(conscious)!;
      fireRules(ctx, 'onAttack', [{ source: playerEntity(s), targets: [victim] }]);
      break;
    }
    case 'noiseLure': {
      // the ring is a transient noise source at the target tile (not added to the state)
      const radius = p.noiseRadius ?? 0;
      s.stats.noise += radius;
      emitNoises(ctx, [{ entity: makeEntity(tool, id, 'object', target, undefined), radius }]);
      break;
    }
  }
}

/** Apply a validated push: the heavy object moves 1 tile, then onPush / onEnterTile rules (mud → slide). */
export function applyPush(ctx: StepCtx, targetId: string, dir: Dir): void {
  const { s, events } = ctx;
  const obj = s.entities[targetId]!;
  const from = obj.pos;
  obj.facing = dir;
  obj.pos = addVec(from, DIR_VEC[dir]);
  s.player.actionUsed = true;
  events.push({ kind: 'moved', entityId: obj.id, from, to: { ...obj.pos } });
  cutPathsAt(ctx, obj.pos);
  fireRules(ctx, 'onPush', [{ source: obj, targets: othersThan(s, obj) }]);
  if (enterTile(ctx, obj)) cutPathsAt(ctx, obj.pos);
}
