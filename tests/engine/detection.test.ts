import { describe, expect, it } from 'vitest';
import { newHeist, sightTiles, step } from '../../src/core';
import type { Action, Entity, GameEvent, GameState } from '../../src/core/types';
import { opts } from './helpers';
import { buildPack, enemyDef } from './rules/fixtures';

const byDef = (s: GameState, defId: string): Entity => Object.values(s.entities).find((e) => e.defId === defId)!;
const spotted = (events: GameEvent[]) => events.filter((e) => e.kind === 'spotted');
const move = (...path: [number, number][]): Action => ({ kind: 'move', path: path.map(([x, y]) => ({ x, y })) });
const tool = (slot: number, x: number, y: number): Action => ({ kind: 'useTool', slot, target: { x, y } });

// Guard at (1,1) patrols row 1 facing E (sight 3, heatOnSpot 10). Player at (5,3), just outside
// the cone; (4,3) is inside it.
const YARD = ['#########', '#g......#', '#.......#', '#....P..#', '#########'];
const yard = () => buildPack({ rows: YARD });

describe('spotting', () => {
  it('stepping into a cone: spotted, heat +heatOnSpot, unaware → suspicious, investigate re-announced now', () => {
    const pack = yard();
    const s0 = newHeist(pack, opts(1));
    const g = byDef(s0, 'mallGuard');
    expect(g.facing).toBe('E');
    expect(sightTiles(s0, pack, g.id)).not.toContainEqual({ x: 5, y: 3 });
    const { state, events } = step(s0, move([4, 3]), pack);
    expect(spotted(events)).toEqual([{ kind: 'spotted', byId: g.id, targetId: 'player' }]);
    expect(state.heat).toBe(10);
    expect(state.stats.timesSpotted).toBe(1);
    expect(state.stats.maxHeat).toBe(10);
    expect(events).toContainEqual({ kind: 'heatChanged', from: 0, to: 10 });
    expect(events).toContainEqual({ kind: 'awarenessChanged', entityId: g.id, from: 'unaware', to: 'suspicious' });
    const after = state.entities[g.id]!;
    expect(after.intent).toMatchObject({ kind: 'investigate', target: { x: 4, y: 3 } });
    expect(events.filter((e) => e.kind === 'intentChanged').at(-1)).toEqual({ kind: 'intentChanged', entityId: g.id, intent: after.intent });
  });

  it('spotted again while suspicious → alert and a chase at the player', () => {
    const pack = yard();
    const s = step(newHeist(pack, opts(1)), move([4, 3]), pack).state;
    const g = byDef(s, 'mallGuard');
    const { state, events } = step(s, move([3, 3]), pack);
    expect(spotted(events)).toHaveLength(1);
    expect(state.entities[g.id]!.awareness).toBe('alert');
    expect(state.entities[g.id]!.intent).toMatchObject({ kind: 'chase', targetId: 'player' });
    expect(state.heat).toBe(20);
  });

  it('each enemy spots at most once per step (a multi-tile move through the cone counts once)', () => {
    const pack = yard();
    const { state } = step(newHeist(pack, opts(1)), move([4, 3], [3, 3], [3, 2]), pack);
    expect(state.stats.timesSpotted).toBe(1);
    expect(state.entities[byDef(state, 'mallGuard').id]!.awareness).toBe('suspicious');
  });

  it('a hay bale between guard and player hides the player', () => {
    // player (3,3) places hay at (3,2); guard at (3,1) faces S down the column
    const rows = ['#######', '#.....#', '#.....#', '#..P..#', '#######'];
    const post = enemyDef('testPost', { behaviour: 'rotate', speed: 0, params: { rotateEvery: 99 } });
    const pack = buildPack({ rows: rows.map((r, y) => (y === 1 ? '#..t..#' : r)), legend: { t: { tile: 'floor', spawn: 'testPost' } }, enemies: [post] });
    const s0 = newHeist(pack, opts(1, { loadout: ['hayBale'] }));
    expect(sightTiles(s0, pack, byDef(s0, 'testPost').id)).toContainEqual({ x: 3, y: 3 });
    const { state, events } = step(s0, tool(0, 3, 2), pack);
    expect(spotted(events)).toEqual([]);
    expect(state.heat).toBe(0);
  });

  it('an alert guard that loses sight drops to suspicious and checks where the player went', () => {
    const pack = yard();
    let s = step(newHeist(pack, opts(1)), move([4, 3]), pack).state;
    s = step(s, move([3, 3]), pack).state; // alert
    const g = byDef(s, 'mallGuard');
    // force the guard to look away (test setup), then plan the next turn
    s.entities[g.id]!.facing = 'W';
    s.entities[g.id]!.intent = { kind: 'wait' };
    expect(s.entities[g.id]!.pos).toEqual({ x: 1, y: 1 }); // facing W into the wall: sees nothing
    const { state, events } = step(s, { kind: 'endTurn' }, pack);
    const after = state.entities[g.id]!;
    expect(events).toContainEqual({ kind: 'awarenessChanged', entityId: g.id, from: 'alert', to: 'suspicious' });
    expect(after.intent).toMatchObject({ kind: 'investigate', target: { x: 3, y: 3 } });
  });

  it('stunned or knocked-out enemies see nothing', () => {
    const pack = yard();
    const s0 = newHeist(pack, opts(1));
    const g = byDef(s0, 'mallGuard');
    s0.entities[g.id]!.statuses = [{ kind: 'stunned', turnsLeft: 1 }];
    expect(sightTiles(s0, pack, g.id)).toEqual([]);
    expect(spotted(step(s0, move([4, 3]), pack).events)).toEqual([]);
  });
});

