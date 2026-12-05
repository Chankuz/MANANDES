import { describe, expect, it } from 'vitest';
import { checkAction, newHeist, step } from '../../../src/core';
import { manhattan } from '../../../src/core/grid';
import type { Action, Entity, GameEvent, GameState, Intent } from '../../../src/core/types';
import { opts } from '../helpers';
import { buildPack, enemyDef } from './fixtures';

const chickens = (s: GameState): Entity[] => Object.values(s.entities).filter((e) => e.kind === 'animal');
const scarecrow = (s: GameState): Entity | undefined => Object.values(s.entities).find((e) => e.defId === 'scarecrow');
const guard = (s: GameState): Entity => Object.values(s.entities).find((e) => e.kind === 'enemy')!;
const fired = (events: GameEvent[], ruleId: string) => events.filter((e) => e.kind === 'ruleFired' && e.ruleId === ruleId);
const lure = (e: Entity) => e.statuses.find((st) => st.kind === 'lured');

const loadout = { loadout: ['scarecrow', 'chickens'] };
const plant = (x: number, y: number): Action => ({ kind: 'useTool', slot: 0, target: { x, y } });
const release = (x: number, y: number): Action => ({ kind: 'useTool', slot: 1, target: { x, y } });

// Player (1,1). Scarecrow at (3,1); chickens released at (3,2) land on (3,2), (4,2), (3,3).
const OPEN = ['#########', '#P......#', '#.......#', '#.......#', '#########'];
// Same, plus a guard patrolling the column x=6 (y=1..3): every chicken is within its hearing range.
const GUARDED = ['#########', '#P......#', '#.......#', '#....#g##', '#########'];

describe('scarecrow (spawnDecoy)', () => {
  it('places a blocking decoy object with a lifetime', () => {
    const pack = buildPack({ rows: OPEN });
    const { state, events } = step(newHeist(pack, opts(1, loadout)), plant(3, 1), pack);
    const sc = scarecrow(state)!;
    expect(sc).toMatchObject({ kind: 'object', pos: { x: 3, y: 1 }, tags: ['decoy', 'scarecrow'], lifetime: 3 });
    expect(events).toContainEqual({ kind: 'spawned', entity: sc });
    expect(checkAction(state, { kind: 'move', path: [{ x: 2, y: 1 }, { x: 3, y: 1 }] }, pack)).toMatch(/occupied/);
  });

  it('is removed after 3 enemy phases', () => {
    const pack = buildPack({ rows: OPEN });
    let s = step(newHeist(pack, opts(1, loadout)), plant(3, 1), pack).state;
    for (let i = 0; i < 2; i++) s = step(s, { kind: 'endTurn' }, pack).state;
    expect(scarecrow(s)?.lifetime).toBe(1);
    const { state, events } = step(s, { kind: 'endTurn' }, pack);
    expect(scarecrow(state)).toBeUndefined();
    expect(events.some((e) => e.kind === 'removed')).toBe(true);
  });

  it('cannot be planted on an occupied tile (loot, animals)', () => {
    const pack = buildPack({ rows: ['#########', '#P.$....#', '#.......#', '#########'] });
    const s = newHeist(pack, opts(1, loadout));
    expect(checkAction(s, plant(3, 1), pack)).toMatch(/occupied/);
    // chickens released at (2,2) occupy (2,2); next turn that tile is refused for the scarecrow if a chicken is still there
    const s1 = step(s, release(2, 2), pack).state;
    const s2 = step(s1, { kind: 'endTurn' }, pack).state;
    for (const c of chickens(s2)) {
      if (manhattan(c.pos, { x: 1, y: 1 }) <= 2) expect(checkAction(s2, plant(c.pos.x, c.pos.y), pack)).toMatch(/occupied/);
    }
  });

  it('planted on an enemy\'s announced path cuts that path short and re-announces it', () => {
    // a sightless, non-guard walker at (3,2) patrols row 2 (x=1..5): no stare, no spotting —
    // only the path cut is under test. Its first move passes (2,2) or (4,2).
    const walker = enemyDef('testWalker', { tags: ['staff'], sightRange: 0 });
    const pack = buildPack({ rows: ['#######', '#P....#', '#..w..#', '#######'], legend: { w: { tile: 'floor', spawn: 'testWalker' } }, enemies: [walker] });
    // pick the first seed whose guard walks west, so its first step (2,2) is within scarecrow range
    const seed = Array.from({ length: 50 }, (_, i) => i).find((i) => {
      const g = guard(newHeist(pack, opts(i, loadout)));
      return (g.intent as Extract<Intent, { kind: 'move' }>).path[0]!.x === 2;
    })!;
    expect(seed).toBeDefined();
    const s0 = newHeist(pack, opts(seed, loadout));
    const g0 = guard(s0);
    const { state, events } = step(s0, plant(2, 2), pack);
    expect(guard(state).intent).toEqual({ kind: 'move', path: [] });
    expect(events).toContainEqual({ kind: 'intentChanged', entityId: g0.id, intent: { kind: 'move', path: [] } });
    const after = step(state, { kind: 'endTurn' }, pack).state;
    expect(guard(after).pos).toEqual(g0.pos);
  });
});

