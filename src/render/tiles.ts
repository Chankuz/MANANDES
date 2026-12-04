import type Phaser from 'phaser';
import { isWalkable } from '../core';
import type { EntityKind, Grid, TileKind, Vec2 } from '../core/types';

/** Placeholder rendering: tiles and entities as coloured rectangles. */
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

/**
 * Marker size per kind (px, square, centred in the tile). Even sizes keep it pixel-aligned.
 * Enemies are larger than the player so a guard standing on the player shows as a red ring.
 */
const MARKER_SIZE: Record<MarkerKind, number> = {
  player: 10,
  enemy: 14,
  loot: 6,
  object: 8,
};

/** Draw order, back to front. */
export const MARKER_ORDER: MarkerKind[] = ['loot', 'object', 'enemy', 'player'];

export function markerKindOf(kind: EntityKind): MarkerKind {
  return kind === 'animal' ? 'object' : kind;
}

export interface Marker {
  kind: MarkerKind;
  /** tile coords; may be fractional while tweening */
  pos: Vec2;
}

/** Top-left pixel (integer) that centres a grid of the given size inside the view. */
export function centeredOrigin(grid: Pick<Grid, 'width' | 'height'>, viewW: number, viewH: number): Vec2 {
  return {
    x: Math.floor((viewW - grid.width * TILE_SIZE) / 2),
    y: Math.floor((viewH - grid.height * TILE_SIZE) / 2),
  };
}

/** Pixel centre of a tile. */
export function tileCenter(p: Vec2, origin: Vec2): Vec2 {
  return { x: origin.x + p.x * TILE_SIZE + TILE_SIZE / 2, y: origin.y + p.y * TILE_SIZE + TILE_SIZE / 2 };
}

/** Tile under a canvas-space point (may be outside the grid). */
export function tileAtPixel(x: number, y: number, origin: Vec2): Vec2 {
  return { x: Math.floor((x - origin.x) / TILE_SIZE), y: Math.floor((y - origin.y) / TILE_SIZE) };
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
  g.fillRect(
    Math.round(origin.x + marker.pos.x * TILE_SIZE + inset),
    Math.round(origin.y + marker.pos.y * TILE_SIZE + inset),
    size,
    size,
  );
}

/**
 * Walkable tiles within `range` steps (Manhattan, matching the engine's reach checks) of `center`,
 * excluding the centre. Display only — the engine decides whether a target is legal.
 */
export function tilesWithin(grid: Grid, center: Vec2, range: number): Vec2[] {
  const out: Vec2[] = [];
  for (let dy = -range; dy <= range; dy++) {
    for (let dx = -range; dx <= range; dx++) {
      const d = Math.abs(dx) + Math.abs(dy);
      const p = { x: center.x + dx, y: center.y + dy };
      if (d > 0 && d <= range && isWalkable(grid, p)) out.push(p);
    }
  }
  return out;
}

/** Translucent inset square on a tile, e.g. the hover path preview. */
export function drawTileHighlight(g: Phaser.GameObjects.Graphics, p: Vec2, origin: Vec2, color: number, alpha: number): void {
  g.fillStyle(color, alpha);
  g.fillRect(origin.x + p.x * TILE_SIZE + 3, origin.y + p.y * TILE_SIZE + 3, TILE_SIZE - 6, TILE_SIZE - 6);
}
