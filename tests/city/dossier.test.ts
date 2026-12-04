import { describe, expect, it } from 'vitest';
import { COUNTERMEASURE_IDS, type ContentPack, type HeistResult, type TextLine } from '../../src/core/types';
import { createRng } from '../../src/core';
import { loadContentPack } from '../../src/content';
import { STARTING_FARM_DEBT, defaultSave } from '../../src/save';
import { bankLetterFor, bankLetterTags, buildDossierEntry, foldHeist, heistTags, pickBark, pickLine, sampleProfile } from '../../src/city';

const realPack = loadContentPack();

function withText(text: Partial<ContentPack['text']>): ContentPack {
  return { ...realPack, text: { ...realPack.text, headlines: [], dossier: [], barks: [], bankLetters: [], ...text } };
}

function result(outcome: HeistResult['outcome'] = 'escaped'): HeistResult {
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
      tagUses: { animal: 4, chicken: 2 },
      noise: 30,
      timesSpotted: 4,
      timesCaught: outcome === 'caught' ? 3 : 0,
      maxHeat: 50,
      lootTaken: 100,
      lootAvailable: 400,
      takedowns: 0,
    },
  };
}

const line = (key: string, when?: string[]): TextLine => ({ key, text: key, ...(when ? { when } : {}) });

describe('pickLine', () => {
  const lines = [line('a.generic'), line('a.caught', ['caught']), line('a.caughtAnimal', ['caught', 'animalUse'])];

  it('most specific match wins; all `when` tags must be present', () => {
    expect(pickLine(lines, ['caught', 'animalUse'])?.key).toBe('a.caughtAnimal');
    expect(pickLine(lines, ['caught'])?.key).toBe('a.caught');
  });

  it('falls back to a generic line, then null', () => {
    expect(pickLine(lines, ['escaped'])?.key).toBe('a.generic');
    expect(pickLine([line('x', ['caught'])], ['escaped'])).toBeNull();
    expect(pickLine([], ['caught'])).toBeNull();
  });
});

describe('heistTags', () => {
  it('outcome, strong features + persona alias, cm:<id>, firstHeist', () => {
    const tags = heistTags(sampleProfile('chaotic'), result('caught'), ['animalSpeakers']);
    expect(tags).toEqual(expect.arrayContaining(['caught', 'animalUse', 'chaotic', 'cm:animalSpeakers']));
    expect(tags).not.toContain('firstHeist');
    expect(heistTags({ ...sampleProfile('chaotic'), heists: 1 }, result(), [])).toContain('firstHeist');
  });
});

