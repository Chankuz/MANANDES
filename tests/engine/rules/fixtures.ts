import { validateContentPack } from '../../../src/content/schema';
import type { ContentPack, EnemyDef, LegendEntry, RuleDef, ToolDef } from '../../../src/core/types';
import { basePack, singleRoomDistricts } from '../helpers';

/** Real content pack with one start room and optional extra enemies/tools and replaced rules. */
export function buildPack(opts: {
  rows: string[];
  legend?: Record<string, LegendEntry>;
  enemies?: EnemyDef[];
  tools?: ToolDef[];
  rules?: RuleDef[];
}): ContentPack {
  const base = basePack();
  return validateContentPack({
    ...base,
    enemies: [...base.enemies, ...(opts.enemies ?? [])],
    tools: [...base.tools, ...(opts.tools ?? [])],
    rules: opts.rules ?? base.rules,
    districts: singleRoomDistricts(),
    rooms: [
      { id: 'ruleRoom', rows: opts.rows, legend: opts.legend, floors: [0], districts: ['branch'], tags: ['start'] },
    ],
  });
}

/** A guard-like enemy def with overrides (reuses an existing name key so validation passes). */
export function enemyDef(id: string, patch: Partial<EnemyDef>): EnemyDef {
  return {
    id,
    nameKey: 'names.mallGuard',
    tags: ['guard'],
    behaviour: 'patrol',
    sightRange: 3,
    hearingRange: 4,
    speed: 2,
    heatOnSpot: 10,
    spriteKey: 'enemy-test',
    ...patch,
  };
}

export const noiseRule = (id: string, priority: number, patch: Partial<RuleDef> = {}): RuleDef => ({
  id,
  description: `test rule ${id}`,
  trigger: 'onNoise',
  when: { source: { any: ['noise'] }, target: { all: ['guard'] } },
  then: [{ kind: 'investigate', who: 'target', at: 'source' }],
  priority,
  ...patch,
});
