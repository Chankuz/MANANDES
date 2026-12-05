/** newHeist: build the starting GameState for a heist (room 0 of the seed's plan). Pure and deterministic per seed. */
import { heistPlan } from './plan';
import { createRng } from './rng';
import { loadRoom } from './rooms';
import { CONTRACTS_VERSION, type ContentPack, type DistrictDef, type GameState, type HeistOptions, type HeistStats } from './types';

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
  const plan = heistPlan(pack, district.id, opts.seed);

  const state: GameState = {
    contractsVersion: CONTRACTS_VERSION,
    seed: opts.seed,
    rngState: 0,
    districtId: district.id,
    floor: 0,
    room: 0,
    turn: 1,
    phase: 'player',
    grid: { width: 0, height: 0, tiles: [] },
    entities: {},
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
    ...(opts.favoriteRoutes ? { favoriteRoutes: [...opts.favoriteRoutes] } : {}),
    stats: emptyStats(),
  };

  loadRoom(state, pack, rng, plan[0]![0]!, []);
  state.rngState = rng.state();
  return state;
}
