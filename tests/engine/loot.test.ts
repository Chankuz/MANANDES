import { describe, expect, it } from 'vitest';
import { heistResult, legalActions, newHeist, step } from '../../src/core';
import { validateContentPack } from '../../src/content/schema';
import type { ContentPack, DistrictDef, GameState } from '../../src/core/types';
import { opts, packWithRooms, playerPos } from './helpers';

const loot = (s: GameState) => Object.values(s.entities).filter((e) => e.kind === 'loot');

function withBranch(pack: ContentPack, patch: Partial<DistrictDef>): ContentPack {
  return validateContentPack({ ...pack, districts: pack.districts.map((d) => (d.id === 'branch' ? { ...d, ...patch } : d)) });
}

// Player at (1,1); loot at (2,1), (3,1), (4,1); exit at (6,1). No enemies.
const ROW = ['########', '#P$$$.>#', '#......#', '########'];

describe('loot values', () => {
  it('each $ is rolled within the district lootValue range, deterministically per seed', () => {
    const pack = withBranch(packWithRooms(ROW), { lootValue: { min: 80, max: 150 } });
    const seen = new Set<number>();
    for (let seed = 0; seed < 40; seed++) {
      const s = newHeist(pack, opts(seed));
      expect(newHeist(pack, opts(seed))).toEqual(s);
      expect(loot(s)).toHaveLength(3);
      for (const l of loot(s)) {
        expect(Number.isInteger(l.value)).toBe(true);
        expect(l.value).toBeGreaterThanOrEqual(80);
        expect(l.value).toBeLessThanOrEqual(150);
        seen.add(l.value!);
      }
      expect(s.stats.lootAvailable).toBe(loot(s).reduce((sum, l) => sum + l.value!, 0));
    }
    expect(seen.size).toBeGreaterThan(10);
  });
});

describe('auto-pickup', () => {
  const pack = packWithRooms(ROW);

  it('walking onto $ picks it up without using the action', () => {
    const s0 = newHeist(pack, opts(1));
    const first = loot(s0).find((l) => l.pos.x === 2)!;
    const { state, events } = step(s0, { kind: 'move', path: [{ x: 2, y: 1 }] }, pack);
    expect(state.entities[first.id]).toBeUndefined();
    expect(state.player.carriedValue).toBe(first.value);
    expect(state.stats.lootTaken).toBe(first.value);
    expect(state.player.actionUsed).toBe(false);
    expect(events).toEqual([
      { kind: 'moved', entityId: 'player', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } },
      { kind: 'lootTaken', entityId: first.id, value: first.value },
      { kind: 'removed', entityId: first.id },
    ]);
  });

  it('a multi-step move collects every pile it crosses, in order', () => {
    const s0 = newHeist(pack, opts(2));
    const total = loot(s0).reduce((sum, l) => sum + l.value!, 0);
    const { state, events } = step(s0, { kind: 'move', path: [{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 }] }, pack);
    expect(loot(state)).toHaveLength(0);
    expect(state.player.carriedValue).toBe(total);
    expect(events.map((e) => e.kind)).toEqual(['moved', 'lootTaken', 'removed', 'moved', 'lootTaken', 'removed', 'moved', 'lootTaken', 'removed']);
  });

  it('the pickup action stays legal for adjacent loot', () => {
    const s0 = newHeist(pack, opts(1));
    const first = loot(s0).find((l) => l.pos.x === 2)!;
    expect(legalActions(s0, pack)).toContainEqual({ kind: 'pickup', targetId: first.id });
    const s1 = step(s0, { kind: 'pickup', targetId: first.id }, pack).state;
    expect(s1.player.actionUsed).toBe(true);
    expect(s1.player.carriedValue).toBe(first.value);
  });
});

