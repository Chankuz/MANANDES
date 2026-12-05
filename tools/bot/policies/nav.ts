/**
 * Shared bot helpers: full-room BFS (engine pathTo is capped at movesLeft, so it can't see far
 * goals), danger maps from announced intents and sight cones, and seeded tie-breaking.
 * Bots only plan with these; the action they return is always one of legalActions.
 */
import { DIR_VEC, isWalkable, sightTiles, tileAt } from '../../../src/core';
import { DIRS, type Action, type ContentPack, type Dir, type Entity, type GameState, type Rng, type Vec2 } from '../../../src/core/types';
import { playerPos } from '../runner';

export type MoveAction = Extract<Action, { kind: 'move' }>;
export type UseToolAction = Extract<Action, { kind: 'useTool' }>;

export const key = (p: Vec2) => `${p.x},${p.y}`;
export const samePos = (a: Vec2, b: Vec2) => a.x === b.x && a.y === b.y;
export const manhattan = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const add = (p: Vec2, d: Dir): Vec2 => ({ x: p.x + DIR_VEC[d].x, y: p.y + DIR_VEC[d].y });

export const isKnockedOut = (e: Entity) => e.statuses.some((st) => st.kind === 'knockedOut');
export const consciousEnemies = (state: GameState) =>
  Object.values(state.entities).filter((e) => e.kind === 'enemy' && !isKnockedOut(e));

/** Mirrors the engine's isBlocked for the player: walls, blocking effects, objects, conscious enemies. */
export function blocked(state: GameState, p: Vec2): boolean {
  if (!isWalkable(state.grid, p)) return true;
  if (state.tileEffects.some((t) => t.blocksMovement && samePos(t.pos, p))) return true;
  return Object.values(state.entities).some(
    (e) => samePos(e.pos, p) && (e.kind === 'object' || (e.kind === 'enemy' && !isKnockedOut(e))),
  );
}

export function pickOne<T>(rng: Rng, items: readonly T[]): T | undefined {
  return items.length ? items[rng.int(0, items.length - 1)] : undefined;
}

export function shuffled<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Tiles every conscious enemy will walk through next enemy phase (announced intent paths). */
export function intentTiles(state: GameState): Set<string> {
  const out = new Set<string>();
  for (const e of consciousEnemies(state)) {
    if (e.intent && 'path' in e.intent) for (const p of e.intent.path) out.add(key(p));
  }
  return out;
}

export function sightSet(state: GameState, pack: ContentPack): Set<string> {
  const out = new Set<string>();
  for (const e of consciousEnemies(state)) for (const p of sightTiles(state, pack, e.id)) out.add(key(p));
  return out;
}

export function exitTiles(state: GameState): Vec2[] {
  const out: Vec2[] = [];
  state.grid.tiles.forEach((t, i) => {
    if (t === 'exit') out.push({ x: i % state.grid.width, y: Math.floor(i / state.grid.width) });
  });
  return out;
}

export const lootTiles = (state: GameState) =>
  Object.values(state.entities)
    .filter((e) => e.kind === 'loot')
    .map((e) => e.pos);

export interface NavOpts {
  /** tiles never stepped through (keys from `key`) */
  avoid?: Set<string>;
  /** neighbour order; defaults to N, E, S, W */
  order?: readonly Dir[];
}

/**
 * First step of a shortest path from the player to any tile in `goals`, or null. Exit tiles end
 * the heist, so they are only entered as a goal, never walked through.
 */
export function firstStep(state: GameState, goals: Vec2[], opts: NavOpts = {}): Vec2 | null {
  const start = playerPos(state);
  const goalKeys = new Set(goals.map(key));
  const order = opts.order ?? DIRS;
  const prev = new Map<string, Vec2 | null>([[key(start), null]]);
  const queue: Vec2[] = [start];
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]!;
    if (i > 0 && goalKeys.has(key(p))) {
      let c = p;
      for (let up = prev.get(key(c)); up && !samePos(up, start); up = prev.get(key(c))) c = up;
      return c;
    }
    if (i > 0 && tileAt(state.grid, p) === 'exit') continue;
    for (const d of order) {
      const q = add(p, d);
      if (prev.has(key(q)) || blocked(state, q) || opts.avoid?.has(key(q))) continue;
      prev.set(key(q), p);
      queue.push(q);
    }
  }
  return null;
}

/** The legal single-step move onto `to`, if any. */
export function moveTo(legal: Action[], to: Vec2 | null): MoveAction | undefined {
  if (!to) return undefined;
  return legal.find((a): a is MoveAction => a.kind === 'move' && a.path.length === 1 && samePos(a.path[0]!, to));
}

/** Walkable tiles next to an unopened vault (where openVault becomes legal); [] once it is open. */
export function vaultSides(state: GameState): Vec2[] {
  if (state.escapeTurnsLeft !== null) return [];
  const out: Vec2[] = [];
  state.grid.tiles.forEach((t, i) => {
    if (t !== 'vault') return;
    const v = { x: i % state.grid.width, y: Math.floor(i / state.grid.width) };
    for (const d of DIRS) {
      const p = add(v, d);
      if (isWalkable(state.grid, p) && tileAt(state.grid, p) !== 'exit') out.push(p);
    }
  });
  return out;
}

export interface GoalOpts extends NavOpts {
  /** head for the vault (after loot, before the exit) while it is unopened */
  vault?: boolean;
}

/**
 * Step toward the next goal: nearest loot, then (opts.vault) the vault, then the exit. Once the
 * escape countdown runs, only the exit counts.
 */
export function towardGoal(state: GameState, legal: Action[], opts: GoalOpts = {}): MoveAction | undefined {
  const exit = () => moveTo(legal, firstStep(state, exitTiles(state), opts));
  if (state.escapeTurnsLeft !== null) return exit();
  return (
    moveTo(legal, firstStep(state, lootTiles(state), opts)) ??
    (opts.vault ? moveTo(legal, firstStep(state, vaultSides(state), opts)) : undefined) ??
    exit()
  );
}

export const openVault = (legal: Action[]) => legal.find((a) => a.kind === 'openVault');

/** Where the heist is: "floor:room". A change means a room was cleared (progress). */
export const roomKey = (state: GameState) => `${state.floor}:${state.room}`;

export function toolActions(legal: Action[], slot?: number): UseToolAction[] {
  return legal.filter((a): a is UseToolAction => a.kind === 'useTool' && (slot === undefined || a.slot === slot));
}

export const slotOf = (state: GameState, toolId: string) => state.player.loadout.findIndex((s) => s.toolId === toolId);
