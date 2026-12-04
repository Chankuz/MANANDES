import type Phaser from 'phaser';
import type { Intent, Vec2 } from '../core/types';
import { tileCenter } from './tiles';

export const INTENT_COLOR = 0xff9f1c;

/** The tiles an intent will walk through, or null if it does not move. */
export function intentPath(intent: Intent | undefined): Vec2[] | null {
  if (!intent) return null;
  switch (intent.kind) {
    case 'move':
    case 'investigate':
    case 'chase':
      return intent.path.length ? intent.path : null;
    default:
      return null;
  }
}

/**
 * 2px line through the centres of `from` and each path tile, with an arrowhead on the last tile.
 * Paths are orthogonal steps, so every segment is an axis-aligned rectangle (stays pixel-crisp).
 */
export function drawPathArrow(
  g: Phaser.GameObjects.Graphics,
  from: Vec2,
  path: Vec2[],
  origin: Vec2,
  color = INTENT_COLOR,
  alpha = 0.9,
): void {
  g.fillStyle(color, alpha);
  let a = tileCenter(from, origin);
  let dir = { x: 0, y: 0 };
  for (const p of path) {
    const b = tileCenter(p, origin);
    dir = { x: Math.sign(b.x - a.x), y: Math.sign(b.y - a.y) };
    // Stop the last segment short so it doesn't poke through the arrowhead.
    const end = p === path[path.length - 1] ? { x: b.x - dir.x * 3, y: b.y - dir.y * 3 } : b;
    g.fillRect(Math.min(a.x, end.x) - 1, Math.min(a.y, end.y) - 1, Math.abs(end.x - a.x) + 2, Math.abs(end.y - a.y) + 2);
    a = b;
  }
  // Arrowhead: tip 4px past the last centre, base 3px behind it, 4px either side.
  const perp = { x: -dir.y, y: dir.x };
  g.fillTriangle(
    a.x + dir.x * 4,
    a.y + dir.y * 4,
    a.x - dir.x * 3 + perp.x * 4,
    a.y - dir.y * 3 + perp.y * 4,
    a.x - dir.x * 3 - perp.x * 4,
    a.y - dir.y * 3 - perp.y * 4,
  );
}
