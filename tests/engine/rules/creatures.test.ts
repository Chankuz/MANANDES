import { describe, expect, it } from 'vitest';
import { newHeist, step } from '../../../src/core';
import { manhattan } from '../../../src/core/grid';
import type { Action, Entity, GameEvent, GameState } from '../../../src/core/types';
import { opts } from '../helpers';
import { buildPack, enemyDef } from './fixtures';

const fired = (events: GameEvent[], ruleId: string) => events.filter((e) => e.kind === 'ruleFired' && e.ruleId === ruleId);
const byDef = (s: GameState, defId: string): Entity | undefined => Object.values(s.entities).find((e) => e.defId === defId);
const tool = (slot: number, x: number, y: number): Action => ({ kind: 'useTool', slot, target: { x, y } });
const lureOf = (e: Entity) => e.statuses.find((st) => st.kind === 'lured');
const stunnedIn = (events: GameEvent[], id: string) => events.some((e) => e.kind === 'statusAdded' && e.entityId === id && e.status.kind === 'stunned');

// ─── #5 dogsChaseChickens (everyTurn) ───────────────────────────────────────

// Dog at (7,3) (policeDog: no behaviour yet → waits). Chickens released at (3,2).
const KENNEL = ['##########', '#P.......#', '#........#', '#......d.#', '##########'];
const kennel = () => buildPack({ rows: KENNEL, legend: { d: { tile: 'floor', spawn: 'policeDog' } } });

describe('rule #5 dogsChaseChickens (everyTurn)', () => {
  it('fires at the start of the enemy phase: the dog re-announces a chase and runs at a chicken', () => {
    const pack = kennel();
    const s1 = step(newHeist(pack, opts(1)), tool(0, 3, 2), pack).state;
    const dog = byDef(s1, 'policeDog')!;
    expect(dog.intent).toEqual({ kind: 'wait' });
    const { state, events } = step(s1, { kind: 'endTurn' }, pack);
    expect(fired(events, 'dogsChaseChickens')).toHaveLength(1); // three chickens, one dog: deduped
    const announce = events.findIndex((e) => e.kind === 'intentChanged' && e.entityId === dog.id);
    const firstMove = events.findIndex((e) => e.kind === 'moved' && e.entityId === dog.id);
    expect(announce).toBeGreaterThan(-1);
    expect(announce).toBeLessThan(firstMove); // intent re-announced BEFORE it acts
    const chase = events[announce];
    expect(chase?.kind === 'intentChanged' && chase.intent.kind).toBe('chase');
    expect(manhattan(state.entities[dog.id]!.pos, dog.pos)).toBe(2);
  });

  it('does not fire without chickens, nor on non-canines', () => {
    const pack = kennel();
    const { events } = step(newHeist(pack, opts(1)), { kind: 'endTurn' }, pack);
    expect(fired(events, 'dogsChaseChickens')).toEqual([]);
    // a guard next to chickens is not lured by this rule (only canines)
    const guardPack = buildPack({ rows: KENNEL.map((r) => r.replace('d', 'g')) });
    const s1 = step(newHeist(guardPack, opts(1)), tool(0, 3, 2), guardPack).state;
    const r = step(s1, { kind: 'endTurn' }, guardPack);
    expect(fired(r.events, 'dogsChaseChickens')).toEqual([]);
    expect(lureOf(byDef(r.state, 'mallGuard')!)).toBeUndefined();
  });

  it('interaction with #2: the chickens draw the guard while the dog chases them', () => {
    const rows = ['##########', '#P.......#', '#........#', '#...g..d.#', '##########'];
    const pack = buildPack({ rows, legend: { d: { tile: 'floor', spawn: 'policeDog' } } });
    const r1 = step(newHeist(pack, opts(1)), tool(0, 3, 2), pack);
    expect(fired(r1.events, 'noiseDrawsGuards')).toHaveLength(1);
    const { state, events } = step(r1.state, { kind: 'endTurn' }, pack);
    expect(fired(events, 'dogsChaseChickens')).toHaveLength(1);
    expect(['suspicious', 'alert']).toContain(byDef(state, 'mallGuard')!.awareness); // alert if it also spotted the player
    expect(lureOf(byDef(state, 'policeDog')!)).toBeDefined();
  });
});

