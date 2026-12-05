import { describe, expect, it } from 'vitest';
import { checkAction, heistPlan, legalActions, newHeist, step } from '../../src/core';
import { manhattan, samePos } from '../../src/core/grid';
import { createRng } from '../../src/core/rng';
import { validateContentPack } from '../../src/content/schema';
import type { Action, ContentPack, EnemyDef, Entity, GameEvent, GameState, Intent, Vec2 } from '../../src/core/types';
import { basePack, opts } from './helpers';
import { enemyDef } from './rules/fixtures';

/** Test fixture until K-13 adds the real 'auditor' def. Tagged 'guard' so rule #8 (rake) applies. */
const auditor = enemyDef('testAuditor', {
  tags: ['guard', 'boss'],
  behaviour: 'boss',
  sightRange: 4,
  hearingRange: 4,
  speed: 1,
  heatOnSpot: 15,
  params: { stampCount: 3, stampCooldown: 2, stampTurns: 2, stampRange: 5 },
});

/** One-room heist (the room is also the final room) with the boss spawned by district.bossId, or placed by legend 'A'. */
function bossPack(
  rows: string[],
  { bossId = true, legend = {}, enemies = [] }: { bossId?: boolean; legend?: Record<string, { tile: 'floor'; spawn: string }>; enemies?: EnemyDef[] } = {},
): ContentPack {
  const base = basePack();
  return validateContentPack({
    ...base,
    enemies: [...base.enemies, auditor, ...enemies],
    rooms: [{ id: 'bossRoom', rows, legend: { A: { tile: 'floor', spawn: 'testAuditor' }, ...legend }, floors: [0], districts: ['branch'], tags: ['start', 'vault'] }],
    // the real district has bossId 'auditor' (K-13): replace it with the fixture, or drop it
    districts: base.districts.map(({ bossId: _real, ...d }) => ({ ...d, floors: 1, roomsPerFloor: { min: 1, max: 1 }, ...(bossId ? { bossId: 'testAuditor' } : {}) })),
  });
}

const boss = (s: GameState): Entity => Object.values(s.entities).find((e) => e.defId === 'testAuditor')!;
const stamps = (s: GameState) => s.tileEffects.filter((t) => t.sourceId === 'stamp');
const end: Action = { kind: 'endTurn' };
const tool = (slot: number, x: number, y: number): Action => ({ kind: 'useTool', slot, target: { x, y } });
const fired = (events: GameEvent[], ruleId: string) => events.filter((e) => e.kind === 'ruleFired' && e.ruleId === ruleId);

// Boss placed by legend at (6,3) facing W (patrol row); player at (1,3) in its sight.
const ARENA = ['###########', '#.........#', '#.........#', 'P....A....>', '#.........#', '#.........#', '###########'];

/** First seed whose boss starts facing west (toward the player's side of ARENA). */
function westSeed(pack: ContentPack, extra = {}): number {
  const seed = Array.from({ length: 50 }, (_, i) => i).find((i) => boss(newHeist(pack, opts(i, extra))).facing === 'W');
  expect(seed).toBeDefined();
  return seed!;
}

/** Walk the player to (3,3), in the west-facing boss's sight, so it starts hunting. */
function seen(pack: ContentPack, seed: number): GameState {
  return step(newHeist(pack, opts(seed)), { kind: 'move', path: [{ x: 1, y: 3 }, { x: 2, y: 3 }, { x: 3, y: 3 }] }, pack).state;
}

/** Advance (ending turns) until the boss announces a stamp. */
function untilStamp(pack: ContentPack, s: GameState): GameState {
  for (let i = 0; i < 6 && boss(s).intent?.kind !== 'stamp'; i++) s = step(s, end, pack).state;
  expect(boss(s).intent?.kind).toBe('stamp');
  return s;
}

