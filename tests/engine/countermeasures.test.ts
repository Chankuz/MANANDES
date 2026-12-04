import { describe, expect, it } from 'vitest';
import { legalActions, newHeist, step } from '../../src/core';
import { manhattan, tileAt } from '../../src/core/grid';
import { createRng } from '../../src/core/rng';
import { COUNTERMEASURE_IDS, type Action, type CountermeasureId, type Entity, type GameEvent, type GameState } from '../../src/core/types';
import { opts, realRoomsAsStarts } from './helpers';
import { buildPack } from './rules/fixtures';

const ofDef = (s: GameState, defId: string): Entity[] => Object.values(s.entities).filter((e) => e.defId === defId);
const fired = (events: GameEvent[], ruleId: string) => events.filter((e) => e.kind === 'ruleFired' && e.ruleId === ruleId);
const cm = (...ids: CountermeasureId[]) => ({ countermeasures: ids });
const move = (...path: [number, number][]): Action => ({ kind: 'move', path: path.map(([x, y]) => ({ x, y })) });

// Player enters at (0,3) on the left, exit '>' at (12,3) on the right. No enemies of its own.
const HALL = ['#############', '#...........#', '#...........#', 'P...........>', '#...........#', '#...........#', '#############'];

describe('addEnemies', () => {
  it("'random' adds the enemy on a free floor tile away from the player, deterministically", () => {
    const pack = buildPack({ rows: HALL });
    for (let seed = 0; seed < 20; seed++) {
      const s = newHeist(pack, opts(seed, cm('extraRiot')));
      const added = ofDef(s, 'riotCop');
      expect(added).toHaveLength(1);
      const cop = added[0]!;
      expect(tileAt(s.grid, cop.pos)).toBe('floor');
      expect(manhattan(cop.pos, s.entities.player!.pos)).toBeGreaterThanOrEqual(4);
      expect(cop.awareness).toBe('unaware');
      expect(cop.intent).toBeDefined();
      expect(newHeist(pack, opts(seed, cm('extraRiot')))).toEqual(s);
    }
  });

  it("'favoriteRoute' puts the guard on the obvious entry→exit route", () => {
    const pack = buildPack({ rows: HALL });
    const s = newHeist(pack, opts(1, cm('routeGuards')));
    const [g] = ofDef(s, 'mallGuard');
    expect(g).toBeDefined();
    expect(g!.pos.y).toBe(3); // the straight line between P (0,3) and > (12,3)
    expect(manhattan(g!.pos, s.entities.player!.pos)).toBeGreaterThanOrEqual(4);
  });

  it("v2 favoriteRoutes: the route guard goes into the city's favourite third of the room", () => {
    const pack = buildPack({ rows: HALL });
    for (const [side, rows] of [['left', [1, 2]], ['middle', [3]], ['right', [4, 5]]] as const) {
      for (let seed = 0; seed < 5; seed++) {
        const s = newHeist(pack, opts(seed, { countermeasures: ['routeGuards'], favoriteRoutes: [`f0r0:${side}`] }));
        const [g] = ofDef(s, 'mallGuard');
        expect(rows as readonly number[], `${side} seed ${seed}`).toContain(g!.pos.y);
        expect(manhattan(g!.pos, s.entities.player!.pos)).toBeGreaterThanOrEqual(4);
      }
    }
    // a favourite for another room is ignored: obvious route
    const other = newHeist(pack, opts(1, { countermeasures: ['routeGuards'], favoriteRoutes: ['f1r2:left'] }));
    expect(ofDef(other, 'mallGuard')[0]!.pos.y).toBe(3);
  });

  it('extraCleaners adds a cleaner bot', () => {
    const pack = buildPack({ rows: HALL });
    expect(ofDef(newHeist(pack, opts(1, cm('extraCleaners'))), 'cleanerBot')).toHaveLength(1);
  });
});

describe('addSensors (motionSensors)', () => {
  it('places 2 sensors; stepping on one makes noise and raises heat', () => {
    const pack = buildPack({ rows: ['#############', '#...........#', '#...........#', 'P...........>', '#...........#', '#.....g.....#', '#############'] });
    const s0 = newHeist(pack, opts(3, cm('motionSensors')));
    const sensors = s0.tileEffects.filter((t) => t.tags.includes('sensor'));
    expect(sensors).toHaveLength(2);
    for (const t of sensors) {
      expect(tileAt(s0.grid, t.pos)).toBe('floor');
      expect(manhattan(t.pos, s0.entities.player!.pos)).toBeGreaterThanOrEqual(2);
    }
    // put the player next to a sensor (test setup) and step on it
    const target = sensors[0]!.pos;
    const s1 = structuredClone(s0);
    const beside = [{ x: target.x - 1, y: target.y }, { x: target.x + 1, y: target.y }, { x: target.x, y: target.y - 1 }, { x: target.x, y: target.y + 1 }]
      .find((p) => tileAt(s1.grid, p) === 'floor' && !Object.values(s1.entities).some((e) => e.pos.x === p.x && e.pos.y === p.y))!;
    s1.entities.player!.pos = beside;
    const { state, events } = step(s1, { kind: 'move', path: [target] }, pack);
    expect(events).toContainEqual(expect.objectContaining({ kind: 'noise', at: target }));
    expect(state.heat).toBeGreaterThan(s1.heat);
  });
});

