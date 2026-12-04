import { describe, expect, it } from 'vitest';
import { COUNTERMEASURE_IDS, type ContentPack, type HeistResult, type TextLine } from '../../src/core/types';
import { createRng } from '../../src/core';
import { loadContentPack } from '../../src/content';
import { defaultSave } from '../../src/save';
import { bankLetterFor, buildDossierEntry, heistTags, pickBark, pickLine, sampleProfile } from '../../src/city';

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
          const keys = realPack.text.dossier.filter((l) => l.when?.includes(`cm:${id}`) || l.key.toLowerCase() === `dossier.cm${id.toLowerCase()}`).map((l) => l.key);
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
        line('dossier.cmExtraRiot'),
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
    expect(pickBark(realPack, ['caught'], createRng(1))).toBe('barks.caughtOnce');
  });
});

describe('bankLetterFor', () => {
  const pack = withText({
    bankLetters: [
      line('bankLetters.generic'),
      line('bankLetters.paid', ['paidOff']),
      line('bankLetters.nothing', ['noPayment']),
      line('bankLetters.big', ['debtDown', 'bigPayment']),
    ],
  });

  it('picks by debt change', () => {
    expect(bankLetterFor(1000, 0, pack, createRng(1))).toBe('bankLetters.big');
    expect(bankLetterFor(1000, 1000, pack, createRng(1))).toBe('bankLetters.nothing');
    expect(bankLetterFor(1000, 900, pack, createRng(1))).toBe('bankLetters.generic');
  });

  it('falls back to any letter in the real pack and is deterministic', () => {
    expect(bankLetterFor(5000, 4000, realPack, createRng(2))).toBe(bankLetterFor(5000, 4000, realPack, createRng(2)));
    expect(bankLetterFor(5000, 4000, realPack)).not.toBe('');
  });
});
