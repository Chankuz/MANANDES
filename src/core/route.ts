/**
 * Route habits for the city (HeistStats.routeChoices, contracts v2 format). The room frame runs
 * from its entry to its exit: `along` = progress 0..1, `side` = which third of the room's width a
 * tile is in, relative to the direction of travel ('left' / 'middle' / 'right').
 * The first time the player passes halfway, their side is recorded once per room as
 * "f<floor>r<room>:<side>"; countermeasure placement uses the same frame (favoriteRoutes).
 */
import type { GameState, Vec2 } from './types';

export type Side = 'left' | 'middle' | 'right';

export interface RoomFrame {
  along(p: Vec2): number;
  side(p: Vec2): Side;
}

function firstTile(state: GameState, kind: string): Vec2 | undefined {
  const i = state.grid.tiles.indexOf(kind as GameState['grid']['tiles'][number]);
  return i < 0 ? undefined : { x: i % state.grid.width, y: Math.floor(i / state.grid.width) };
}

export const routePoint = (state: GameState): string => `f${state.floor}r${state.room}`;

/** Entry→exit frame of the current room, or null if the room lacks an entry or an exit. */
export function roomFrame(state: GameState): RoomFrame | null {
  const entry = firstTile(state, 'entry');
  const exit = firstTile(state, 'exit');
  if (!entry || !exit) return null;
  const d = { x: exit.x - entry.x, y: exit.y - entry.y };
  const len2 = d.x * d.x + d.y * d.y;
  if (len2 === 0) return null;
  const len = Math.sqrt(len2);
  const lateral = (p: Vec2) => (d.x * (p.y - entry.y) - d.y * (p.x - entry.x)) / len; // + = right of travel
  let extent = 0;
  state.grid.tiles.forEach((t, i) => {
    if (t !== 'wall') extent = Math.max(extent, Math.abs(lateral({ x: i % state.grid.width, y: Math.floor(i / state.grid.width) })));
  });
  return {
    along: (p) => ((p.x - entry.x) * d.x + (p.y - entry.y) * d.y) / len2,
    side: (p) => {
      const lat = lateral(p);
      return Math.abs(lat) <= extent / 3 ? 'middle' : lat > 0 ? 'right' : 'left';
    },
  };
}

export function recordRouteChoice(state: GameState, pos: Vec2): void {
  const point = routePoint(state);
  if (state.stats.routeChoices.some((c) => c.startsWith(`${point}:`))) return;
  const frame = roomFrame(state);
  if (!frame || frame.along(pos) < 0.5) return;
  state.stats.routeChoices.push(`${point}:${frame.side(pos)}`);
}
