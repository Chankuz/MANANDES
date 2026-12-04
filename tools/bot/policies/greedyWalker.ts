/**
 * greedy-walker: take loot in reach; otherwise walk the shortest path toward the nearest loot
 * (or, once no loot is reachable, the nearest exit); otherwise end the turn. Never uses tools.
 */
import type { BotPolicy } from '../runner';
import { towardGoal } from './nav';

export const greedyWalker: BotPolicy = {
  name: 'greedy-walker',
  loadout: () => ['chickens'],
  choose(state, legal) {
    const endTurn = legal.find((a) => a.kind === 'endTurn')!;
    return legal.find((a) => a.kind === 'pickup') ?? towardGoal(state, legal) ?? endTurn;
  },
};