describe('greed', () => {
  it('steps per turn are 3 / 2 / 1 at the thresholds, applied from the next turn', () => {
    // every pile is worth exactly 300 → thresholds 300 and 600 are reached after 1 and 2 piles
    const pack = withBranch(packWithRooms(ROW), { lootValue: { min: 300, max: 300 }, greedThresholds: [300, 600] });
    let s = newHeist(pack, opts(1));
    expect(s.player.movesLeft).toBe(3);

    s = step(s, { kind: 'move', path: [{ x: 2, y: 1 }] }, pack).state; // carried 300
    expect(s.player.movesLeft).toBe(2); // this turn is unchanged (3 - 1 step)
    s = step(s, { kind: 'endTurn' }, pack).state;
    expect(s.player.movesLeft).toBe(2);

    s = step(s, { kind: 'move', path: [{ x: 3, y: 1 }] }, pack).state; // carried 600
    s = step(s, { kind: 'endTurn' }, pack).state;
    expect(s.player.movesLeft).toBe(1);
    expect(() => step(s, { kind: 'move', path: [{ x: 4, y: 1 }, { x: 5, y: 1 }] }, pack)).toThrow(/1 steps are left/);
  });

  it('never drops below 1 step', () => {
    const pack = withBranch(packWithRooms(ROW), { lootValue: { min: 100, max: 100 }, greedThresholds: [100, 200, 300] });
    let s = newHeist(pack, opts(1));
    s = step(s, { kind: 'move', path: [{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 }] }, pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    expect(s.player.carriedValue).toBe(300);
    expect(s.player.movesLeft).toBe(1);
  });
});

describe('exit', () => {
  const pack = packWithRooms(ROW);

  it('standing on > ⇒ phase won, heistResult escaped with the carried loot', () => {
    let s = newHeist(pack, opts(3));
    s = step(s, { kind: 'move', path: [{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 }] }, pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    const carried = s.player.carriedValue;
    const { state, events } = step(s, { kind: 'move', path: [{ x: 5, y: 1 }, { x: 6, y: 1 }] }, pack);
    expect(playerPos(state)).toEqual({ x: 6, y: 1 });
    expect(state.phase).toBe('won');
    expect(events.at(-1)).toEqual({ kind: 'phaseChanged', from: 'player', to: 'won' });
    expect(heistResult(state)).toMatchObject({ outcome: 'escaped', lootValue: carried, seed: 3, districtId: 'branch' });
    expect(legalActions(state, pack)).toEqual([]);
    expect(() => step(state, { kind: 'endTurn' }, pack)).toThrow(/won/);
  });

  it('a path may not continue past the exit', () => {
    const p = packWithRooms(['#######', '#P.>..#', '#######']);
    const s = newHeist(p, opts(1));
    expect(() => step(s, { kind: 'move', path: [{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 }] }, p)).toThrow(/exit/);
  });
});

describe('[B-02] stats.turns counts the turns actually played', () => {
  const pack = packWithRooms(ROW);

  it('escaping mid-turn counts the escape turn (stats.turns === state.turn)', () => {
    let s = newHeist(pack, opts(7));
    s = step(s, { kind: 'move', path: [{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 }] }, pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    expect(s.turn).toBe(3);
    const won = step(s, { kind: 'move', path: [{ x: 5, y: 1 }, { x: 6, y: 1 }] }, pack).state;
    expect(won.phase).toBe('won');
    expect(won.stats.turns).toBe(3);
    expect(heistResult(won)!.stats.turns).toBe(3);
  });

  it('escaping on turn 1 counts 1 turn; while playing, stats.turns = completed turns', () => {
    const p = packWithRooms(['######', '#P.>.#', '######']);
    let s = newHeist(p, opts(1));
    expect(s.stats.turns).toBe(0);
    s = step(s, { kind: 'endTurn' }, p).state;
    expect(s.stats.turns).toBe(1);
    const won = step(s, { kind: 'move', path: [{ x: 2, y: 1 }, { x: 3, y: 1 }] }, p).state;
    expect(won.stats.turns).toBe(2);
  });

  it('being caught out of hearts in the enemy phase counts that turn too', () => {
    const pocket = packWithRooms(['####', '#g.#', '##P#', '####']);
    let s = step(newHeist(pocket, opts(1)), { kind: 'move', path: [{ x: 2, y: 1 }] }, pocket).state;
    for (let i = 0; i < 5; i++) s = step(s, { kind: 'endTurn' }, pocket).state; // catch/rest ×2, catch (E-12)
    expect(s.phase).toBe('lost');
    expect(s.stats.turns).toBe(s.turn);
    expect(s.stats.turns).toBe(5);
  });
});
