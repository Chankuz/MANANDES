/**
 * Animal phase (runs in the enemy phase, after enemies act):
 * 1. every animal takes one step: toward its lure if 'lured' (stops next to it), else to a random
 *    free neighbour (seeded RNG) — or stays if boxed in;
 * 2. every noisy animal clucks: one 'noise' batch → onNoise rules;
 * 3. 'lured' statuses tick down (dropped at 0 or when the lure is gone);
 * 4. lifetimes tick down for every temporary entity (animals AND objects such as scarecrows);
 *    at 0 it is removed. So `lifetime: 4` = present for 4 enemy phases.
 */
import type { StepCtx } from './ctx';
import { DIR_VEC, addVec, dirBetween, samePos } from './grid';
import { emitNoises, type NoiseSource } from './noise';
import { findPath } from './pathing';
import { pick } from './rng';
import { DIRS, type Entity, type GameState, type Vec2 } from './types';
import { isBlocked, playerEntity } from './world';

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

export function runAnimalPhase(ctx: StepCtx): void {
  const { s, pack, events } = ctx;
  for (const a of animalsOf(s)) {
    const lureTarget = s.entities[a.statuses.find((st) => st.kind === 'lured')?.targetId ?? ''];
    if (lureTarget) {
      const path = findPath(s, a.pos, lureTarget.pos, (p) => !animalCanEnter(s, p, a));
      if (path && path.length) stepAnimal(ctx, a, path[0]!);
      continue;
    }
    const options = DIRS.map((d) => addVec(a.pos, DIR_VEC[d])).filter((p) => animalCanEnter(s, p, a));
    if (options.length) stepAnimal(ctx, a, pick(ctx.rng, options));
  }

  const noisy: NoiseSource[] = animalsOf(s).flatMap((a) => {
    const radius = pack.tools.find((t) => t.id === a.defId)?.params?.noiseRadius ?? 0;
    return a.tags.includes('noise') && radius > 0 ? [{ entity: a, radius }] : [];
  });
  emitNoises(ctx, noisy);

  for (const a of animalsOf(s)) {
    a.statuses = a.statuses
      .map((st) => (st.kind === 'lured' ? { ...st, turnsLeft: st.turnsLeft - 1 } : st))
      .filter((st) => st.kind !== 'lured' || (st.turnsLeft > 0 && !!st.targetId && !!s.entities[st.targetId]));
  }

  for (const a of Object.values(s.entities)) {
    if (a.lifetime === undefined) continue;
    a.lifetime -= 1;
    if (a.lifetime <= 0) {
      delete s.entities[a.id];
      events.push({ kind: 'removed', entityId: a.id });
    }
  }
}
