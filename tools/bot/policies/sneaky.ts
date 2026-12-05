/**
 * sneaky: never steps onto a tile in an enemy's announced path or sight cone; rakes unaware guards
 * from behind; drops a hay bale (or a scarecrow) when a path or cone reaches it. Seeded tie-breaks.
 *
 * If no safe route exists for 2 turns in a row it relaxes to avoiding only announced paths, so it
 * doesn't stand still forever. Clearing a room counts as progress. Never opens the vault.
 */
import { DIR_VEC } from '../../../src/core';
import { DIRS, type Action, type Entity, type GameState, type Vec2 } from '../../../src/core/types';
import type { BotContext, BotPolicy } from '../runner';
import { playerPos } from '../runner';
import {
  add,
  consciousEnemies,
  exitTiles,
  firstStep,
  intentTiles,
  key,
  lootTiles,
  pickOne,
  roomKey,
  samePos,
  shuffled,
  sightSet,
  slotOf,
  toolActions,
  towardGoal,
  type UseToolAction,
} from './nav';

interface SneakyMemory {
  waited?: number;
  room?: string;
}

/** Same test as the rules' isBehind: strictly on the side opposite the target's facing. */
function behind(me: Vec2, target: Entity): boolean {
  const f = DIR_VEC[target.facing];
  return (me.x - target.pos.x) * f.x + (me.y - target.pos.y) * f.y < 0;
}

function rakeFromBehind(state: GameState, legal: Action[]): UseToolAction | undefined {
  const slot = slotOf(state, 'rake');
  if (slot < 0) return undefined;
  const me = playerPos(state);
  return toolActions(legal, slot).find((a) =>
    consciousEnemies(state).some(
      (e) => samePos(e.pos, a.target) && e.tags.includes('guard') && e.awareness === 'unaware' && behind(me, e),
    ),
  );
}

/** A blocker on a path tile first (it cuts the path), then on a sight tile; null if nothing is close. */
function placeBlocker(state: GameState, legal: Action[], ctx: BotContext, paths: Set<string>, sight: Set<string>) {
  for (const toolId of ['hayBale', 'scarecrow']) {
    const slot = slotOf(state, toolId);
    if (slot < 0) continue;
    // never wall yourself in: the player must still reach some loot or exit around the blocker
    const goals = [...lootTiles(state), ...exitTiles(state)];
    const options = toolActions(legal, slot).filter((a) => firstStep(state, goals, { avoid: new Set([key(a.target)]) }) !== null);
    const onPath = options.filter((a) => paths.has(key(a.target)));
    const inSight = options.filter((a) => sight.has(key(a.target)));
    const choice = pickOne(ctx.rng, onPath.length ? onPath : inSight);
    if (choice) return choice;
  }
  return undefined;
}

export const sneaky: BotPolicy = {
  name: 'sneaky',
  loadout: () => ['rake', 'hayBale', 'scarecrow'],
  choose(state, legal, ctx) {
    const mem = ctx.memory as SneakyMemory;
    if (mem.room !== roomKey(state)) {
      mem.room = roomKey(state);
      mem.waited = 0;
    }
    const endTurn = legal.find((a) => a.kind === 'endTurn')!;
    const me = playerPos(state);
    const paths = intentTiles(state);
    const sight = sightSet(state, ctx.pack);
    const danger = new Set([...paths, ...sight]);
    const threatened = danger.has(key(me)) || DIRS.some((d) => danger.has(key(add(me, d))));

    if (!state.player.actionUsed) {
      const rake = rakeFromBehind(state, legal);
      if (rake) return rake;
      if (threatened) {
        const block = placeBlocker(state, legal, ctx, paths, sight);
        if (block) return block;
      }
    }

    const order = shuffled(ctx.rng, DIRS);
    const safe = towardGoal(state, legal, { avoid: danger, order });
    if (safe) {
      mem.waited = 0;
      return safe;
    }
    // Only a fully safe step counts as progress; relaxed and escape steps keep the counter, so
    // the bot can't oscillate between "escape" and "wait" forever.
    const relaxed = (mem.waited ?? 0) >= 2 ? towardGoal(state, legal, { avoid: paths, order }) : undefined;
    if (relaxed) return relaxed;
    if (danger.has(key(me))) {
      // standing in danger with nowhere to go: any legal step out of it
      const out = pickOne(ctx.rng, legal.filter((a) => a.kind === 'move' && !danger.has(key(a.path[0]!))));
      if (out) return out;
    }
    const pickup = legal.find((a) => a.kind === 'pickup');
    if (pickup) return pickup;
    mem.waited = (mem.waited ?? 0) + 1;
    return endTurn;
  },
};
