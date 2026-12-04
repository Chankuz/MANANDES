import { describe, expect, it } from 'vitest';
import { COUNTERMEASURE_IDS, SAVE_SCHEMA_VERSION, type SaveFile } from '../../src/core/types';
import {
  SAVE_KEY,
  createSaveStore,
  defaultSave,
  memoryStorage,
  parseSave,
  type StorageAdapter,
} from '../../src/save';

const throwingStorage: StorageAdapter = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
  removeItem: () => {
    throw new Error('SecurityError');
  },
};

function playedSave(): SaveFile {
  const s = defaultSave(42);
  s.farmDebt = 4321;
  s.profile.heists = 2;
  s.profile.routeCounts = { 'f0r0:left': 2 };
  s.profile.tagCounts = { animal: 3, noise: 1 };
  s.bandit.animalSpeakers = { alpha: 3, beta: 1 };
  s.dossier.push({ heist: 1, countermeasures: ['animalSpeakers', 'extraRiot'], headlineKey: 'headlines.a', lineKeys: [] });
  s.settings.muted = true;
  s.sampleProfile = 'chaotic';
  return s;
}

describe('defaultSave', () => {
  it('is a valid save with an empty profile and a uniform bandit', () => {
    const s = defaultSave(7);
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(s.campaignSeed).toBe(7);
    expect(s.profile.heists).toBe(0);
    for (const id of COUNTERMEASURE_IDS) expect(s.bandit[id]).toEqual({ alpha: 1, beta: 1 });
    expect(parseSave(JSON.stringify(s))).toEqual(s);
  });
});

describe('SaveStore', () => {
  it('round-trips through storage (and a fresh store reads it back)', () => {
    const storage = memoryStorage();
    const s = playedSave();
    expect(createSaveStore(storage).save(s)).toBe(true);
    expect(createSaveStore(storage).load()).toEqual(s);
  });

  it('loads a default save when nothing is stored', () => {
    expect(createSaveStore(memoryStorage()).load(9)).toEqual(defaultSave(9));
  });

  it('keeps working when storage throws on every call', () => {
    const store = createSaveStore(throwingStorage);
    expect(store.load(3)).toEqual(defaultSave(3));
    const s = playedSave();
    expect(store.save(s)).toBe(false);
    expect(store.load()).toEqual(s);
    expect(() => store.clear()).not.toThrow();
    expect(store.load(3)).toEqual(defaultSave(3));
  });

  it('works with no storage at all (memory only)', () => {
    const store = createSaveStore(null);
    const s = playedSave();
    expect(store.save(s)).toBe(false);
    expect(store.load()).toEqual(s);
  });

  it('the default adapter is safe in Node (no localStorage)', () => {
    const store = createSaveStore();
    expect(store.load(5).campaignSeed).toBe(5);
    expect(() => store.save(playedSave())).not.toThrow();
  });

  it.each([
    ['corrupt JSON', '{"schemaVersion":1,'],
    ['wrong schemaVersion', JSON.stringify({ ...defaultSave(1), schemaVersion: SAVE_SCHEMA_VERSION + 1 })],
    ['missing schemaVersion', JSON.stringify({ ...defaultSave(1), schemaVersion: undefined })],
    ['wrong shape', JSON.stringify({ ...defaultSave(1), bandit: { routeGuards: { alpha: 1, beta: 1 } } })],
    ['not an object', '42'],
  ])('%s ⇒ default save', (_name, raw) => {
    const storage = memoryStorage();
    storage.setItem(SAVE_KEY, raw);
    expect(createSaveStore(storage).load(11)).toEqual(defaultSave(11));
  });

  it('load returns a copy: mutating it does not change the stored save', () => {
    const store = createSaveStore(memoryStorage());
    store.save(playedSave());
    store.load().profile.heists = 99;
    expect(store.load().profile.heists).toBe(2);
  });
});
