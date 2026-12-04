import { describe, expect, it } from 'vitest';
import { isWalkable, legalActions, newHeist, step } from '../../src/core';
import { isAdjacent } from '../../src/core/grid';
import { createRng } from '../../src/core/rng';
import type { ContentPack, Entity, GameState, Intent, RoomTemplate } from '../../src/core/types';
import { validateContentPack } from '../../src/content/schema';
import { lobbyPack, opts, packWithRooms, realRoomsAsStarts } from './helpers';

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
    const pack = lobbyPack();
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
    const pack = lobbyPack(); // fixture guard sits mid-corridor at (3,2)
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
    const pack = lobbyPack();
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
    let truncated = 0;
    let investigated = 0;
    let chased = 0;
    for (let seed = 0; seed < 100; seed++) {
      const rng = createRng(seed * 7919 + 1);
      let s = newHeist(pack, opts(seed, { loadout: ['chickens', 'scarecrow'] }));
      while (s.turn <= 20 && s.phase === 'player') {
        const legal = legalActions(s, pack);
        const action = legal[rng.int(0, legal.length - 1)]!;
        if (action.kind !== 'endTurn') {
          s = step(s, action, pack).state;
          continue;
        }
        const announced = new Map(enemies(s).map((e) => [e.id, { pos: e.pos, intent: e.intent }]));
        const { state: next, events } = step(s, action, pack);
        enemyPhases++;
        // a phase that ends in 'lost' stops after the fatal catch; later enemies never act
        const fatal = next.phase === 'lost' ? events.findIndex((ev) => ev.kind === 'phaseChanged' && ev.to === 'lost') : -1;
        // the planning block for the next turn = the last N intentChanged events (one per enemy)
        const changedAt = events.flatMap((ev, i) => (ev.kind === 'intentChanged' ? [i] : []));
        const planStart = next.phase === 'player' ? changedAt[changedAt.length - enemies(next).length]! : events.length;
        // enemies act before animals; anything from the animal phase on re-plans for NEXT turn
        const isAnimal = (id: string) => (s.entities[id] ?? next.entities[id])?.kind === 'animal';
        const animalStart = events.findIndex(
          (ev) => ev.kind === 'noise' || ev.kind === 'removed' || (ev.kind === 'moved' && isAnimal(ev.entityId)),
        );
        const actingEnds = Math.min(planStart, animalStart < 0 ? events.length : animalStart);
        for (const [id, { pos, intent: before }] of announced) {
          expect(before, `${id} has no intent (seed ${seed})`).toBeDefined();
          const moves = events.filter((ev) => ev.kind === 'moved' && ev.entityId === id);
          // a reaction in the enemy phase (e.g. a dog lured by a chicken) may re-announce the
          // intent — but only BEFORE the enemy's first move (CONTRACTS decision 4)
          const firstMove = moves.length ? events.indexOf(moves[0]!) : actingEnds;
          const reannounced = events
            .slice(0, firstMove)
            .filter((ev) => ev.kind === 'intentChanged' && ev.entityId === id)
            .at(-1);
          const intent = reannounced?.kind === 'intentChanged' ? reannounced.intent : before;
          const after = next.entities[id]!;
          if (intent && 'path' in intent) {
            if (intent.kind === 'investigate') investigated++;
            if (intent.kind === 'chase' && intent.targetId === 'player') chased++;
            // executed = the announced path, cut short only when this guard caught the player
            const done = moves.map((m) => (m.kind === 'moved' ? m.to : null));
            expect(done, `seed ${seed} ${id}`).toEqual(intent.path.slice(0, done.length));
            if (done.length < intent.path.length) {
              const caught = events.some((ev) => ev.kind === 'caught' && ev.byId === id);
              const skipped = fatal >= 0 && moves.length === 0;
              expect(caught || skipped, `seed ${seed} ${id} stopped short without a catch`).toBe(true);
              truncated++;
            }
            expect(after.pos).toEqual(done.at(-1) ?? pos);
            guardSteps += moves.length;
          } else {
            expect(moves).toEqual([]);
            expect(after.pos).toEqual(pos);
          }
          if (next.phase !== 'player') continue;
          // the next intent is announced (after the moves) and matches the new state
          let changed = -1;
          events.forEach((ev, i) => {
            if (ev.kind === 'intentChanged' && ev.entityId === id) changed = i;
          });
          expect(changed).toBeGreaterThan(events.lastIndexOf(moves.at(-1)!));
          expect(events.filter((ev) => ev.kind === 'intentChanged' && ev.entityId === id).at(-1)).toEqual({
            kind: 'intentChanged',
            entityId: id,
            intent: after.intent,
          });
        }
        const me = next.entities[next.player.entityId]!.pos;
        expect(enemies(next).some((e) => e.pos.x === me.x && e.pos.y === me.y), `seed ${seed}: guard on player`).toBe(false);
        s = next;
      }
    }
    expect(enemyPhases).toBeGreaterThan(100);
    expect(guardSteps).toBeGreaterThan(1000);
    expect(truncated).toBeGreaterThan(0);
    expect(investigated).toBeGreaterThan(20); // chickens' noise redirects guards mid-turn
    expect(chased).toBeGreaterThan(20); // spotted twice → alert → chase, still exactly as announced
  });

  it('enemy phase events are bracketed by phaseChanged', () => {
    const pack = lobbyPack();
    const { events } = step(newHeist(pack, opts(1)), { kind: 'endTurn' }, pack);
    expect(events[0]).toEqual({ kind: 'phaseChanged', from: 'player', to: 'enemy' });
    expect(events.at(-1)).toEqual({ kind: 'phaseChanged', from: 'enemy', to: 'player' });
  });
});
