import { describe, expect, it } from 'vitest';
import { isWalkable, parseRoom, tileAt } from '../../src/core/grid';
import type { RoomTemplate } from '../../src/core/types';

const room: RoomTemplate = {
  id: 'gridTest',
  rows: ['#####', 'P.g$>', '#.x.#', '#####'],
  legend: { x: { tile: 'wall' } },
};

describe('parseRoom', () => {
  it('builds a row-major grid from ASCII + merged legend', () => {
    const { grid } = parseRoom(room);
    expect(grid.width).toBe(5);
    expect(grid.height).toBe(4);
    expect(grid.tiles).toHaveLength(20);
    expect(tileAt(grid, { x: 0, y: 1 })).toBe('entry');
    expect(tileAt(grid, { x: 4, y: 1 })).toBe('exit');
    expect(tileAt(grid, { x: 2, y: 1 })).toBe('floor');
    expect(tileAt(grid, { x: 2, y: 2 })).toBe('wall'); // custom legend char
    expect(tileAt(grid, { x: 9, y: 9 })).toBeUndefined();
  });

  it('lists spawns in row-major order', () => {
    expect(parseRoom(room).spawns).toEqual([
      { spawn: 'player', pos: { x: 0, y: 1 } },
      { spawn: 'mallGuard', pos: { x: 2, y: 1 } },
      { spawn: 'loot', pos: { x: 3, y: 1 } },
    ]);
  });

  it('walls and out-of-bounds are not walkable; floor/entry/exit/door are', () => {
    const { grid } = parseRoom(room);
    expect(isWalkable(grid, { x: 0, y: 0 })).toBe(false);
    expect(isWalkable(grid, { x: 2, y: 2 })).toBe(false);
    expect(isWalkable(grid, { x: -1, y: 1 })).toBe(false);
    expect(isWalkable(grid, { x: 0, y: 1 })).toBe(true);
    expect(isWalkable(grid, { x: 1, y: 1 })).toBe(true);
    expect(isWalkable(grid, { x: 4, y: 1 })).toBe(true);
  });

  it('rejects ragged rows and unknown chars', () => {
    expect(() => parseRoom({ id: 'bad', rows: ['###', '#.', '###'] })).toThrow(/row 1/);
    expect(() => parseRoom({ id: 'bad', rows: ['###', '#?#', '###'] })).toThrow(/unknown char/);
  });
});
