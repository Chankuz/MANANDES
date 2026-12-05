import { describe, expect, it } from 'vitest';
import { checkAction, heistPlan, heistResult, legalActions, newHeist, pathTo, sightTiles, step } from '../../src/core';
import { DIR_VEC, addVec, isWalkable, manhattan, samePos, tileAt } from '../../src/core/grid';
import { DEFAULT_LEGEND, validateContentPack } from '../../src/content/schema';
import { DIRS, type Action, type ContentPack, type GameEvent, type GameState, type RoomTemplate, type Vec2 } from '../../src/core/types';
import { basePack, opts } from './helpers';

/** A small 2-floor district: 1–2 rooms per floor, tiny corridor rooms, one vault room. */
function towerPack(roomsPerFloor = { min: 1, max: 2 }): ContentPack {
  const base = basePack();
  const rooms: RoomTemplate[] = [
    { id: 'towerStart', rows: ['#####', 'P...>', '#####'], floors: [0], districts: ['branch'], tags: ['start'] },
    { id: 'towerHall', rows: ['#####', 'P.$.>', '#####'], floors: [0, 1], districts: ['branch'], tags: ['normal'] },
    { id: 'towerVault', rows: ['#########', 'P.......>', '#.V.....#', '#.......#', '#########'], floors: [1], districts: ['branch'], tags: ['vault'] },
  ];
  return validateContentPack({
    ...base,
    rooms,
    districts: base.districts.map((d) => (d.id === 'branch' ? { ...d, floors: 2, roomsPerFloor } : d)),
  });
}

const me = (s: GameState) => s.entities[s.player.entityId]!.pos;
const end: Action = { kind: 'endTurn' };
const walkToExit = (s: GameState, pack: ContentPack): { state: GameState; events: GameEvent[] } => {
  // corridor rooms: walk east along row 1, splitting moves by movesLeft and ending turns as needed
  let state = s;
  const events: GameEvent[] = [];
  const start = { floor: s.floor, room: s.room };
  while (state.phase === 'player' && state.floor === start.floor && state.room === start.room) {
    if (state.player.movesLeft === 0) {
      state = step(state, end, pack).state;
      continue;
    }
    const r = step(state, { kind: 'move', path: [addVec(me(state), DIR_VEC.E)] }, pack);
    events.push(...r.events);
    state = r.state;
  }
  return { state, events };
};

describe('heist plan', () => {
  it('is deterministic per seed: floors × roomsPerFloor, start room first, vault room last', () => {
    const real = basePack();
    const district = real.districts.find((d) => d.id === 'branch')!;
    for (let seed = 0; seed < 30; seed++) {
      const plan = heistPlan(real, 'branch', seed);
      expect(heistPlan(real, 'branch', seed)).toEqual(plan);
      expect(plan).toHaveLength(district.floors);
      for (const floor of plan) {
        expect(floor.length).toBeGreaterThanOrEqual(district.roomsPerFloor.min);
        expect(floor.length).toBeLessThanOrEqual(district.roomsPerFloor.max);
      }
      const first = real.rooms.find((r) => r.id === plan[0]![0])!;
      expect(first.tags).toContain('start');
      plan.forEach((floor, f) =>
        floor.forEach((id, r) => {
          if (r > 0) expect(id, `seed ${seed} f${f} r${r} repeats`).not.toBe(floor[r - 1]);
        }),
      );
    }
    const t = towerPack();
    for (let seed = 0; seed < 10; seed++) expect(heistPlan(t, 'branch', seed).at(-1)!.at(-1)).toBe('towerVault');
  });

  it('newHeist starts in the plan\'s first room; the final room always has a vault tile', () => {
    const real = basePack();
    for (let seed = 0; seed < 10; seed++) {
      const s = newHeist(real, opts(seed));
      const plan = heistPlan(real, 'branch', seed);
      expect(s.grid.width).toBe(real.rooms.find((r) => r.id === plan[0]![0])!.rows[0]!.length);
    }
  });
});

