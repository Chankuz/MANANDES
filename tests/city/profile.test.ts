import { describe, expect, it } from 'vitest';
import { PROFILE_FEATURES, type HeistResult, type HeistStats } from '../../src/core/types';
import { emptyProfile, foldHeist, profileFeatures } from '../../src/city';

function heist(stats: Partial<HeistStats>, outcome: HeistResult['outcome'] = 'escaped'): HeistResult {
  return {
    seed: 1,
    districtId: 'branch',
    outcome,
    lootValue: 0,
    countermeasures: [],
    stats: {
      turns: 20,
      roomsEntered: 4,
      routeChoices: [],
      toolUses: {},
      tagUses: {},
      noise: 0,
      timesSpotted: 0,
      timesCaught: 0,
      maxHeat: 0,
      lootTaken: 0,
      lootAvailable: 0,
      takedowns: 0,
      ...stats,
    },
  };
}

const foldAll = (results: HeistResult[]) => results.reduce(foldHeist, emptyProfile());

describe('foldHeist', () => {
  it('adds up every stat and never mutates its inputs', () => {
    const p0 = emptyProfile();
    const h = heist({
      routeChoices: ['f0:left', 'f1:right'],
      toolUses: { rake: 2 },
      tagUses: { animal: 1 },
      noise: 7,
      timesSpotted: 1,
      timesCaught: 1,
      lootTaken: 200,
      lootAvailable: 300,
      takedowns: 2,
    });
    const before = structuredClone(h);
    const p1 = foldHeist(p0, h);
    const p2 = foldHeist(p1, h);

    expect(p0).toEqual(emptyProfile());
    expect(h).toEqual(before);
    expect(p1.heists).toBe(1);
    expect(p2).toMatchObject({
      heists: 2,
      routeCounts: { 'f0:left': 2, 'f1:right': 2 },
      toolCounts: { rake: 4 },
      tagCounts: { animal: 2 },
      totalNoise: 14,
      totalTurns: 40,
      totalRooms: 8,
      totalLootTaken: 400,
      totalLootAvailable: 600,
      totalSpotted: 2,
      totalCaught: 2,
      totalTakedowns: 4,
    });
  });
});

describe('profileFeatures', () => {
  it('empty profile ⇒ all zero', () => {
    const f = profileFeatures(emptyProfile());
    for (const k of PROFILE_FEATURES) expect(f[k]).toBe(0);
  });

  it('every feature stays in 0..1 even for extreme stats', () => {
    const f = profileFeatures(
      foldAll([
        heist({
          turns: 0,
          roomsEntered: 0,
          noise: 1e9,
          timesSpotted: 1e6,
          takedowns: 1e6,
          lootTaken: 999,
          lootAvailable: 1,
          tagUses: { sightBlock: 5 },
        }),
      ]),
    );
    for (const k of PROFILE_FEATURES) {
      expect(f[k]).toBeGreaterThanOrEqual(0);
      expect(f[k]).toBeLessThanOrEqual(1);
    }
  });

  it('routeRepeat: same choice every time ⇒ 1, alternating ⇒ lower, one heist ⇒ 0', () => {
    const same = foldAll([1, 2, 3, 4].map(() => heist({ routeChoices: ['f0:left', 'f1:right'] })));
    const alt = foldAll(['left', 'right', 'left', 'right'].map((d) => heist({ routeChoices: [`f0:${d}`] })));
    expect(profileFeatures(same).routeRepeat).toBe(1);
    expect(profileFeatures(alt).routeRepeat).toBeCloseTo(1 / 3);
    expect(profileFeatures(foldAll([heist({ routeChoices: ['f0:left'] })])).routeRepeat).toBe(0);
  });

  it('stealth: quiet, unseen, takedowns ⇒ high; loud and spotted ⇒ low', () => {
    const sneaky = profileFeatures(foldAll([heist({ noise: 0, timesSpotted: 0, takedowns: 4 })]));
    const loud = profileFeatures(foldAll([heist({ noise: 60, timesSpotted: 6, takedowns: 0 })]));
    expect(sneaky.stealth).toBe(1);
    expect(loud.stealth).toBe(0);
  });

  it('animalUse / terrainUse are shares of tag uses', () => {
    const f = profileFeatures(foldAll([heist({ tagUses: { animal: 2, chicken: 2, bee: 1, slippery: 2, heavy: 1, noise: 2 } })]));
    expect(f.animalUse).toBeCloseTo(5 / 10);
    expect(f.terrainUse).toBeCloseTo(3 / 10);
  });

  it('blindSpots: sightBlock use while unseen ⇒ high; spotted all the time ⇒ 0', () => {
    const hidden = profileFeatures(foldAll([heist({ tagUses: { sightBlock: 3, noise: 1 } })]));
    const seen = profileFeatures(foldAll([heist({ tagUses: { sightBlock: 3 }, timesSpotted: 8 })]));
    const none = profileFeatures(foldAll([heist({ tagUses: { noise: 3 } })]));
    expect(hidden.blindSpots).toBe(1);
    expect(seen.blindSpots).toBe(0);
    expect(none.blindSpots).toBe(0);
  });

  it('loudGreedy: takes all the loot loudly ⇒ 1; quiet and empty-handed ⇒ 0', () => {
    const greedy = profileFeatures(foldAll([heist({ noise: 40, lootTaken: 500, lootAvailable: 500 })]));
    const modest = profileFeatures(foldAll([heist({ noise: 0, lootTaken: 0, lootAvailable: 500 })]));
    const halfQuiet = profileFeatures(foldAll([heist({ noise: 0, lootTaken: 250, lootAvailable: 500 })]));
    expect(greedy.loudGreedy).toBe(1);
    expect(modest.loudGreedy).toBe(0);
    expect(halfQuiet.loudGreedy).toBeCloseTo(0.3);
  });
});
