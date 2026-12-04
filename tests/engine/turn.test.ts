import { describe, expect, it } from 'vitest';
import { checkAction, engine, IllegalActionError, legalActions, newHeist, pathTo, step } from '../../src/core';
import { DEFAULT_LEGEND } from '../../src/content/schema';
import { createRng } from '../../src/core/rng';
import type { Action, GameState } from '../../src/core/types';
import { basePack, deepFreeze, lobbyPack, opts, packWithRooms, playerPos, realRoomsAsStarts } from './helpers';

// Layout tests use LOBBY_FIXTURE (helpers.ts), never src/content rooms.
const pack = lobbyPack();

const moveRight = (from: { x: number; y: number }, n: number) =>
  Array.from({ length: n }, (_, i) => ({ x: from.x + i + 1, y: from.y }));

describe('newHeist', () => {
  it('starts in the branch district on a start room with a player turn', () => {
    const s = newHeist(pack, opts(1));
    expect(s.districtId).toBe('branch');
    expect(s.phase).toBe('player');
    expect(s.turn).toBe(1);
    expect(s.player.movesLeft).toBe(3);
    expect(s.player.actionUsed).toBe(false);
    expect(s.player.hearts).toBe(3);
    expect(s.player.loadout).toEqual([{ toolId: 'chickens', usesLeft: 2 }]);
    expect(playerPos(s)).toEqual({ x: 0, y: 3 });
    const kinds = new Set(Object.values(s.entities).map((e) => e.kind));
    expect(kinds).toEqual(new Set(['enemy', 'loot', 'player']));
    const loot = Object.values(s.entities).filter((e) => e.kind === 'loot');
    expect(s.stats.lootAvailable).toBe(loot.reduce((sum, e) => sum + (e.value ?? 0), 0));
  });

  it('works with every room in the real content pack (layout-independent invariants)', () => {
    const all = basePack();
    const enemyIds = new Set(all.enemies.map((e) => e.id));
    for (const room of all.rooms) {
      // count spawns straight from the ASCII, not via the engine's parser
      const legend = { ...DEFAULT_LEGEND, ...room.legend };
      const chars = [...room.rows.join('')].map((ch) => legend[ch]?.spawn);
      const count = (pred: (sp: string | undefined) => boolean) => chars.filter(pred).length;

      const p = realRoomsAsStarts(room.id);
      let s = newHeist(p, opts(1));
      const ents = Object.values(s.entities);
      const enemies = ents.filter((e) => e.kind === 'enemy');
      expect(s.grid.width * s.grid.height, room.id).toBe(room.rows.length * room.rows[0]!.length);
      expect(ents.filter((e) => e.kind === 'player'), room.id).toHaveLength(1);
      expect(enemies.length, room.id).toBe(count((sp) => sp !== undefined && enemyIds.has(sp)));
      const loot = ents.filter((e) => e.kind === 'loot');
      const { min, max } = all.districts.find((d) => d.id === 'branch')!.lootValue;
      expect(loot.length, room.id).toBe(count((sp) => sp === 'loot'));
      for (const l of loot) expect(l.value! >= min && l.value! <= max, `${room.id} ${l.id}`).toBe(true);
      expect(s.stats.lootAvailable, room.id).toBe(loot.reduce((sum, l) => sum + l.value!, 0));
      for (const e of enemies) expect(e.intent, `${room.id} ${e.id}`).toBeDefined();
      for (let i = 0; i < 5; i++) s = step(s, legalActions(s, p)[0]!, p).state;
    }
  });

  it('grace mode gives 4 hearts', () => {
    expect(newHeist(pack, opts(1, { graceMode: true })).player.hearts).toBe(4);
  });

  it('is deterministic per seed and picks among start rooms by seed', () => {
    expect(newHeist(pack, opts(5))).toEqual(newHeist(pack, opts(5)));
    const two = packWithRooms(['#####', '#P..#', '#####'], ['######', '#P...#', '######']);
    const widths = new Set(Array.from({ length: 30 }, (_, i) => newHeist(two, opts(i)).grid.width));
    expect(widths).toEqual(new Set([5, 6]));
  });

  it('throws on an unknown district or tool', () => {
    expect(() => newHeist(pack, opts(1, { districtId: 'nope' }))).toThrow(/district/);
    expect(() => newHeist(pack, opts(1, { loadout: ['nope'] }))).toThrow(/tool/);
  });
});

