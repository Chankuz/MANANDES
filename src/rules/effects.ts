/**
 * Effect handlers for the rules engine. Each returns true if it changed anything (then the rules
 * engine records it for dedupe and emits 'ruleFired'). Unimplemented effects return false.
 */
import type { StepCtx } from '../core/ctx';
import { findPath } from '../core/pathing';
import type { Effect, Entity, Vec2 } from '../core/types';
import { subjectOf } from './match';

function enemySpeed(ctx: StepCtx, e: Entity): number {
  return ctx.pack.enemies.find((d) => d.id === e.defId)?.speed ?? 0;
}

/** Enemy becomes suspicious and announces an investigate intent toward `at` (emits intentChanged now). */
export function investigate(ctx: StepCtx, enemy: Entity, at: Vec2): boolean {
  if (enemy.kind !== 'enemy') return false;
  const path = findPath(ctx.s, enemy.pos, at);
  if (!path) return false;
  if (enemy.awareness === 'unaware') {
    ctx.events.push({ kind: 'awarenessChanged', entityId: enemy.id, from: 'unaware', to: 'suspicious' });
    enemy.awareness = 'suspicious';
  }
  enemy.intent = { kind: 'investigate', target: { x: at.x, y: at.y }, path: path.slice(0, enemySpeed(ctx, enemy)) };
  ctx.events.push({ kind: 'intentChanged', entityId: enemy.id, intent: structuredClone(enemy.intent) });
  return true;
}

export function applyEffect(ctx: StepCtx, eff: Effect, source: Entity, target: Entity | undefined): boolean {
  switch (eff.kind) {
    case 'investigate': {
      const who = subjectOf(eff.who, source, target);
      const at = subjectOf(eff.at, source, target);
      return !!who && !!at && investigate(ctx, who, at.pos);
    }
    default:
      return false;
  }
}
