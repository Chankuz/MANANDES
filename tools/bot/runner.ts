/**
 * Headless runner: plays the pure engine (no Phaser) for one seed with a pluggable bot policy.
 * Deterministic: the bot only gets randomness from the engine's createRng, seeded from the heist seed.
 *
 * A run is a full heist (E-11: floors × rooms, optional vault + escape countdown). It ends when the
 * heist is won or lost, after `maxTurns` turns (timeout), or on the first thrown error or broken
 * invariant (error). Invariants are checked around every step.
 */
import { IllegalActionError, createRng, engine, heistPlan, isFinalRoom, isWalkable, tileAt, toolTargets } from '../../src/core';
import type { Action, ContentPack, GameEvent, GameState, HeistOptions, Phase, Rng, Vec2 } from '../../src/core/types';

export interface BotContext {
  pack: ContentPack;
  /** the bot's own stream; never shared with the engine's rngState */
  rng: Rng;
  /** per-run scratch space for the bot (fresh object every seed) */
  memory: Record<string, unknown>;
}

export interface BotPolicy {
  name: string;
  /** tool ids for HeistOptions.loadout; may draw from the bot RNG (before the first choose) */
  loadout(rng: Rng): string[];
  /** Must return one of `legal` (the runner rejects anything else as a bot bug). */
  choose(state: GameState, legal: Action[], ctx: BotContext): Action;
}

export interface RunOptions {
  maxTurns: number;
  /** safety net against a bot that never ends its turn */
  maxStepsPerTurn: number;
  heist: Omit<HeistOptions, 'seed' | 'loadout'>;
}

export const DEFAULT_RUN_OPTIONS: RunOptions = {
  maxTurns: 300,
  maxStepsPerTurn: 20,
  heist: { districtId: 'branch', countermeasures: [] },
};

export type Outcome = 'won' | 'lost' | 'timeout' | 'error';
/** Why a lost heist was lost: out of hearts, or the vault's escape countdown ran out. */
export type LostBy = 'caught' | 'escapeExpired';

export interface SeedResult {
  seed: number;
  bot: string;
  outcome: Outcome;
  loadout: string[];
  /** endTurn actions taken */
  turns: number;
  /** every action stepped, including endTurn */
  steps: number;
  /** explicit 'pickup' actions (walking onto loot also takes it) */
  pickups: number;
  lootValue: number;
  hearts: number;
  /** stats.roomsEntered at the end (1 = still in the first room) */
  rooms: number;
  vaultOpened: boolean;
  lostBy?: LostBy;
  /** useTool actions per tool id */
  toolUses: Record<string, number>;
  finalPos: Vec2 | null;
  /** FNV-1a of the final GameState JSON — catches engine nondeterminism between runs */
  stateHash: string;
  error?: string;
}

/** Salt so the bot's RNG stream differs from the engine's for the same seed. */
const BOT_RNG_SALT = 0x9e3779b9;

/** phaseChanged pairs the engine may emit. won/lost are terminal. */
const TRANSITIONS = new Set(['player>enemy', 'enemy>player', 'player>won', 'player>lost', 'enemy>lost']);
const TERMINAL: ReadonlySet<Phase> = new Set<Phase>(['won', 'lost']);

export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function playerPos(state: GameState): Vec2 {
  const p = state.entities[state.player.entityId];
  if (!p) throw new Error('state has no player entity');
  return p.pos;
}

const samePos = (a: Vec2, b: Vec2) => a.x === b.x && a.y === b.y;

function sameAction(a: Action, b: Action): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Recursively freezes so an engine that mutates its input throws instead of silently passing. */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

class InvariantError extends Error {
  override name = 'InvariantError';
}

