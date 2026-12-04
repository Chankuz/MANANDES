/**
 * Route habits for the city (HeistStats.routeChoices). The first time the player passes halfway
 * between the room's entry and exit, their sideways offset from the straight entry→exit line is
 * classified into thirds of the room's width — 'left' / 'middle' / 'right' (relative to the
 * direction of travel) — and recorded once per room as "f<floor>r<room>:<side>".
 */
import type { GameState, Vec2 } from './types';

function firstTile(state: GameState, kind: string): Vec2 | undefined {
  const i = state.grid.tiles.indexOf(kind as GameState['grid']['tiles'][number]);
  return i < 0 ? undefined : { x: i % state.grid.width, y: Math.floor(i / state.grid.width) };
}

export function recordRouteChoice(state: GameState, pos: Vec2): void {
  const point = `f${state.floor}r${state.room}`;
  if (state.stats.routeChoices.some((c) => c.startsWith(`${point}:`))) return;
  const entry = firstTile(state, 'entry');
  const exit = firstTile(state, 'exit');
  if (!entry || !exit) return;
  const d = { x: exit.x - entry.x, y: exit.y - entry.y };
  const len2 = d.x * d.x + d.y * d.y;
  if (len2 === 0) return;
  const along = ((pos.x - entry.x) * d.x + (pos.y - entry.y) * d.y) / len2;
  if (along < 0.5) return;
  const len = Math.sqrt(len2);
  const lateral = (p: Vec2) => (d.x * (p.y - entry.y) - d.y * (p.x - entry.x)) / len; // + = right of travel
  let extent = 0;
  state.grid.tiles.forEach((t, i) => {
    if (t === 'wall') return;
    extent = Math.max(extent, Math.abs(lateral({ x: i % state.grid.width, y: Math.floor(i / state.grid.width) })));
  });
  const lat = lateral(pos);
  const side = Math.abs(lat) <= extent / 3 ? 'middle' : lat > 0 ? 'right' : 'left';
  state.stats.routeChoices.push(`${point}:${side}`);
}
