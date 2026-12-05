/**
 * Loading a room of the heist plan into the state: grid, spawns (player moved to 'P', loot rolled
 * from the district's lootValue, enemies, objects), countermeasures, patrols and first intents.
 * Shared by newHeist (room 0) and the room-to-room transition. Mutates `state`.
 *
 * Entity ids are unique across the heist: room f0r0 uses "<base>-<n>", later rooms
 * "f<floor>r<room>-<base>-<n>".
 */
import { applyCountermeasures } from './countermeasures';
import { initEnemies, planIntents } from './enemies';
import { parseRoom } from './grid';
import { heistPlan, isFinalRoom } from './plan';
import type { ContentPack, Entity, GameEvent, GameState, Rng, Vec2 } from './types';

/**
 * The district boss (DistrictDef.bossId) guards the final room of the plan: it appears on the free
 * floor tile nearest the vault (else the exit) that is at least 4 tiles from the player — unless the
 * room template already placed it (e.g. legend 'A'): there is only ever one boss.
 */
function spawnBoss(state: GameState, pack: ContentPack, bossId: string | undefined, nextId: (base: string) => string): void {
  if (!bossId || !isFinalRoom(heistPlan(pack, state.districtId, state.seed), state.floor, state.room)) return;
  if (Object.values(state.entities).some((e) => e.defId === bossId)) return;
  const def = pack.enemies.find((e) => e.id === bossId);
  if (!def) throw new Error(`district ${state.districtId}: unknown boss '${bossId}'`);
  const { grid } = state;
  const at = (i: number): Vec2 => ({ x: i % grid.width, y: Math.floor(i / grid.width) });
  const anchors = grid.tiles.flatMap((t, i) => (t === 'vault' ? [at(i)] : []));
  const goals = anchors.length ? anchors : grid.tiles.flatMap((t, i) => (t === 'exit' ? [at(i)] : []));
  const me = state.entities[state.player.entityId]!.pos;
  const dist = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const spots = grid.tiles
    .flatMap((t, i) => (t === 'floor' ? [at(i)] : []))
    .filter((p) => dist(p, me) >= 4 && !Object.values(state.entities).some((e) => e.pos.x === p.x && e.pos.y === p.y))
    .sort((a, b) => Math.min(...goals.map((g) => dist(a, g))) - Math.min(...goals.map((g) => dist(b, g))) || a.y - b.y || a.x - b.x);
  const pos = spots[0];
  if (!pos) return;
  const id = nextId(def.id);
  state.entities[id] = { id, kind: 'enemy', defId: def.id, pos: { ...pos }, facing: 'S', tags: [...def.tags], statuses: [], awareness: 'unaware' };
}

export function loadRoom(
  state: GameState,
  pack: ContentPack,
  rng: Rng,
  roomId: string,
  events: GameEvent[],
): void {
  const room = pack.rooms.find((r) => r.id === roomId);
  if (!room) throw new Error(`unknown room '${roomId}'`);
  const district = pack.districts.find((d) => d.id === state.districtId);
  if (!district) throw new Error(`unknown district '${state.districtId}'`);
  const { grid, spawns } = parseRoom(room);

  const prefix = state.floor === 0 && state.room === 0 ? '' : `f${state.floor}r${state.room}-`;
  const counters: Record<string, number> = {};
  const nextId = (base: string) => `${prefix}${base}-${(counters[base] = (counters[base] ?? 0) + 1)}`;

  const playerId = state.player.entityId;
  const player: Entity = state.entities[playerId] ?? { id: playerId, kind: 'player', defId: 'player', pos: { x: 0, y: 0 }, facing: 'E', tags: ['player'], statuses: [] };
  const entities: Record<string, Entity> = {};
  let placedPlayer = false;

  for (const { spawn, pos } of spawns) {
    if (spawn === 'player') {
      if (placedPlayer) throw new Error(`room ${room.id}: more than one player spawn`);
      placedPlayer = true;
      entities[playerId] = { ...player, pos, statuses: [] };
    } else if (spawn === 'loot') {
      const id = nextId('loot');
      const value = rng.int(district.lootValue.min, district.lootValue.max);
      entities[id] = { id, kind: 'loot', defId: 'loot', pos, facing: 'S', tags: [], statuses: [], value };
      state.stats.lootAvailable += value;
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
  if (!placedPlayer) throw new Error(`room ${room.id}: no player spawn ('P')`);

  state.grid = grid;
  state.entities = entities;
  state.tileEffects = [];
  spawnBoss(state, pack, district.bossId, nextId);
  applyCountermeasures(state, pack, rng, nextId, state.favoriteRoutes ?? []);
  initEnemies(state, pack, rng);
  planIntents(state, pack, events);
}
