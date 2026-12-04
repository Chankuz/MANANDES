/** newHeist: build the starting GameState for a heist. Pure and deterministic per seed. */
import { applyCountermeasures } from './countermeasures';
import { initEnemies, planIntents } from './enemies';
import { parseRoom } from './grid';
import { createRng, pick } from './rng';
import {
  CONTRACTS_VERSION,
  type ContentPack,
  type DistrictDef,
  type Entity,
  type GameState,
  type HeistOptions,
  type HeistStats,
  type RoomTemplate,
  type Rng,
} from './types';

export const PLAYER_ID = 'player';
/** Steps per turn before greed. */
export const PLAYER_MOVES_PER_TURN = 3;
export const BASE_HEARTS = 3;
export const GRACE_HEARTS = 4;

export function districtOf(pack: ContentPack, districtId: string): DistrictDef {
  const district = pack.districts.find((d) => d.id === districtId);
  if (!district) throw new Error(`unknown district '${districtId}'`);
  return district;
}

/** Greed: steps per turn = max(1, 3 - thresholds reached by the carried value). Applied at turn start. */
export function stepsPerTurn(district: DistrictDef, carriedValue: number): number {
  const reached = district.greedThresholds.filter((t) => carriedValue >= t).length;
  return Math.max(1, PLAYER_MOVES_PER_TURN - reached);
}

function roomMatches(room: RoomTemplate, districtId: string, floor: number): boolean {
  return (!room.districts || room.districts.includes(districtId)) && (!room.floors || room.floors.includes(floor));
}

/** Tier 0: a 'start'-tagged room for floor 0 of the district, falling back to any room that fits. */
function pickStartRoom(pack: ContentPack, districtId: string, rng: Rng): RoomTemplate {
  const fitting = pack.rooms.filter((r) => roomMatches(r, districtId, 0));
  const starts = fitting.filter((r) => r.tags?.includes('start'));
  const pool = starts.length ? starts : fitting;
  if (!pool.length) throw new Error(`newHeist: no room fits district '${districtId}' floor 0`);
  return pick(rng, pool);
}

function emptyStats(): HeistStats {
  return {
    turns: 0,
    roomsEntered: 1,
    routeChoices: [],
    toolUses: {},
    tagUses: {},
    noise: 0,
    timesSpotted: 0,
    timesCaught: 0,
    maxHeat: 0,
    lootTaken: 0,
    lootAvailable: 0,
    takedowns: 0,
  };
}

export function newHeist(pack: ContentPack, opts: HeistOptions): GameState {
  const district = pack.districts.find((d) => d.id === opts.districtId);
  if (!district) throw new Error(`newHeist: unknown district '${opts.districtId}'`);

  const loadout = opts.loadout.map((toolId) => {
    const tool = pack.tools.find((t) => t.id === toolId);
    if (!tool) throw new Error(`newHeist: unknown tool '${toolId}' in loadout`);
    return { toolId, usesLeft: tool.uses };
  });

  const rng = createRng(opts.seed);
  const room = pickStartRoom(pack, district.id, rng);
  const { grid, spawns } = parseRoom(room);

  const entities: Record<string, Entity> = {};
  const counters: Record<string, number> = {};
  const nextId = (base: string) => `${base}-${(counters[base] = (counters[base] ?? 0) + 1)}`;
  let lootAvailable = 0;

  for (const { spawn, pos } of spawns) {
    if (spawn === 'player') {
      if (entities[PLAYER_ID]) throw new Error(`room ${room.id}: more than one player spawn`);
      entities[PLAYER_ID] = { id: PLAYER_ID, kind: 'player', defId: 'player', pos, facing: 'E', tags: ['player'], statuses: [] };
    } else if (spawn === 'loot') {
      const id = nextId('loot');
      const value = rng.int(district.lootValue.min, district.lootValue.max);
      entities[id] = { id, kind: 'loot', defId: 'loot', pos, facing: 'S', tags: [], statuses: [], value };
      lootAvailable += value;
    } else {
      const enemy = pack.enemies.find((e) => e.id === spawn);
      const tool = pack.tools.find((t) => t.id === spawn);
      if (!enemy && !tool) throw new Error(`room ${room.id}: spawn '${spawn}' is not an enemy or tool`);
      const id = nextId(spawn);
      entities[id] = enemy
        ? { id, kind: 'enemy', defId: spawn, pos, facing: 'S', tags: [...enemy.tags], statuses: [], awareness: 'unaware' }
        : { id, kind: 'object', defId: spawn, pos, facing: 'S', tags: [...tool!.tags], statuses: [] };
    }
  }
  if (!entities[PLAYER_ID]) throw new Error(`room ${room.id}: no player spawn ('P')`);

  const state: GameState = {
    contractsVersion: CONTRACTS_VERSION,
    seed: opts.seed,
    rngState: 0,
    districtId: district.id,
    floor: 0,
    room: 0,
    turn: 1,
    phase: 'player',
    grid,
    entities,
    tileEffects: [],
    player: {
      entityId: PLAYER_ID,
      hearts: opts.graceMode ? GRACE_HEARTS : BASE_HEARTS,
      maxHearts: opts.graceMode ? GRACE_HEARTS : BASE_HEARTS,
      movesLeft: stepsPerTurn(district, 0),
      actionUsed: false,
      loadout,
      carriedValue: 0,
    },
    heat: 0,
    escapeTurnsLeft: null,
    activeCountermeasures: [...opts.countermeasures],
    stats: { ...emptyStats(), lootAvailable },
  };

  applyCountermeasures(state, pack, rng, nextId, opts.favoriteRoutes);
  initEnemies(state, pack, rng);
  state.rngState = rng.state();
  planIntents(state, pack, []);
  return state;
}