/** State invariants that must hold after newHeist and after every step. */
export function checkState(state: GameState, pack: ContentPack): string | null {
  const pos = playerPos(state);
  const tile = tileAt(state.grid, pos);
  if (tile === undefined || tile === 'wall' || tile === 'vault') return `player on non-walkable tile '${tile}' at (${pos.x},${pos.y})`;
  if (state.player.movesLeft < 0) return `movesLeft is negative (${state.player.movesLeft})`;
  const { hearts, maxHearts } = state.player;
  if (hearts < 0 || hearts > maxHearts) return `hearts ${hearts} outside 0..${maxHearts}`;
  if (hearts === 0 && state.phase !== 'lost') return `hearts are 0 but phase is '${state.phase}'`;
  for (const slot of state.player.loadout) {
    const max = pack.tools.find((t) => t.id === slot.toolId)?.uses ?? Infinity;
    if (slot.usesLeft < 0 || slot.usesLeft > max) return `'${slot.toolId}' usesLeft ${slot.usesLeft} outside 0..${max}`;
  }
  if (state.player.carriedValue !== state.stats.lootTaken) {
    return `carriedValue ${state.player.carriedValue} != stats.lootTaken ${state.stats.lootTaken}`;
  }
  const over = engine.heistResult(state) !== null;
  if (over !== TERMINAL.has(state.phase)) return `heistResult is ${over ? 'non-null' : 'null'} in phase '${state.phase}'`;
  for (const e of Object.values(state.entities)) {
    if (!isWalkable(state.grid, e.pos)) return `${e.id} stands on non-walkable (${e.pos.x},${e.pos.y})`;
    if (e.kind === 'enemy' && samePos(e.pos, pos) && !e.statuses.some((st) => st.kind === 'knockedOut')) {
      return `${e.id} shares the player's tile (${pos.x},${pos.y})`;
    }
    if (e.kind === 'enemy' && state.phase === 'player' && e.intent && 'path' in e.intent) {
      const speed = pack.enemies.find((d) => d.id === e.defId)?.speed ?? Infinity;
      if (e.intent.path.length > speed) return `${e.id} announces ${e.intent.path.length} steps but has speed ${speed}`;
      let from = e.pos;
      for (const p of e.intent.path) {
        if (Math.abs(p.x - from.x) + Math.abs(p.y - from.y) !== 1) return `${e.id} intent path is not contiguous: ${JSON.stringify(e.intent)}`;
        from = p;
      }
    }
  }
  return null;
}

/**
 * Intent is a promise: during an endTurn each enemy's moves must follow its announced path (the
 * last 'intentChanged' before it acts overrides the announcement). A move may stop early (catch,
 * stun, new obstacle) or leave the path only after entering a slippery tile (mud slide).
 */
export function checkIntentsKept(before: GameState, events: GameEvent[], after: GameState): string | null {
  const slippery = (p: Vec2) =>
    [...before.tileEffects, ...after.tileEffects].some((t) => samePos(t.pos, p) && t.tags.includes('slippery'));
  for (const e of Object.values(before.entities)) {
    if (e.kind !== 'enemy') continue;
    let intent = e.intent;
    let i = 0;
    let last = e.pos;
    for (const ev of events) {
      if (ev.kind === 'intentChanged' && ev.entityId === e.id && i === 0) intent = ev.intent;
      if (ev.kind !== 'moved' || ev.entityId !== e.id) continue;
      const path = intent && 'path' in intent ? intent.path : [];
      const expected = path[i];
      if (!(expected && samePos(expected, ev.to))) {
        if (slippery(last)) break; // sliding: the rest of the path is dropped
        return `${e.id} moved (${last.x},${last.y})→(${ev.to.x},${ev.to.y}) but announced ${JSON.stringify(intent)} (step ${i + 1})`;
      }
      last = ev.to;
      i++;
      // entering mud may start a slide whose first tile happens to match the path; stop checking
      if (slippery(last)) break;
    }
  }
  return null;
}

