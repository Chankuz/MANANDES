/**
 * Effect handlers for the rules engine. Each returns true if it changed anything (then the rules
 * engine records it for dedupe and emits 'ruleFired'). Unimplemented effects return false.
 *
 * Enemies hit by a stun / lure / knock-out are put in ctx.replan: their intent is re-announced
 * ('intentChanged') before they act, so "intent is a promise" still holds.
 */
import { loseHeart } from '../combat/catch';
import type { StepCtx } from '../core/ctx';
import { DIR_VEC, addVec, isWalkable } from '../core/grid';
import { findPath } from '../core/pathing';
import type { Effect, Entity, Status, Vec2 } from '../core/types';
import { entitiesAt, isKnockedOut } from '../core/world';
import { subjectOf } from './match';

function enemySpeed(ctx: StepCtx, e: Entity): number {
  return ctx.pack.enemies.find((d) => d.id === e.defId)?.speed ?? 0;
}

function addStatus(ctx: StepCtx, who: Entity, status: Status): void {
  who.statuses = [...who.statuses.filter((st) => st.kind !== status.kind), status];
  ctx.fresh.add(`${who.id}:${status.kind}`);
  ctx.events.push({ kind: 'statusAdded', entityId: who.id, status: { ...status } });
  if (who.kind === 'enemy') ctx.replan.add(who.id);
}

/** Enemy becomes suspicious and announces an investigate intent toward `at` (emits intentChanged now). */
export function investigate(ctx: StepCtx, enemy: Entity, at: Vec2): boolean {
  if (enemy.kind !== 'enemy' || isKnockedOut(enemy)) return false;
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

/** Subject is drawn toward `toward` for N turns ('lured' status; replaces an older lure). */
export function lure(ctx: StepCtx, who: Entity, toward: Entity, turns: number): boolean {
  if (who.id === toward.id || who.kind === 'player' || who.kind === 'object' || isKnockedOut(who)) return false;
  addStatus(ctx, who, { kind: 'lured', turnsLeft: turns, targetId: toward.id });
  return true;
}

/** Stunned enemies/animals skip their next action(s). */
export function stun(ctx: StepCtx, who: Entity, turns: number): boolean {
  if ((who.kind !== 'enemy' && who.kind !== 'animal') || isKnockedOut(who)) return false;
  addStatus(ctx, who, { kind: 'stunned', turnsLeft: turns });
  return true;
}

/** Permanent: the enemy stops acting and no longer blocks the player. turnsLeft is ignored. */
export function knockOut(ctx: StepCtx, who: Entity): boolean {
  if (who.kind !== 'enemy' || isKnockedOut(who)) return false;
  addStatus(ctx, who, { kind: 'knockedOut', turnsLeft: 0 });
  ctx.s.stats.takedowns += 1;
  return true;
}

/**
 * Slide up to `tiles` in the subject's facing direction (CONTRACTS §7: a maximum). Stops at a wall
 * or an occupied tile; hitting an entity is a collision: `onCollide` applies to BOTH. Walls are not
 * collisions. The player never slides.
 */
export function slide(ctx: StepCtx, who: Entity, tiles: number, onCollide: Effect[] = []): boolean {
  if (who.kind === 'player' || who.kind === 'loot') return false;
  const dir = DIR_VEC[who.facing];
  let changed = false;
  for (let i = 0; i < tiles; i++) {
    const next = addVec(who.pos, dir);
    if (!isWalkable(ctx.s.grid, next)) break;
    const other = entitiesAt(ctx.s, next).find((e) => e.id !== who.id && e.kind !== 'loot');
    if (other) {
      for (const eff of onCollide) {
        if ('who' in eff) {
          for (const subject of [who, other]) changed = applyEffect(ctx, { ...eff, who: 'source' } as Effect, subject, undefined) || changed;
        } else {
          changed = applyEffect(ctx, eff, who, other) || changed;
        }
      }
      return true;
    }
    const from = who.pos;
    who.pos = next;
    ctx.events.push({ kind: 'moved', entityId: who.id, from, to: { ...next } });
    changed = true;
  }
  return changed;
}

export function applyEffect(ctx: StepCtx, eff: Effect, source: Entity, target: Entity | undefined): boolean {
  switch (eff.kind) {
    case 'investigate': {
      const who = subjectOf(eff.who, source, target);
      const at = subjectOf(eff.at, source, target);
      return !!who && !!at && investigate(ctx, who, at.pos);
    }
    case 'lure': {
      const who = subjectOf(eff.who, source, target);
      const toward = subjectOf(eff.toward, source, target);
      return !!who && !!toward && lure(ctx, who, toward, eff.turns);
    }
    case 'stun': {
      const who = subjectOf(eff.who, source, target);
      return !!who && stun(ctx, who, eff.turns);
    }
    case 'knockOut': {
      const who = subjectOf(eff.who, source, target);
      return !!who && knockOut(ctx, who);
    }
    case 'slide': {
      const who = subjectOf(eff.who, source, target);
      return !!who && slide(ctx, who, eff.tiles, eff.onCollide);
    }
    case 'loseHeart': {
      if (ctx.s.phase === 'won' || ctx.s.phase === 'lost') return false;
      const by = target && target.kind !== 'player' ? target : source;
      loseHeart(ctx.s, by.id, ctx.events);
      return true;
    }
    case 'bark':
      ctx.events.push({ kind: 'bark', lineKey: eff.lineKey });
      return true;
    case 'addHeat': {
      const from = ctx.s.heat;
      ctx.s.heat = Math.max(0, Math.min(100, from + eff.amount));
      if (ctx.s.heat === from) return false;
      ctx.s.stats.maxHeat = Math.max(ctx.s.stats.maxHeat, ctx.s.heat);
      ctx.events.push({ kind: 'heatChanged', from, to: ctx.s.heat });
      return true;
    }
    default:
      // 'blockSight' is a query effect (see src/core/sight.ts); 'nullify' is handled by fireRules.
      return false;
  }
}
