/** RuleDef condition matching. Pure. */
import { DIR_VEC, manhattan } from '../core/grid';
import type { Entity, RuleCondition, RuleSubject, Tag, TagQuery } from '../core/types';

export function matchesQuery(tags: readonly Tag[], q: TagQuery): boolean {
  if (q.all && !q.all.every((t) => tags.includes(t))) return false;
  if (q.any && q.any.length > 0 && !q.any.some((t) => tags.includes(t))) return false;
  if (q.none && q.none.some((t) => tags.includes(t))) return false;
  return true;
}

/** Is `attacker` behind `target` (strictly on the side opposite the target's facing)? */
export function isBehind(attacker: Entity, target: Entity): boolean {
  const f = DIR_VEC[target.facing];
  return (attacker.pos.x - target.pos.x) * f.x + (attacker.pos.y - target.pos.y) * f.y < 0;
}

/**
 * Does the rule's `when` hold for this source/target? A rule with no `target` query only matches
 * the target-less call (target undefined), and vice versa.
 */
export function conditionMatches(when: RuleCondition, source: Entity, target: Entity | undefined): boolean {
  if (!matchesQuery(source.tags, when.source)) return false;
  if (!when.target) return target === undefined;
  if (!target || !matchesQuery(target.tags, when.target)) return false;
  if (when.maxDistance !== undefined && manhattan(source.pos, target.pos) > when.maxDistance) return false;
  if (when.targetAwareness) {
    // a stunned enemy is dazed: it cannot react, so it counts as 'unaware' (E-13, the boss knock-out)
    const awareness = target.statuses.some((st) => st.kind === 'stunned') ? 'unaware' : target.awareness;
    if (!awareness || !when.targetAwareness.includes(awareness)) return false;
  }
  if (when.fromBehind !== undefined && isBehind(source, target) !== when.fromBehind) return false;
  return true;
}

export function subjectOf(who: RuleSubject, source: Entity, target: Entity | undefined): Entity | undefined {
  return who === 'source' ? source : target;
}
