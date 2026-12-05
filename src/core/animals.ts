/**
 * Animal phase (runs in the enemy phase, after enemies act):
 * 1. every animal that is not stunned moves (bees 2 steps, others 1): toward its lure if 'lured'
 *    (stops next to it), else to a random free neighbour (seeded RNG) — or stays if boxed in.
 *    Entering a tile effect fires onEnterTile (chickens slide on mud). Bees lured to an ENEMY
 *    (their quarry) sting it when adjacent: stunned for the hive's `stunTurns`;
 * 2. every noisy animal clucks: one 'noise' batch → onNoise rules;
 * 3. statuses tick down on every entity (see tickStatuses), timed tile effects too;
 * 4. lifetimes tick down for every temporary entity (animals AND objects such as scarecrows);
 *    at 0 it is removed. So `lifetime: 4` = present for 4 enemy phases.
 */
import { stun } from '../rules/effects';
import type { StepCtx } from './ctx';
import { DIR_VEC, addVec, dirBetween, manhattan, samePos } from './grid';
import { emitNoises, type NoiseSource } from './noise';
import { findPath } from './pathing';
import { pick } from './rng';
import { DIRS, type Entity, type GameState, type Status, type Vec2 } from './types';
import { enterTile, tickTileEffects } from './terrain';
import { hasStatus, isBlocked, playerEntity } from './world';

export const animalsOf = (state: GameState): Entity[] => Object.values(state.entities).filter((e) => e.kind === 'animal');

/** Animals avoid walls, enemies, objects, the player and each other. */
export function animalCanEnter(state: GameState, p: Vec2, self: Entity): boolean {
  if (isBlocked(state, p) || samePos(p, playerEntity(state).pos)) return false;
  return !Object.values(state.entities).some((e) => e.kind === 'animal' && e.id !== self.id && samePos(e.pos, p));
}

export function stepAnimal(ctx: StepCtx, a: Entity, to: Vec2): void {
  const from = a.pos;
  a.pos = { x: to.x, y: to.y };
  a.facing = dirBetween(from, to);
  ctx.events.push({ kind: 'moved', entityId: a.id, from, to: { ...to } });
}

const speedOf = (a: Entity): number => (a.tags.includes('bee') ? 2 : 1);

/** One animal's move for this phase. */
function moveAnimal(ctx: StepCtx, a: Entity): void {
  const { s } = ctx;
  for (let n = 0; n < speedOf(a) && s.entities[a.id]; n++) {
    const lureTarget = s.entities[a.statuses.find((st) => st.kind === 'lured')?.targetId ?? ''];
    let to: Vec2 | undefined;
    if (lureTarget) {
      to = findPath(s, a.pos, lureTarget.pos, (p) => !animalCanEnter(s, p, a))?.[0];
    } else {
      const options = DIRS.map((d) => addVec(a.pos, DIR_VEC[d])).filter((p) => animalCanEnter(s, p, a));
      if (options.length) to = pick(ctx.rng, options);
    }
    if (!to) return;
    stepAnimal(ctx, a, to);
    if (enterTile(ctx, a)) return;
  }
}

/** Bees sting the enemy they are chasing once they are next to it. */
function sting(ctx: StepCtx, a: Entity): void {
  if (!a.tags.includes('bee')) return;
  const quarry = ctx.s.entities[a.statuses.find((st) => st.kind === 'lured')?.targetId ?? ''];
  if (!quarry || quarry.kind !== 'enemy' || manhattan(a.pos, quarry.pos) > 1) return;
  const turns = ctx.pack.tools.find((t) => t.id === a.defId)?.params?.stunTurns ?? 1;
  stun(ctx, quarry, turns);
}

/**
 * Statuses count down once per enemy phase. A status added during this step ("fresh") is not ticked
 * until the next phase, so 'stunned 1' always costs exactly one enemy phase. 'knockedOut' is
 * permanent; 'disabled' (a laser gate's off-time) is managed by its owner's cycle. 'lured' is dropped early when its target is gone.
 */
const OWNED: ReadonlySet<Status['kind']> = new Set<Status['kind']>(['knockedOut', 'disabled']);

export function tickStatuses(ctx: StepCtx): void {
  for (const e of Object.values(ctx.s.entities)) {
    if (e.statuses.length === 0) continue;
    e.statuses = e.statuses
      .map((st) => (OWNED.has(st.kind) || ctx.fresh.has(`${e.id}:${st.kind}`) ? st : { ...st, turnsLeft: st.turnsLeft - 1 }))
      .filter((st) => OWNED.has(st.kind) || st.turnsLeft > 0)
      .filter((st) => st.kind !== 'lured' || (!!st.targetId && !!ctx.s.entities[st.targetId]));
  }
}

export function runAnimalPhase(ctx: StepCtx): void {
  const { s, pack, events } = ctx;
  for (const a of animalsOf(s)) {
    if (!s.entities[a.id] || hasStatus(a, 'stunned')) continue;
    moveAnimal(ctx, a);
    sting(ctx, a);
  }

  const noisy: NoiseSource[] = animalsOf(s).flatMap((a) => {
    const radius = pack.tools.find((t) => t.id === a.defId)?.params?.noiseRadius ?? 0;
    return a.tags.includes('noise') && radius > 0 ? [{ entity: a, radius }] : [];
  });
  emitNoises(ctx, noisy);

  tickStatuses(ctx);
  tickTileEffects(s, events, ctx.freshEffects);

  for (const a of Object.values(s.entities)) {
    if (a.lifetime === undefined) continue;
    a.lifetime -= 1;
    if (a.lifetime <= 0) {
      delete s.entities[a.id];
      events.push({ kind: 'removed', entityId: a.id });
    }
  }
}
