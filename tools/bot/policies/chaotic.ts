/**
 * chaotic: uses a tool every turn it can (chickens, bees, cow bell, mud), then runs for loot and
 * the exit without caring who sees it. Loadout is 3 of those 4 (contract: 3 slots), chosen per
 * seed with the bot RNG so every tool gets coverage across a batch.
 *
 * Targeting: mud on an announced enemy path, bees next to the nearest enemy, chickens and the
 * cow bell anywhere legal. Whether it goes for the vault is a coin flip per run (bot RNG).
 */
import type { Action, GameState } from '../../../src/core/types';
import { DIRS } from '../../../src/core/types';
import type { BotContext, BotPolicy } from '../runner';
import { consciousEnemies, intentTiles, key, manhattan, openVault, pickOne, shuffled, toolActions, towardGoal, type UseToolAction } from './nav';

interface ChaoticMemory {
  wantsVault?: boolean;
}

export const CHAOS_TOOLS = ['chickens', 'beehive', 'cowBell', 'mudBucket'];

function chooseTarget(state: GameState, toolId: string, options: UseToolAction[], ctx: BotContext): UseToolAction | undefined {
  if (toolId === 'mudBucket') {
    const paths = intentTiles(state);
    const onPath = options.filter((a) => paths.has(key(a.target)));
    if (onPath.length) return pickOne(ctx.rng, onPath);
  }
  if (toolId === 'beehive') {
    const enemies = consciousEnemies(state);
    if (enemies.length) {
      const dist = (a: UseToolAction) => Math.min(...enemies.map((e) => manhattan(e.pos, a.target)));
      const best = Math.min(...options.map(dist));
      return pickOne(ctx.rng, options.filter((a) => dist(a) === best));
    }
  }
  return pickOne(ctx.rng, options);
}

function useSomeTool(state: GameState, legal: Action[], ctx: BotContext): UseToolAction | undefined {
  const usable = state.player.loadout
    .map((s, slot) => ({ toolId: s.toolId, options: toolActions(legal, slot) }))
    .filter((s) => CHAOS_TOOLS.includes(s.toolId) && s.options.length > 0);
  const pick = pickOne(ctx.rng, usable);
  return pick && chooseTarget(state, pick.toolId, pick.options, ctx);
}

export const chaotic: BotPolicy = {
  name: 'chaotic',
  loadout: (rng) => shuffled(rng, CHAOS_TOOLS).slice(0, 3),
  choose(state, legal, ctx) {
    const mem = ctx.memory as ChaoticMemory;
    mem.wantsVault ??= ctx.rng.next() < 0.5;
    const endTurn = legal.find((a) => a.kind === 'endTurn')!;
    if (mem.wantsVault && openVault(legal)) return openVault(legal)!;
    if (!state.player.actionUsed) {
      const tool = useSomeTool(state, legal, ctx);
      if (tool) return tool;
    }
    return (
      towardGoal(state, legal, { order: shuffled(ctx.rng, DIRS), vault: mem.wantsVault }) ??
      legal.find((a) => a.kind === 'pickup') ??
      endTurn
    );
  },
};
