/** Per-step working context threaded through tools, animals, noise and the rules engine. */
import type { ContentPack, GameEvent, GameState, Rng, TileEffect } from './types';

export interface StepCtx {
  /** the cloned working state (safe to mutate) */
  s: GameState;
  pack: ContentPack;
  events: GameEvent[];
  /** seeded from s.rngState; step() stores rng.state() back at the end */
  rng: Rng;
  /** CONTRACTS §7 dedupe: "<effectKind>:<entityId>" already applied during this step */
  applied: Set<string>;
  /** enemies whose intent a reaction invalidated (stun, lure, knock-out); re-announced before they act */
  replan: Set<string>;
  /** "<entityId>:<statusKind>" added during this step; not ticked down until the next enemy phase */
  fresh: Set<string>;
  /** enemies that already spotted the player during this step (one spotting per enemy per step) */
  spotted: Set<string>;
  /** tile effects created during this step; not ticked down until the next enemy phase */
  freshEffects: Set<TileEffect>;
}

export function newCtx(s: GameState, pack: ContentPack, rng: Rng): StepCtx {
  return { s, pack, events: [], rng, applied: new Set(), replan: new Set(), fresh: new Set(), spotted: new Set(), freshEffects: new Set() };
}
