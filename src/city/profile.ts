/**
 * Player profile — the city's long-run memory of how you play.
 * Pure TypeScript: no Phaser, no DOM.
 */
import type { PlayerProfile } from '../core/types';

/** A profile with no heists played. */
export function emptyProfile(): PlayerProfile {
  return {
    heists: 0,
    routeCounts: {},
    toolCounts: {},
    tagCounts: {},
    totalNoise: 0,
    totalTurns: 0,
    totalRooms: 0,
    totalLootTaken: 0,
    totalLootAvailable: 0,
    totalSpotted: 0,
    totalCaught: 0,
    totalTakedowns: 0,
  };
}