describe('moves (max 3 steps per turn)', () => {
  it('a 3-step move is legal', () => {
    const s = newHeist(pack, opts(1));
    const { state } = step(s, { kind: 'move', path: moveRight(playerPos(s), 3) }, pack);
    expect(playerPos(state)).toEqual({ x: 3, y: 3 });
    expect(state.player.movesLeft).toBe(0);
  });

  it('a 4-step move in one turn is rejected', () => {
    const s = newHeist(pack, opts(1));
    expect(() => step(s, { kind: 'move', path: moveRight(playerPos(s), 4) }, pack)).toThrow(IllegalActionError);
  });

  it('moves may be split, but the turn total is still 3', () => {
    const s0 = newHeist(pack, opts(1));
    const s1 = step(s0, { kind: 'move', path: moveRight(playerPos(s0), 2) }, pack).state;
    expect(s1.player.movesLeft).toBe(1);
    expect(() => step(s1, { kind: 'move', path: moveRight(playerPos(s1), 2) }, pack)).toThrow(/steps/);
    const s2 = step(s1, { kind: 'move', path: moveRight(playerPos(s1), 1) }, pack).state;
    expect(playerPos(s2)).toEqual({ x: 3, y: 3 });
    expect(() => step(s2, { kind: 'move', path: moveRight(playerPos(s2), 1) }, pack)).toThrow(IllegalActionError);
  });

  it('endTurn resets moves and the action, and advances the turn', () => {
    const s0 = newHeist(pack, opts(1));
    const s1 = step(s0, { kind: 'move', path: moveRight(playerPos(s0), 3) }, pack).state;
    const s2 = step(s1, { kind: 'endTurn' }, pack).state;
    expect(s2.turn).toBe(2);
    expect(s2.phase).toBe('player');
    expect(s2.player.movesLeft).toBe(3);
    expect(s2.player.actionUsed).toBe(false);
    expect(s2.stats.turns).toBe(1);
  });

  it('walls are not walkable', () => {
    const s = newHeist(pack, opts(1));
    expect(() => step(s, { kind: 'move', path: [{ x: 0, y: 2 }] }, pack)).toThrow(/not walkable/);
    expect(() => step(s, { kind: 'move', path: [{ x: -1, y: 3 }] }, pack)).toThrow(/not walkable/);
    const moves = legalActions(s, pack).filter((a) => a.kind === 'move');
    expect(moves).toEqual([{ kind: 'move', path: [{ x: 1, y: 3 }] }]);
  });

  it('steps must be orthogonally adjacent and the path non-empty', () => {
    const s = newHeist(pack, opts(1));
    expect(() => step(s, { kind: 'move', path: [{ x: 2, y: 3 }] }, pack)).toThrow(/adjacent/);
    expect(() => step(s, { kind: 'move', path: [{ x: 1, y: 3 }, { x: 2, y: 4 }] }, pack)).toThrow(/adjacent/);
    expect(() => step(s, { kind: 'move', path: [] }, pack)).toThrow(/empty/);
  });

  it('the player cannot walk onto an enemy', () => {
    const p = packWithRooms(['#####', '#Pg.#', '#...#', '#####']);
    const s = newHeist(p, opts(1));
    expect(() => step(s, { kind: 'move', path: [{ x: 2, y: 1 }] }, p)).toThrow(/occupied/);
  });
});

describe('one non-move action per turn', () => {
  const twoLoot = packWithRooms(['#####', '#$P$#', '#...#', '#####']);

  it('a second non-move action in a turn is rejected', () => {
    const s0 = newHeist(twoLoot, opts(1));
    const loot = Object.values(s0.entities).filter((e) => e.kind === 'loot');
    expect(loot).toHaveLength(2);
    const [a, b] = loot as [(typeof loot)[0], (typeof loot)[0]];
    const { state: s1, events } = step(s0, { kind: 'pickup', targetId: a.id }, twoLoot);
    expect(s1.player.actionUsed).toBe(true);
    expect(s1.entities[a.id]).toBeUndefined();
    expect(s1.player.carriedValue).toBe(a.value);
    expect(events).toContainEqual({ kind: 'lootTaken', entityId: a.id, value: a.value });
    expect(() => step(s1, { kind: 'pickup', targetId: b.id }, twoLoot)).toThrow(/action/);
    expect(legalActions(s1, twoLoot).some((x) => x.kind === 'pickup')).toBe(false);
    // moves are still allowed after the action
    expect(step(s1, { kind: 'move', path: [{ x: 2, y: 2 }] }, twoLoot).state.player.movesLeft).toBe(2);
    // next turn the action is available again
    const s2 = step(s1, { kind: 'endTurn' }, twoLoot).state;
    expect(step(s2, { kind: 'pickup', targetId: b.id }, twoLoot).state.player.carriedValue).toBe(
      (a.value ?? 0) + (b.value ?? 0),
    );
  });

  it('pickup needs the loot within 1 tile', () => {
    const s = newHeist(pack, opts(1));
    const loot = Object.values(s.entities).find((e) => e.kind === 'loot')!;
    expect(() => step(s, { kind: 'pickup', targetId: loot.id }, pack)).toThrow(/reach/);
  });

  it('unimplemented actions are rejected, not silently ignored', () => {
    const s = newHeist(pack, opts(1));
    expect(() => step(s, { kind: 'openVault' }, pack)).toThrow(IllegalActionError);
  });
});

