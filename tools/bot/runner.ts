/**
 * Headless runner: plays the pure engine (no Phaser) for one seed with a pluggable bot policy.
 * Deterministic: the bot only gets randomness from the engine's createRng, seeded from the heist seed.
 *
 * Tier 0 has no win/lose phases yet, so a "small run" ends after `maxTurns` turns, when the player
 * stands on an exit tile, or when heistResult() becomes non-null — whichever comes first.
 */
import { createRng, engine, tileAt } from '../../src/core';
import type { Action, ContentPack, GameState, HeistOptions, Rng, Vec2 } from '../../src/core/types';

export interface BotContext {
  pack: ContentPack;
  /** the bot's own stream; never shared with the engine's rngState */
  rng: Rng;
}

export interface BotPolicy {
  name: string;
  /** Must return one of `legal` (the runner rejects anything else as a bot bug). */
  choose(state: GameState, legal: Action[], ctx: BotContext): Action;
}

export interface RunOptions {
  maxTurns: number;
  /** safety net against a bot that never ends its turn */
  maxStepsPerTurn: number;
  heist: Omit<HeistOptions, 'seed'>;
}

export const DEFAULT_RUN_OPTIONS: RunOptions = {
  maxTurns: 30,
  maxStepsPerTurn: 20,
  heist: { districtId: 'branch', loadout: ['chickens'], countermeasures: [] },
};

export type EndReason = 'exit' | 'maxTurns' | 'heistOver' | 'error';

export interface SeedResult {
  seed: number;
  bot: string;
  /** endTurn actions taken */
  turns: number;
  /** every action stepped, including endTurn */
  steps: number;
  pickups: number;
  lootValue: number;
  finalPos: Vec2 | null;
  exitReached: boolean;
  end: EndReason;
  /** FNV-1a of the final GameState JSON — catches engine nondeterminism between runs */
  stateHash: string;
  error?: string;
}

/** Salt so the bot's RNG stream differs from the engine's for the same seed. */
const BOT_RNG_SALT = 0x9e3779b9;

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

export function onExit(state: GameState): boolean {
  return tileAt(state.grid, playerPos(state)) === 'exit';
}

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

/** Engine invariants checked after every step. Returns a description of the first violation, or null. */
function checkInvariants(state: GameState): string | null {
  const pos = playerPos(state);
  const tile = tileAt(state.grid, pos);
  if (tile === undefined || tile === 'wall' || tile === 'vault') return `player on non-walkable tile '${tile}' at (${pos.x},${pos.y})`;
  if (state.player.movesLeft < 0) return `movesLeft is negative (${state.player.movesLeft})`;
  if (state.phase === 'enemy') return 'step returned in the enemy phase';
  if (state.player.carriedValue !== state.stats.lootTaken) {
    return `carriedValue ${state.player.carriedValue} != stats.lootTaken ${state.stats.lootTaken}`;
  }
  return null;
}

export function runSeed(pack: ContentPack, seed: number, bot: BotPolicy, opts: RunOptions = DEFAULT_RUN_OPTIONS): SeedResult {
  const result: SeedResult = {
    seed,
    bot: bot.name,
    turns: 0,
    steps: 0,
    pickups: 0,
    lootValue: 0,
    finalPos: null,
    exitReached: false,
    end: 'maxTurns',
    stateHash: '',
  };
  const ctx: BotContext = { pack, rng: createRng((seed ^ BOT_RNG_SALT) >>> 0) };
  let state: GameState | null = null;

  try {
    state = deepFreeze(engine.newHeist(pack, { ...opts.heist, seed }));
    let stepsThisTurn = 0;
    for (;;) {
      if (onExit(state)) {
        result.exitReached = true;
        result.end = 'exit';
        break;
      }
      if (engine.heistResult(state)) {
        result.end = 'heistOver';
        break;
      }
      if (result.turns >= opts.maxTurns) break;

      const legal = engine.legalActions(state, pack);
      if (legal.length === 0) throw new Error(`no legal actions in phase '${state.phase}' on turn ${state.turn}`);
      const action: Action = stepsThisTurn >= opts.maxStepsPerTurn ? ({ kind: 'endTurn' } as const) : bot.choose(state, legal, ctx);
      if (!legal.some((a) => sameAction(a, action))) {
        throw new Error(`bot '${bot.name}' chose an action not in legalActions: ${JSON.stringify(action)}`);
      }

      state = deepFreeze(engine.step(state, action, pack).state);
      result.steps++;
      stepsThisTurn++;
      if (action.kind === 'pickup') result.pickups++;
      if (action.kind === 'endTurn') {
        result.turns++;
        stepsThisTurn = 0;
      }
      const broken = checkInvariants(state);
      if (broken) throw new Error(`invariant broken after ${JSON.stringify(action)} on turn ${state.turn}: ${broken}`);
    }
  } catch (err) {
    result.end = 'error';
    result.error = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  }

  if (state) {
    result.lootValue = state.player.carriedValue;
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
