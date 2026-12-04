/**
 * Data-driven reaction rules (src/content/rules.json). CONTRACTS §7.
 *
 * fireRules() takes one *batch* of (source, candidate targets) pairs for one trigger:
 * 1. For every pair, rules for the trigger are tried in priority order (desc; ties: rules.json order).
 *    A matching rule with a 'nullify' effect cancels every LOWER-priority rule for that same pair.
 * 2. All matches of the batch are then applied in (priority desc, rules.json order, pair order).
 * 3. Dedupe: an effect kind is applied at most once per entity per step (ctx.applied), so the first
 *    application in that order wins. Across batches within one step, the earlier batch wins.
 * A 'ruleFired' event is emitted (before its effects' events) for each match that applied at least
 * one effect or nullified something. Effects the engine does not implement yet are skipped.
 *
 * queryEffects() is the side-effect-free variant for checks such as sight lines.
 */
import type { StepCtx } from '../core/ctx';
import { ignoredTags } from '../core/defs';
import type { ContentPack, Effect, Entity, RuleDef, RuleTrigger } from '../core/types';
import { applyEffect } from './effects';
import { conditionMatches, subjectOf } from './match';

export interface RulePair {
  source: Entity;
  /** candidate targets; target-less rules are tried once per source regardless */
  targets: Entity[];
}

interface Match {
  rule: RuleDef;
  index: number;
  source: Entity;
  target: Entity | undefined;
  order: number;
}

function rulesFor(pack: ContentPack, trigger: RuleTrigger) {
  return pack.rules
    .map((rule, index) => ({ rule, index }))
    .filter((r) => r.rule.trigger === trigger)
    .sort((a, b) => b.rule.priority - a.rule.priority || a.index - b.index);
}

/** Matching rules for one (source, target) pair, after per-pair nullify. */
function matchPair(rules: ReturnType<typeof rulesFor>, source: Entity, target: Entity | undefined) {
  const out: { rule: RuleDef; index: number }[] = [];
  let nullifiedBelow: number | null = null;
  for (const r of rules) {
    if (nullifiedBelow !== null && r.rule.priority < nullifiedBelow) continue;
    if (!conditionMatches(r.rule.when, source, target)) continue;
    out.push(r);
    if (r.rule.then.some((e) => e.kind === 'nullify')) nullifiedBelow = r.rule.priority;
  }
  return out;
}

/** Effects the rules WOULD apply to this pair (no events, no dedupe, no state change). */
export function queryEffects(pack: ContentPack, trigger: RuleTrigger, source: Entity, target?: Entity): Effect[] {
  return matchPair(rulesFor(pack, trigger), source, target).flatMap((m) => m.rule.then);
}

/** Entity an effect acts on, for dedupe; undefined for level-wide effects. */
function effectSubject(eff: Effect, m: Match): Entity | undefined | null {
  if ('who' in eff) return subjectOf(eff.who, m.source, m.target) ?? null; // null: needs a target it lacks
  return undefined;
}

/**
 * Fire one batch. Returns the "<sourceId>><targetId>" pairs a 'nullify' rule matched, so tool
 * effects (e.g. bees) can skip those targets.
 */
export function fireRules(ctx: StepCtx, trigger: RuleTrigger, pairs: RulePair[]): Set<string> {
  const nullified = new Set<string>();
  const rules = rulesFor(ctx.pack, trigger);
  if (rules.length === 0) return nullified;

  // countermeasure 'ignoreTag': enemies ignore things carrying that tag (either side of the pair)
  const ignored = ignoredTags(ctx.s, ctx.pack);
  const ignores = (a: Entity, b: Entity | undefined) =>
    !!b && a.kind === 'enemy' && b.tags.some((t) => ignored.has(t));

  const matches: Match[] = [];
  let order = 0;
  for (const { source, targets } of pairs) {
    for (const target of [...targets.filter((t) => t.id !== source.id), undefined]) {
      if (ignores(source, target) || (target && ignores(target, source))) continue;
      for (const { rule, index } of matchPair(rules, source, target)) {
        matches.push({ rule, index, source, target, order: order++ });
        if (target && rule.then.some((e) => e.kind === 'nullify')) nullified.add(`${source.id}>${target.id}`);
      }
    }
  }
  matches.sort((a, b) => b.rule.priority - a.rule.priority || a.index - b.index || a.order - b.order);

  for (const m of matches) {
    let fired = false;
    const markFired = (at: number) => {
      if (fired) return;
      ctx.events.splice(at, 0, {
        kind: 'ruleFired',
        ruleId: m.rule.id,
        sourceId: m.source.id,
        ...(m.target ? { targetId: m.target.id } : {}),
      });
      fired = true;
    };
    for (const eff of m.rule.then) {
      if (eff.kind === 'nullify') {
        markFired(ctx.events.length);
        continue;
      }
      const subject = effectSubject(eff, m);
      if (subject === null) continue;
      if (subject && !ctx.s.entities[subject.id]) continue; // removed earlier this step
      const key = `${eff.kind}:${subject?.id ?? '*'}`;
      if (ctx.applied.has(key)) continue;
      const at = ctx.events.length;
      if (applyEffect(ctx, eff, m.source, m.target)) {
        ctx.applied.add(key);
        markFired(at);
      }
    }
  }
  return nullified;
}
