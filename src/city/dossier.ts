/**
 * Dossier + text picker: chooses keyed lines from the text pack (headlines, dossier, barks, bankLetters)
 * by `when` tags. Returns keys only; the client looks the text up.
 *
 * Matching rule: a line matches when EVERY tag in its `when` is in the current tag set.
 * Among matching tagged lines the most specific (most `when` tags) wins; ties are broken with the seeded Rng.
 * No tagged line matches ⇒ a generic line (empty/missing `when`). The pickers never throw on missing pools.
 *
 * Tags the city derives (see `heistTags`):
 *   - outcome: 'escaped' | 'caught' | 'abandoned'
 *   - each ProfileFeature scoring ≥ FEATURE_TAG_THRESHOLD, by name ('stealth', 'animalUse', …),
 *     plus persona aliases: stealth → 'sneaky', animalUse → 'chaotic', loudGreedy → 'greedy'
 *   - 'cm:<countermeasureId>' for each countermeasure deployed this heist
 *   - 'firstHeist' on the campaign's first heist
 * Bank letters use: 'paidOff' (debt ≤ 0), 'debtDown' / 'noPayment', 'bigPayment' (≥ BIG_PAYMENT_SHARE of the debt).
 * Pure TypeScript: no Phaser, no DOM, randomness only via the seeded Rng.
 */
import {
  PROFILE_FEATURES,
  type ContentPack,
  type CountermeasureId,
  type DossierEntry,
  type HeistResult,
  type PlayerProfile,
  type ProfileFeature,
  type Rng,
  type SaveFile,
  type TextLine,
} from '../core/types';
import { foldHeist, profileFeatures } from './profile';

/** A profile feature at or above this score becomes a tag. */
export const FEATURE_TAG_THRESHOLD = 0.5;
/** A payment of at least this share of the debt before counts as 'bigPayment'. */
export const BIG_PAYMENT_SHARE = 0.25;

const PERSONA_ALIASES: Partial<Record<ProfileFeature, string>> = {
  stealth: 'sneaky',
  animalUse: 'chaotic',
  loudGreedy: 'greedy',
};

/** Tags describing a heist: outcome, strong habits of the (already folded) profile, deployed countermeasures. */
export function heistTags(profile: PlayerProfile, result: HeistResult, chosen: readonly CountermeasureId[]): string[] {
  const tags = new Set<string>([result.outcome]);
  const features = profileFeatures(profile);
  for (const f of PROFILE_FEATURES) {
    if (features[f] < FEATURE_TAG_THRESHOLD) continue;
    tags.add(f);
    const alias = PERSONA_ALIASES[f];
    if (alias) tags.add(alias);
  }
  for (const id of chosen) tags.add(`cm:${id}`);
  if (profile.heists <= 1) tags.add('firstHeist');
  return [...tags];
}

const whenOf = (line: TextLine): string[] => line.when ?? [];

/**
 * Pick one line: the most specific tagged line whose `when` ⊆ tags, else a generic line, else null.
 * With no rng the first candidate is taken (still deterministic).
 */
export function pickLine(lines: readonly TextLine[], tags: Iterable<string>, rng?: Rng): TextLine | null {
  const have = new Set(tags);
  let best: TextLine[] = [];
  let bestSize = 0;
  for (const line of lines) {
    const when = whenOf(line);
    if (when.length === 0 || !when.every((t) => have.has(t))) continue;
    if (when.length > bestSize) {
      best = [line];
      bestSize = when.length;
    } else if (when.length === bestSize) best.push(line);
  }
  if (best.length === 0) best = lines.filter((l) => whenOf(l).length === 0);
  if (best.length === 0) return null;
  return best[rng ? rng.int(0, best.length - 1) : 0] ?? null;
}

/** "routeGuards" → "dossier.cmRouteGuards": the key-name convention used before lines carry cm: tags. */
const cmKey = (id: CountermeasureId): string => `dossier.cm${id[0]!.toUpperCase()}${id.slice(1)}`;

/** Lines about one countermeasure: tagged `cm:<id>` (respecting their other tags), else the conventional key. */
function countermeasureLine(lines: readonly TextLine[], id: CountermeasureId, tags: Set<string>, rng: Rng): TextLine | null {
  const tag = `cm:${id}`;
  const tagged = lines.filter((l) => whenOf(l).includes(tag));
  return pickLine(tagged, tags, rng) ?? lines.find((l) => l.key === cmKey(id) && whenOf(l).length === 0) ?? null;
}

const isCmLine = (l: TextLine): boolean =>
  whenOf(l).some((t) => t.startsWith('cm:')) || /^dossier\.cm[A-Z]/.test(l.key);

/**
 * The dossier page for one finished heist.
 * `save` is the save BEFORE this heist is folded in (its profile gets `result` folded here).
 * Lines: one per deployed countermeasure (when the pack has one), then one line about the player's habits.
 * Headline: most specific matching headline, else a generic one, else any headline (never empty if the pool isn't).
 */
export function buildDossierEntry(
  save: SaveFile,
  result: HeistResult,
  chosen: readonly CountermeasureId[],
  pack: ContentPack,
  rng: Rng,
): DossierEntry {
  const profile = foldHeist(save.profile, result);
  const tags = new Set(heistTags(profile, result, chosen));

  const headlines = pack.text.headlines ?? [];
  const headline = pickLine(headlines, tags, rng) ?? (headlines.length ? headlines[rng.int(0, headlines.length - 1)]! : null);

  const dossier = pack.text.dossier ?? [];
  const lineKeys: string[] = [];
  for (const id of new Set(chosen)) {
    const line = countermeasureLine(dossier, id, tags, rng);
    if (line && !lineKeys.includes(line.key)) lineKeys.push(line.key);
  }
  const habit = pickLine(
    dossier.filter((l) => !isCmLine(l)),
    tags,
    rng,
  );
  if (habit && !lineKeys.includes(habit.key)) lineKeys.push(habit.key);

  return {
    heist: profile.heists,
    countermeasures: [...chosen],
    headlineKey: headline?.key ?? '',
    lineKeys,
  };
}

/** A bark for the given event/situation tags (e.g. ['caught'], ['rakeFail']), or null if none fits. */
export function pickBark(pack: ContentPack, tags: Iterable<string>, rng: Rng): string | null {
  return pickLine(pack.text.barks ?? [], tags, rng)?.key ?? null;
}

/** Tags for the bank's letter after a heist. */
export function bankLetterTags(debtBefore: number, debtAfter: number): string[] {
  const tags: string[] = [];
  if (debtAfter <= 0) tags.push('paidOff');
  if (debtAfter < debtBefore) tags.push('debtDown');
  else tags.push('noPayment');
  if (debtBefore > 0 && debtBefore - debtAfter >= BIG_PAYMENT_SHARE * debtBefore) tags.push('bigPayment');
  return tags;
}

/** The bank letter key for a debt change: best tagged match, else generic, else any letter, else ''. */
export function bankLetterFor(debtBefore: number, debtAfter: number, pack: ContentPack, rng?: Rng): string {
  const letters = pack.text.bankLetters ?? [];
  const line = pickLine(letters, bankLetterTags(debtBefore, debtAfter), rng) ?? letters[0] ?? null;
  return line?.key ?? '';
}
