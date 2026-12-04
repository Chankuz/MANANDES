/**
 * Engine public API. Client (C) and QA (Q) import from here only.
 * Pure + deterministic: no Phaser, no DOM, no Math.random.
 */
import { newHeist } from './heist';
import { legalActions, step } from './turn';
import type { EngineApi, GameState, HeistResult } from './types';

/** Non-null once the heist is over (phase 'won' or 'lost'). */
export function heistResult(state: GameState): HeistResult | null {
  if (state.phase !== 'won' && state.phase !== 'lost') return null;
  return {
    seed: state.seed,
    districtId: state.districtId,
    outcome: state.phase === 'won' ? 'escaped' : 'caught',
    lootValue: state.phase === 'won' ? state.player.carriedValue : 0,
    countermeasures: [...state.activeCountermeasures],
    stats: structuredClone(state.stats),
  };
}

export const engine: EngineApi = { newHeist, legalActions, step, heistResult };

export { newHeist, PLAYER_ID, PLAYER_MOVES_PER_TURN, stepsPerTurn } from './heist';
export { legalActions, step, checkAction, pathTo, IllegalActionError } from './turn';
export { createRng } from './rng';
export { toolTargets } from './tools';
export { heistPlan, isFinalRoom } from './plan';
export { sightTiles } from './sight';
export { parseRoom, tileAt, isWalkable, DIR_VEC } from './grid';