describe('room to room', () => {
  it("reaching '>' in a non-final room: roomCleared, next room loaded, the player keeps hearts/loot/heat/moves", () => {
    const pack = towerPack({ min: 2, max: 2 });
    const s0 = newHeist(pack, opts(1));
    const s1 = step(s0, { kind: 'move', path: [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }] }, pack).state;
    const s2 = step(s1, end, pack).state;
    s2.heat = 30; // test setup
    const { state, events } = step(s2, { kind: 'move', path: [{ x: 4, y: 1 }] }, pack);
    expect(events).toContainEqual({ kind: 'roomCleared', nextFloor: 0, nextRoom: 1 });
    expect(state.floor).toBe(0);
    expect(state.room).toBe(1);
    expect(state.phase).toBe('player');
    expect(tileAt(state.grid, me(state))).toBe('entry');
    expect(state.player.hearts).toBe(3);
    expect(state.heat).toBe(30);
    expect(state.player.movesLeft).toBe(2);
    expect(state.stats.roomsEntered).toBe(2);
    expect(state.tileEffects).toEqual([]);
  });

  it('entity ids stay unique across rooms', () => {
    const pack = towerPack({ min: 2, max: 2 });
    let s = newHeist(pack, opts(2));
    const seen = new Set(Object.keys(s.entities).filter((id) => id !== 'player'));
    while (s.phase === 'player' && !(s.floor === 1 && s.room === 1)) {
      s = walkToExit(s, pack).state;
      for (const id of Object.keys(s.entities)) {
        if (id === 'player') continue;
        expect(seen.has(id), id).toBe(false);
        seen.add(id);
      }
    }
  });
});

/** Walk to the final room. */
function toFinalRoom(pack: ContentPack, seed: number): GameState {
  let s = newHeist(pack, opts(seed));
  const plan = heistPlan(pack, 'branch', seed);
  while (s.phase === 'player' && !(s.floor === plan.length - 1 && s.room === plan.at(-1)!.length - 1)) s = walkToExit(s, pack).state;
  return s;
}

describe('vault and escape', () => {
  it('openVault needs the vault next to you, once: escape countdown + vault loot', () => {
    const pack = towerPack();
    let s = toFinalRoom(pack, 3);
    expect(checkAction(s, { kind: 'openVault' }, pack)).toMatch(/vault/);
    // vault at (2,2): stand on (2,1)
    while (!samePos(me(s), { x: 2, y: 1 })) {
      if (s.player.movesLeft === 0) s = step(s, end, pack).state;
      else s = step(s, { kind: 'move', path: [addVec(me(s), DIR_VEC.E)] }, pack).state;
    }
    if (s.player.actionUsed) s = step(s, end, pack).state;
    expect(legalActions(s, pack)).toContainEqual({ kind: 'openVault' });
    const before = s.player.carriedValue;
    const { state, events } = step(s, { kind: 'openVault' }, pack);
    expect(events).toContainEqual({ kind: 'vaultOpened', escapeTurns: 7 });
    expect(state.escapeTurnsLeft).toBe(7);
    expect(state.player.carriedValue).toBeGreaterThan(before);
    expect(state.player.carriedValue).toBe(state.stats.lootTaken);
    expect(state.player.actionUsed).toBe(true);
    const next = step(state, end, pack).state;
    expect(next.escapeTurnsLeft).toBe(6);
    expect(checkAction(next, { kind: 'openVault' }, pack)).toMatch(/already open/);
  });

  it('the countdown running out means the heist is lost; reinforcements arrive meanwhile', () => {
    const pack = towerPack();
    let s = toFinalRoom(pack, 3);
    while (!samePos(me(s), { x: 2, y: 1 })) {
      if (s.player.movesLeft === 0) s = step(s, end, pack).state;
      else s = step(s, { kind: 'move', path: [addVec(me(s), DIR_VEC.E)] }, pack).state;
    }
    if (s.player.actionUsed) s = step(s, end, pack).state;
    s = step(s, { kind: 'openVault' }, pack).state;
    let spawned = 0;
    for (let i = 0; i < 7 && s.phase === 'player'; i++) {
      // stand still (ending turns) until the alarm runs out
      const r = step(s, end, pack);
      spawned += r.events.filter((e) => e.kind === 'spawned' && e.entity.kind === 'enemy').length;
      s = r.state;
    }
    expect(s.phase).toBe('lost');
    expect(heistResult(s)?.outcome).toBe('caught');
    expect(spawned).toBeGreaterThan(0);
  });

  it("the final room's exit ends the heist: escaped with the loot (vault optional)", () => {
    const pack = towerPack();
    const s = toFinalRoom(pack, 4);
    const { state } = walkToExit(s, pack);
    expect(state.phase).toBe('won');
    expect(heistResult(state)).toMatchObject({ outcome: 'escaped', lootValue: state.player.carriedValue });
  });
});

