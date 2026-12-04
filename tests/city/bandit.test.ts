import { describe, expect, it } from 'vitest';
import { COUNTERMEASURE_IDS, type CountermeasureId, type HeistResult } from '../../src/core/types';
import { createRng } from '../../src/core';
import { loadContentPack } from '../../src/content';
import {
  DEFAULT_COUNTERS,
  SAMPLE_PROFILE_IDS,
  chooseCountermeasures,
  countersFromDefs,
  emptyProfile,
  profileFeatures,
  sampleProfile,
  uniformBandit,
  updateBandit,
  type SampleProfileId,
} from '../../src/city';
import { sampleBeta, sampleGamma } from '../../src/city/bandit';

const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);
const MATCHING: Record<SampleProfileId, CountermeasureId> = {
  sneaky: 'motionSensors',
  chaotic: 'animalSpeakers',
  greedy: 'extraRiot',
};

const pick = (id: SampleProfileId, seed: number) =>
  chooseCountermeasures(uniformBandit(), profileFeatures(sampleProfile(id)), createRng(seed));

function result(outcome: HeistResult['outcome'], timesCaught: number, maxHeat: number): HeistResult {
  return {
    seed: 1,
    districtId: 'branch',
    outcome,
    lootValue: 0,
    countermeasures: [],
    stats: {
      turns: 10,
      roomsEntered: 2,
      routeChoices: [],
      toolUses: {},
      tagUses: {},
      noise: 0,
      timesSpotted: 0,
      timesCaught,
      maxHeat,
      lootTaken: 0,
      lootAvailable: 0,
      takedowns: 0,
    },
  };
}

describe('Beta / Gamma sampling', () => {
  it('Gamma mean ≈ shape (also for shape < 1)', () => {
    for (const shape of [0.5, 1, 3, 9]) {
      const rng = createRng(shape * 1000);
      let sum = 0;
      for (let i = 0; i < 20_000; i++) sum += sampleGamma(rng, shape);
      expect(sum / 20_000).toBeCloseTo(shape, 1);
    }
  });

  it('Beta mean ≈ alpha / (alpha + beta) and stays in [0, 1]', () => {
    for (const [a, b] of [[1, 1], [9, 1], [2, 5]] as const) {
      const rng = createRng(a * 31 + b);
      let sum = 0;
      for (let i = 0; i < 20_000; i++) {
        const v = sampleBeta(rng, a, b);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
        sum += v;
      }
      expect(sum / 20_000).toBeCloseTo(a / (a + b), 1);
    }
  });
});

describe('chooseCountermeasures', () => {
  it('picks k distinct ids', () => {
    const p = chooseCountermeasures(uniformBandit(), profileFeatures(emptyProfile()), createRng(1));
    expect(p).toHaveLength(2);
    expect(new Set(p).size).toBe(2);
    for (const id of p) expect(COUNTERMEASURE_IDS).toContain(id);
    expect(chooseCountermeasures(uniformBandit(), profileFeatures(emptyProfile()), createRng(1), 3)).toHaveLength(3);
  });

  it('same seed ⇒ same pick', () => {
    for (const id of SAMPLE_PROFILE_IDS) {
      for (const seed of SEEDS.slice(0, 20)) expect(pick(id, seed)).toEqual(pick(id, seed));
    }
  });

  it.each(SAMPLE_PROFILE_IDS)('%s sample profile picks its matching counter in ≥80% of 200 seeds', (id) => {
    const hits = SEEDS.filter((seed) => pick(id, seed).includes(MATCHING[id])).length;
    expect(hits / SEEDS.length).toBeGreaterThanOrEqual(0.8);
  });

  it("the three sample profiles' most frequent pairs differ", () => {
    const topPair = (id: SampleProfileId) => {
      const freq = new Map<string, number>();
      for (const seed of SEEDS) {
        const key = [...pick(id, seed)].sort().join('+');
        freq.set(key, (freq.get(key) ?? 0) + 1);
      }
      return [...freq.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    };
    const pairs = SAMPLE_PROFILE_IDS.map(topPair);
    expect(new Set(pairs).size).toBe(3);
  });

  it('learned evidence moves picks: an arm that keeps working gets chosen more', () => {
    const features = profileFeatures(emptyProfile());
    let bandit = uniformBandit();
    for (let i = 0; i < 20; i++) bandit = updateBandit(bandit, ['fastCameras'], result('caught', 1, 90));
    const hits = SEEDS.filter((s) => chooseCountermeasures(bandit, features, createRng(s)).includes('fastCameras'));
    expect(hits.length / SEEDS.length).toBeGreaterThanOrEqual(0.95);
  });

  it('countersFromDefs follows the content pack and matches the default table', () => {
    const counters = countersFromDefs(loadContentPack().countermeasures);
    expect(counters).toEqual(DEFAULT_COUNTERS);
    expect(countersFromDefs([])).toEqual(DEFAULT_COUNTERS);
  });
});

describe('updateBandit', () => {
  it('caught / timesCaught / high heat ⇒ alpha + 1 on each chosen arm; otherwise beta + 1', () => {
    const b0 = uniformBandit();
    const caught = updateBandit(b0, ['extraRiot', 'routeGuards'], result('caught', 3, 20));
    expect(caught.extraRiot).toEqual({ alpha: 2, beta: 1 });
    expect(caught.routeGuards).toEqual({ alpha: 2, beta: 1 });
    expect(caught.motionSensors).toEqual({ alpha: 1, beta: 1 });

    expect(updateBandit(b0, ['extraRiot'], result('escaped', 1, 0)).extraRiot).toEqual({ alpha: 2, beta: 1 });
    expect(updateBandit(b0, ['extraRiot'], result('escaped', 0, 70)).extraRiot).toEqual({ alpha: 2, beta: 1 });
    expect(updateBandit(b0, ['extraRiot'], result('escaped', 0, 69)).extraRiot).toEqual({ alpha: 1, beta: 2 });
    expect(b0).toEqual(uniformBandit());
  });

  it('a duplicated id is credited once', () => {
    expect(updateBandit(uniformBandit(), ['fastCameras', 'fastCameras'], result('caught', 1, 0)).fastCameras).toEqual({
      alpha: 2,
      beta: 1,
    });
  });
});