describe('buildDossierEntry', () => {
  const save = defaultSave(1);

  it('is deterministic per seed', () => {
    const pack = withText({
      headlines: [line('headlines.a'), line('headlines.b'), line('headlines.c')],
      dossier: [line('dossier.x'), line('dossier.y'), line('dossier.z')],
    });
    for (let seed = 1; seed <= 30; seed++) {
      const a = buildDossierEntry(save, result(), ['extraRiot', 'routeGuards'], pack, createRng(seed));
      const b = buildDossierEntry(save, result(), ['extraRiot', 'routeGuards'], pack, createRng(seed));
      expect(a).toEqual(b);
    }
  });

  it('every chosen countermeasure adds a dossier line (real pack, any pair)', () => {
    for (const a of COUNTERMEASURE_IDS) {
      for (const b of COUNTERMEASURE_IDS) {
        if (a === b) continue;
        const entry = buildDossierEntry(save, result(), [a, b], realPack, createRng(7));
        expect(entry.countermeasures).toEqual([a, b]);
        for (const id of [a, b]) {
          const keys = realPack.text.dossier.filter((l) => l.when?.includes(`cm:${id}`)).map((l) => l.key);
          expect(entry.lineKeys.some((k) => keys.includes(k))).toBe(true);
        }
        expect(entry.headlineKey).not.toBe('');
      }
    }
  });

  it('prefers cm:-tagged lines that also match the situation, and adds a habit line', () => {
    const pack = withText({
      headlines: [line('headlines.generic'), line('headlines.chickens', ['animalUse'])],
      dossier: [
        line('dossier.riotCaught', ['cm:extraRiot', 'caught']),
        line('dossier.riotAny', ['cm:extraRiot']),
        line('dossier.chickenHabit', ['chaotic']),
        line('dossier.generic'),
      ],
    });
    const caught = buildDossierEntry(save, result('caught'), ['extraRiot'], pack, createRng(3));
    expect(caught.headlineKey).toBe('headlines.chickens');
    expect(caught.lineKeys).toEqual(['dossier.riotCaught', 'dossier.chickenHabit']);
    expect(caught.heist).toBe(1);

    const escaped = buildDossierEntry(save, result('escaped'), ['extraRiot'], pack, createRng(3));
    expect(escaped.lineKeys[0]).toBe('dossier.riotAny');
  });

  it('falls back to generic lines when no tag matches', () => {
    const pack = withText({
      headlines: [line('headlines.generic'), line('headlines.never', ['nope'])],
      dossier: [line('dossier.generic'), line('dossier.never', ['nope'])],
    });
    const quiet = { ...result(), stats: { ...result().stats, tagUses: {}, noise: 0, timesSpotted: 0 } };
    const entry = buildDossierEntry(save, quiet, ['fastCameras'], pack, createRng(1));
    expect(entry.headlineKey).toBe('headlines.generic');
    expect(entry.lineKeys).toEqual(['dossier.generic']);
  });

  it('empty pools give an empty entry instead of throwing', () => {
    const entry = buildDossierEntry(save, result(), ['fastCameras'], withText({}), createRng(1));
    expect(entry).toMatchObject({ headlineKey: '', lineKeys: [] });
  });
});

describe('pickBark', () => {
  it('matches tags, falls back to generic, else null', () => {
    const pack = withText({ barks: [line('barks.caught', ['caught']), line('barks.any')] });
    expect(pickBark(pack, ['caught'], createRng(1))).toBe('barks.caught');
    expect(pickBark(pack, ['rakeFail'], createRng(1))).toBe('barks.any');
    expect(pickBark(withText({ barks: [line('barks.caught', ['caught'])] }), ['x'], createRng(1))).toBeNull();
      });
});

describe('bankLetterFor', () => {
  it('priority is decided in code: debtCleared beats everything, whatever the tag counts', () => {
    const pack = withText({
      bankLetters: [
        line('bankLetters.intro'),
        line('bankLetters.update', ['debtUpdate']),
        line('bankLetters.paid', ['paymentReceived']),
        line('bankLetters.paidLoud', ['paymentReceived', 'debtHalf']),
        line('bankLetters.half', ['debtHalf']),
        line('bankLetters.security', ['countermeasureAdded']),
        line('bankLetters.cleared', ['debtCleared']),
      ],
    });
    const key = (before: number, after: number, opts = {}) =>
      bankLetterFor(before, after, pack, createRng(1), { startingDebt: 5000, ...opts });
    expect(key(3000, 0)).toBe('bankLetters.cleared');
    expect(key(1000, -50)).toBe('bankLetters.cleared');
    expect(key(3000, 2000)).toBe('bankLetters.half');
    expect(key(5000, 4000, { countermeasureAdded: true })).toBe('bankLetters.paid');
    expect(key(5000, 5000, { countermeasureAdded: true })).toBe('bankLetters.security');
    expect(key(5000, 5000)).toBe('bankLetters.update');
  });

  it('real pool: the letter carries the most important tag and is deterministic per seed', () => {
    const cases: [number, number, object, string][] = [
      [1000, 0, {}, 'debtCleared'],
      [3000, 2000, {}, 'debtHalf'],
      [5000, 4000, {}, 'paymentReceived'],
      [5000, 5000, { countermeasureAdded: true }, 'countermeasureAdded'],
      [5000, 5000, {}, 'debtUpdate'],
    ];
    for (const [before, after, opts, tag] of cases) {
      for (let seed = 1; seed <= 10; seed++) {
        const k = bankLetterFor(before, after, realPack, createRng(seed), { startingDebt: 5000, ...opts });
        expect(k).toBe(bankLetterFor(before, after, realPack, createRng(seed), { startingDebt: 5000, ...opts }));
        const letter = realPack.text.bankLetters.find((l) => l.key === k);
        if (realPack.text.bankLetters.some((l) => l.when?.includes(tag))) expect(letter?.when).toContain(tag);
        else expect(letter?.when ?? []).toEqual([]);
      }
    }
  });

  it('tags: half is crossed only once; startingDebt defaults to STARTING_FARM_DEBT', () => {
    expect(bankLetterTags(2000, 1500, { startingDebt: 5000 })).toEqual(['paymentReceived']);
    expect(bankLetterTags(STARTING_FARM_DEBT, STARTING_FARM_DEBT / 2 - 1)).toContain('debtHalf');
  });

  it('falls back to the untagged letter, then any letter, then empty', () => {
    const generic = withText({ bankLetters: [line('bankLetters.intro'), line('bankLetters.x', ['nope'])] });
    expect(bankLetterFor(5000, 4000, generic, createRng(1))).toBe('bankLetters.intro');
    expect(bankLetterFor(5000, 4000, withText({ bankLetters: [line('bankLetters.x', ['nope'])] }))).toBe('bankLetters.x');
    expect(bankLetterFor(5000, 4000, withText({}))).toBe('');
  });
});

