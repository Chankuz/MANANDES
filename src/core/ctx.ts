/** Per-step working context threaded through tools, animals, noise and the rules engine. */
import type { ContentPack, GameEvent, GameState, Rng } from './types';

export interface StepCtx {
  /** the cloned working state (safe to mutate) */
  s: GameState;
  pack: ContentPack;
  events: GameEvent[];
  /** seeded from s.rngState; step() stores rng.state() back at the end */
  rng: Rng;
  /** CONTRACTS §7 dedupe: "<effectKind>:<entityId>" already applied during this step */
  applied: Set<string>;
}