// ─── #6 beesBounceOffShields (onPlace, nullify) + the hive itself ───────────

// A static target 3 tiles from where the hive lands: (3,2) → (5,3).
const HIVE = ['#########', '#P......#', '#.......#', '#....x..#', '#########'];
const staticEnemy = (id: string, tags: Entity['tags']) => enemyDef(id, { tags, behaviour: 'rotate', speed: 0 });
const hivePack = (tags: Entity['tags']) =>
  buildPack({ rows: HIVE, legend: { x: { tile: 'floor', spawn: 'testTarget' } }, enemies: [staticEnemy('testTarget', tags)] });

describe('beehive + rule #6 beesBounceOffShields', () => {
  it('bees chase the nearest enemy and sting it (stunned → it waits next turn)', () => {
    const pack = hivePack(['guard']);
    const r1 = step(newHeist(pack, opts(1, { loadout: ['beehive'] })), tool(0, 3, 2), pack);
    const bees = byDef(r1.state, 'beehive')!;
    const target = byDef(r1.state, 'testTarget')!;
    expect(bees).toMatchObject({ kind: 'animal', tags: ['bee', 'animal'], lifetime: 3 });
    expect(lureOf(bees)?.targetId).toBe(target.id);
    expect(fired(r1.events, 'beesBounceOffShields')).toEqual([]); // does not fire on a plain guard
    const { state, events } = step(r1.state, { kind: 'endTurn' }, pack);
    expect(stunnedIn(events, target.id)).toBe(true);
    expect(state.entities[target.id]!.intent).toEqual({ kind: 'wait' });
  });

  it('fires: shielded enemies are ignored by the bees (no chase, never stunned)', () => {
    const pack = hivePack(['guard', 'shield']);
    const r1 = step(newHeist(pack, opts(1, { loadout: ['beehive'] })), tool(0, 3, 2), pack);
    expect(fired(r1.events, 'beesBounceOffShields')).toHaveLength(1);
    expect(lureOf(byDef(r1.state, 'beehive')!)).toBeUndefined();
    let s = r1.state;
    for (let i = 0; i < 3; i++) {
      const r = step(s, { kind: 'endTurn' }, pack);
      expect(stunnedIn(r.events, byDef(s, 'testTarget')!.id)).toBe(false);
      s = r.state;
    }
    expect(byDef(s, 'beehive')).toBeUndefined(); // swarm gone after its lifetime
  });

  it('interaction with #1: bees still swarm a scarecrow even with a riot cop near', () => {
    const rows = ['#########', '#P......#', '#.......#', '#....r..#', '#########'];
    const pack = buildPack({ rows, legend: { r: { tile: 'floor', spawn: 'riotCop' } } });
    let s = step(newHeist(pack, opts(1, { loadout: ['scarecrow', 'beehive'] })), tool(0, 2, 2), pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    const { state, events } = step(s, tool(1, 4, 1), pack);
    const scarecrow = byDef(state, 'scarecrow')!;
    expect(fired(events, 'beesBounceOffShields')).toHaveLength(1);
    expect(fired(events, 'animalsFindDecoy')).toHaveLength(1);
    expect(lureOf(byDef(state, 'beehive')!)?.targetId).toBe(scarecrow.id);
  });
});

// ─── #8 rake (onAttack): three non-overlapping rules ────────────────────────

// A static guard facing S. 'P' above it = behind; below it = in front.
const post = staticEnemy('testPost', ['guard']);
const rakePack = (rows: string[]) => buildPack({ rows, legend: { t: { tile: 'floor', spawn: 'testPost' } }, enemies: [post] });
const BEHIND = ['#######', '#..P..#', '#..t..#', '#.....#', '#######'];
const FACING = ['#######', '#.....#', '#..t..#', '#..P..#', '#######'];
const rake = { loadout: ['rake', 'cowBell'] };

describe('rule #8 rake', () => {
  it('rakeFromBehind: an unaware guard hit from behind is knocked out (and stops blocking)', () => {
    const pack = rakePack(BEHIND);
    const s0 = newHeist(pack, opts(1, rake));
    const g = byDef(s0, 'testPost')!;
    expect(g.facing).toBe('S');
    const { state, events } = step(s0, tool(0, 3, 2), pack);
    expect(fired(events, 'rakeFromBehind')).toHaveLength(1);
    expect(state.entities[g.id]!.statuses.some((st) => st.kind === 'knockedOut')).toBe(true);
    expect(state.stats.takedowns).toBe(1);
    expect(state.player.hearts).toBe(3);
    expect(state.entities[g.id]!.intent).toEqual({ kind: 'wait' });
    expect(step(state, { kind: 'move', path: [{ x: 3, y: 2 }] }, pack).state.entities.player!.pos).toEqual({ x: 3, y: 2 });
  });

  it('rakeFacing: hitting a guard from the front costs a heart and a bark', () => {
    const pack = rakePack(FACING);
    const { state, events } = step(newHeist(pack, opts(1, rake)), tool(0, 3, 2), pack);
    expect(fired(events, 'rakeFacing')).toHaveLength(1);
    expect(fired(events, 'rakeFromBehind')).toEqual([]);
    expect(state.player.hearts).toBe(2);
    expect(events).toContainEqual({ kind: 'bark', lineKey: 'barks.rakeFail' });
    expect(byDef(state, 'testPost')!.statuses).toEqual([]);
  });

  it('rakeAwareGuard: from behind but the guard is suspicious → fail', () => {
    const pack = rakePack(BEHIND);
    const s0 = newHeist(pack, opts(1, rake));
    const g = byDef(s0, 'testPost')!;
    s0.entities[g.id]!.awareness = 'suspicious'; // test setup
    const { state, events } = step(s0, tool(0, 3, 2), pack);
    expect(fired(events, 'rakeAwareGuard')).toHaveLength(1);
    expect(fired(events, 'rakeFromBehind')).toEqual([]);
    expect(state.player.hearts).toBe(2);
  });

  it('does not fire on non-guards (uses are still spent)', () => {
    const pack = buildPack({ rows: BEHIND, legend: { t: { tile: 'floor', spawn: 'policeDog' } } });
    const { state, events } = step(newHeist(pack, opts(1, rake)), tool(0, 3, 2), pack);
    expect(events.filter((e) => e.kind === 'ruleFired')).toEqual([]);
    expect(state.player.loadout[0]!.usesLeft).toBe(1);
  });

  it('interaction with #2: a knocked-out guard no longer reacts to noise (cow bell)', () => {
    const pack = rakePack(BEHIND);
    let s = step(newHeist(pack, opts(1, rake)), tool(0, 3, 2), pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    const { state, events } = step(s, tool(1, 1, 3), pack); // ring the bell 2 tiles from the guard
    expect(events.some((e) => e.kind === 'noise')).toBe(true);
    expect(fired(events, 'noiseDrawsGuards')).toEqual([]);
    expect(byDef(state, 'testPost')!.awareness).toBe('unaware');
  });
});

describe('cow bell (noiseLure)', () => {
  it('rings at the target: a noise there that draws guards in range; 5 uses', () => {
    const pack = buildPack({ rows: ['##########', '#P.......#', '#........#', '#.....g..#', '##########'] });
    const s0 = newHeist(pack, opts(1, { loadout: ['cowBell'] }));
    expect(s0.player.loadout[0]!.usesLeft).toBe(5);
    const { state, events } = step(s0, tool(0, 5, 2), pack);
    expect(events).toContainEqual(expect.objectContaining({ kind: 'noise', at: { x: 5, y: 2 }, radius: 3 }));
    expect(fired(events, 'noiseDrawsGuards')).toHaveLength(1);
    expect(byDef(state, 'mallGuard')!.intent).toMatchObject({ kind: 'investigate', target: { x: 5, y: 2 } });
    expect(Object.keys(state.entities)).toEqual(Object.keys(s0.entities)); // nothing is placed
  });
});
