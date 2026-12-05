import type Phaser from 'phaser';
import { DIR_VEC } from '../core';
import type { Awareness, Dir, Entity, StatusKind, TileEffect, Vec2 } from '../core/types';
import { TILE_SIZE } from './tiles';

/** Placeholder look of one entity: coloured shapes only, keyed by kind and defId. */
export interface EntityStyle {
  color: number;
  /** px, even so it stays pixel-aligned */
  size: number;
  shape: 'square' | 'ring' | 'cross' | 'bale' | 'bees' | 'laser';
  /** flyers get a ground shadow and are drawn a little raised */
  flying?: boolean;
  /** back to front: loot 0, objects 1, animals 2, enemies 3, player 4 */
  layer: number;
  /** draw a facing notch (enemies: shows camera rotation and where the cone points) */
  facing: boolean;
}

export const PLAYER_COLOR = 0x4cc9f0;

const ENEMY_STYLES: Record<string, Pick<EntityStyle, 'color' | 'size' | 'shape' | 'flying'>> = {
  mallGuard: { color: 0xe63946, size: 14, shape: 'square' },
  riotCop: { color: 0x9d0208, size: 14, shape: 'ring' },
  cctvCamera: { color: 0x8d99ae, size: 10, shape: 'square' },
  counterClerk: { color: 0x9d4edd, size: 12, shape: 'square' },
  policeDog: { color: 0xbc6c25, size: 10, shape: 'square' },
  patrolDrone: { color: 0x48cae4, size: 10, shape: 'ring', flying: true },
  cleanerBot: { color: 0x90be6d, size: 12, shape: 'square' },
  laserGate: { color: 0xff006e, size: 10, shape: 'laser' },
};

const TOOL_STYLES: Record<string, Pick<EntityStyle, 'color' | 'size' | 'shape'>> = {
  chickens: { color: 0xf4f1de, size: 6, shape: 'square' },
  beehive: { color: 0xffd60a, size: 8, shape: 'bees' },
  scarecrow: { color: 0xa47148, size: 12, shape: 'cross' },
  hayBale: { color: 0xe9c46a, size: 12, shape: 'bale' },
};

export function entityStyle(e: Entity): EntityStyle {
  switch (e.kind) {
    case 'player':
      return { color: PLAYER_COLOR, size: 10, shape: 'square', layer: 4, facing: false };
    case 'loot':
      return { color: 0xffd166, size: 6, shape: 'square', layer: 0, facing: false };
    case 'enemy':
      return { ...(ENEMY_STYLES[e.defId] ?? { color: 0xe63946, size: 12, shape: 'square' }), layer: 3, facing: true };
    case 'animal':
      return { ...(TOOL_STYLES[e.defId] ?? { color: 0xf4f1de, size: 6, shape: 'square' }), layer: 2, facing: false };
    case 'object':
      return { ...(TOOL_STYLES[e.defId] ?? { color: 0xbdbdbd, size: 8, shape: 'square' }), layer: 1, facing: false };
  }
}

/** What the scene draws for one entity; pos is fractional while tweening. */
export interface Shown {
  style: EntityStyle;
  pos: Vec2;
  facing: Dir;
  awareness?: Awareness;
  statuses: StatusKind[];
}

export function shownOf(e: Entity): Shown {
  return {
    style: entityStyle(e),
    pos: { ...e.pos },
    facing: e.facing,
    ...(e.awareness ? { awareness: e.awareness } : {}),
    statuses: e.statuses.map((s) => s.kind),
  };
}

/** Glyph over an enemy: knocked out > stunned > alert > suspicious > lured; '' for none. */
export function statusGlyph(s: Shown): string {
  if (s.statuses.includes('knockedOut')) return 'x';
  if (s.statuses.includes('stunned')) return '*';
  if (s.awareness === 'alert') return '!';
  if (s.awareness === 'suspicious') return '?';
  if (s.statuses.includes('lured')) return '~';
  return '';
}