describe('ignoreTag (animalSpeakers)', () => {
  // guard within hearing of the chickens released at (3,2); player sealed away so sight plays no part
  const rows = ['#########', '#P#.....#', '###.....#', '#...g...#', '#########'];
  const release: Action = { kind: 'useTool', slot: 0, target: { x: 3, y: 2 } };

  it('without it, chickens draw the guard', () => {
    const pack = buildPack({ rows });
    expect(fired(step(newHeist(pack, opts(1)), release, pack).events, 'noiseDrawsGuards')).toHaveLength(1);
  });

  it('with it, enemies ignore animal-tagged things: no investigate', () => {
    const pack = buildPack({ rows });
    const { state, events } = step(newHeist(pack, opts(1, cm('animalSpeakers'))), release, pack);
    expect(events.some((e) => e.kind === 'noise')).toBe(true); // the chickens still cluck
    expect(fired(events, 'noiseDrawsGuards')).toEqual([]);
    expect(ofDef(state, 'mallGuard')[0]!.awareness).toBe('unaware');
  });
});

describe('modifyEnemy (fastCameras)', () => {
  it('cameras rotate every turn instead of every 2', () => {
    const pack = buildPack({ rows: ['#######', '#..c..#', '#.....#', '#.....#', '#P....#', '#######'] });
    let s = newHeist(pack, opts(1, cm('fastCameras')));
    const facings: string[] = [];
    for (let i = 0; i < 3; i++) {
      s = step(s, { kind: 'endTurn' }, pack).state;
      facings.push(ofDef(s, 'cctvCamera')[0]!.facing);
    }
    expect(facings).toEqual(['W', 'N', 'E']);
  });
});

describe('unknown countermeasure', () => {
  it('throws', () => {
    const pack = buildPack({ rows: HALL });
    expect(() => newHeist(pack, opts(1, { countermeasures: ['nope' as CountermeasureId] }))).toThrow(/countermeasure/);
  });
});

describe('HeistStats are real numbers', () => {
  it('routeChoices: one "f0r0:<side>" per room, recorded when the player passes halfway', () => {
    const pack = buildPack({ rows: HALL });
    let s = newHeist(pack, opts(1));
    s = step(s, move([1, 3], [1, 2], [1, 1]), pack).state;
    s = step(s, { kind: 'endTurn' }, pack).state;
    s = step(s, move([2, 1], [3, 1], [4, 1]), pack).state;
    expect(s.stats.routeChoices).toEqual([]);
    s = step(s, { kind: 'endTurn' }, pack).state;
    s = step(s, move([5, 1], [6, 1], [7, 1]), pack).state; // crosses x=6 (halfway) on the top side
    expect(s.stats.routeChoices).toEqual(['f0r0:left']);
    s = step(s, { kind: 'endTurn' }, pack).state;
    s = step(s, move([7, 2], [7, 3], [7, 4]), pack).state;
    expect(s.stats.routeChoices).toEqual(['f0r0:left']); // once per room
  });

  it('middle and right are classified too', () => {
    const pack = buildPack({ rows: HALL });
    const walk = (row: number) => {
      let s = newHeist(pack, opts(1));
      const path: [number, number][] = [[1, 3]];
      for (let y = 3; y !== row; y += Math.sign(row - 3)) path.push([1, y + Math.sign(row - 3)]);
      for (let x = 2; x <= 7; x++) path.push([x, row]);
      for (let i = 0; i < path.length; i += 3) {
        s = step(s, { kind: 'move', path: path.slice(i, i + 3).map(([x, y]) => ({ x, y })) }, pack).state;
        s = step(s, { kind: 'endTurn' }, pack).state;
      }
      return s.stats.routeChoices;
    };
    expect(walk(3)).toEqual(['f0r0:middle']);
    expect(walk(5)).toEqual(['f0r0:right']);
  });
});

describe('random countermeasure pairs (bot-style soak)', () => {
  it('100 seeds × all rooms × a random pair: no errors, deterministic, invariants hold', () => {
    const pack = realRoomsAsStarts();
    for (let seed = 1; seed <= 100; seed++) {
      const rng = createRng(seed * 31 + 7);
      const a = COUNTERMEASURE_IDS[rng.int(0, COUNTERMEASURE_IDS.length - 1)]!;
      const rest = COUNTERMEASURE_IDS.filter((c) => c !== a);
      const pair = [a, rest[rng.int(0, rest.length - 1)]!];
      const run = () => {
        const r = createRng(seed);
        let s = newHeist(pack, opts(seed, { countermeasures: pair, loadout: ['chickens', 'scarecrow', 'cowBell'] }));
        for (let n = 0; n < 120 && s.phase === 'player'; n++) {
          const legal = legalActions(s, pack);
          s = step(s, legal[r.int(0, legal.length - 1)]!, pack).state;
          expect(s.player.hearts).toBeGreaterThanOrEqual(0);
          expect(s.heat).toBeGreaterThanOrEqual(0);
          expect(s.heat).toBeLessThanOrEqual(100);
          expect(s.stats.maxHeat).toBeGreaterThanOrEqual(s.heat);
        }
        return s;
      };
      expect(run()).toEqual(run());
    }
  });
});
