/**
 * Player profile — the city's long-run memory of how you play.
 * `foldHeist` adds one heist to the profile; `profileFeatures` turns it into six 0..1 scores,
 * one per `ProfileFeature` (the thing each countermeasure answers).
 * Pure TypeScript: no Phaser, no DOM.
 */
import { PROFILE_FEATURES, type HeistResult, type PlayerProfile, type ProfileFeature, type Tag } from '../core/types';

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

function addCounts<K extends string>(into: Partial<Record<K, number>>, from: Partial<Record<K, number>>): void {
  for (const [k, v] of Object.entries(from) as [K, number | undefined][]) {
    if (v) into[k] = (into[k] ?? 0) + v;
  }
}

/** Add one finished heist to the profile. Returns a new profile; never mutates the inputs. */
export function foldHeist(profile: PlayerProfile, result: HeistResult): PlayerProfile {
  const s = result.stats;
  const next: PlayerProfile = {
    ...profile,
    routeCounts: { ...profile.routeCounts },
    toolCounts: { ...profile.toolCounts },
    tagCounts: { ...profile.tagCounts },
  };
  next.heists += 1;
  for (const choice of s.routeChoices) next.routeCounts[choice] = (next.routeCounts[choice] ?? 0) + 1;
  addCounts(next.toolCounts, s.toolUses);
  addCounts(next.tagCounts, s.tagUses);
  next.totalNoise += s.noise;
  next.totalTurns += s.turns;
  next.totalRooms += s.roomsEntered;
  next.totalLootTaken += s.lootTaken;
  next.totalLootAvailable += s.lootAvailable;
  next.totalSpotted += s.timesSpotted;
  next.totalCaught += s.timesCaught;
  next.totalTakedowns += s.takedowns;
  return next;
}

// ─── Features ────────────────────────────────────────────────────────────────

/** Noise radius per turn that counts as fully loud (e.g. a radius-4 noise every other turn). */
export const LOUD_NOISE_PER_TURN = 2;
/** Times spotted per room that counts as "never hidden". */
export const SPOTTED_PER_ROOM_MAX = 1;
/** Takedowns per room that count as a full stealth-killer. */
export const TAKEDOWNS_PER_ROOM_MAX = 1;
/** sightBlock share of all tag uses that counts as fully relying on blind spots. */
export const SIGHT_BLOCK_SHARE_MAX = 0.5;

export const ANIMAL_TAGS: readonly Tag[] = ['animal', 'chicken', 'bee'];
export const TERRAIN_TAGS: readonly Tag[] = ['slippery', 'sightBlock', 'heavy'];

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const ratio = (a: number, b: number): number => (b > 0 ? a / b : 0);

/**
 * Route repeat = how often the player made the same choice again at the same decision point.
 * Choices look like "f0r1:left" (v2: f<floor>r<room>:<side>); the decision point is everything before the last ':'.
 * Per point with n choices, the favourite taken m times gives m−1 repeats out of n−1 chances.
 * Score = Σ(m−1) / Σ(n−1) — 0 with no repeat chances yet, 1 = always the same way.
 */
function splitChoice(choice: string): [point: string, side: string] {
  const cut = choice.lastIndexOf(':');
  return cut >= 0 ? [choice.slice(0, cut), choice.slice(cut + 1)] : ['', choice];
}

function routeRepeat(routeCounts: Record<string, number>): number {
  const points = new Map<string, { total: number; max: number }>();
  for (const [choice, n] of Object.entries(routeCounts)) {
    const [point] = splitChoice(choice);
    const p = points.get(point) ?? { total: 0, max: 0 };
    p.total += n;
    p.max = Math.max(p.max, n);
    points.set(point, p);
  }
  let repeats = 0;
  let chances = 0;
  for (const p of points.values()) {
    if (p.total < 2) continue;
    repeats += p.max - 1;
    chances += p.total - 1;
  }
  return clamp01(ratio(repeats, chances));
}

