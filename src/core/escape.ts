/**
 * Heist structure (E-11): moving room to room, the vault, and the escape countdown.
 *
 * - Reaching '>' in a non-final room: 'roomCleared' {nextFloor, nextRoom}, then the next room of
 *   the plan is loaded (src/core/rooms.ts). Moving to a new floor restores 1 heart (max maxHearts).
 *   The player keeps hearts, loot, loadout, heat and the
 *   rest of this turn's moves/action. The client should rebuild the scene from state on
 *   'roomCleared'; the new room's intents follow as 'intentChanged' events.
 * - Reaching '>' in the final room ends the heist: phase 'won' (escaped with what you carry).
 * - openVault (optional, the big prize): only next to a 'vault' tile, once. Adds the vault's value
 *   (DistrictDef.vaultValue, v4; else VAULT_VALUE_FACTOR × district lootValue.max), heat +VAULT_HEAT, and starts the escape
 *   countdown (district.escapeTurns). Each enemy phase ticks it down; every REINFORCE_EVERY ticks,
 *   1 + floor(heat / 50) alert guards from the district's enemy pool arrive at the room's entry.
 *   Reaching 0 = the heist is lost.
 */
import type { StepCtx } from './ctx';
import { DIR_VEC, addVec, isWalkable, manhattan, tileAt } from './grid';
import { raiseHeat } from './heat';
import { heistPlan, isFinalRoom } from './plan';
import { loadRoom } from './rooms';
import { pick } from './rng';
import { DIRS, type Entity, type GameState, type Vec2 } from './types';
import { entitiesAt, playerEntity } from './world';
import { initEnemies } from './enemies';

export const VAULT_VALUE_FACTOR = 5;
export const VAULT_HEAT = 20;
export const REINFORCE_EVERY = 2;

/** Player arrived on an exit tile: next room, or the end of the heist. */
export function reachExit(ctx: StepCtx): void {
  const { s, pack, events } = ctx;
  const plan = heistPlan(pack, s.districtId, s.seed);
  if (isFinalRoom(plan, s.floor, s.room)) {
    s.phase = 'won';
    events.push({ kind: 'phaseChanged', from: 'player', to: 'won' });
    return;
  }
  let floor = s.floor;
  let room = s.room + 1;
  if (room >= plan[floor]!.length) {
    floor += 1;
    room = 0;
  }
  events.push({ kind: 'roomCleared', nextFloor: floor, nextRoom: room });
  // [E-12] balance: clearing a floor restores one heart (capped)
  if (floor !== s.floor) s.player.hearts = Math.min(s.player.maxHearts, s.player.hearts + 1);
  s.floor = floor;
  s.room = room;
  s.stats.roomsEntered += 1;
  ctx.replan.clear();
  loadRoom(s, pack, ctx.rng, plan[floor]![room]!, events);
}

const vaultNextTo = (s: GameState, p: Vec2) => DIRS.some((d) => tileAt(s.grid, addVec(p, DIR_VEC[d])) === 'vault');

/** Why openVault is illegal (ignoring phase/actionUsed), or null. */
export function checkOpenVault(s: GameState): string | null {
  if (s.escapeTurnsLeft !== null) return 'the vault is already open';
  if (!vaultNextTo(s, playerEntity(s).pos)) return 'no vault next to you';
  return null;
}

export function applyOpenVault(ctx: StepCtx): void {
  const { s, pack, events } = ctx;
  const district = pack.districts.find((d) => d.id === s.districtId)!;
  const value = district.vaultValue ?? VAULT_VALUE_FACTOR * district.lootValue.max;
  s.player.actionUsed = true;
  s.escapeTurnsLeft = district.escapeTurns;
  s.player.carriedValue += value;
  s.stats.lootTaken += value;
  s.stats.lootAvailable += value;
  events.push({ kind: 'vaultOpened', escapeTurns: district.escapeTurns }, { kind: 'lootTaken', entityId: 'vault', value });
  raiseHeat(s, VAULT_HEAT, events);
}

/** Free tiles nearest the room's entry, at least 3 from the player. */
function reinforcementTiles(s: GameState): Vec2[] {
  const i = s.grid.tiles.indexOf('entry');
  if (i < 0) return [];
  const entry = { x: i % s.grid.width, y: Math.floor(i / s.grid.width) };
  const me = playerEntity(s).pos;
  const key = (p: Vec2) => `${p.x},${p.y}`;
  const seen = new Set([key(entry)]);
  const queue = [entry];
  const out: Vec2[] = [];
  for (let k = 0; k < queue.length; k++) {
    const p = queue[k]!;
    if (manhattan(p, me) >= 3 && entitiesAt(s, p).length === 0) out.push(p);
    for (const d of DIRS) {
      const q = addVec(p, DIR_VEC[d]);
      if (!seen.has(key(q)) && isWalkable(s.grid, q)) {
        seen.add(key(q));
        queue.push(q);
      }
    }
  }
  return out;
}

/** End of an enemy phase during the escape: tick the countdown, bring reinforcements, maybe lose. */
export function tickEscape(ctx: StepCtx): void {
  const { s, pack, events } = ctx;
  if (s.escapeTurnsLeft === null || s.phase === 'lost' || s.phase === 'won') return;
  s.escapeTurnsLeft -= 1;
  const district = pack.districts.find((d) => d.id === s.districtId)!;
  if (s.escapeTurnsLeft > 0 && s.escapeTurnsLeft % REINFORCE_EVERY === 0) {
    const count = 1 + Math.floor(s.heat / 50);
    const tiles = reinforcementTiles(s);
    const added: Entity[] = [];
    for (let n = 0; n < count && n < tiles.length; n++) {
      const enemyId = pick(ctx.rng, district.enemyPool.flatMap((p) => Array<string>(Math.max(1, Math.round(p.weight))).fill(p.enemyId)));
      const def = pack.enemies.find((e) => e.id === enemyId);
      if (!def) continue;
      const pos = tiles[n]!;
      const id = `f${s.floor}r${s.room}-reinforcement-t${s.turn}-${n + 1}`;
      const e: Entity = { id, kind: 'enemy', defId: def.id, pos: { ...pos }, facing: 'S', tags: [...def.tags], statuses: [], awareness: 'alert' };
      s.entities[id] = e;
      added.push(e);
    }
    initEnemies(s, pack, ctx.rng, added.map((e) => e.id));
    for (const e of added) events.push({ kind: 'spawned', entity: structuredClone(e) });
  }
  if (s.escapeTurnsLeft <= 0) {
    events.push({ kind: 'phaseChanged', from: s.phase, to: 'lost' });
    s.phase = 'lost';
  }
}
