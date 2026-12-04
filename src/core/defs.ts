/**
 * Content lookups that respect the heist's active countermeasures (CountermeasureDef.effects).
 * All engine code reads enemy numbers through enemyDefOf so 'modifyEnemy' applies everywhere.
 */
import type { ContentPack, CountermeasureEffect, EnemyDef, GameState, Tag } from './types';

const TOP_LEVEL = ['sightRange', 'hearingRange', 'speed', 'heatOnSpot'] as const;
type TopLevel = (typeof TOP_LEVEL)[number];

function activeEffects(state: GameState, pack: ContentPack): CountermeasureEffect[] {
  return state.activeCountermeasures.flatMap((id) => pack.countermeasures.find((c) => c.id === id)?.effects ?? []);
}

/** The enemy def with every active 'modifyEnemy' delta applied (results clamped to >= 0; rotateEvery >= 1). */
export function enemyDefOf(state: GameState, pack: ContentPack, defId: string): EnemyDef | undefined {
  const base = pack.enemies.find((d) => d.id === defId);
  if (!base) return undefined;
  const mods = activeEffects(state, pack).filter((e): e is Extract<CountermeasureEffect, { kind: 'modifyEnemy' }> => e.kind === 'modifyEnemy' && e.enemyId === defId);
  if (mods.length === 0) return base;
  const def: EnemyDef = { ...base, params: { ...base.params } };
  for (const m of mods) {
    if ((TOP_LEVEL as readonly string[]).includes(m.param)) {
      const k = m.param as TopLevel;
      def[k] = Math.max(0, def[k] + m.delta);
    } else {
      const min = m.param === 'rotateEvery' ? 1 : 0;
      def.params![m.param] = Math.max(min, (def.params![m.param] ?? 0) + m.delta);
    }
  }
  return def;
}

/** Tags enemies ignore this heist ('ignoreTag', e.g. animal-repellent speakers). */
export function ignoredTags(state: GameState, pack: ContentPack): Set<Tag> {
  return new Set(activeEffects(state, pack).flatMap((e) => (e.kind === 'ignoreTag' ? [e.tag] : [])));
}
