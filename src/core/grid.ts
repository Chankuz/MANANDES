/** Grid helpers and ASCII room parsing. Pure; no Phaser. */
import { DEFAULT_LEGEND } from '../content/schema';
import type { Dir, Grid, RoomTemplate, TileKind, Vec2 } from './types';

export const DIR_VEC: Record<Dir, Vec2> = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 },
};

/** Tiles the player and enemies can stand on. The vault is opened from next to it, not walked on. */
const WALKABLE: ReadonlySet<TileKind> = new Set<TileKind>(['floor', 'door', 'entry', 'exit']);

export const samePos = (a: Vec2, b: Vec2): boolean => a.x === b.x && a.y === b.y;
export const manhattan = (a: Vec2, b: Vec2): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const isAdjacent = (a: Vec2, b: Vec2): boolean => manhattan(a, b) === 1;
export const addVec = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });

/** Facing for a one-tile step from a to b (a and b must be adjacent). */
export function dirBetween(a: Vec2, b: Vec2): Dir {
  if (b.x > a.x) return 'E';
  if (b.x < a.x) return 'W';
  return b.y > a.y ? 'S' : 'N';
}

export const inBounds = (grid: Grid, p: Vec2): boolean =>
  Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.y >= 0 && p.x < grid.width && p.y < grid.height;

export function tileAt(grid: Grid, p: Vec2): TileKind | undefined {
  return inBounds(grid, p) ? grid.tiles[p.y * grid.width + p.x] : undefined;
}

export function isWalkable(grid: Grid, p: Vec2): boolean {
  const t = tileAt(grid, p);
  return t !== undefined && WALKABLE.has(t);
}

export interface RoomSpawn {
  /** 'player', 'loot', an enemy id or a tool/object id */
  spawn: string;
  pos: Vec2;
}

/** ASCII rows + (DEFAULT_LEGEND merged with room.legend) → grid + spawns in row-major order. */
export function parseRoom(room: RoomTemplate): { grid: Grid; spawns: RoomSpawn[] } {
  const legend = { ...DEFAULT_LEGEND, ...room.legend };
  const width = room.rows[0]?.length ?? 0;
  const tiles: TileKind[] = [];
  const spawns: RoomSpawn[] = [];
  room.rows.forEach((row, y) => {
    if (row.length !== width) throw new Error(`room ${room.id}: row ${y} has length ${row.length}, expected ${width}`);
    [...row].forEach((ch, x) => {
      const entry = legend[ch];
      if (!entry) throw new Error(`room ${room.id}: unknown char '${ch}' at (${x},${y})`);
      tiles.push(entry.tile);
      if (entry.spawn) spawns.push({ spawn: entry.spawn, pos: { x, y } });
    });
  });
  return { grid: { width, height: room.rows.length, tiles }, spawns };
}
