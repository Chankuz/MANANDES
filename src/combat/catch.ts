/**
 * Catching (design: ใจ 3 ดวง). An enemy whose move would enter the player's tile stops on the tile
 * before it and catches the player: -1 heart, 'caught' event, the player is pushed 1 tile further
 * along the enemy's direction (stays put if that tile is blocked or is not floor/door). 0 hearts ⇒ 'lost'.
 * Mutates the working state it is given.
 */
import { DIR_VEC, addVec, dirBetween, tileAt } from '../core/grid';
import type { Entity, GameEvent, GameState } from '../core/types';
import { isBlocked, playerEntity } from '../core/world';

export function catchPlayer(state: GameState, by: Entity, events: GameEvent[]): void {
  const player = playerEntity(state);
  state.player.hearts = Math.max(0, state.player.hearts - 1);
  state.stats.timesCaught += 1;
  events.push({ kind: 'caught', byId: by.id, heartsLeft: state.player.hearts });

  if (state.player.hearts === 0) {
    events.push({ kind: 'phaseChanged', from: state.phase, to: 'lost' });
    state.phase = 'lost';
    return;
  }

  // Pushed, not teleported: only onto plain floor/door, so a catch never drops you on the exit.
  const to = addVec(player.pos, DIR_VEC[dirBetween(by.pos, player.pos)]);
  const tile = tileAt(state.grid, to);
  if ((tile === 'floor' || tile === 'door') && !isBlocked(state, to)) {
    const from = player.pos;
    player.pos = to;
    events.push({ kind: 'moved', entityId: player.id, from, to: { ...to } });
  }
}
