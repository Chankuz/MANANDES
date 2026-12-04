/**
 * City bandit — picks countermeasures before each heist (Thompson sampling) and learns from the result.
 *
 * Each of the 6 countermeasures is an arm with a Beta(alpha, beta) belief "this arm gets the player
 * caught / heated". Before a heist every arm draws one sample and the top k (2) are deployed.
 * The profile acts as a prior: the arm countering a strong habit gets extra pseudo-counts.
 * Pure TypeScript: no Phaser, no DOM, randomness only via the seeded Rng.
 */
import {
  COUNTERMEASURE_IDS,
  type BanditArm,
  type BanditState,
  type CountermeasureDef,
  type CountermeasureId,
  type HeistResult,
  type ProfileFeature,
  type Rng,
} from '../core/types';

/** Every arm at Beta(1, 1): the city has no opinion yet. */
export function uniformBandit(): BanditState {
  return Object.fromEntries(COUNTERMEASURE_IDS.map((id) => [id, { alpha: 1, beta: 1 }])) as BanditState;
}

/** Which habit each countermeasure answers (02 Game Design → ระบบเมืองจำ table). */
export const DEFAULT_COUNTERS: Readonly<Record<CountermeasureId, ProfileFeature>> = {
  routeGuards: 'routeRepeat',
  motionSensors: 'stealth',
  animalSpeakers: 'animalUse',
  extraCleaners: 'terrainUse',
  fastCameras: 'blindSpots',
  extraRiot: 'loudGreedy',
};

/** The default mapping, overridden by whatever the content pack's countermeasure defs declare. */
export function countersFromDefs(defs: readonly CountermeasureDef[]): Record<CountermeasureId, ProfileFeature> {
  const out = { ...DEFAULT_COUNTERS };
  for (const d of defs) out[d.id] = d.counters;
  return out;
}

// ─── Sampling ────────────────────────────────────────────────────────────────

/** (0, 1] — safe for log(). */
const unitOpen = (rng: Rng): number => 1 - rng.next();

/** Standard normal via Box–Muller (one of the pair; the other is discarded to keep state simple). */
function sampleNormal(rng: Rng): number {
  return Math.sqrt(-2 * Math.log(unitOpen(rng))) * Math.cos(2 * Math.PI * rng.next());
}

/**
 * Gamma(shape, 1) — Marsaglia & Tsang (2000), "A simple method for generating gamma variables".
 * For shape < 1 uses the boost Gamma(a) = Gamma(a + 1) · U^(1/a).
 */
export function sampleGamma(rng: Rng, shape: number): number {
  if (!(shape > 0)) throw new Error(`sampleGamma: shape must be > 0, got ${shape}`);
  if (shape < 1) return sampleGamma(rng, shape + 1) * Math.pow(unitOpen(rng), 1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      x = sampleNormal(rng);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = unitOpen(rng);
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

/** Beta(alpha, beta) = X / (X + Y) with X ~ Gamma(alpha), Y ~ Gamma(beta). */
export function sampleBeta(rng: Rng, alpha: number, beta: number): number {
  const x = sampleGamma(rng, alpha);
  const y = sampleGamma(rng, beta);
  return x / (x + y);
}

// ─── Choosing ────────────────────────────────────────────────────────────────

/**
 * Profile prior strength, in pseudo-observations. An arm whose countered feature scores f (0..1)
 * samples from Beta(alpha + PRIOR_STRENGTH·f, beta + PRIOR_STRENGTH·(1 − f)). Real heist results
 * accumulate in alpha/beta, so after a handful of heists the learned evidence outweighs the prior.
 */
export const PRIOR_STRENGTH = 10;

/** The Beta the arm actually samples from: learned counts plus the profile prior. */
export function armPosterior(arm: BanditArm, feature: number): BanditArm {
  const f = Number.isFinite(feature) ? Math.min(1, Math.max(0, feature)) : 0;
  return { alpha: arm.alpha + PRIOR_STRENGTH * f, beta: arm.beta + PRIOR_STRENGTH * (1 - f) };
}

/**
 * Pick k countermeasures for the next heist (Thompson sampling, top-k of one Beta draw per arm).
 * Arms are sampled in COUNTERMEASURE_IDS order, so the same rng state ⇒ the same pick.
 * Ties go to the arm listed first. `counters` defaults to DEFAULT_COUNTERS (use `countersFromDefs(pack.countermeasures)`).
 */
export function chooseCountermeasures(
  bandit: BanditState,
  features: Record<ProfileFeature, number>,
  rng: Rng,
  k = 2,
  counters: Readonly<Record<CountermeasureId, ProfileFeature>> = DEFAULT_COUNTERS,
): CountermeasureId[] {
  const scored = COUNTERMEASURE_IDS.map((id) => {
    const arm = bandit[id] ?? { alpha: 1, beta: 1 };
    const post = armPosterior(arm, features[counters[id]] ?? 0);
    return { id, score: sampleBeta(rng, post.alpha, post.beta) };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(0, Math.min(k, scored.length))).map((s) => s.id);
}

// ─── Learning ────────────────────────────────────────────────────────────────

/** maxHeat (0..100) at or above which a heist counts as a win for the city. */
export const HIGH_HEAT = 70;

/**
 * Did the city "win" this heist? Yes if the player was caught at least once (lost a heart or the heist)
 * or the level's heat reached HIGH_HEAT.
 */
export function cityRewarded(result: HeistResult): boolean {
  return result.outcome === 'caught' || result.stats.timesCaught > 0 || result.stats.maxHeat >= HIGH_HEAT;
}

/**
 * Credit the deployed countermeasures: reward ⇒ alpha + 1, else beta + 1, for each chosen arm (once each).
 * Returns a new BanditState; never mutates the input.
 */
export function updateBandit(bandit: BanditState, chosen: readonly CountermeasureId[], result: HeistResult): BanditState {
  const next = Object.fromEntries(
    COUNTERMEASURE_IDS.map((id) => [id, { ...(bandit[id] ?? { alpha: 1, beta: 1 }) }]),
  ) as BanditState;
  const reward = cityRewarded(result);
  for (const id of new Set(chosen)) {
    if (!(id in next)) continue;
    if (reward) next[id].alpha += 1;
    else next[id].beta += 1;
  }
  return next;
}
