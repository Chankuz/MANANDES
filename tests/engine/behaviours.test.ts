import { describe, expect, it } from 'vitest';
import { checkAction, newHeist, step } from '../../src/core';
import { samePos } from '../../src/core/grid';
import type { Action, Entity, GameEvent, GameState, Intent } from '../../src/core/types';
import { opts } from './helpers';
import { buildPack } from './rules/fixtures';

const byDef = (s: GameState, defId: string): Entity => Object.values(s.entities).find((e) => e.defId === defId)!;
const move = (...path: [number, number][]): Action => ({ kind: 'move', path: path.map(([x, y]) => ({ x, y })) });
const end: Action = { kind: 'endTurn' };
const scent = (s: GameState) => s.tileEffects.filter((t) => t.sourceId === 'scent');
const pathOf = (i: Intent | undefined) => (i && 'path' in i ? i.path : []);
const fired = (events: GameEvent[], ruleId: string) => events.filter((e) => e.kind === 'ruleFired' && e.ruleId === ruleId);

// ─── dog: scent ─────────────────────────────────────────────────────────────

// Dog at (7,3), smell range 3 (its hearingRange). Player starts at (1,1).
const KENNEL = ['##########', '#P.......#', '#........#', '#......d.#', '##########'];
const kennel = () => buildPack({ rows: KENNEL, legend: { d: { tile: 'floor', spawn: 'policeDog' } } });

describe('policeDog (scent)', () => {
  it('the player leaves a trail of their last 4 tiles (only when a scent enemy is around)', () => {
    const pack = kennel();
    let s = step(newHeist(pack, opts(1)), move([2, 1], [3, 1], [4, 1]), pack).state;
    expect(scent(s).map((t) => t.pos)).toEqual([{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }]);
    s = step(step(s, end, pack).state, move([5, 1], [6, 1]), pack).state;
    expect(scent(s).map((t) => t.pos)).toEqual([{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 }, { x: 5, y: 1 }]);

    const noDog = buildPack({ rows: KENNEL.map((r) => r.replace('d', '.')) });
    expect(scent(step(newHeist(noDog, opts(1)), move([2, 1]), noDog).state)).toEqual([]);
  });

  it('waits until it smells the trail, then chases the player (no sight needed) and catches', () => {
    const pack = kennel();
    let s = step(newHeist(pack, opts(1)), move([2, 1], [3, 1], [4, 1]), pack).state;
    s = step(s, end, pack).state;
    expect(byDef(s, 'policeDog').intent).toEqual({ kind: 'wait' }); // trail ends 4+ tiles away
    s = step(s, move([5, 1], [6, 1], [7, 1]), pack).state;
    s = step(s, end, pack).state; // trail now reaches (6,1): 3 from the dog
    expect(byDef(s, 'policeDog').intent).toMatchObject({ kind: 'chase', targetId: 'player' });
    const { state } = step(s, end, pack); // player stands still: the dog reaches them
    expect(state.player.hearts).toBe(2);
  });
});

// ─── drone: fly ─────────────────────────────────────────────────────────────

// Drone at (2,3) patrols row 3 at speed 3; a hay bale (room spawn) sits on the row at (4,3).
// The player is sealed in a pocket at (1,1) so spotting/catching plays no part.
const HANGAR = ['###########', '#P#.......#', '###.......#', '#.o.h.....#', '###########'];
const hangar = (spawn: string) => buildPack({ rows: HANGAR.map((r) => r.replace('o', 'x')), legend: { x: { tile: 'floor', spawn }, h: { tile: 'floor', spawn: 'hayBale' } } });