describe('illegal actions', () => {
  it('throw IllegalActionError carrying the reason; checkAction returns the same reason', () => {
    const s = newHeist(pack, opts(1));
    const bad: Action = { kind: 'move', path: [{ x: 0, y: 2 }] };
    const reason = checkAction(s, bad, pack);
    expect(reason).toMatch(/not walkable/);
    try {
      step(s, bad, pack);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(IllegalActionError);
      expect((e as IllegalActionError).message).toContain(reason!);
      expect((e as IllegalActionError).action).toEqual(bad);
    }
    expect(checkAction(s, { kind: 'endTurn' }, pack)).toBeNull();
  });

  it('every action from legalActions is accepted by step', () => {
    const s = newHeist(pack, opts(3));
    for (const a of legalActions(s, pack)) expect(checkAction(s, a, pack)).toBeNull();
  });
});

describe('pathTo', () => {
  it('finds a shortest walkable path within movesLeft, or null', () => {
    const s = newHeist(pack, opts(1));
    expect(pathTo(s, { x: 2, y: 3 })).toEqual([{ x: 1, y: 3 }, { x: 2, y: 3 }]);
    expect(pathTo(s, { x: 5, y: 3 })).toBeNull(); // 5 steps away
    expect(pathTo(s, { x: 0, y: 2 })).toBeNull(); // wall
  });
});

describe('purity and determinism', () => {
  function randomPlay(seed: number, turns: number): { states: GameState[]; actions: Action[] } {
    const rng = createRng(seed ^ 0x5eed);
    let s = newHeist(pack, opts(seed));
    const states = [s];
    const actions: Action[] = [];
    while (s.turn <= turns && s.phase === 'player') {
      const legal = legalActions(s, pack);
      const a = legal[rng.int(0, legal.length - 1)]!;
      actions.push(a);
      s = step(s, a, pack).state;
      states.push(s);
    }
    return { states, actions };
  }

  it('same seed + same actions ⇒ identical state and events', () => {
    for (const seed of [1, 2, 99]) {
      const { actions } = randomPlay(seed, 10);
      let a = newHeist(pack, opts(seed));
      let b = newHeist(pack, opts(seed));
      for (const act of actions) {
        const ra = step(a, act, pack);
        const rb = step(b, act, pack);
        expect(ra.events).toEqual(rb.events);
        a = ra.state;
        b = rb.state;
      }
      expect(a).toEqual(b);
    }
  });

  it('step never mutates its input state', () => {
    const { states, actions } = randomPlay(7, 8);
    states.slice(0, -1).forEach((s, i) => {
      const before = structuredClone(s);
      deepFreeze(s);
      step(s, actions[i]!, pack); // would throw on a frozen-object write
      expect(s).toEqual(before);
    });
  });

  it('a rejected action leaves the input untouched', () => {
    const s = deepFreeze(newHeist(pack, opts(1)));
    const before = structuredClone(s);
    expect(() => step(s, { kind: 'move', path: moveRight(playerPos(s), 4) }, pack)).toThrow();
    expect(s).toEqual(before);
  });

  it('engine object exposes the EngineApi', () => {
    const s = engine.newHeist(pack, opts(1));
    expect(engine.legalActions(s, pack).length).toBeGreaterThan(0);
    expect(engine.step(s, { kind: 'endTurn' }, pack).state.turn).toBe(2);
    expect(engine.heistResult(s)).toBeNull();
  });
});
