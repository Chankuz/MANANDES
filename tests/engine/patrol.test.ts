import { describe, expect, it } from 'vitest';
import { isWalkable, legalActions, newHeist, step } from '../../src/core';
import { isAdjacent } from '../../src/core/grid';
import { createRng } from '../../src/core/rng';
import type { ContentPack, Entity, GameState, Intent, RoomTemplate } from '../../src/core/types';
import { validateContentPack } from '../../src/content/schema';
import { opts, packWithRooms, realRoomsAsStarts } from './helpers';

const enemies = (s: GameState): Entity[] => Object.values(s.entities).filter((e) => e.kind === 'enemy');

/** Every real room plus extra start rooms: a vertical corridor, two guards, and a boxed-in guard. */
function mixedPack(): ContentPack {
  const base = realRoomsAsStarts();
  const extra: RoomTemplate[] = [
    { id: 'testVertical', rows: ['#####', '#.g.#', '##.##', '##.##', '##.##', '#P..#', '#####'] },
    { id: 'testTwoGuards', rows: ['########', '#g.....#', '#..##..#', 'P.....g>', '########'] },
    { id: 'testBoxed', rows: ['#######', '###g###', '#######', 'P.....>', '#######'] },
  ].map((r) => ({ ...r, floors: [0], districts: ['branch'], tags: ['start' as const] }));
  return validateContentPack({ ...base, rooms: [...base.rooms, ...extra] });
}

describe('patrol setup', () => {
  it('every guard starts with a route and a move intent of `speed` steps along walkable, adjacent tiles', () => {
    const pack = realRoomsAsStarts('lobbySimple');
    const speed = pack.enemies.find((e) => e.id === 'mallGuard')!.speed;
    const s = newHeist(pack, opts(1));
    const [g] = enemies(s);
    expect(g?.patrol?.length).toBeGreaterThan(1);
    expect(g?.intent?.kind).toBe('move');
    const path = (g!.intent as Extract<Intent, { kind: 'move' }>).path;
    expect(path).toHaveLength(speed);
    let from = g!.pos;
    for (const p of path) {
      expect(isAdjacent(from, p)).toBe(true);
      expect(isWalkable(s.grid, p)).toBe(true);
      from = p;
    }
  });

  it('the starting patrol direction comes from the seed', () => {
    const pack = realRoomsAsStarts('lobbySimple'); // lobbySimple guard sits mid-corridor at (3,2)
    const firstX = new Set(
      Array.from({ length: 40 }, (_, seed) => {
        const i = enemies(newHeist(pack, opts(seed)))[0]!.intent as Extract<Intent, { kind: 'move' }>;
        return i.path[0]!.x;
      }),
    );
    expect(firstX).toEqual(new Set([2, 4]));
  });

  it('a guard with nowhere to go waits', () => {
    const pack = packWithRooms(['#######', '###g###', '#######', 'P.....>', '#######']);
    let s = newHeist(pack, opts(1));
    expect(enemies(s)[0]!.intent).toEqual({ kind: 'wait' });
    for (let i = 0; i < 3; i++) s = step(s, { kind: 'endTurn' }, pack).state;
    expect(enemies(s)[0]!.pos).toEqual({ x: 3, y: 1 });
  });
});

describe('patrol walks back and forth', () => {
  it('ping-pongs between the ends of its corridor', () => {
    // guard at (1,1) in a 3-tile corridor x=1..3, speed 2: 1 → 3 → 1 → 3 ...
    const pack = packWithRooms(['#####', '#g..#', '##.##', '##P##', '#####']);
    let s = newHeist(pack, opts(1));
    const xs: number[] = [];
    for (let i = 0; i < 6; i++) {
      s = step(s, { kind: 'endTurn' }, pack).state;
      xs.push(enemies(s)[0]!.pos.x);
    }
    expect(xs).toEqual([3, 1, 3, 1, 3, 1]);
  });

  it('a player move does not change an announced intent', () => {
    const pack = realRoomsAsStarts('lobbySimple');
    const s0 = newHeist(pack, opts(4));
    const s1 = step(s0, { kind: 'move', path: [{ x: 1, y: 3 }] }, pack).state;
    expect(enemies(s1)[0]!.intent).toEqual(enemies(s0)[0]!.intent);
  });
});

describe('intent is a promise', () => {
  it('over 100 seeds × 20 turns of random play, every guard move equals its announced intent', () => {
    const pack = mixedPack();
    let enemyPhases = 0;
    let guardSteps = 0;
    for (let seed = 0; seed < 100; seed++) {
      const rng = createRng(seed * 7919 + 1);
      let s = newHeist(pack, opts(seed));
      while (s.turn <= 20) {
        const legal = legalActions(s, pack);
        const action = legal[rng.int(0, legal.length - 1)]!;
        if (action.kind !== 'endTurn') {
          s = step(s, action, pack).state;
          continue;
        }
        const announced = new Map(enemies(s).map((e) => [e.id, { pos: e.pos, intent: e.intent }]));
        const { state: next, events } = step(s, action, pack);
        enemyPhases++;
        for (const [id, { pos, intent }] of announced) {
          expect(intent, `${id} has no intent (seed ${seed})`).toBeDefined();
          const moves = events.filter((ev) => ev.kind === 'moved' && ev.entityId === id);
          const after = next.entities[id]!;
          if (intent!.kind === 'move') {
            expect(moves.map((m) => (m.kind === 'moved' ? m.to : null)), `seed ${seed} ${id}`).toEqual(intent!.path);
            expect(after.pos).toEqual(intent!.path.at(-1));
            guardSteps += moves.length;
          } else {
            expect(intent).toEqual({ kind: 'wait' });
            expect(moves).toEqual([]);
            expect(after.pos).toEqual(pos);
          }
          // the next intent is announced (after the moves) and matches the new state
          const changed = events.findIndex((ev) => ev.kind === 'intentChanged' && ev.entityId === id);
          expect(changed).toBeGreaterThan(events.lastIndexOf(moves.at(-1)!));
          expect(events[changed]).toEqual({ kind: 'intentChanged', entityId: id, intent: after.intent });
        }
        s = next;
      }
    }
    expect(enemyPhases).toBeGreaterThan(100);
    expect(guardSteps).toBeGreaterThan(1000);
  });

  it('enemy phase events are bracketed by phaseChanged', () => {
    const pack = realRoomsAsStarts('lobbySimple');
    const { events } = step(newHeist(pack, opts(1)), { kind: 'endTurn' }, pack);
    expect(events[0]).toEqual({ kind: 'phaseChanged', from: 'player', to: 'enemy' });
    expect(events.at(-1)).toEqual({ kind: 'phaseChanged', from: 'enemy', to: 'player' });
  });
});
