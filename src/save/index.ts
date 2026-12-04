/**
 * Save file: load/save `SaveFile` through an injectable storage adapter.
 *
 * - The default adapter wraps `globalThis.localStorage` in try/catch (private mode, iframes and
 *   Node have none, or it throws). Every read/write is guarded; the game keeps working regardless.
 * - A `SaveStore` also keeps an in-memory copy, so load-after-save works even when storage is dead.
 * - Missing / corrupt JSON / wrong `schemaVersion` / wrong shape ⇒ `defaultSave(seed)`.
 * Pure TypeScript: no Phaser, no DOM other than localStorage via the adapter.
 */
import { z } from 'zod';
import { COUNTERMEASURE_IDS, SAVE_SCHEMA_VERSION, TAGS, type SaveFile } from '../core/types';
import { uniformBandit } from '../city/bandit';
import { emptyProfile } from '../city/profile';

export const SAVE_KEY = 'barn-to-bank.save';

/**
 * Farm debt at the start of a campaign. Placeholder: the design gives no number yet
 * (see docs/handoff/Y-to-L-contracts-farm-debt.md).
 */
export const STARTING_FARM_DEBT = 5000;

/** The subset of the Web Storage API the save needs. Tests inject a fake. */
export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** In-memory storage: the fallback when localStorage is missing, and handy in tests. */
export function memoryStorage(): StorageAdapter {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

/** `globalThis.localStorage` if it exists (even touching it can throw), else null. */
export function browserStorage(): StorageAdapter | null {
  try {
    const ls = (globalThis as { localStorage?: StorageAdapter }).localStorage;
    return ls ?? null;
  } catch {
    return null;
  }
}

export function defaultSave(seed: number): SaveFile {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    campaignSeed: seed >>> 0,
    farmDebt: STARTING_FARM_DEBT,
    profile: emptyProfile(),
    bandit: uniformBandit(),
    dossier: [],
    settings: { graceMode: false, muted: false, volume: 0.8 },
  };
}

// ─── Validation ──────────────────────────────────────────────────────────────

const count = z.number().nonnegative();
const counts = z.record(z.string(), count);
const arm = z.object({ alpha: z.number().positive(), beta: z.number().positive() });
const cmId = z.enum(COUNTERMEASURE_IDS);

const SaveFileSchema = z.object({
  schemaVersion: z.literal(SAVE_SCHEMA_VERSION),
  campaignSeed: z.int().nonnegative(),
  farmDebt: z.number(),
  profile: z.object({
    heists: z.int().nonnegative(),
    routeCounts: counts,
    toolCounts: counts,
    tagCounts: z.partialRecord(z.enum(TAGS), count),
    totalNoise: count,
    totalTurns: count,
    totalRooms: count,
    totalLootTaken: count,
    totalLootAvailable: count,
    totalSpotted: count,
    totalCaught: count,
    totalTakedowns: count,
  }),
  bandit: z.object(Object.fromEntries(COUNTERMEASURE_IDS.map((id) => [id, arm])) as Record<
    (typeof COUNTERMEASURE_IDS)[number],
    typeof arm
  >),
  dossier: z.array(
    z.object({
      heist: z.int().nonnegative(),
      countermeasures: z.array(cmId),
      headlineKey: z.string(),
      lineKeys: z.array(z.string()),
    }),
  ),
  settings: z.object({ graceMode: z.boolean(), muted: z.boolean(), volume: z.number().min(0).max(1) }),
  sampleProfile: z.enum(['sneaky', 'chaotic', 'greedy']).optional(),
});

/** Parse a serialised save. Anything unusable (null, bad JSON, old schema, wrong shape) ⇒ null. */
export function parseSave(raw: string | null): SaveFile | null {
  if (raw === null) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = SaveFileSchema.safeParse(json);
  return parsed.success ? (parsed.data as SaveFile) : null;
}

export function serializeSave(save: SaveFile): string {
  return JSON.stringify(save);
}

// ─── Store ───────────────────────────────────────────────────────────────────

export interface SaveStore {
  /** The stored save, or `defaultSave(seed)` if there is none / it is unusable. Never throws. */
  load(seed?: number): SaveFile;
  /** Write the save. Returns false if it only reached the in-memory copy. Never throws. */
  save(file: SaveFile): boolean;
  /** Forget the save (new campaign). Never throws. */
  clear(): void;
}

/**
 * Create a save store. `storage` defaults to localStorage (if present); pass `null` for memory only.
 * Every storage call is wrapped in try/catch; the in-memory copy always holds the latest save.
 */
export function createSaveStore(storage: StorageAdapter | null = browserStorage()): SaveStore {
  let memory: string | null = null;
  return {
    load(seed = 1) {
      // memory holds this session's latest write (it may never have reached storage)
      const fromMemory = parseSave(memory);
      if (fromMemory) return fromMemory;
      let raw: string | null = null;
      try {
        raw = storage ? storage.getItem(SAVE_KEY) : null;
      } catch {
        raw = null;
      }
      return parseSave(raw) ?? defaultSave(seed);
    },
    save(file) {
      const raw = serializeSave(file);
      memory = raw;
      if (!storage) return false;
      try {
        storage.setItem(SAVE_KEY, raw);
        return true;
      } catch {
        return false;
      }
    },
    clear() {
      memory = null;
      try {
        storage?.removeItem(SAVE_KEY);
      } catch {
        // storage unavailable: the memory copy is already gone
      }
    },
  };
}
