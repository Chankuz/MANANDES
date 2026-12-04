/**
 * Enemy setup, intent planning and the enemy phase.
 * All functions mutate the (already cloned) working state they are given; callers own the cloning.
 */
import type { ContentPack, GameEvent, GameState, Rng } from './types';

/** Called once by newHeist after entities are spawned. */
export function initEnemies(_state: GameState, _pack: ContentPack, _rng: Rng): void {
  // E-02: patrol routes.
}

/** Set every enemy's intent for the coming player turn, emitting 'intentChanged'. */
export function planIntents(_state: GameState, _pack: ContentPack, _events: GameEvent[]): void {
  // E-02: patrol intents.
}

/** Execute every enemy's announced intent. */
export function runEnemyPhase(_state: GameState, _pack: ContentPack, _events: GameEvent[]): void {
  // E-02.
}