describe('heat', () => {
  it('is clamped to 100 and maxHeat tracks the peak', () => {
    const pack = yard();
    const s0 = newHeist(pack, opts(1));
    s0.heat = 95; // test setup
    const { state } = step(s0, move([4, 3]), pack);
    expect(state.heat).toBe(100);
    expect(state.stats.maxHeat).toBe(100);
  });
});

describe('camera (rotate)', () => {
  // camera at (3,1) facing S, sight 4, heatOnSpot 15, rotateEvery 2
  const rows = ['#######', '#..c..#', '#.....#', '#.....#', '#P....#', '#######'];

  it('turns clockwise every rotateEvery turns, announcing a turn intent first', () => {
    const pack = buildPack({ rows });
    let s = newHeist(pack, opts(1));
    const cam = byDef(s, 'cctvCamera');
    const facings: string[] = [];
    for (let i = 0; i < 4; i++) {
      const { state, events } = step(s, { kind: 'endTurn' }, pack);
      if (s.entities[cam.id]!.intent?.kind === 'turn') expect(events.some((e) => e.kind === 'turned' && e.entityId === cam.id)).toBe(true);
      s = state;
      facings.push(s.entities[cam.id]!.facing);
    }
    expect(facings).toEqual(['S', 'W', 'W', 'N']);
    expect(s.entities[cam.id]!.pos).toEqual({ x: 3, y: 1 });
  });

  it('spotting adds its heat but the camera never moves or chases', () => {
    const pack = buildPack({ rows });
    const { state, events } = step(newHeist(pack, opts(1)), move([2, 4], [3, 4]), pack);
    expect(spotted(events)).toHaveLength(1);
    expect(state.heat).toBe(15);
    expect(byDef(state, 'cctvCamera').intent?.kind).not.toBe('chase');
  });
});

describe('counter clerk (stationaryAlarm)', () => {
  // clerk at (3,1) facing S, sight 3, heatOnSpot 25
  const rows = ['#######', '#..k..#', '#.....#', '#.....#', '#P....#', '#######'];

  it('spotting announces an alarm; the heat comes when it is pressed in the enemy phase', () => {
    const pack = buildPack({ rows });
    const r1 = step(newHeist(pack, opts(1)), move([1, 3], [2, 3]), pack);
    const clerk = byDef(r1.state, 'counterClerk');
    expect(spotted(r1.events)).toHaveLength(1);
    expect(r1.state.heat).toBe(0);
    expect(clerk.awareness).toBe('alert');
    expect(clerk.intent).toEqual({ kind: 'alarm' });
    const { state, events } = step(r1.state, { kind: 'endTurn' }, pack);
    expect(events).toContainEqual({ kind: 'heatChanged', from: 0, to: 25 });
    expect(state.heat).toBe(25);
  });
});

describe('scarecrow stare (E-06 gap)', () => {
  it('a guard that sees a scarecrow is drawn to it for 3 turns and faces it', () => {
    // guard (1,1) faces E along row 1; scarecrow planted at (3,2) is in its cone
    const rows = ['#########', '#g......#', '#.......#', '#..P....#', '#########'];
    const pack = buildPack({ rows });
    const s0 = newHeist(pack, opts(1, { loadout: ['scarecrow'] }));
    const g = byDef(s0, 'mallGuard');
    const { state, events } = step(s0, tool(0, 3, 2), pack);
    const sc = byDef(state, 'scarecrow');
    expect(state.entities[g.id]!.statuses).toContainEqual({ kind: 'lured', turnsLeft: 3, targetId: sc.id });
    expect(events.filter((e) => e.kind === 'intentChanged' && e.entityId === g.id).length).toBeGreaterThan(0);
    let s = state;
    for (let i = 0; i < 2; i++) s = step(s, { kind: 'endTurn' }, pack).state;
    const after = s.entities[g.id]!;
    expect(Math.abs(after.pos.x - sc.pos.x) + Math.abs(after.pos.y - sc.pos.y)).toBe(1);
  });

  it('a guard that cannot see the scarecrow is not affected', () => {
    // guard faces E along row 1; scarecrow behind it at... out of its cone (row 3, x=1)
    const rows = ['#########', '#.g.....#', '#.......#', '#..P....#', '#########'];
    const pack = buildPack({ rows });
    const s0 = newHeist(pack, opts(1, { loadout: ['scarecrow'] }));
    const g = byDef(s0, 'mallGuard');
    const behind = g.facing === 'E' ? { x: 1, y: 3 } : { x: 5, y: 3 };
    expect(sightTiles(s0, pack, g.id)).not.toContainEqual(behind);
    const { state } = step(s0, tool(0, behind.x, behind.y), pack);
    expect(state.entities[g.id]!.statuses).toEqual([]);
  });
});