describe('rule #1: animals + decoy (both orders)', () => {
  it('decoy first, then chickens → animalsFindDecoy lures every chicken', () => {
    const pack = buildPack({ rows: OPEN });
    let s = step(newHeist(pack, opts(1, loadout)), plant(3, 1), pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    const { state, events } = step(s, release(3, 2), pack);
    const sc = scarecrow(state)!;
    expect(fired(events, 'animalsFindDecoy')).toHaveLength(3);
    expect(fired(events, 'decoyDrawsAnimals')).toEqual([]);
    for (const c of chickens(state)) expect(lure(c)).toEqual({ kind: 'lured', turnsLeft: 3, targetId: sc.id });
    expect(events.filter((e) => e.kind === 'statusAdded')).toHaveLength(3);
  });

  it('chickens first, then decoy → decoyDrawsAnimals lures every chicken', () => {
    const pack = buildPack({ rows: OPEN });
    let s = step(newHeist(pack, opts(1, loadout)), release(1, 3), pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    const { state, events } = step(s, plant(3, 1), pack);
    const sc = scarecrow(state)!;
    expect(fired(events, 'decoyDrawsAnimals')).toHaveLength(chickens(state).length);
    expect(fired(events, 'animalsFindDecoy')).toEqual([]);
    for (const c of chickens(state)) expect(lure(c)?.targetId).toBe(sc.id);
  });

  it('lured chickens walk to the decoy instead of wandering, and stop next to it', () => {
    const pack = buildPack({ rows: OPEN });
    let s = step(newHeist(pack, opts(1, loadout)), release(1, 3), pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    s = step(s, plant(3, 1), pack).state;
    const sc = scarecrow(s)!;
    const before = new Map(chickens(s).map((c) => [c.id, manhattan(c.pos, sc.pos)]));
    for (let i = 0; i < 2; i++) s = step(s, { kind: 'endTurn' }, pack).state;
    for (const c of chickens(s)) {
      const d = manhattan(c.pos, sc.pos);
      expect(d === 1 || d < before.get(c.id)!, `${c.id} at distance ${d}`).toBe(true);
    }
  });

  it('does not fire on non-animals: a guard next to a planted scarecrow is not lured by rule #1', () => {
    // sightless guard: the scarecrow's own sight effect (stare, E-09) plays no part here
    const ear = enemyDef('testEar', { sightRange: 0 });
    const pack = buildPack({ rows: ['#######', '#P....#', '#..e..#', '#######'], legend: { e: { tile: 'floor', spawn: 'testEar' } }, enemies: [ear] });
    const { state, events } = step(newHeist(pack, opts(3, loadout)), plant(2, 1), pack);
    expect(fired(events, 'decoyDrawsAnimals')).toEqual([]);
    expect(lure(guard(state))).toBeUndefined();
  });

  it('interaction with rule #2: lured chickens still cluck and draw the guard', () => {
    // a sightless guard, so only rules #1 and #2 act (no scarecrow stare, no spotting)
    const ear = enemyDef('testEar', { sightRange: 0 });
    const pack = buildPack({ rows: GUARDED.map((r) => r.replace('g', 'e')), legend: { e: { tile: 'floor', spawn: 'testEar' } }, enemies: [ear] });
    let s = step(newHeist(pack, opts(1, loadout)), plant(3, 1), pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    const r = step(s, release(3, 2), pack);
    // on release: lured (rule #1) and heard (rule #2) in the same step
    expect(fired(r.events, 'animalsFindDecoy')).toHaveLength(3);
    expect(fired(r.events, 'noiseDrawsGuards')).toHaveLength(1);
    expect(guard(r.state).intent?.kind).toBe('investigate');
    // next enemy phase: the lured flock clucks by the scarecrow and the guard heads there
    const { state, events } = step(r.state, { kind: 'endTurn' }, pack);
    const target = (guard(state).intent as Extract<Intent, { kind: 'investigate' }>).target;
    expect(guard(state).intent?.kind).toBe('investigate');
    const noises = events.filter((e) => e.kind === 'noise').map((e) => (e.kind === 'noise' ? e.at : null));
    expect(noises).toContainEqual(target);
    expect(manhattan(target, scarecrow(state)!.pos)).toBeLessThanOrEqual(2);
  });
});
