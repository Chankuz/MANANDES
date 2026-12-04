import { describe, expect, it } from 'vitest';
import { checkAction, legalActions, newHeist, sightTiles, step } from '../../../src/core';
import type { Action, Entity, GameEvent, GameState } from '../../../src/core/types';
import { opts } from '../helpers';
import { buildPack, enemyDef } from './fixtures';

const fired = (events: GameEvent[], ruleId: string) => events.filter((e) => e.kind === 'ruleFired' && e.ruleId === ruleId);
const byDef = (s: GameState, defId: string): Entity => Object.values(s.entities).find((e) => e.defId === defId)!;
const movesOf = (events: GameEvent[], id: string) =>
  events.flatMap((e) => (e.kind === 'moved' && e.entityId === id ? [e.to] : []));
const tool = (slot: number, x: number, y: number): Action => ({ kind: 'useTool', slot, target: { x, y } });
const statusesAdded = (events: GameEvent[]) => events.flatMap((e) => (e.kind === 'statusAdded' ? [`${e.entityId}:${e.status.kind}`] : []));

// Guard at (1,3) patrols row 3 eastward ([(2,3),(3,3)] first); player (1,2) spills mud at (2,3) →
// mud on (2,3), (3,3), (4,3).
const MUD_ROW = ['##########', '#........#', '#P.......#', '#g.......#', '##########'];
const mudFirst = { loadout: ['mudBucket'] };

describe('rule #3 mudSlides (onEnterTile)', () => {
  it('fires: an enemy walking onto mud slides 2 more tiles; the rest of its path is dropped', () => {
    const pack = buildPack({ rows: MUD_ROW });
    const r1 = step(newHeist(pack, opts(1, mudFirst)), tool(0, 2, 3), pack);
    expect(r1.state.tileEffects.map((t) => t.pos)).toEqual([{ x: 2, y: 3 }, { x: 3, y: 3 }, { x: 4, y: 3 }]);
    expect(r1.events.filter((e) => e.kind === 'tileEffectAdded')).toHaveLength(3);
    const g = byDef(r1.state, 'mallGuard');
    expect(g.intent).toEqual({ kind: 'move', path: [{ x: 2, y: 3 }, { x: 3, y: 3 }] });

    const { state, events } = step(r1.state, { kind: 'endTurn' }, pack);
    expect(fired(events, 'mudSlides')).toHaveLength(1);
    expect(movesOf(events, g.id)).toEqual([{ x: 2, y: 3 }, { x: 3, y: 3 }, { x: 4, y: 3 }]);
    expect(state.entities[g.id]!.pos).toEqual({ x: 4, y: 3 });
    // off its route now: next turn it walks back
    expect(state.entities[g.id]!.intent?.kind).toBe('move');
  });

  it('does not fire on flying enemies', () => {
    const flyer = enemyDef('testFlyer', { tags: ['flying'] });
    const pack = buildPack({ rows: MUD_ROW.map((r) => r.replace('g', 'f')), legend: { f: { tile: 'floor', spawn: 'testFlyer' } }, enemies: [flyer] });
    const s1 = step(newHeist(pack, opts(1, mudFirst)), tool(0, 2, 3), pack).state;
    const { state, events } = step(s1, { kind: 'endTurn' }, pack);
    expect(fired(events, 'mudSlides')).toEqual([]);
    expect(byDef(state, 'testFlyer').pos).toEqual({ x: 3, y: 3 });
  });

  it('collision: sliding into another enemy stops early and stuns both', () => {
    const post = enemyDef('testPost', { tags: ['staff'], behaviour: 'stationaryAlarm', speed: 0 });
    const rows = ['##########', '#........#', '#P.......#', '#g..x....#', '##########'];
    const pack = buildPack({ rows, legend: { x: { tile: 'floor', spawn: 'testPost' } }, enemies: [post] });
    const s1 = step(newHeist(pack, opts(1, mudFirst)), tool(0, 2, 3), pack).state;
    const g = byDef(s1, 'mallGuard');
    const p = byDef(s1, 'testPost');
    const { state, events } = step(s1, { kind: 'endTurn' }, pack);
    expect(state.entities[g.id]!.pos).toEqual({ x: 3, y: 3 }); // slid 1, blocked by the post at (4,3)
    expect(statusesAdded(events)).toEqual(expect.arrayContaining([`${g.id}:stunned`, `${p.id}:stunned`]));
    expect(state.entities[g.id]!.intent).toEqual({ kind: 'wait' }); // stunned: skips next phase
  });
});

// Player (1,1); hay bale placed at (2,1); mud spilled at (3,1)..(5,1); pushing the bale east.
const HALL = ['##########', '#P.......#', '#........#', '##########'];
const hayAndMud = { loadout: ['hayBale', 'mudBucket'] };

function baleOnMudSetup() {
  const pack = buildPack({ rows: HALL });
  let s = step(newHeist(pack, opts(1, hayAndMud)), tool(0, 2, 1), pack).state;
  s = step(s, { kind: 'endTurn' }, pack).state;
  s = step(s, tool(1, 3, 1), pack).state;
  s = step(s, { kind: 'endTurn' }, pack).state;
  return { pack, s, bale: byDef(s, 'hayBale') };
}

