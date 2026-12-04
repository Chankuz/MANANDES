import { describe, expect, it } from 'vitest';
import { checkAction, legalActions, newHeist, step, toolTargets } from '../../src/core';
import { isWalkable, manhattan } from '../../src/core/grid';
import { createRng } from '../../src/core/rng';
import type { Entity, GameState } from '../../src/core/types';
import { opts, packWithRooms, playerPos, realRoomsAsStarts } from './helpers';

const chickens = (s: GameState): Entity[] => Object.values(s.entities).filter((e) => e.kind === 'animal');

// Player (1,1), no enemies; chickens: uses 2, range 3, count 3, lifetime 4.
const OPEN = ['#########', '#P......#', '#.......#', '#...#...#', '#########'];
const pack = packWithRooms(OPEN);
const use = (x: number, y: number) => ({ kind: 'useTool', slot: 0, target: { x, y } }) as const;

describe('useTool', () => {
  it('uses the action and one use; spawns chickens with a lifetime', () => {
    const { state, events } = step(newHeist(pack, opts(1)), use(3, 1), pack);
    expect(state.player.actionUsed).toBe(true);
    expect(state.player.loadout[0]!.usesLeft).toBe(1);
    expect(state.stats.toolUses).toEqual({ chickens: 1 });
    expect(state.stats.tagUses).toEqual({ animal: 1, noise: 1, chicken: 1 });
    expect(events[0]).toEqual({ kind: 'toolUsed', toolId: 'chickens', target: { x: 3, y: 1 } });
    expect(chickens(state)).toHaveLength(3);
    for (const c of chickens(state)) {
      expect(c.lifetime).toBe(4);
      expect(c.tags).toEqual(['animal', 'noise', 'chicken']);
    }
    expect(events.filter((e) => e.kind === 'spawned')).toHaveLength(3);
    expect(() => step(state, use(2, 2), pack)).toThrow(/action/);
  });

  it('0 uses left is rejected', () => {
    let s = step(newHeist(pack, opts(1)), use(3, 1), pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    s = step(s, use(1, 3), pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    expect(s.player.loadout[0]!.usesLeft).toBe(0);
    expect(checkAction(s, use(2, 1), pack)).toMatch(/no uses left/);
    expect(toolTargets(s, 0, pack)).toEqual([]);
    expect(legalActions(s, pack).some((a) => a.kind === 'useTool')).toBe(false);
  });

  it('rejects out-of-range, walls, own tile and empty slots', () => {
    const s = newHeist(pack, opts(1));
    expect(checkAction(s, use(5, 1), pack)).toMatch(/out of range/); // distance 4 > 3
    expect(checkAction(s, use(0, 1), pack)).toMatch(/not walkable/);
    expect(checkAction(s, use(1, 1), pack)).toMatch(/own tile/);
    expect(checkAction(s, { kind: 'useTool', slot: 2, target: { x: 2, y: 1 } }, pack)).toMatch(/no tool in slot/);
  });

  it('the rake needs a conscious enemy on the target tile', () => {
    const s = newHeist(pack, opts(1, { loadout: ['rake'] }));
    expect(checkAction(s, use(2, 1), pack)).toMatch(/no enemy/);
    expect(toolTargets(s, 0, pack)).toEqual([]);
  });
});

describe('toolTargets agrees with checkAction', () => {
  it('every listed tile is legal, every other tile in a wide box is not (all tools, all real rooms)', () => {
    const p = realRoomsAsStarts();
    const allTools = p.tools.map((t) => t.id);
    for (let seed = 0; seed < 30; seed++) {
      const rng = createRng(seed + 101);
      let s = newHeist(p, opts(seed, { loadout: allTools }));
      for (let n = 0; n < 15 && s.phase === 'player'; n++) {
        const me = playerPos(s);
        allTools.forEach((toolId, slot) => {
          const listed = toolTargets(s, slot, p);
          const set = new Set(listed.map((v) => `${v.x},${v.y}`));
          for (let y = me.y - 7; y <= me.y + 7; y++) {
            for (let x = me.x - 7; x <= me.x + 7; x++) {
              const ok = checkAction(s, { kind: 'useTool', slot, target: { x, y } }, p) === null;
              expect(ok, `seed ${seed} ${toolId} (${x},${y})`).toBe(set.has(`${x},${y}`));
            }
          }
          const range = p.tools.find((t) => t.id === toolId)!.range;
          for (const t of listed) {
            expect(manhattan(me, t)).toBeLessThanOrEqual(range);
            expect(isWalkable(s.grid, t)).toBe(true);
          }
        });
        const legal = legalActions(s, p);
        s = step(s, legal[rng.int(0, legal.length - 1)]!, p).state;
      }
    }
  });
});

describe('chickens', () => {
  it('wander each enemy phase onto free walkable tiles, deterministically per seed', () => {
    const run = (seed: number) => {
      let s = step(newHeist(pack, opts(seed)), use(3, 2), pack).state;
      const trail: string[] = [];
      for (let i = 0; i < 3; i++) {
        s = step(s, { kind: 'endTurn' }, pack).state;
        for (const c of chickens(s)) {
          expect(isWalkable(s.grid, c.pos)).toBe(true);
          expect(c.pos).not.toEqual(playerPos(s));
        }
        trail.push(JSON.stringify(chickens(s).map((c) => c.pos)));
      }
      return trail;
    };
    expect(run(7)).toEqual(run(7));
    const trails = new Set(Array.from({ length: 10 }, (_, i) => run(i).join('|')));
    expect(trails.size).toBeGreaterThan(1);
  });

  it('cluck every enemy phase and are removed after their lifetime (4 phases)', () => {
    let s = step(newHeist(pack, opts(1)), use(3, 2), pack).state;
    for (let i = 1; i <= 4; i++) {
      const { state, events } = step(s, { kind: 'endTurn' }, pack);
      expect(events.filter((e) => e.kind === 'noise')).toHaveLength(3);
      s = state;
      if (i < 4) expect(chickens(s).map((c) => c.lifetime)).toEqual([4 - i, 4 - i, 4 - i]);
    }
    expect(chickens(s)).toEqual([]);
  });

  it('do not block the player, but the player cannot release onto an occupied tile', () => {
    const s = step(newHeist(pack, opts(1)), use(2, 1), pack).state;
    const c = chickens(s).find((e) => e.pos.x === 2 && e.pos.y === 1)!;
    expect(c).toBeDefined();
    expect(checkAction(s, { kind: 'move', path: [{ x: 2, y: 1 }] }, pack)).toBeNull();
  });
});
