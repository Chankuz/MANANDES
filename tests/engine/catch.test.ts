import { describe, expect, it } from 'vitest';
import { heistResult, legalActions, newHeist, step } from '../../src/core';
import type { GameState } from '../../src/core/types';
import { opts, packWithRooms, playerPos } from './helpers';

const guard = (s: GameState) => Object.values(s.entities).find((e) => e.kind === 'enemy')!;

// Guard at (1,1) patrols x=1..4 (speed 2, first intent [(2,1),(3,1)]); player spawns at (5,1).
const corridor = packWithRooms(['#######', '#g...P#', '#######']);
// Guard at (1,1) patrols x=1..2 (intent [(2,1),(1,1)]); player at (2,2) steps up into its path,
// with a wall at (3,1) behind them.
const pocket = packWithRooms(['####', '#g.#', '##P#', '####']);

function caughtInCorridor() {
  const s0 = newHeist(corridor, opts(1));
  expect(guard(s0).intent).toEqual({ kind: 'move', path: [{ x: 2, y: 1 }, { x: 3, y: 1 }] });
  const s1 = step(s0, { kind: 'move', path: [{ x: 4, y: 1 }, { x: 3, y: 1 }] }, corridor).state;
  return { s1, ...step(s1, { kind: 'endTurn' }, corridor) };
}

describe('catching', () => {
  it('a guard whose path reaches the player stops on the tile before it', () => {
    const { state, events } = caughtInCorridor();
    expect(guard(state).pos).toEqual({ x: 2, y: 1 });
    const guardMoves = events.filter((e) => e.kind === 'moved' && e.entityId === guard(state).id);
    expect(guardMoves).toEqual([{ kind: 'moved', entityId: guard(state).id, from: { x: 1, y: 1 }, to: { x: 2, y: 1 } }]);
  });

  it('the player loses a heart, a caught event fires, and the player is pushed 1 tile away', () => {
    const { state, events } = caughtInCorridor();
    expect(state.player.hearts).toBe(2);
    expect(state.stats.timesCaught).toBe(1);
    const caughtAt = events.findIndex((e) => e.kind === 'caught');
    expect(events[caughtAt]).toEqual({ kind: 'caught', byId: guard(state).id, heartsLeft: 2 });
    expect(events[caughtAt + 1]).toEqual({ kind: 'moved', entityId: 'player', from: { x: 3, y: 1 }, to: { x: 4, y: 1 } });
    expect(playerPos(state)).toEqual({ x: 4, y: 1 });
    expect(state.phase).toBe('player');
  });

  it('the player stays put when the push tile is blocked', () => {
    const s0 = newHeist(pocket, opts(1));
    const s1 = step(s0, { kind: 'move', path: [{ x: 2, y: 1 }] }, pocket).state;
    const { state, events } = step(s1, { kind: 'endTurn' }, pocket);
    expect(state.player.hearts).toBe(2);
    expect(playerPos(state)).toEqual({ x: 2, y: 1 });
    expect(guard(state).pos).toEqual({ x: 1, y: 1 });
    expect(events.some((e) => e.kind === 'moved')).toBe(false);
  });

  it('[E-12] the catcher is stunned for 1 enemy phase: no catch-chains against a wall', () => {
    let s = step(newHeist(pocket, opts(1)), { kind: 'move', path: [{ x: 2, y: 1 }] }, pocket).state;
    const g = guard(s);
    const first = step(s, { kind: 'endTurn' }, pocket);
    expect(first.events).toContainEqual({ kind: 'caught', byId: g.id, heartsLeft: 2 });
    expect(first.events).toContainEqual({ kind: 'statusAdded', entityId: g.id, status: { kind: 'stunned', turnsLeft: 1 } });
    expect(guard(first.state).intent).toEqual({ kind: 'wait' }); // announced: it sits out the next phase
    const rest = step(first.state, { kind: 'endTurn' }, pocket);
    expect(rest.events.some((e) => e.kind === 'caught')).toBe(false);
    expect(rest.state.player.hearts).toBe(2);
    s = step(rest.state, { kind: 'endTurn' }, pocket).state; // recovered: catches again
    expect(s.player.hearts).toBe(1);
  });

  it('0 hearts ⇒ phase lost, heistResult outcome caught, no further actions', () => {
    let s = step(newHeist(pocket, opts(1)), { kind: 'move', path: [{ x: 2, y: 1 }] }, pocket).state;
    for (let i = 0; i < 4; i++) s = step(s, { kind: 'endTurn' }, pocket).state; // catch, rest, catch, rest
    expect(s.player.hearts).toBe(1);
    expect(heistResult(s)).toBeNull();
    const { state, events } = step(s, { kind: 'endTurn' }, pocket);
    expect(state.player.hearts).toBe(0);
    expect(state.phase).toBe('lost');
    expect(events.at(-1)).toEqual({ kind: 'phaseChanged', from: 'enemy', to: 'lost' });
    expect(heistResult(state)).toMatchObject({ outcome: 'caught', lootValue: 0 });
    expect(heistResult(state)!.stats.timesCaught).toBe(3);
    expect(legalActions(state, pocket)).toEqual([]);
    expect(() => step(state, { kind: 'endTurn' }, pocket)).toThrow(/lost/);
  });

  it('graceMode gives 4 hearts, so the 3rd catch is not fatal', () => {
    let s = step(newHeist(pocket, opts(1, { graceMode: true })), { kind: 'move', path: [{ x: 2, y: 1 }] }, pocket).state;
    for (let i = 0; i < 6; i++) s = step(s, { kind: 'endTurn' }, pocket).state; // 3 catches, 3 rests
    expect(s.player.hearts).toBe(1);
    expect(s.phase).toBe('player');
    s = step(s, { kind: 'endTurn' }, pocket).state;
    expect(s.phase).toBe('lost');
  });

  it('a guard next to the player but not walking into them does not catch', () => {
    const s0 = newHeist(corridor, opts(1));
    // stand on (4,1): the guard ends on (3,1), adjacent, without reaching the player
    const s1 = step(s0, { kind: 'move', path: [{ x: 4, y: 1 }] }, corridor).state;
    const { state } = step(s1, { kind: 'endTurn' }, corridor);
    expect(guard(state).pos).toEqual({ x: 3, y: 1 });
    expect(state.player.hearts).toBe(3);
  });
});
