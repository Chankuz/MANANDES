/**
 * Campaign glue between the city/save modules and the scenes. No Phaser here: it only calls the
 * pure city / save / engine APIs in the order the design asks for, so the scenes stay rendering-only.
 */
import {
  bankLetterFor,
  buildDossierEntry,
  chooseCountermeasures,
  countersFromDefs,
  favoriteRoutes,
  foldHeist,
  profileFeatures,
  sampleProfile,
  updateBandit,
  type SampleProfileId,
} from '../city';
import { createRng } from '../core';
import type { ContentPack, CountermeasureId, DossierEntry, HeistOptions, HeistResult, SaveFile } from '../core/types';
import { createSaveStore, defaultSave } from '../save';

/** Judge mode always uses this campaign seed so the three samples are comparable run to run. */
export const JUDGE_SEED = 2027;

export const store = createSaveStore();

// distinct RNG streams per purpose, all derived from the heist seed
const STREAM = { countermeasures: 0x0c17, dossier: 0xd055, letter: 0x1e77, bark: 0xba4c } as const;
const rngFor = (seed: number, stream: number) => createRng((seed ^ (stream * 0x9e3779b1)) >>> 0);

export function newCampaign(seed: number): SaveFile {
  store.clear();
  const save = defaultSave(seed);
  store.save(save);
  return save;
}

export function judgeCampaign(id: SampleProfileId): SaveFile {
  const save: SaveFile = { ...defaultSave(JUDGE_SEED), profile: sampleProfile(id), sampleProfile: id };
  store.save(save);
  return save;
}

/** A save worth continuing: at least one heist played and the farm not yet paid off. */
export function canContinue(save: SaveFile): boolean {
  return save.dossier.length > 0 && save.farmDebt > 0;
}

/** Seed of the next heist: fixed by the campaign seed and how many heists came before. */
export function nextHeistSeed(save: SaveFile): number {
  return (save.campaignSeed + save.dossier.length * 7919 + 1) >>> 0;
}

export interface PreparedHeist {
  seed: number;
  countermeasures: CountermeasureId[];
  options: HeistOptions;
}

/** The city picks 2 countermeasures from what it knows about the player, then the heist options. */
export function prepareHeist(save: SaveFile, pack: ContentPack, loadout: string[]): PreparedHeist {
  const seed = nextHeistSeed(save);
  const countermeasures = chooseCountermeasures(
    save.bandit,
    profileFeatures(save.profile),
    rngFor(seed, STREAM.countermeasures),
    2,
    countersFromDefs(pack.countermeasures),
  );
  return {
    seed,
    countermeasures,
    options: {
      seed,
      districtId: 'branch',
      loadout,
      countermeasures,
      favoriteRoutes: favoriteRoutes(save.profile),
      graceMode: save.settings.graceMode,
    },
  };
}

export interface HeistOutcome {
  save: SaveFile;
  entry: DossierEntry;
  debtBefore: number;
  debtAfter: number;
  paid: number;
  letterKey: string;
}

/** Fold one finished heist into the save (dossier, profile, bandit, debt, letter) and store it. */
export function concludeHeist(before: SaveFile, result: HeistResult, prepared: PreparedHeist, pack: ContentPack): HeistOutcome {
  const cms = prepared.countermeasures;
  // the dossier entry reads the save from BEFORE the fold
  const entry = buildDossierEntry(before, result, cms, pack, rngFor(prepared.seed, STREAM.dossier));
  const previous = before.dossier[before.dossier.length - 1];
  const debtBefore = before.farmDebt;
  const debtAfter = Math.max(0, debtBefore - result.lootValue);
  const save: SaveFile = {
    ...before,
    profile: foldHeist(before.profile, result),
    bandit: updateBandit(before.bandit, cms, result),
    dossier: [...before.dossier, entry],
    farmDebt: debtAfter,
  };
  const letterKey = bankLetterFor(debtBefore, debtAfter, pack, rngFor(prepared.seed, STREAM.letter), {
    countermeasureAdded: cms.some((id) => !previous?.countermeasures.includes(id)),
  });
  store.save(save);
  return { save, entry, debtBefore, debtAfter, paid: debtBefore - debtAfter, letterKey };
}

/** RNG for cosmetic barks during one heist. */
export function barkRng(seed: number) {
  return rngFor(seed, STREAM.bark);
}

export function setGraceMode(save: SaveFile, on: boolean): SaveFile {
  const next = { ...save, settings: { ...save.settings, graceMode: on } };
  store.save(next);
  return next;
}