describe('patrolDrone (fly)', () => {
  it('moves 3 tiles per phase and flies over objects on its route', () => {
    const pack = hangar('patrolDrone');
    let seen = false;
    for (let seed = 0; seed < 10; seed++) {
      let s = newHeist(pack, opts(seed));
      for (let i = 0; i < 6; i++) {
        const d = byDef(s, 'patrolDrone');
        const path = pathOf(d.intent);
        if (path.some((p) => p.x === 4 && p.y === 3)) seen = true;
        expect(path.length === 3 || d.intent?.kind !== 'move').toBe(true);
        s = step(s, end, pack).state;
        if (path.length) expect(byDef(s, 'patrolDrone').pos).toEqual(path.at(-1));
      }
    }
    expect(seen).toBe(true);
  });

  it('a ground guard on the same route never walks through the bale (it turns back)', () => {
    const pack = hangar('mallGuard');
    for (let seed = 0; seed < 10; seed++) {
      let s = newHeist(pack, opts(seed));
      for (let i = 0; i < 8; i++) {
        expect(pathOf(byDef(s, 'mallGuard').intent).some((p) => p.x === 4 && p.y === 3), `seed ${seed}`).toBe(false);
        s = step(s, end, pack).state;
      }
    }
  });
});

// ─── cleaner ────────────────────────────────────────────────────────────────

describe('cleanerBot (cleaner)', () => {
  it('heads for mud and cleans it without sliding', () => {
    const rows = ['##########', '#P.......#', '#........#', '#......b.#', '##########'];
    const pack = buildPack({ rows, legend: { b: { tile: 'floor', spawn: 'cleanerBot' } } });
    let s = step(newHeist(pack, opts(1, { loadout: ['mudBucket'] })), { kind: 'useTool', slot: 0, target: { x: 3, y: 1 } }, pack).state;
    s = step(s, move([1, 2], [1, 3]), pack).state; // out of the cleaner's way
    expect(s.tileEffects.filter((t) => t.tags.includes('slippery'))).toHaveLength(3);
    let slid = false;
    for (let i = 0; i < 10; i++) {
      const r = step(s, end, pack);
      if (fired(r.events, 'mudSlides').length) slid = true;
      s = r.state;
    }
    expect(slid).toBe(false);
    expect(s.tileEffects.filter((t) => t.tags.includes('slippery'))).toEqual([]);
  });

  it('removes a hay bale it reaches', () => {
    const rows = ['##########', '#P.......#', '#....h...#', '#......b.#', '##########'];
    const pack = buildPack({ rows, legend: { b: { tile: 'floor', spawn: 'cleanerBot' }, h: { tile: 'floor', spawn: 'hayBale' } } });
    let s = newHeist(pack, opts(1));
    const bale = byDef(s, 'hayBale');
    let removed = false;
    for (let i = 0; i < 6 && !removed; i++) {
      const r = step(s, end, pack);
      removed = r.events.some((e) => e.kind === 'removed' && e.entityId === bale.id);
      s = r.state;
    }
    expect(removed).toBe(true);
    expect(s.entities[bale.id]).toBeUndefined();
  });

  it('spotting the player only raises heat — a cleaner never chases', () => {
    const rows = ['#######', '#..b..#', '#.....#', '#..P..#', '#######'];
    const pack = buildPack({ rows, legend: { b: { tile: 'floor', spawn: 'cleanerBot' } } });
    let s = newHeist(pack, opts(1));
    byDef(s, 'cleanerBot').facing = 'S'; // test setup: look at the player
    s = step(s, move([3, 2]), pack).state;
    s = step(s, move([2, 2]), pack).state;
    expect(byDef(s, 'cleanerBot').awareness).toBe('unaware');
    expect(byDef(s, 'cleanerBot').intent?.kind).not.toBe('chase');
  });
});

// ─── laser gate: cycle ──────────────────────────────────────────────────────

// Laser at (3,1): on for 2 turns, off for 2 (heatOnSpot 20).
const LASER = ['#########', '#P.L....#', '#.......#', '#########'];
const laserPack = () => buildPack({ rows: LASER, legend: { L: { tile: 'floor', spawn: 'laserGate' } } });
const isOff = (s: GameState) => byDef(s, 'laserGate').statuses.some((st) => st.kind === 'disabled');