describe('push + rule #7 heavySlidesOnMud', () => {
  it('push moves a heavy object 1 tile, uses the action, and is listed in legalActions', () => {
    const pack = buildPack({ rows: HALL });
    let s = step(newHeist(pack, opts(1, hayAndMud)), tool(0, 2, 1), pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    const bale = byDef(s, 'hayBale');
    expect(legalActions(s, pack)).toContainEqual({ kind: 'push', targetId: bale.id, dir: 'E' });
    expect(checkAction(s, { kind: 'push', targetId: bale.id, dir: 'S' }, pack)).toMatch(/not next to you/);
    const { state, events } = step(s, { kind: 'push', targetId: bale.id, dir: 'E' }, pack);
    expect(state.entities[bale.id]!.pos).toEqual({ x: 3, y: 1 });
    expect(state.player.actionUsed).toBe(true);
    expect(fired(events, 'heavySlidesOnMud')).toEqual([]); // plain floor: does not fire
  });

  it('fires: a bale pushed onto mud slides until blocked — and gets no walker slide (#3 + #7)', () => {
    const { pack, s, bale } = baleOnMudSetup();
    const { state, events } = step(s, { kind: 'push', targetId: bale.id, dir: 'E' }, pack);
    expect(fired(events, 'heavySlidesOnMud')).toHaveLength(1);
    expect(fired(events, 'mudSlides')).toEqual([]);
    expect(state.entities[bale.id]!.pos).toEqual({ x: 8, y: 1 }); // stopped by the wall at x=9
  });

  it('a slid bale stops at the first occupied tile and then blocks sight there (#7 + #4)', () => {
    const watcher = enemyDef('testWatcher', { behaviour: 'rotate', speed: 0, sightRange: 3 });
    const rows = ['##########', '#P......w#', '#........#', '##########'];
    const pack = buildPack({ rows, legend: { w: { tile: 'floor', spawn: 'testWatcher' } }, enemies: [watcher] });
    let s = step(newHeist(pack, opts(1, hayAndMud)), tool(0, 2, 1), pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    s = step(s, tool(1, 3, 1), pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    const w = byDef(s, 'testWatcher');
    s.entities[w.id]!.facing = 'W'; // test setup: the watcher looks back down the hall
    expect(sightTiles(s, pack, w.id)).toContainEqual({ x: 5, y: 1 });
    const { state } = step(s, { kind: 'push', targetId: byDef(s, 'hayBale').id, dir: 'E' }, pack);
    expect(byDef(state, 'hayBale').pos).toEqual({ x: 7, y: 1 }); // the watcher at (8,1) stops it
    const seen = sightTiles(state, pack, w.id);
    expect(seen).toContainEqual({ x: 7, y: 1 });
    expect(seen).not.toContainEqual({ x: 6, y: 1 });
    expect(seen).not.toContainEqual({ x: 5, y: 1 });
  });
});

// Watcher at (3,1) facing S with sight 3; player at (3,4) in its cone.
const VIEW = ['#######', '#..w..#', '#.....#', '#.....#', '#..P..#', '#######'];
const watcherDef = enemyDef('testWatcher', { behaviour: 'rotate', speed: 0, sightRange: 3 });
const viewPack = () => buildPack({ rows: VIEW, legend: { w: { tile: 'floor', spawn: 'testWatcher' } }, enemies: [watcherDef] });

describe('rule #4 hayBlocksSight (onSightCheck) and sight cones', () => {
  it('a 90° cone of sightRange tiles in front of the enemy', () => {
    const pack = viewPack();
    const s = newHeist(pack, opts(1, { loadout: ['hayBale'] }));
    const seen = sightTiles(s, pack, byDef(s, 'testWatcher').id);
    expect(seen).toContainEqual({ x: 3, y: 2 });
    expect(seen).toContainEqual({ x: 3, y: 4 });
    expect(seen).toContainEqual({ x: 1, y: 3 });
    expect(seen).not.toContainEqual({ x: 3, y: 1 }); // own tile
    expect(seen).not.toContainEqual({ x: 1, y: 2 }); // outside the cone (lateral 2 > forward 1)
  });

  it('fires: a hay bale cuts the cone behind it (the bale tile itself stays visible)', () => {
    const pack = viewPack();
    const s = step(newHeist(pack, opts(1, { loadout: ['hayBale'] })), tool(0, 3, 3), pack).state;
    const seen = sightTiles(s, pack, byDef(s, 'testWatcher').id);
    expect(seen).toContainEqual({ x: 3, y: 3 });
    expect(seen).not.toContainEqual({ x: 3, y: 4 });
  });

  it('does not fire for objects without sightBlock (a scarecrow)', () => {
    const pack = viewPack();
    const s = step(newHeist(pack, opts(1, { loadout: ['scarecrow'] })), tool(0, 3, 3), pack).state;
    expect(sightTiles(s, pack, byDef(s, 'testWatcher').id)).toContainEqual({ x: 3, y: 4 });
  });

  it('sightTiles is [] for non-enemies and unknown ids', () => {
    const pack = viewPack();
    const s = newHeist(pack, opts(1));
    expect(sightTiles(s, pack, 'player')).toEqual([]);
    expect(sightTiles(s, pack, 'nope')).toEqual([]);
  });
});
