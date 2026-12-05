/**
 * The heist's room plan: `district.floors` floors × `roomsPerFloor` rooms, as room template ids.
 * Derived from the seed alone (its own RNG stream), so it never needs storing in GameState and
 * player actions cannot change it.
 * - floor 0 room 0: a 'start'-tagged room;
 * - the last room of the last floor: a 'vault'-tagged room if the content has one (else a normal
 *   room — the heist then simply has no vault; opening it is optional anyway);
 * - other rooms: 'normal' rooms (not start/vault), never the same room twice in a row.
 * Rooms are matched on district, then floor; if no room lists that floor, any district room is used.
 */
import { createRng, pick } from './rng';
import type { ContentPack, RoomTemplate } from './types';

/** Salt so the plan stream differs from the state RNG for the same seed. */
const PLAN_SALT = 0x2545f491;

export type HeistPlan = string[][];

export function heistPlan(pack: ContentPack, districtId: string, seed: number): HeistPlan {
  const district = pack.districts.find((d) => d.id === districtId);
  if (!district) throw new Error(`heistPlan: unknown district '${districtId}'`);
  const rng = createRng((seed ^ PLAN_SALT) >>> 0);
  const inDistrict = pack.rooms.filter((r) => !r.districts || r.districts.includes(districtId));
  if (inDistrict.length === 0) throw new Error(`heistPlan: no room fits district '${districtId}'`);

  const onFloor = (rooms: RoomTemplate[], f: number) => {
    const fit = rooms.filter((r) => !r.floors || r.floors.includes(f));
    return fit.length ? fit : rooms;
  };
  const tagged = (rooms: RoomTemplate[], tag: 'start' | 'vault') => rooms.filter((r) => r.tags?.includes(tag));
  const plain = (rooms: RoomTemplate[]) => rooms.filter((r) => !r.tags?.includes('start') && !r.tags?.includes('vault'));
  const firstNonEmpty = (...pools: RoomTemplate[][]) => pools.find((p) => p.length > 0)!;

  const plan: HeistPlan = [];
  let previous: string | undefined;
  for (let f = 0; f < district.floors; f++) {
    const count = rng.int(district.roomsPerFloor.min, district.roomsPerFloor.max);
    const floorRooms = onFloor(inDistrict, f);
    const ids: string[] = [];
    for (let r = 0; r < count; r++) {
      const isFirst = f === 0 && r === 0;
      const isLast = f === district.floors - 1 && r === count - 1;
      let pool = isFirst
        ? firstNonEmpty(tagged(floorRooms, 'start'), tagged(inDistrict, 'start'), floorRooms)
        : isLast
          ? firstNonEmpty(tagged(floorRooms, 'vault'), tagged(inDistrict, 'vault'), plain(floorRooms), floorRooms)
          : firstNonEmpty(plain(floorRooms), floorRooms);
      if (pool.length > 1) pool = pool.filter((room) => room.id !== previous);
      const room = pick(rng, pool);
      ids.push(room.id);
      previous = room.id;
    }
    plan.push(ids);
  }
  return plan;
}

export function isFinalRoom(plan: HeistPlan, floor: number, room: number): boolean {
  return floor === plan.length - 1 && room === (plan.at(-1)?.length ?? 0) - 1;
}