describe('laserGate (cycle)', () => {
  it('is on for cycleOn turns and off (disabled) for cycleOff turns', () => {
    const pack = laserPack();
    let s = newHeist(pack, opts(1));
    const pattern: boolean[] = [];
    for (let i = 0; i < 6; i++) {
      pattern.push(!isOff(s));
      s = step(s, end, pack).state;
    }
    expect(pattern).toEqual([true, true, false, false, true, true]);
  });

  it('walking through it while on trips it: spotted + heat; while off: nothing; it never blocks', () => {
    const pack = laserPack();
    const s0 = newHeist(pack, opts(1));
    expect(checkAction(s0, move([2, 1], [3, 1]), pack)).toBeNull();
    const on = step(s0, move([2, 1], [3, 1], [4, 1]), pack);
    expect(on.events.filter((e) => e.kind === 'spotted')).toEqual([{ kind: 'spotted', byId: byDef(s0, 'laserGate').id, targetId: 'player' }]);
    expect(on.state.heat).toBe(20);

    let s = s0;
    for (let i = 0; i < 2; i++) s = step(s, end, pack).state;
    expect(isOff(s)).toBe(true);
    const off = step(s, move([2, 1], [3, 1], [4, 1]), pack);
    expect(off.events.some((e) => e.kind === 'spotted')).toBe(false);
    expect(off.state.heat).toBe(0);
    expect(samePos(off.state.entities.player!.pos, { x: 4, y: 1 })).toBe(true);
  });
});

describe('[E-12] tileEffectRemoved (contracts v3)', () => {
  it('when the cleaner mops mud', () => {
    const rows = ['##########', '#P.......#', '#........#', '#......b.#', '##########'];
    const pack = buildPack({ rows, legend: { b: { tile: 'floor', spawn: 'cleanerBot' } } });
    let s = step(newHeist(pack, opts(1, { loadout: ['mudBucket'] })), { kind: 'useTool', slot: 0, target: { x: 3, y: 1 } }, pack).state;
    s = step(s, move([1, 2], [1, 3]), pack).state;
    const removed: GameEvent[] = [];
    for (let i = 0; i < 10; i++) {
      const r = step(s, end, pack);
      removed.push(...r.events.filter((e) => e.kind === 'tileEffectRemoved'));
      s = r.state;
    }
    expect(removed).toHaveLength(3);
    for (const e of removed) expect(e).toMatchObject({ kind: 'tileEffectRemoved', sourceId: 'mudBucket' });
  });

  it('when an old scent tile ages out of the trail', () => {
    const pack = kennel();
    let s = step(newHeist(pack, opts(1)), move([2, 1], [3, 1], [4, 1]), pack).state;
    s = step(s, end, pack).state;
    const { events } = step(s, move([5, 1], [6, 1]), pack);
    expect(events.filter((e) => e.kind === 'tileEffectRemoved')).toEqual([{ kind: 'tileEffectRemoved', pos: { x: 1, y: 1 }, sourceId: 'scent' }]);
  });

  it('when a timed tile effect expires (turnsLeft counts enemy phases)', () => {
    const pack = buildPack({ rows: ['#######', '#P....#', '#######'] });
    const s0 = newHeist(pack, opts(1));
    s0.tileEffects.push({ pos: { x: 3, y: 1 }, tags: ['slippery'], turnsLeft: 2, sourceId: 'test' }); // test setup
    const s1 = step(s0, end, pack);
    expect(s1.state.tileEffects[0]!.turnsLeft).toBe(1);
    expect(s1.events.some((e) => e.kind === 'tileEffectRemoved')).toBe(false);
    const s2 = step(s1.state, end, pack);
    expect(s2.state.tileEffects).toEqual([]);
    expect(s2.events).toContainEqual({ kind: 'tileEffectRemoved', pos: { x: 3, y: 1 }, sourceId: 'test' });
  });
});
