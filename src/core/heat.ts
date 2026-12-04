/** Level-wide heat (0..100). Every change emits 'heatChanged' and updates stats.maxHeat. */
import type { GameEvent, GameState } from './types';

export function raiseHeat(state: GameState, amount: number, events: GameEvent[]): boolean {
  const from = state.heat;
  state.heat = Math.max(0, Math.min(100, from + amount));
  if (state.heat === from) return false;
  state.stats.maxHeat = Math.max(state.stats.maxHeat, state.heat);
  events.push({ kind: 'heatChanged', from, to: state.heat });
  return true;
}
