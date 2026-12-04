/**
 * useTool: validation (shared by checkAction and toolTargets so they always agree) and effects.
 * ToolDef.range is Manhattan distance from the player (CONTRACTS §7).
 */
import { fireRules } from '../rules/engine';
import type { StepCtx } from './ctx';
import { DIR_VEC, addVec, isWalkable, manhattan, samePos } from './grid';
import { emitNoises } from './noise';
import { DIRS, type ContentPack, type Entity, type GameState, type ToolDef, type ToolEffect, type Vec2 } from './types';
import { isBlocked, playerEntity } from './world';

/** Tool effects the engine implements so far; other tools are rejected with a clear reason. */
const IMPLEMENTED: ReadonlySet<ToolEffect> = new Set<ToolEffect>(['spawnAnimals', 'spawnDecoy']);

function slotTool(state: GameState, slot: number, pack: ContentPack): { tool?: ToolDef; reason?: string } {
  const s = state.player.loadout[slot];
  if (!s) return { reason: `no tool in slot ${slot}` };
  const tool = pack.tools.find((t) => t.id === s.toolId);
  if (!tool) return { reason: `unknown tool '${s.toolId}'` };
  if (s.usesLeft <= 0) return { reason: `'${tool.id}' has no uses left` };
  if (!IMPLEMENTED.has(tool.effect)) return { reason: `tool effect '${tool.effect}' is not implemented in the engine yet` };
  return { tool };
}

function targetProblem(state: GameState, tool: ToolDef, target: Vec2): string | null {
  const me = playerEntity(state).pos;
  if (manhattan(me, target) > tool.range) return `target is out of range (max ${tool.range})`;
  if (samePos(me, target)) return 'cannot target your own tile';
  if (!isWalkable(state.grid, target)) return 'target is not walkable';
  if (isBlocked(state, target)) return 'target is occupied';
  // a placed object needs an empty tile (no loot or animals under it)
  if (tool.effect === 'spawnDecoy' && Object.values(state.entities).some((e) => samePos(e.pos, target))) {
    return 'target is occupied';
  }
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
function cutPathsAt(ctx: StepCtx, p: Vec2): void {
  for (const e of Object.values(ctx.s.entities)) {
    const intent = e.intent;
    if (e.kind !== 'enemy' || !intent || !('path' in intent)) continue;
    const i = intent.path.findIndex((q) => samePos(q, p));
    if (i < 0) continue;
    intent.path = intent.path.slice(0, i);
    ctx.events.push({ kind: 'intentChanged', entityId: e.id, intent: structuredClone(intent) });
  }
}

const othersThan = (s: GameState, e: Entity) => Object.values(s.entities).filter((o) => o.id !== e.id);

/** Apply a validated useTool. Uses the turn's action and one use of the slot. */
export function applyUseTool(ctx: StepCtx, slot: number, target: Vec2): void {
  const { s, pack, events } = ctx;
  const slotState = s.player.loadout[slot]!;
  const tool = pack.tools.find((t) => t.id === slotState.toolId)!;
  slotState.usesLeft -= 1;
  s.player.actionUsed = true;
  s.stats.toolUses[tool.id] = (s.stats.toolUses[tool.id] ?? 0) + 1;
  for (const tag of tool.tags) s.stats.tagUses[tag] = (s.stats.tagUses[tag] ?? 0) + 1;
  events.push({ kind: 'toolUsed', toolId: tool.id, target: { ...target } });

  switch (tool.effect) {
    case 'spawnAnimals': {
      const lifetime = tool.params?.turns;
      const spawned: Entity[] = spawnTiles(s, target, tool.params?.count ?? 1).map((pos, k) => ({
        id: `${tool.id}-t${s.turn}-${k + 1}`,
        kind: 'animal',
        defId: tool.id,
        pos: { ...pos },
        facing: 'S',
        tags: [...tool.tags],
        statuses: [],
        ...(lifetime !== undefined ? { lifetime } : {}),
      }));
      for (const e of spawned) {
        s.entities[e.id] = e;
        events.push({ kind: 'spawned', entity: structuredClone(e) });
      }
      fireRules(ctx, 'onPlace', spawned.map((e) => ({ source: e, targets: othersThan(s, e) })));
      // releasing them is loud: one burst per animal, counted once in the player's noise stat
      const radius = tool.params?.noiseRadius ?? 0;
      if (radius > 0) {
        s.stats.noise += radius;
        emitNoises(ctx, spawned.map((entity) => ({ entity, radius })));
      }
      break;
    }
    case 'spawnDecoy': {
      const lifetime = tool.params?.turns;
      const decoy: Entity = {
        id: `${tool.id}-t${s.turn}`,
        kind: 'object',
        defId: tool.id,
        pos: { ...target },
        facing: 'S',
        tags: [...tool.tags],
        statuses: [],
        ...(lifetime !== undefined ? { lifetime } : {}),
      };
      s.entities[decoy.id] = decoy;
      events.push({ kind: 'spawned', entity: structuredClone(decoy) });
      cutPathsAt(ctx, decoy.pos);
      fireRules(ctx, 'onPlace', [{ source: decoy, targets: othersThan(s, decoy) }]);
      break;
    }
    default:
      throw new Error(`tool effect '${tool.effect}' passed validation but has no handler`);
  }
}
