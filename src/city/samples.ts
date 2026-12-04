/**
 * Judge mode ("โหลดแฟ้มตัวอย่าง"): three ready-made player profiles so the city reacts from the first heist.
 *   sneaky  → rake takedowns, quiet, rarely seen         → city answers with motionSensors
 *   chaotic → chickens and bees everywhere, loud, seen   → city answers with animalSpeakers
 *   greedy  → takes every pile, loud, same route         → city answers with extraRiot
 * Each is built by folding three hand-made heists, so the numbers stay consistent with foldHeist.
 */
import type { HeistResult, HeistStats, PlayerProfile, SaveFile } from '../core/types';
import { emptyProfile, foldHeist } from './profile';

export type SampleProfileId = NonNullable<SaveFile['sampleProfile']>;
export const SAMPLE_PROFILE_IDS: readonly SampleProfileId[] = ['sneaky', 'chaotic', 'greedy'];

function sampleHeist(i: number, stats: Omit<HeistStats, 'turns' | 'roomsEntered' | 'lootAvailable'>): HeistResult {
  return {
    seed: 1000 + i,
    districtId: 'branch',
    outcome: stats.timesCaught >= 3 ? 'caught' : 'escaped',
    lootValue: stats.lootTaken,
    countermeasures: [],
    stats: { turns: 24, roomsEntered: 4, lootAvailable: 400, ...stats },
  };
}

const SAMPLE_HEISTS: Record<SampleProfileId, HeistResult[]> = {
  sneaky: [
    ['f0r1:left', 'f1r0:left'],
    ['f0r1:left', 'f1r0:right'],
    ['f0r1:right', 'f1r0:right'],
  ].map((routeChoices, i) =>
    sampleHeist(i, {
      routeChoices,
      toolUses: { rake: 3, scarecrow: 1 },
      tagUses: { decoy: 1, scarecrow: 1 },
      noise: 2,
      timesSpotted: 0,
      timesCaught: 0,
      maxHeat: 10,
      lootTaken: 150,
      takedowns: 3,
    }),
  ),
  chaotic: [
    ['f0r1:left', 'f1r0:left'],
    ['f0r1:middle', 'f1r0:middle'],
    ['f0r1:right', 'f1r0:right'],
  ].map((routeChoices, i) =>
    sampleHeist(i, {
      routeChoices,
      toolUses: { chickens: 2, beehive: 2 },
      tagUses: { animal: 4, chicken: 2, bee: 2, noise: 2 },
      noise: 36,
      timesSpotted: 4,
      timesCaught: 1,
      maxHeat: 60,
      lootTaken: 100,
      takedowns: 0,
    }),
  ),
  greedy: [0, 1, 2].map((i) =>
    sampleHeist(i, {
      routeChoices: ['f0r1:left', 'f1r0:left'],
      toolUses: { cowbell: 2, scarecrow: 1 },
      tagUses: { noise: 2, decoy: 1, scarecrow: 1 },
      noise: 48,
      timesSpotted: 6,
      timesCaught: 1,
      maxHeat: 80,
      lootTaken: 400,
      takedowns: 0,
    }),
  ),
};

/** A fresh copy of a judge sample profile. */
export function sampleProfile(id: SampleProfileId): PlayerProfile {
  return SAMPLE_HEISTS[id].reduce(foldHeist, emptyProfile());
}