describe('The Auditor: stamps', () => {
  it('announces the stamped tiles (1–3) before applying them', () => {
    const pack = bossPack(ARENA, { bossId: false });
    const s = untilStamp(pack, seen(pack, westSeed(pack)));
    const intent = boss(s).intent as Extract<Intent, { kind: 'stamp' }>;
    expect(intent.tiles.length).toBeGreaterThanOrEqual(1);
    expect(intent.tiles.length).toBeLessThanOrEqual(3);
    expect(stamps(s)).toEqual([]); // shown, not yet applied
    const me = s.entities.player!.pos;
    for (const t of intent.tiles) expect(manhattan(t, me)).toBeLessThanOrEqual(2); // fences the player in

    const { state, events } = step(s, end, pack);
    expect(stamps(state).map((t) => t.pos)).toEqual(intent.tiles.filter((t) => !samePos(t, me)));
    for (const t of stamps(state)) expect(t).toMatchObject({ blocksMovement: true, turnsLeft: 2, sourceId: 'stamp' });
    expect(events.filter((e) => e.kind === 'tileEffectAdded')).toHaveLength(stamps(state).length);
  });

  it('a stamped tile blocks movement for exactly 2 player turns', () => {
    const pack = bossPack(ARENA, { bossId: false });
    let s = step(untilStamp(pack, seen(pack, westSeed(pack))), end, pack).state;
    const tile = stamps(s)[0]!.pos;
    const me = s.entities.player!.pos;
    expect(manhattan(tile, me)).toBe(1);
    const onto: Action = { kind: 'move', path: [tile] };
    expect(checkAction(s, onto, pack)).toMatch(/not walkable|occupied/); // turn 1 after the stamp
    // keep the player still (and out of the boss's reach) for the test: freeze the boss
    s = step(s, end, pack).state;
    s.entities[boss(s).id]!.statuses = [{ kind: 'knockedOut', turnsLeft: 0 }]; // test setup
    expect(checkAction(s, onto, pack)).toMatch(/not walkable|occupied/); // turn 2
    const r = step(s, end, pack);
    expect(r.events).toContainEqual({ kind: 'tileEffectRemoved', pos: tile, sourceId: 'stamp' });
    expect(checkAction(r.state, onto, pack)).toBeNull(); // turn 3: free again
  });

  it('a lured Auditor stamps around the lure — its own path — and gets stuck', () => {
    // scarecrow planted between player and boss: the boss stares at it (lure) and stamps around it
    const pack = bossPack(ARENA, { bossId: false });
    const loadout = { loadout: ['scarecrow'] };
    let s = newHeist(pack, opts(westSeed(pack, loadout), loadout));
    s = step(s, tool(0, 2, 3), pack).state; // boss at (5,3) facing W sees it
    expect(boss(s).statuses.some((st) => st.kind === 'lured')).toBe(true);
    s = untilStamp(pack, s);
    const sc = Object.values(s.entities).find((e) => e.defId === 'scarecrow')!;
    const b = boss(s);
    const intent = b.intent as Extract<Intent, { kind: 'stamp' }>;
    for (const t of intent.tiles) expect(manhattan(t, sc.pos)).toBeLessThanOrEqual(2);
    // it stamps the very tile between itself and the scarecrow: its own path
    expect(intent.tiles.some((t) => t.y === 3 && t.x > sc.pos.x && t.x < b.pos.x)).toBe(true);
  });
});

describe('The Auditor: knock-out path (mud slide, then the rake from behind)', () => {
  it('a stunned enemy counts as unaware for rules: rake from behind knocks the alert boss out', () => {
    const rows = ['#######', '#.....#', '#..A..#', '#..P..#', '#######'];
    const pack = bossPack(rows, { bossId: false });
    const s0 = newHeist(pack, opts(1, { loadout: ['rake'] }));
    const b = boss(s0);
    // test setup: the boss faces N (player behind it), alert and dazed
    Object.assign(s0.entities[b.id]!, { facing: 'N', awareness: 'alert', statuses: [{ kind: 'stunned', turnsLeft: 1 }] });
    const { state, events } = step(s0, tool(0, 3, 2), pack);
    expect(fired(events, 'rakeFromBehind')).toHaveLength(1);
    expect(boss(state).statuses.some((st) => st.kind === 'knockedOut')).toBe(true);

    // without the stun, an alert boss hit from behind is a failed rake (rule #8 as before)
    const s1 = newHeist(pack, opts(1, { loadout: ['rake'] }));
    Object.assign(s1.entities[boss(s1).id]!, { facing: 'N', awareness: 'alert' });
    const r1 = step(s1, tool(0, 3, 2), pack);
    expect(fired(r1.events, 'rakeAwareGuard')).toHaveLength(1);
    expect(r1.state.player.hearts).toBe(2);
  });

  it('integration: mud slides the boss into a post (stunned), then a rake from behind knocks it out', () => {
    // boss at (1,2) patrols row 2 eastward (speed 1); a post stands at (4,2); player starts at (1,4)
    const post = enemyDef('testPost', { tags: ['staff'], behaviour: 'stationaryAlarm', speed: 0, sightRange: 0 });
    const rows = ['#########', '#.......#', '#A..x...#', '#.......#', '#P......#', '#########'];
    const pack = bossPack(rows, { bossId: false, legend: { x: { tile: 'floor', spawn: 'testPost' } }, enemies: [post] });
    let s = newHeist(pack, opts(1, { loadout: ['mudBucket', 'rake'] }));
    expect(boss(s)).toMatchObject({ pos: { x: 1, y: 2 }, facing: 'E' });
    s = step(s, { kind: 'move', path: [{ x: 1, y: 3 }] }, pack).state;
    s = step(s, tool(0, 2, 2), pack).state; // thrown east: mud on (2,2), (3,2), (4,2)
    expect(s.tileEffects.filter((t) => t.tags.includes('slippery')).map((t) => t.pos)).toEqual([{ x: 2, y: 2 }, { x: 3, y: 2 }, { x: 4, y: 2 }]);
    const r1 = step(s, end, pack); // boss steps onto (2,2) → slides east → hits the post at (4,2)
    expect(fired(r1.events, 'mudSlides')).toHaveLength(1);
    s = r1.state;
    expect(boss(s)).toMatchObject({ pos: { x: 3, y: 2 }, facing: 'E' });
    expect(boss(s).statuses.some((st) => st.kind === 'stunned')).toBe(true);
    // step in behind it (west) and rake
    s = step(s, { kind: 'move', path: [{ x: 2, y: 3 }, { x: 2, y: 2 }] }, pack).state;
    const r2 = step(s, tool(1, 3, 2), pack);
    expect(fired(r2.events, 'rakeFromBehind')).toHaveLength(1);
    expect(boss(r2.state).statuses.some((st) => st.kind === 'knockedOut')).toBe(true);
    expect(r2.state.stats.takedowns).toBe(1);
  });
});