/**
 * The player's favourite routes for `HeistOptions.favoriteRoutes` (routeGuards places guards there).
 * For each decision point (`f<floor>r<room>`) take its most-chosen side, then keep the n points whose
 * favourite was chosen most often. Ties (side within a point, and between points) go to the smaller key,
 * so the result is deterministic. Returns keys like "f0r1:left", in the HeistStats.routeChoices format.
 */
export function favoriteRoutes(profile: PlayerProfile, n = 3): string[] {
  const best = new Map<string, { side: string; count: number }>();
  for (const [choice, count] of Object.entries(profile.routeCounts)) {
    if (!(count > 0)) continue;
    const [point, side] = splitChoice(choice);
    const cur = best.get(point);
    if (!cur || count > cur.count || (count === cur.count && side < cur.side)) best.set(point, { side, count });
  }
  return [...best.entries()]
    .sort(([pa, a], [pb, b]) => b.count - a.count || (pa < pb ? -1 : pa > pb ? 1 : 0))
    .slice(0, Math.max(0, n))
    .map(([point, { side }]) => `${point}:${side}`);
}

/**
 * Six 0..1 scores, one per ProfileFeature. An empty profile scores 0 everywhere.
 *
 * - routeRepeat: see `routeRepeat` above.
 * - stealth: 0.4·quiet + 0.4·unseen + 0.2·takedowns, where quiet = 1 − noise/turn ÷ LOUD_NOISE_PER_TURN,
 *   unseen = 1 − spotted/room ÷ SPOTTED_PER_ROOM_MAX, takedowns = takedowns/room ÷ TAKEDOWNS_PER_ROOM_MAX.
 * - animalUse: share of all tag uses that are animal / chicken / bee.
 * - terrainUse: share of all tag uses that are slippery / sightBlock / heavy.
 * - blindSpots: HeistStats has no "used a blind spot" stat, so this is a PROXY:
 *   (sightBlock share ÷ SIGHT_BLOCK_SHARE_MAX) · unseen — blocking sight lines while staying unseen.
 * - loudGreedy: 0.4·loud + 0.6·greed, where loud = 1 − quiet and greed = lootTaken ÷ lootAvailable.
 */
export function profileFeatures(profile: PlayerProfile): Record<ProfileFeature, number> {
  const out = Object.fromEntries(PROFILE_FEATURES.map((f) => [f, 0])) as Record<ProfileFeature, number>;
  if (profile.heists <= 0) return out;

  const tagTotal = Object.values(profile.tagCounts).reduce<number>((a, v) => a + (v ?? 0), 0);
  const tagShare = (tags: readonly Tag[]): number =>
    ratio(
      tags.reduce((a, t) => a + (profile.tagCounts[t] ?? 0), 0),
      tagTotal,
    );

  const loud = clamp01(ratio(profile.totalNoise, Math.max(1, profile.totalTurns)) / LOUD_NOISE_PER_TURN);
  const unseen = 1 - clamp01(ratio(profile.totalSpotted, Math.max(1, profile.totalRooms)) / SPOTTED_PER_ROOM_MAX);
  const takedowns = clamp01(ratio(profile.totalTakedowns, Math.max(1, profile.totalRooms)) / TAKEDOWNS_PER_ROOM_MAX);
  const greed = clamp01(ratio(profile.totalLootTaken, profile.totalLootAvailable));

  out.routeRepeat = routeRepeat(profile.routeCounts);
  out.stealth = clamp01(0.4 * (1 - loud) + 0.4 * unseen + 0.2 * takedowns);
  out.animalUse = clamp01(tagShare(ANIMAL_TAGS));
  out.terrainUse = clamp01(tagShare(TERRAIN_TAGS));
  out.blindSpots = clamp01((tagShare(['sightBlock']) / SIGHT_BLOCK_SHARE_MAX) * unseen);
  out.loudGreedy = clamp01(0.4 * loud + 0.6 * greed);
  return out;
}