describe('a full heist is playable end to end (real content)', () => {
  /**
   * Cautious policy: open the vault when next to it; otherwise path to the goal (exit, or the vault
   * in the final room) avoiding danger — tiles in a sight cone or on an announced enemy path, and
   * enemy tiles plus their neighbours. If no safe path exists, take the first step only if it is
   * safe, else wait.
   */
  function play(pack: ContentPack, seed: number, flee = false): { state: GameState; turns: number; rooms: number } {
    const plan = heistPlan(pack, 'branch', seed);
    let s = newHeist(pack, opts(seed));
    const key = (p: Vec2) => `${p.x},${p.y}`;
    for (let n = 0; n < 4000 && s.phase === 'player'; n++) {
      const legal = legalActions(s, pack);
      const vault = legal.find((a) => a.kind === 'openVault');
      if (vault) {
        s = step(s, vault, pack).state;
        continue;
      }
      const danger = new Set<string>();
      for (const e of Object.values(s.entities)) {
        if (e.kind !== 'enemy' || e.statuses.some((st) => st.kind === 'knockedOut' || st.kind === 'disabled')) continue;
        for (const t of sightTiles(s, pack, e.id)) danger.add(key(t));
        if (e.intent && 'path' in e.intent) for (const t of e.intent.path) danger.add(key(t));
        for (const d of DIRS) danger.add(key(addVec(e.pos, DIR_VEC[d])));
        danger.add(key(e.pos));
      }
      const isFinal = s.floor === plan.length - 1 && s.room === plan.at(-1)!.length - 1;
      const hasVault = s.grid.tiles.includes('vault');
      const goal = (p: Vec2) =>
        isFinal && hasVault && s.escapeTurnsLeft === null
          ? DIRS.some((d) => tileAt(s.grid, addVec(p, DIR_VEC[d])) === 'vault')
          : tileAt(s.grid, p) === 'exit';
      const firstStep = (avoid: boolean): Vec2 | null => {
        const prev = new Map<string, Vec2 | null>([[key(me(s)), null]]);
        const queue = [me(s)];
        for (let i = 0; i < queue.length; i++) {
          const p = queue[i]!;
          if (i > 0 && goal(p)) {
            let c = p;
            while (prev.get(key(c)) && key(prev.get(key(c))!) !== key(me(s))) c = prev.get(key(c))!;
            return c;
          }
          for (const d of DIRS) {
            const q = addVec(p, DIR_VEC[d]);
            if (prev.has(key(q)) || !isWalkable(s.grid, q)) continue;
            if (avoid && danger.has(key(q)) && !goal(q)) continue;
            prev.set(key(q), p);
            queue.push(q);
          }
        }
        return null;
      };
      // flee (optional): if my tile is threatened, move this turn to the reachable safe tile nearest the goal
      if (flee && danger.has(key(me(s))) && s.player.movesLeft > 0) {
        const goalDist = new Map<string, number>();
        const gq: Vec2[] = [];
        s.grid.tiles.forEach((_, i) => {
          const p = { x: i % s.grid.width, y: Math.floor(i / s.grid.width) };
          if (isWalkable(s.grid, p) && goal(p)) {
            goalDist.set(key(p), 0);
            gq.push(p);
          }
        });
        for (let i = 0; i < gq.length; i++) {
          for (const d of DIRS) {
            const q = addVec(gq[i]!, DIR_VEC[d]);
            if (!goalDist.has(key(q)) && isWalkable(s.grid, q)) {
              goalDist.set(key(q), goalDist.get(key(gq[i]!))! + 1);
              gq.push(q);
            }
          }
        }
        let best: Vec2[] | null = null;
        let bestScore = Infinity;
        for (let y = me(s).y - 3; y <= me(s).y + 3; y++) {
          for (let x = me(s).x - 3; x <= me(s).x + 3; x++) {
            const p = { x, y };
            if (danger.has(key(p))) continue;
            const path = pathTo(s, p);
            const score = goalDist.get(key(p)) ?? 999;
            if (path && score < bestScore) {
              best = path;
              bestScore = score;
            }
          }
        }
        if (best) {
          s = step(s, { kind: 'move', path: best }, pack).state;
          continue;
        }
      }
      const safe = firstStep(true);
      const any = safe ?? firstStep(false);
      const next = any && (safe || !danger.has(key(any)) || goal(any)) ? any : null;
      const mv = next ? legal.find((a) => a.kind === 'move' && samePos(a.path[0]!, next)) : undefined;
      s = step(s, mv ?? { kind: 'endTurn' }, pack).state;
    }
    return { state: s, turns: s.stats.turns, rooms: s.stats.roomsEntered };
  }

  /** Real rooms with every enemy spawn turned into floor (and no district boss): isolates the heist structure. */
  function noEnemiesPack(): ContentPack {
    const base = basePack();
    const enemyIds = new Set(base.enemies.map((e) => e.id));
    const rooms = base.rooms.map((r) => {
      const legend = { ...DEFAULT_LEGEND, ...r.legend };
      const rows = r.rows.map((row) => [...row].map((ch) => (enemyIds.has(legend[ch]?.spawn ?? '') ? '.' : ch)).join(''));
      return { ...r, rows };
    });
    const districts = base.districts.map(({ bossId: _boss, ...d }) => d);
    return validateContentPack({ ...base, rooms, districts });
  }

  it('structure: with enemies removed, every seed escapes through the whole room plan', () => {
    const pack = noEnemiesPack();
    const results = Array.from({ length: 20 }, (_, i) => ({ seed: i + 1, ...play(pack, i + 1) }));
    for (const r of results) {
      expect(r.state.phase, `seed ${r.seed}`).toBe('won');
      expect(r.rooms).toBe(heistPlan(pack, 'branch', r.seed).flat().length);
      expect(heistResult(r.state)?.outcome).toBe('escaped');
    }
    const avg = (f: (r: (typeof results)[0]) => number) => (results.reduce((a, r) => a + f(r), 0) / results.length).toFixed(1);
    console.log(`[heist] structure: 20/20 escaped · avg turns ${avg((r) => r.turns)} · avg rooms ${avg((r) => r.rooms)}`);
  });

  // E-12 target was >= 10/20; measured 2/20 (cautious) and 6/20 (cautious+flee) — reported to the Lead.
  // The assertion is a regression floor on the deterministic result, not the target.
  it('difficulty (reported; regression floor): cautious bots vs the real enemies', () => {
    const pack = basePack();
    const results = Array.from({ length: 20 }, (_, i) => play(pack, i + 1));
    for (const r of results) expect(['won', 'lost']).toContain(r.state.phase);
    const won = results.filter((r) => r.state.phase === 'won').length;
    const fleeing = Array.from({ length: 20 }, (_, i) => play(pack, i + 1, true));
    const wonFleeing = fleeing.filter((r) => r.state.phase === 'won').length;
    console.log(`[heist] cautious+flee bot vs real enemies: won ${wonFleeing}/20 · avg rooms reached ${(fleeing.reduce((a, r) => a + r.rooms, 0) / 20).toFixed(1)}`);
    const avg = (f: (r: (typeof results)[0]) => number) => (results.reduce((a, r) => a + f(r), 0) / results.length).toFixed(1);
    console.log(`[heist] cautious bot vs real enemies: won ${won}/20 · avg turns ${avg((r) => r.turns)} · avg rooms reached ${avg((r) => r.rooms)}`);
    expect(wonFleeing, 'regression floor for the cautious+flee bot').toBeGreaterThanOrEqual(5);
  });
});