/** The step's phaseChanged events must chain from the old phase to the new one through valid pairs. */
export function checkPhases(before: Phase, events: GameEvent[], after: Phase): string | null {
  let cur = before;
  for (const e of events) {
    if (e.kind !== 'phaseChanged') continue;
    if (e.from !== cur) return `phaseChanged from '${e.from}' while the phase was '${cur}'`;
    if (!TRANSITIONS.has(`${e.from}>${e.to}`)) return `invalid phase transition ${e.from} → ${e.to}`;
    cur = e.to;
  }
  if (cur !== after) return `events end in phase '${cur}' but state.phase is '${after}'`;
  if (after === 'enemy') return 'step returned in the enemy phase';
  return null;
}

type Plan = ReturnType<typeof heistPlan>;

/** Position of (floor, room) in the plan's visiting order, or -1 if it is outside the plan. */
function planIndex(plan: Plan, floor: number, room: number): number {
  if (floor < 0 || floor >= plan.length || room < 0 || room >= plan[floor]!.length) return -1;
  return plan.slice(0, floor).reduce((n, f) => n + f.length, 0) + room;
}

/**
 * Heist progression across one step: rooms advance one at a time in plan order and only with a
 * 'roomCleared' event; roomsEntered tracks it; won only from the final room; heat stays 0..100;
 * the escape countdown starts only with 'vaultOpened', never stops, and never counts up.
 */
export function checkProgress(plan: Plan, before: GameState, events: GameEvent[], after: GameState): string | null {
  const i0 = planIndex(plan, before.floor, before.room);
  const i1 = planIndex(plan, after.floor, after.room);
  if (i1 < 0) return `floor ${after.floor} room ${after.room} is outside the plan ${JSON.stringify(plan)}`;
  const cleared = events.filter((e) => e.kind === 'roomCleared');
  if (i1 !== i0 + cleared.length) return `room index ${i0} → ${i1} with ${cleared.length} roomCleared event(s)`;
  const lastCleared = cleared.at(-1);
  if (lastCleared && (lastCleared.nextFloor !== after.floor || lastCleared.nextRoom !== after.room)) {
    return `roomCleared says f${lastCleared.nextFloor}r${lastCleared.nextRoom} but state is f${after.floor}r${after.room}`;
  }
  if (after.stats.roomsEntered !== i1 + 1) return `stats.roomsEntered ${after.stats.roomsEntered} but this is room #${i1 + 1}`;
  if (after.phase === 'won' && !isFinalRoom(plan, after.floor, after.room)) return `won in f${after.floor}r${after.room}, not the final room`;
  if (after.heat < 0 || after.heat > 100) return `heat ${after.heat} outside 0..100`;
  const opened = events.some((e) => e.kind === 'vaultOpened');
  const e0 = before.escapeTurnsLeft;
  const e1 = after.escapeTurnsLeft;
  if (opened !== (e0 === null && e1 !== null)) return `vaultOpened event ${opened} but escapeTurnsLeft ${e0} → ${e1}`;
  if (e0 !== null && (e1 === null || e1 > e0)) return `escapeTurnsLeft ${e0} → ${e1}`;
  if (e1 !== null && e1 <= 0 && after.phase !== 'lost' && after.phase !== 'won') return `escape countdown at ${e1} but phase '${after.phase}'`;
  return null;
}

/** Nothing may happen after won/lost: no legal actions, and step() refuses. */
export function checkTerminal(state: GameState, pack: ContentPack): string | null {
  const legal = engine.legalActions(state, pack);
  if (legal.length > 0) return `${legal.length} legal action(s) in terminal phase '${state.phase}'`;
  try {
    engine.step(state, { kind: 'endTurn' }, pack);
    return `step(endTurn) succeeded in terminal phase '${state.phase}'`;
  } catch (err) {
    return err instanceof IllegalActionError ? null : `step in terminal phase threw ${String(err)}`;
  }
}

function invariant(problem: string | null, where: string): void {
  if (problem) throw new InvariantError(`${where}: ${problem}`);
}

