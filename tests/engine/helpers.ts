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
  return validateContentPack({ ...basePack(), rooms });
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