describe('[E-12] contracts v4 + balance levers', () => {
  const at = (s: GameState, x: number, y: number) => samePos(me(s), { x, y });

  function toVault(pack: ContentPack, seed: number): GameState {
    let s = toFinalRoom(pack, seed);
    while (!at(s, 2, 1)) {
      if (s.player.movesLeft === 0) s = step(s, end, pack).state;
      else s = step(s, { kind: 'move', path: [addVec(me(s), DIR_VEC.E)] }, pack).state;
    }
    return s.player.actionUsed ? step(s, end, pack).state : s;
  }

  it('the vault is worth DistrictDef.vaultValue; without it, 5 × lootValue.max', () => {
    const withValue = (() => {
      const p = towerPack();
      return validateContentPack({ ...p, districts: p.districts.map((d) => ({ ...d, vaultValue: 999 })) });
    })();
    const s1 = toVault(withValue, 3);
    expect(step(s1, { kind: 'openVault' }, withValue).state.player.carriedValue - s1.player.carriedValue).toBe(999);

    const without = (() => {
      const p = towerPack();
      return validateContentPack({ ...p, districts: p.districts.map(({ vaultValue: _drop, ...d }) => d) });
    })();
    const s2 = toVault(without, 3);
    const max = without.districts.find((d) => d.id === 'branch')!.lootValue.max;
    expect(step(s2, { kind: 'openVault' }, without).state.player.carriedValue - s2.player.carriedValue).toBe(5 * max);
  });

  it('HeistOptions.favoriteRoutes is kept in GameState and used in later rooms', () => {
    const base = basePack();
    const hall = ['#############', '#...........#', '#...........#', 'P...........>', '#...........#', '#...........#', '#############'];
    const pack = validateContentPack({
      ...base,
      rooms: [
        { id: 'hallA', rows: hall, floors: [0], districts: ['branch'], tags: ['start'] },
        { id: 'hallB', rows: hall, floors: [0], districts: ['branch'], tags: ['normal'] },
      ],
      districts: base.districts.map((d) => (d.id === 'branch' ? { ...d, floors: 1, roomsPerFloor: { min: 2, max: 2 } } : d)),
    });
    let s = newHeist(pack, opts(1, { countermeasures: ['routeGuards'], favoriteRoutes: ['f0r1:left'] }));
    expect(s.favoriteRoutes).toEqual(['f0r1:left']);
    expect(Object.values(s.entities).find((e) => e.defId === 'mallGuard')!.pos.y).toBe(3); // no favourite for f0r0
    // test setup: remove room 0's guard so the player can walk straight out along row 3
    delete s.entities[Object.values(s.entities).find((e) => e.defId === 'mallGuard')!.id];
    while (s.room === 0 && s.phase === 'player') s = walkToExit(s, pack).state;
    expect(s.room).toBe(1);
    const g = Object.values(s.entities).find((e) => e.defId === 'mallGuard')!;
    expect([1, 2]).toContain(g.pos.y);
  });

  it('+1 heart when a floor is cleared, capped at maxHearts', () => {
    const pack = towerPack({ min: 1, max: 1 }); // floor 0: towerStart; floor 1: towerVault
    const s0 = newHeist(pack, opts(1));
    s0.player.hearts = 1; // test setup
    const { state, events } = walkToExit(s0, pack);
    expect(events).toContainEqual({ kind: 'roomCleared', nextFloor: 1, nextRoom: 0 });
    expect(state.player.hearts).toBe(2);
    const full = walkToExit(newHeist(pack, opts(1)), pack).state;
    expect(full.player.hearts).toBe(3);
  });
});
