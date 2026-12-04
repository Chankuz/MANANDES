import type Phaser from 'phaser';
import type { Grid, RoomTemplate, TileKind, Vec2 } from '../core/types';
import { DEFAULT_LEGEND } from '../content/schema';

/** Placeholder rendering: tiles and entities as coloured rectangles. Reused by C-02. */
export const TILE_SIZE = 16;

export const TILE_COLORS: Record<TileKind, number> = {
  floor: 0x3a3f58,
  wall: 0x1c1d2b,
  door: 0x8d5a2b,
  entry: 0x2a9d8f,
  exit: 0xe9c46a,
  vault: 0x7b2cbf,
};

/** Darker 1px edge on the top/left of every non-wall tile so the grid reads. */
const GRID_LINE_COLOR = 0x2b2f44;

export type MarkerKind = 'player' | 'enemy' | 'loot' | 'object';

export const MARKER_COLORS: Record<MarkerKind, number> = {
  player: 0x4cc9f0,
  enemy: 0xe63946,
  loot: 0xffd166,
  object: 0xbdbdbd,
};

/** Marker size per kind (px, square, centred in the tile). Even sizes keep it pixel-aligned. */
const MARKER_SIZE: Record<MarkerKind, number> = {
  player: 10,
  enemy: 10,
  loot: 6,
  object: 8,
};

export interface Marker {
  kind: MarkerKind;
  pos: Vec2;
}

/** Top-left pixel (integer) that centres a grid of the given size inside the view. */
export function centeredOrigin(grid: Pick<Grid, 'width' | 'height'>, viewW: number, viewH: number): Vec2 {
  return {
    x: Math.floor((viewW - grid.width * TILE_SIZE) / 2),
    y: Math.floor((viewH - grid.height * TILE_SIZE) / 2),
  };
}

export function drawGrid(g: Phaser.GameObjects.Graphics, grid: Grid, origin: Vec2): void {
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const tile = grid.tiles[y * grid.width + x] ?? 'wall';
      const px = origin.x + x * TILE_SIZE;
      const py = origin.y + y * TILE_SIZE;
      g.fillStyle(TILE_COLORS[tile]);
      g.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      if (tile !== 'wall') {
        g.fillStyle(GRID_LINE_COLOR);
        g.fillRect(px, py, TILE_SIZE, 1);
        g.fillRect(px, py, 1, TILE_SIZE);
      }
    }
  }
}

export function drawMarker(g: Phaser.GameObjects.Graphics, marker: Marker, origin: Vec2): void {
  const size = MARKER_SIZE[marker.kind];
  const inset = (TILE_SIZE - size) / 2;
  g.fillStyle(MARKER_COLORS[marker.kind]);
  g.fillRect(origin.x + marker.pos.x * TILE_SIZE + inset, origin.y + marker.pos.y * TILE_SIZE + inset, size, size);
}

/**
 * Static preview only: turns an ASCII room template into a grid + markers.
 * The engine owns real room building; once GameState exists, render from that instead.
 */
export function previewRoom(room: RoomTemplate, enemyIds: ReadonlySet<string>): { grid: Grid; markers: Marker[] } {
  const legend = { ...DEFAULT_LEGEND, ...room.legend };
  const width = room.rows[0]?.length ?? 0;
  const tiles: TileKind[] = [];
  const markers: Marker[] = [];
  room.rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const entry = legend[ch];
      tiles.push(entry?.tile ?? 'wall');
      const spawn = entry?.spawn;
      if (!spawn) return;
      const kind: MarkerKind =
        spawn === 'player' || spawn === 'loot' ? spawn : enemyIds.has(spawn) ? 'enemy' : 'object';
      markers.push({ kind, pos: { x, y } });
    });
  });
  return { grid: { width, height: room.rows.length, tiles }, markers };
}
