/**
 * City bandit — picks countermeasures before each heist (Thompson sampling).
 * Pure TypeScript: no Phaser, no DOM, randomness only via the seeded Rng.
 */
import { COUNTERMEASURE_IDS, type BanditState } from '../core/types';

/** Every arm at Beta(1, 1): the city has no opinion yet. */
export function uniformBandit(): BanditState {
  return Object.fromEntries(COUNTERMEASURE_IDS.map((id) => [id, { alpha: 1, beta: 1 }])) as BanditState;
}
