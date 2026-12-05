import { loadContentPack } from '../../src/content';
import { validateContentPack } from '../../src/content/schema';
import type { ContentPack, GameState, HeistOptions, RoomTemplate } from '../../src/core/types';

export function basePack(): ContentPack {
  return loadContentPack();
}

/** The real content pack, but with only the given rooms (each made a branch start room). */
export function packWithRooms(...rows: string[][]): ContentPack {
  const rooms: RoomTemplate[] = rows.map((r, i) => ({
    id: `testRoom${i}`,
    rows: r,
    floors: [0],
    districts: ['branch'],
    tags: ['start'],
  }));
  return validateContentPack({ ...basePack(), rooms, districts: singleRoomDistricts() });
}

/**
 * Layout tests are single-room heists: the one room is both the start and the final room. They test
 * other mechanics, so the district boss is removed (otherwise it would spawn in every fixture room);
 * the boss has its own suite (boss.test.ts) with its own packs.
 */
export function singleRoomDistricts() {
  return basePack().districts.map(({ bossId: _boss, ...d }) => ({ ...d, floors: 1, roomsPerFloor: { min: 1, max: 1 } }));
}

/**
 * Fixed test layout, independent of src/content/rooms.json (content may change at any time).
 * Player spawns at (0,3) on the entry tile, (0,2)/(0,4) are walls; guard mid-corridor at (3,2);
 * one loot at (7,4).
 */
export const LOBBY_FIXTURE = [
  '###########',
  '#.........#',
  '#..g......#',
  'P.........>',
  '#......$..#',
  '#.........#',
  '###########',
];

export const lobbyPack = (): ContentPack => packWithRooms(LOBBY_FIXTURE);

/** The real content pack with every room made a branch floor-0 start room (or only the named ones). */
export function realRoomsAsStarts(...ids: string[]): ContentPack {
  const base = basePack();
  const picked = ids.length ? base.rooms.filter((r) => ids.includes(r.id)) : base.rooms;
  if (ids.length && picked.length !== ids.length) throw new Error(`missing room(s): ${ids.join(', ')}`);
  const rooms = picked.map((r) => ({ ...r, floors: [0], districts: ['branch'], tags: ['start' as const] }));
  return validateContentPack({ ...base, rooms });
}

export function opts(seed: number, extra: Partial<HeistOptions> = {}): HeistOptions {
  return { seed, districtId: 'branch', loadout: ['chickens'], countermeasures: [], ...extra };
}

/** Recursively freezes an object so any in-place mutation throws (tests run in strict mode). */
export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

export function playerPos(state: GameState) {
  const p = state.entities[state.player.entityId];
  if (!p) throw new Error('no player entity');
  return p.pos;
}
