import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/core/rng';

describe('createRng', () => {
  it('same state ⇒ same sequence', () => {
    const a = createRng(42);
    const b = createRng(42);
    const sa = Array.from({ length: 50 }, () => a.next());
    const sb = Array.from({ length: 50 }, () => b.next());
    expect(sa).toEqual(sb);
  });

  it('different seeds diverge', () => {
    expect(createRng(1).next()).not.toEqual(createRng(2).next());
  });

  it('next() is in [0, 1)', () => {
    const r = createRng(7);
    for (let i = 0; i < 10_000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('int(min, max) is inclusive and covers the range', () => {
    const r = createRng(123);
    const seen = new Set<number>();
    for (let i = 0; i < 2_000; i++) {
      const v = r.int(-2, 3);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(-2);
      expect(v).toBeLessThanOrEqual(3);
      seen.add(v);
    }
    expect([...seen].sort((x, y) => x - y)).toEqual([-2, -1, 0, 1, 2, 3]);
  });

  it('int rejects an empty range', () => {
    expect(() => createRng(1).int(3, 2)).toThrow();
  });

  it('state() round-trips: resuming from a saved state continues the same sequence', () => {
    const a = createRng(99);
    a.next();
    a.next();
    const saved = a.state();
    const rest = Array.from({ length: 10 }, () => a.next());
    const b = createRng(saved);
    expect(Array.from({ length: 10 }, () => b.next())).toEqual(rest);
    expect(Number.isInteger(saved)).toBe(true);
    expect(saved).toBeGreaterThanOrEqual(0);
  });
});