export function drawShown(g: Phaser.GameObjects.Graphics, s: Shown, origin: Vec2): void {
  const { color, size, shape } = s.style;
  const x = Math.round(origin.x + s.pos.x * TILE_SIZE + (TILE_SIZE - size) / 2);
  let y = Math.round(origin.y + s.pos.y * TILE_SIZE + (TILE_SIZE - size) / 2);
  const mid = size / 2;
  if (s.style.flying) {
    // shadow on the floor, body lifted
    g.fillStyle(0x0b0b1a, 0.55).fillRect(x + 1, y + size, size - 2, 2);
    y -= 3;
  }
  g.fillStyle(color);
  switch (shape) {
    case 'square':
      g.fillRect(x, y, size, size);
      break;
    case 'ring':
      g.fillRect(x, y, size, size);
      g.fillStyle(0x0b0b1a).fillRect(x + 3, y + 3, size - 6, size - 6);
      break;
    case 'cross':
      g.fillRect(x + mid - 1, y, 2, size);
      g.fillRect(x, y + 3, size, 2);
      break;
    case 'bale':
      g.fillRect(x, y, size, size);
      g.fillStyle(0xb08a3e).fillRect(x, y + 3, size, 1).fillRect(x, y + size - 4, size, 1);
      break;
    case 'laser': {
      // off ('disabled'): a dim post outline; on: bright post with the beam across the tile
      const tx = Math.round(origin.x + s.pos.x * TILE_SIZE);
      const ty = Math.round(origin.y + s.pos.y * TILE_SIZE);
      if (s.statuses.includes('disabled')) {
        g.fillStyle(0x9b3a62).fillRect(x, y, size, 1).fillRect(x, y + size - 1, size, 1).fillRect(x, y, 1, size).fillRect(x + size - 1, y, 1, size);
      } else {
        const v = DIR_VEC[s.facing];
        g.fillStyle(color, 0.85);
        if (v.x !== 0) g.fillRect(tx + 7, ty, 2, TILE_SIZE);
        else g.fillRect(tx, ty + 7, TILE_SIZE, 2);
        g.fillStyle(color).fillRect(x + 2, y + 2, size - 4, size - 4);
      }
      return; // no facing notch: the beam shows it
    }
    case 'bees':
      // a little swarm: three 2px dots
      g.fillRect(x, y, 2, 2).fillRect(x + size - 2, y + 2, 2, 2).fillRect(x + 2, y + size - 2, 2, 2);
      g.fillStyle(0x1b1b1b).fillRect(x + 4, y + 4, 1, 1);
      break;
  }
  if (s.style.facing) {
    // 2px notch on the edge the entity faces
    const v = DIR_VEC[s.facing];
    const cx = x + mid;
    const cy = y + mid;
    g.fillStyle(0xf8f9fa);
    if (v.x !== 0) g.fillRect(v.x > 0 ? x + size - 2 : x, cy - 2, 2, 4);
    else g.fillRect(cx - 2, v.y > 0 ? y + size - 2 : y, 4, 2);
  }
}

/**
 * Ground effects: mud (slippery) as brown puddles, movement-blocking stamps as a dark cross,
 * motion sensors as a small floor plate, the dog's scent trail as a barely-there tint.
 */
export function drawTileEffects(g: Phaser.GameObjects.Graphics, effects: TileEffect[], origin: Vec2): void {
  for (const t of effects) {
    const px = origin.x + t.pos.x * TILE_SIZE;
    const py = origin.y + t.pos.y * TILE_SIZE;
    if (t.sourceId === 'scent') {
      g.fillStyle(0xbc6c25, 0.08).fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    } else if (t.sourceId === 'motionSensor' || t.tags.includes('sensor')) {
      // 8px plate with a cyan rim and eye
      g.fillStyle(0x48cae4, 0.7).fillRect(px + 4, py + 4, 8, 8);
      g.fillStyle(0x1c1d2b).fillRect(px + 5, py + 5, 6, 6);
      g.fillStyle(0x48cae4).fillRect(px + 7, py + 7, 2, 2);
    } else if (t.blocksMovement) {
      g.fillStyle(0x6a040f, 0.8).fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      g.fillStyle(0x0b0b1a).fillRect(px + 7, py + 3, 2, TILE_SIZE - 6).fillRect(px + 3, py + 7, TILE_SIZE - 6, 2);
    } else if (t.tags.includes('slippery')) {
      g.fillStyle(0x5c4033, 0.85).fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      g.fillStyle(0x8b6b4a).fillRect(px + 4, py + 5, 2, 2).fillRect(px + 10, py + 9, 2, 2);
    } else {
      g.fillStyle(0x6c7393, 0.4).fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    }
  }
}

/** Sight cone tint per awareness level (subtle; overlapping cones stack). */
export const CONE_COLORS: Record<Awareness, { color: number; alpha: number }> = {
  unaware: { color: 0xfff3b0, alpha: 0.13 },
  suspicious: { color: 0xff9f1c, alpha: 0.2 },
  alert: { color: 0xe63946, alpha: 0.26 },
};

export function drawCone(g: Phaser.GameObjects.Graphics, tiles: Vec2[], origin: Vec2, awareness: Awareness): void {
  const { color, alpha } = CONE_COLORS[awareness];
  g.fillStyle(color, alpha);
  for (const p of tiles) g.fillRect(origin.x + p.x * TILE_SIZE + 1, origin.y + p.y * TILE_SIZE + 1, TILE_SIZE - 1, TILE_SIZE - 1);
}

/** Announced alarm (clerk): a 1px red frame around the tile. */
export function drawAlarmFrame(g: Phaser.GameObjects.Graphics, p: Vec2, origin: Vec2): void {
  const px = origin.x + p.x * TILE_SIZE;
  const py = origin.y + p.y * TILE_SIZE;
  g.fillStyle(0xff1744);
  g.fillRect(px, py, TILE_SIZE, 1).fillRect(px, py + TILE_SIZE - 1, TILE_SIZE, 1);
  g.fillRect(px, py, 1, TILE_SIZE).fillRect(px + TILE_SIZE - 1, py, 1, TILE_SIZE);
}
