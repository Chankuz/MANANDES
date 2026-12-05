/**
 * greedy-walker: take loot in reach; otherwise walk the shortest path toward the nearest loot,
 * then the vault (always opened), then the exit; otherwise end the turn. Never uses tools.
 */
import type { BotPolicy } from '../runner';
import { openVault, towardGoal } from './nav';

export const greedyWalker: BotPolicy = {
  name: 'greedy-walker',
  loadout: () => ['chickens'],
  choose(state, legal) {
    const endTurn = legal.find((a) => a.kind === 'endTurn')!;
    return legal.find((a) => a.kind === 'pickup') ?? openVault(legal) ?? towardGoal(state, legal, { vault: true }) ?? endTurn;
  },
};