describe('real K-08 pools', () => {
  it('headline matches the heist (outcome / habit / countermeasure tags)', () => {
    const save = { ...defaultSave(1), profile: sampleProfile('chaotic') };
    for (let seed = 1; seed <= 50; seed++) {
      const entry = buildDossierEntry(save, result('caught'), ['animalSpeakers', 'extraRiot'], realPack, createRng(seed));
      const tags = heistTags(foldHeist(save.profile, result('caught')), result('caught'), ['animalSpeakers', 'extraRiot']);
      const headline = realPack.text.headlines.find((l) => l.key === entry.headlineKey)!;
      expect(headline).toBeDefined();
      for (const t of headline.when ?? []) expect(tags).toContain(t);
      expect(entry).toEqual(buildDossierEntry(save, result('caught'), ['animalSpeakers', 'extraRiot'], realPack, createRng(seed)));
    }
  });

  it('dossier: a cm:-tagged line per countermeasure, then at most one note without cm: tags', () => {
    const chosen = ['fastCameras', 'routeGuards'] as const;
    const byKey = new Map(realPack.text.dossier.map((l) => [l.key, l]));
    const entry = buildDossierEntry(defaultSave(1), result(), [...chosen], realPack, createRng(4));
    chosen.forEach((id, i) => {
      if (realPack.text.dossier.some((l) => l.when?.includes(`cm:${id}`))) {
        expect(byKey.get(entry.lineKeys[i]!)?.when).toContain(`cm:${id}`);
      }
    });
    const notes = entry.lineKeys.filter((k) => !(byKey.get(k)?.when ?? []).some((t) => t.startsWith('cm:')));
    expect(notes.length).toBeLessThanOrEqual(1);
    for (const k of entry.lineKeys) expect(byKey.has(k)).toBe(true);
  });

  it('barks: the pick is one of the lines tagged for the event, deterministic per seed', () => {
    for (const tag of ['heistStart', 'spotted', 'caught', 'lootTaken', 'greedy', 'toolUsed:chickens', 'takedown', 'rakeFail', 'lowHeart', 'escaped', 'lost']) {
      const k = pickBark(realPack, [tag], createRng(1));
      expect(k).toBe(pickBark(realPack, [tag], createRng(1)));
      const matching = realPack.text.barks.filter((l) => (l.when ?? []).length > 0 && l.when!.every((t) => t === tag));
      if (matching.length > 0) expect(matching.map((l) => l.key)).toContain(k);
    }
  });
});