export function runSeed(pack: ContentPack, seed: number, bot: BotPolicy, opts: RunOptions = DEFAULT_RUN_OPTIONS): SeedResult {
  const ctx: BotContext = { pack, rng: createRng((seed ^ BOT_RNG_SALT) >>> 0), memory: {} };
  const loadout = bot.loadout(ctx.rng);
  const result: SeedResult = {
    seed,
    bot: bot.name,
    outcome: 'timeout',
    loadout,
    turns: 0,
    steps: 0,
    pickups: 0,
    lootValue: 0,
    hearts: 0,
    rooms: 0,
    vaultOpened: false,
    toolUses: {},
    finalPos: null,
    stateHash: '',
  };
  let state: GameState | null = null;
  const plan = heistPlan(pack, opts.heist.districtId, seed);

  try {
    state = deepFreeze(engine.newHeist(pack, { ...opts.heist, seed, loadout }));
    invariant(checkState(state, pack), 'after newHeist');
    let stepsThisTurn = 0;
    while (!TERMINAL.has(state.phase) && result.turns < opts.maxTurns) {
      const legal = engine.legalActions(state, pack);
      if (legal.length === 0) throw new InvariantError(`no legal actions in phase '${state.phase}' on turn ${state.turn}`);
      const action: Action = stepsThisTurn >= opts.maxStepsPerTurn ? { kind: 'endTurn' } : bot.choose(state, legal, ctx);
      if (!legal.some((a) => sameAction(a, action))) {
        throw new Error(`bot '${bot.name}' chose an action not in legalActions: ${JSON.stringify(action)}`);
      }
      if (action.kind === 'useTool') {
        const targets = toolTargets(state, action.slot, pack);
        const ok = targets.some((t) => t.x === action.target.x && t.y === action.target.y);
        invariant(ok ? null : `useTool target not in toolTargets(${action.slot}): ${JSON.stringify(targets)}`, JSON.stringify(action));
      }

      const before = state;
      const { state: next, events } = engine.step(state, action, pack);
      state = deepFreeze(next);
      const where = `after ${JSON.stringify(action)} on turn ${state.turn}`;
      invariant(checkPhases(before.phase, events, state.phase), where);
      invariant(checkIntentsKept(before, events, state), where);
      invariant(checkProgress(plan, before, events, state), where);
      invariant(checkState(state, pack), where);

      result.steps++;
      stepsThisTurn++;
      if (action.kind === 'pickup') result.pickups++;
      if (action.kind === 'useTool') {
        const toolId = state.player.loadout[action.slot]!.toolId;
        result.toolUses[toolId] = (result.toolUses[toolId] ?? 0) + 1;
      }
      if (action.kind === 'endTurn') {
        result.turns++;
        stepsThisTurn = 0;
      }
    }
    if (TERMINAL.has(state.phase)) {
      invariant(checkTerminal(state, pack), `terminal phase '${state.phase}'`);
      result.outcome = state.phase === 'won' ? 'won' : 'lost';
      if (state.phase === 'lost') result.lostBy = state.player.hearts === 0 ? 'caught' : 'escapeExpired';
    }
  } catch (err) {
    result.outcome = 'error';
    result.error = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  }

  if (state) {
    result.lootValue = state.player.carriedValue;
    result.hearts = state.player.hearts;
    result.rooms = state.stats.roomsEntered;
    result.vaultOpened = state.escapeTurnsLeft !== null;
    try {
      result.finalPos = { ...playerPos(state) };
    } catch {
      result.finalPos = null;
    }
    result.stateHash = fnv1a(JSON.stringify(state));
  }
  return result;
}

export function runBatch(pack: ContentPack, seeds: number[], bot: BotPolicy, opts: RunOptions = DEFAULT_RUN_OPTIONS): SeedResult[] {
  return seeds.map((seed) => runSeed(pack, seed, bot, opts));
}
