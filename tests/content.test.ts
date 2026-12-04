import { describe, expect, it } from 'vitest';
import { loadContentPack, rawContentPack } from '../src/content';
import { validateContentPack } from '../src/content/schema';

describe('content pack', () => {
  it('validates', () => {
    expect(() => loadContentPack()).not.toThrow();
  });

  it('rejects an unknown tag', () => {
    const raw = structuredClone(rawContentPack()) as { tools: { tags: string[] }[] };
    raw.tools[0]!.tags.push('laserCannon');
    expect(() => validateContentPack(raw)).toThrow(/schema errors/);
  });

  it('rejects a dangling enemy reference', () => {
    const raw = structuredClone(rawContentPack()) as { districts: { enemyPool: { enemyId: string }[] }[] };
    raw.districts[0]!.enemyPool.push({ enemyId: 'ghostGuard', weight: 1 } as never);
    expect(() => validateContentPack(raw)).toThrow(/unknown enemy 'ghostGuard'/);
  });

  it('rejects ragged room rows', () => {
    const raw = structuredClone(rawContentPack()) as { rooms: { rows: string[] }[] };
    raw.rooms[0]!.rows[1] = '#..#';
    expect(() => validateContentPack(raw)).toThrow(/expected/);
  });
});
