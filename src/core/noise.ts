/**
 * Noise: emits 'noise' events and fires 'onNoise' rules as ONE batch (so dedupe works across a
 * flock of chickens). Who hears: an enemy within min(radius, its hearingRange) tiles (Manhattan);
 * any other entity within `radius`. A source may be transient (not in state), e.g. a cow bell ring.
 */
import { fireRules, type RulePair } from '../rules/engine';
import type { StepCtx } from './ctx';
import { enemyDefOf } from './defs';
import { manhattan } from './grid';
import type { Entity } from './types';

export interface NoiseSource {
  entity: Entity;
  radius: number;
}

function hears(ctx: StepCtx, listener: Entity, src: NoiseSource): boolean {
  const d = manhattan(listener.pos, src.entity.pos);
  if (listener.kind !== 'enemy') return d <= src.radius;
  const hearing = enemyDefOf(ctx.s, ctx.pack, listener.defId)?.hearingRange ?? 0;
  return d <= Math.min(src.radius, hearing);
}

export function emitNoises(ctx: StepCtx, sources: NoiseSource[]): void {
  const pairs: RulePair[] = [];
  for (const src of sources) {
    if (src.radius <= 0) continue;
    ctx.events.push({ kind: 'noise', at: { ...src.entity.pos }, radius: src.radius, sourceId: src.entity.id });
    const targets = Object.values(ctx.s.entities).filter((e) => e.id !== src.entity.id && hears(ctx, e, src));
    pairs.push({ source: src.entity, targets });
  }
  fireRules(ctx, 'onNoise', pairs);
}