describe('The Auditor: where it appears', () => {
  const vaultRoom = ['###########', '#.........#', '#....V....#', 'P.........>', '#.........#', '###########'];

  it('spawns in the final room when district.bossId is set, near the vault, away from the player', () => {
    const pack = bossPack(vaultRoom);
    const s = newHeist(pack, opts(1));
    const b = boss(s);
    expect(b).toBeDefined();
    expect(manhattan(b.pos, { x: 5, y: 2 })).toBeLessThanOrEqual(2);
    expect(manhattan(b.pos, s.entities.player!.pos)).toBeGreaterThanOrEqual(4);
    expect(b.intent).toBeDefined();
  });

  it('no bossId → no boss; and never outside the final room', () => {
    expect(boss(newHeist(bossPack(vaultRoom, { bossId: false }), opts(1)))).toBeUndefined();
    const base = bossPack(vaultRoom);
    const twoRooms = validateContentPack({
      ...base,
      rooms: [{ ...base.rooms[0]!, id: 'first', tags: ['start'] }, { ...base.rooms[0]!, id: 'last', tags: ['vault'] }],
      districts: base.districts.map((d) => ({ ...d, roomsPerFloor: { min: 2, max: 2 } })),
    });
    expect(heistPlan(twoRooms, 'branch', 1)[0]).toEqual(['first', 'last']);
    expect(boss(newHeist(twoRooms, opts(1)))).toBeUndefined();
  });
});

describe('The Auditor: soak', () => {
  it('100 seeds of random play in the boss room: no errors, deterministic, stamps always expire', () => {
    const pack = bossPack(['###########', '#....$....#', '#....V....#', 'P.........>', '#..$......#', '###########']);
    for (let seed = 1; seed <= 100; seed++) {
      const run = () => {
        const r = createRng(seed * 13 + 5);
        let s = newHeist(pack, opts(seed, { loadout: ['scarecrow', 'mudBucket', 'rake'] }));
        for (let n = 0; n < 80 && s.phase === 'player'; n++) {
          const legal = legalActions(s, pack);
          s = step(s, legal[r.int(0, legal.length - 1)]!, pack).state;
          for (const t of stamps(s)) expect(t.turnsLeft).toBeGreaterThan(0);
          expect(stamps(s).some((t: { pos: Vec2 }) => samePos(t.pos, s.entities.player!.pos))).toBe(false);
        }
        return s;
      };
      expect(run()).toEqual(run());
    }
  });
});

describe('[E-13b] real content (K-13): one Auditor per heist', () => {
  it("vault rooms that place 'A' themselves plus district.bossId still give exactly one Auditor", () => {
    const base = basePack();
    const vaultRooms = base.rooms.filter((r) => r.tags?.includes('vault'));
    expect(vaultRooms.length).toBeGreaterThan(0);
    for (const room of vaultRooms) {
      const pack = validateContentPack({
        ...base,
        rooms: [{ ...room, floors: [0], tags: ['start', 'vault'] }],
        districts: base.districts.map((d) => ({ ...d, floors: 1, roomsPerFloor: { min: 1, max: 1 } })),
      });
      expect(pack.districts.find((d) => d.id === 'branch')!.bossId).toBe('auditor');
      const s = newHeist(pack, opts(1));
      expect(Object.values(s.entities).filter((e) => e.defId === 'auditor'), room.id).toHaveLength(1);
    }
  });
});
