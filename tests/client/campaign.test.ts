import { describe, expect, it } from 'vitest';
import { SAMPLE_PROFILE_IDS } from '../../src/city';
import { loadContentPack } from '../../src/content';
import { engine } from '../../src/core';
import { COUNTERMEASURE_IDS, type HeistResult, type SaveFile } from '../../src/core/types';
import {
  canContinue,
  concludeHeist,
  judgeCampaign,
  newCampaign,
  nextHeistSeed,
  prepareHeist,
  setGraceMode,
  store,
} from '../../src/scenes/campaign';
import { defaultSave, STARTING_FARM_DEBT } from '../../src/save';

const pack = loadContentPack();
const LOADOUT = ['chickens', 'scarecrow', 'beehive'];

/** A finished heist for `save`: runs newHeist for real, then reports `outcome` with `loot`. */
function resultFor(save: SaveFile, outcome: HeistResult['outcome'], loot: number): HeistResult {
  const prepared = prepareHeist(save, pack, LOADOUT);
  const state = engine.newHeist(pack, prepared.options);
  return {
    seed: state.seed,
    districtId: state.districtId,
    outcome,
    lootValue: loot,
    countermeasures: [...prepared.countermeasures],
    stats: { ...structuredClone(state.stats), turns: 6, lootTaken: loot },
  };
}

describe('campaign: before a heist', () => {
  it('prepareHeist is deterministic and picks 2 distinct known countermeasures', () => {
    const save = defaultSave(123);
    const a = prepareHeist(save, pack, LOADOUT);
    const b = prepareHeist(save, pack, LOADOUT);
    expect(a).toEqual(b);
    expect(a.countermeasures).toHaveLength(2);
    expect(new Set(a.countermeasures).size).toBe(2);
    for (const id of a.countermeasures) expect(COUNTERMEASURE_IDS).toContain(id);
    expect(a.options).toMatchObject({ seed: a.seed, districtId: 'branch', loadout: LOADOUT, countermeasures: a.countermeasures });
  });

  it('the heist options carry grace mode and are accepted by newHeist', () => {
    const save = setGraceMode(defaultSave(5), true);
    const { options } = prepareHeist(save, pack, LOADOUT);
    expect(options.graceMode).toBe(true);
    const state = engine.newHeist(pack, options);
    expect(state.player.maxHearts).toBe(4);
    expect(state.activeCountermeasures).toEqual(options.countermeasures);
  });

  it('each heist of a campaign gets its own seed', () => {
    const save = defaultSave(9);
    const later = { ...save, dossier: [{ heist: 1, countermeasures: [], headlineKey: '', lineKeys: [] }] };
    expect(nextHeistSeed(later)).not.toBe(nextHeistSeed(save));
  });

  it('judge mode: the three sample dossiers make the city choose differently', () => {
    const picks = SAMPLE_PROFILE_IDS.map((id) => {
      const save = judgeCampaign(id);
      expect(save.sampleProfile).toBe(id);
      return [...prepareHeist(save, pack, LOADOUT).countermeasures].sort().join('+');
    });
    expect(new Set(picks).size).toBe(3);
  });
});

describe('campaign: after a heist', () => {
  it('folds the result into the save: dossier, profile, bandit, debt, letter — without mutating the input', () => {
    const before = newCampaign(77);
    const frozen = structuredClone(before);
    const prepared = prepareHeist(before, pack, LOADOUT);
    const out = concludeHeist(before, resultFor(before, 'escaped', 300), prepared, pack);

    expect(before).toEqual(frozen);
    expect(out.save.dossier).toHaveLength(1);
    expect(out.save.dossier[0]!.countermeasures).toEqual(prepared.countermeasures);
    expect(out.entry.headlineKey).not.toBe('');
    expect(out.save.profile.heists).toBe(before.profile.heists + 1);
    expect(out.save.bandit).not.toEqual(before.bandit);
    expect(out).toMatchObject({ debtBefore: STARTING_FARM_DEBT, debtAfter: STARTING_FARM_DEBT - 300, paid: 300 });
    expect(out.save.farmDebt).toBe(STARTING_FARM_DEBT - 300);
    expect(pack.text.bankLetters.some((l) => l.key === out.letterKey)).toBe(true);
    // stored, so Continue finds it
    expect(store.load().dossier).toHaveLength(1);
    expect(canContinue(store.load())).toBe(true);
  });

  it('debt never goes below 0 and paying it off picks the debt-cleared letter', () => {
    const before: SaveFile = { ...newCampaign(78), farmDebt: 100 };
    const out = concludeHeist(before, resultFor(before, 'escaped', 450), prepareHeist(before, pack, LOADOUT), pack);
    expect(out.debtAfter).toBe(0);
    expect(out.paid).toBe(100);
    const letter = pack.text.bankLetters.find((l) => l.key === out.letterKey);
    expect(letter?.when).toContain('debtCleared');
    expect(canContinue(out.save)).toBe(false);
  });

  it('a caught heist pays nothing', () => {
    const before = newCampaign(79);
    const out = concludeHeist(before, resultFor(before, 'caught', 0), prepareHeist(before, pack, LOADOUT), pack);
    expect(out.debtAfter).toBe(out.debtBefore);
    expect(out.paid).toBe(0);
  });
});
