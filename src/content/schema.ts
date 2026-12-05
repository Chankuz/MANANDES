/**
 * Runtime schema for the content pack (src/content/*.json).
 * Owned by the Lead — must stay in sync with src/core/types.ts (a compile-time check below enforces it).
 * Pure TypeScript + zod. No Phaser.
 */
import { z } from 'zod';
import {
  AWARENESS,
  COUNTERMEASURE_IDS,
  ENEMY_BEHAVIOURS,
  PROFILE_FEATURES,
  RULE_TRIGGERS,
  TAGS,
  TEXT_POOLS,
  TILE_KINDS,
  TOOL_EFFECTS,
  type ContentPack,
  type Effect,
  type LegendEntry,
} from '../core/types';

const id = z.string().regex(/^[a-z][a-zA-Z0-9-]*$/, 'ids are camelCase or kebab-case, start with a lowercase letter');
const key = z.string().regex(/^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9-]+)+$/, 'text keys look like "pool.someKey"');
const tag = z.enum(TAGS);
const params = z.record(z.string(), z.number());
const tier = z.union([z.literal(0), z.literal(1), z.literal(2)]);

export const TagQuerySchema = z
  .object({ all: z.array(tag).optional(), any: z.array(tag).optional(), none: z.array(tag).optional() })
  .strict();

const subject = z.enum(['source', 'target']);

export const EffectSchema: z.ZodType<Effect> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('lure'), who: subject, toward: subject, turns: z.int().positive() }).strict(),
    z.object({ kind: z.literal('investigate'), who: subject, at: subject }).strict(),
    z
      .object({
        kind: z.literal('slide'),
        who: subject,
        tiles: z.int().positive(),
        onCollide: z.array(EffectSchema).optional(),
      })
      .strict(),
    z.object({ kind: z.literal('blockSight') }).strict(),
    z.object({ kind: z.literal('stun'), who: subject, turns: z.int().positive() }).strict(),
    z.object({ kind: z.literal('knockOut'), who: subject }).strict(),
    z.object({ kind: z.literal('nullify') }).strict(),
    z.object({ kind: z.literal('loseHeart') }).strict(),
    z.object({ kind: z.literal('addHeat'), amount: z.number() }).strict(),
    z.object({ kind: z.literal('bark'), lineKey: key }).strict(),
  ]),
);

export const RuleDefSchema = z
  .object({
    id,
    description: z.string().min(1),
    trigger: z.enum(RULE_TRIGGERS),
    when: z
      .object({
        source: TagQuerySchema,
        target: TagQuerySchema.optional(),
        maxDistance: z.int().nonnegative().optional(),
        targetAwareness: z.array(z.enum(AWARENESS)).optional(),
        fromBehind: z.boolean().optional(),
      })
      .strict(),
    then: z.array(EffectSchema).min(1),
    priority: z.int(),
  })
  .strict();

export const EnemyDefSchema = z
  .object({
    id,
    nameKey: key,
    tags: z.array(tag),
    behaviour: z.enum(ENEMY_BEHAVIOURS),
    sightRange: z.int().nonnegative(),
    hearingRange: z.int().nonnegative(),
    speed: z.int().nonnegative(),
    heatOnSpot: z.number().nonnegative(),
    params: params.optional(),
    spriteKey: z.string().min(1),
  })
  .strict();

export const ToolDefSchema = z
  .object({
    id,
    nameKey: key,
    descKey: key,
    tags: z.array(tag),
    effect: z.enum(TOOL_EFFECTS),
    uses: z.int().positive(),
    range: z.int().positive(),
    params: params.optional(),
    tier,
    iconKey: z.string().min(1),
    spriteKey: z.string().min(1).optional(),
  })
  .strict();

export const LegendEntrySchema = z.object({ tile: z.enum(TILE_KINDS), spawn: z.string().optional() }).strict();

/**
 * Default ASCII legend for room templates. Templates may add/override chars via `legend`.
 * Enemy spawn chars refer to enemy ids in enemies.json.
 */
export const DEFAULT_LEGEND: Record<string, LegendEntry> = {
  '#': { tile: 'wall' },
  '.': { tile: 'floor' },
  '+': { tile: 'door' },
  '<': { tile: 'entry' },
  '>': { tile: 'exit' },
  V: { tile: 'vault' },
  P: { tile: 'entry', spawn: 'player' },
  $: { tile: 'floor', spawn: 'loot' },
  g: { tile: 'floor', spawn: 'mallGuard' },
  c: { tile: 'floor', spawn: 'cctvCamera' },
  k: { tile: 'floor', spawn: 'counterClerk' },
};

export const RoomTemplateSchema = z
  .object({
    id,
    rows: z.array(z.string().min(1)).min(3),
    legend: z.record(z.string().length(1), LegendEntrySchema).optional(),
    floors: z.array(z.int().nonnegative()).optional(),
    districts: z.array(z.string()).optional(),
    tags: z.array(z.enum(['start', 'vault', 'boss', 'tutorial', 'normal'])).optional(),
  })
  .strict()
  .superRefine((room, ctx) => {
    const width = room.rows[0]?.length ?? 0;
    const legend = { ...DEFAULT_LEGEND, ...room.legend };
    room.rows.forEach((row, y) => {
      if (row.length !== width) {
        ctx.addIssue({ code: 'custom', message: `row ${y} has length ${row.length}, expected ${width}`, path: ['rows', y] });
      }
      [...row].forEach((ch, x) => {
        if (!(ch in legend)) {
          ctx.addIssue({ code: 'custom', message: `unknown char '${ch}' at (${x},${y})`, path: ['rows', y] });
        }
      });
    });
  });

const countermeasureEffect = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('addEnemies'),
      enemyId: id,
      count: z.int().positive(),
      placement: z.enum(['favoriteRoute', 'random']),
    })
    .strict(),
  z.object({ kind: z.literal('addSensors'), count: z.int().positive() }).strict(),
  z.object({ kind: z.literal('ignoreTag'), tag }).strict(),
  z.object({ kind: z.literal('modifyEnemy'), enemyId: id, param: z.string().min(1), delta: z.number() }).strict(),
]);

export const CountermeasureDefSchema = z
  .object({
    id: z.enum(COUNTERMEASURE_IDS),
    nameKey: key,
    counters: z.enum(PROFILE_FEATURES),
    effects: z.array(countermeasureEffect).min(1),
    iconKey: z.string().min(1),
    dossierLineKey: key,
  })
  .strict();

export const DistrictDefSchema = z
  .object({
    id,
    nameKey: key,
    tier,
    floors: z.int().positive(),
    roomsPerFloor: z.object({ min: z.int().positive(), max: z.int().positive() }).strict(),
    enemyPool: z.array(z.object({ enemyId: id, weight: z.number().positive() }).strict()).min(1),
    bossId: id.optional(),
    paletteKey: z.string().min(1),
    escapeTurns: z.int().positive(),
    lootValue: z.object({ min: z.int().positive(), max: z.int().positive() }).strict(),
    greedThresholds: z.array(z.int().positive()),
    vaultValue: z.int().positive().optional(),
  })
  .strict();

export const TextLineSchema = z
  .object({ key, text: z.string().min(1), when: z.array(z.string()).optional() })
  .strict();

export const TextPackSchema = z
  .object(Object.fromEntries(TEXT_POOLS.map((p) => [p, z.array(TextLineSchema)])) as Record<
    (typeof TEXT_POOLS)[number],
    z.ZodArray<typeof TextLineSchema>
  >)
  .strict();

export const ContentPackSchema = z
  .object({
    version: z.int().nonnegative(),
    districts: z.array(DistrictDefSchema),
    enemies: z.array(EnemyDefSchema),
    tools: z.array(ToolDefSchema),
    rules: z.array(RuleDefSchema),
    rooms: z.array(RoomTemplateSchema),
    countermeasures: z.array(CountermeasureDefSchema),
    text: TextPackSchema,
  })
  .strict();

// Compile-time guard: schema output and the contract type must stay assignable both ways.
type Parsed = z.infer<typeof ContentPackSchema>;
const _schemaMatchesContract = (p: Parsed): ContentPack => p;
const _contractMatchesSchema = (p: ContentPack): Parsed => p;
void _schemaMatchesContract;
void _contractMatchesSchema;

/** Cross-reference checks the per-field schema cannot express. Returns human-readable problems. */
export function crossCheck(pack: ContentPack): string[] {
  const problems: string[] = [];
  const dupes = (kind: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const i of ids) {
      if (seen.has(i)) problems.push(`duplicate ${kind} id '${i}'`);
      seen.add(i);
    }
  };
  dupes('district', pack.districts.map((d) => d.id));
  dupes('enemy', pack.enemies.map((e) => e.id));
  dupes('tool', pack.tools.map((t) => t.id));
  dupes('rule', pack.rules.map((r) => r.id));
  dupes('room', pack.rooms.map((r) => r.id));
  dupes('countermeasure', pack.countermeasures.map((c) => c.id));

  const enemyIds = new Set(pack.enemies.map((e) => e.id));
  const toolIds = new Set(pack.tools.map((t) => t.id));
  const districtIds = new Set(pack.districts.map((d) => d.id));
  const textKeys = new Set(Object.values(pack.text).flatMap((lines) => lines.map((l) => l.key)));
  dupes('text key', Object.values(pack.text).flatMap((lines) => lines.map((l) => l.key)));

  const needKey = (where: string, k: string) => {
    if (!textKeys.has(k)) problems.push(`${where}: missing text key '${k}'`);
  };

  for (const d of pack.districts) {
    needKey(`district ${d.id}`, d.nameKey);
    if (d.roomsPerFloor.min > d.roomsPerFloor.max) problems.push(`district ${d.id}: roomsPerFloor.min > max`);
    if (d.lootValue.min > d.lootValue.max) problems.push(`district ${d.id}: lootValue.min > max`);
    if (d.greedThresholds.some((t, i) => i > 0 && t <= d.greedThresholds[i - 1]!)) {
      problems.push(`district ${d.id}: greedThresholds must be strictly ascending`);
    }
    for (const p of d.enemyPool) {
      if (!enemyIds.has(p.enemyId)) problems.push(`district ${d.id}: unknown enemy '${p.enemyId}'`);
    }
    if (d.bossId && !enemyIds.has(d.bossId)) problems.push(`district ${d.id}: unknown boss '${d.bossId}'`);
  }
  for (const e of pack.enemies) needKey(`enemy ${e.id}`, e.nameKey);
  for (const t of pack.tools) {
    needKey(`tool ${t.id}`, t.nameKey);
    needKey(`tool ${t.id}`, t.descKey);
  }
  for (const c of pack.countermeasures) {
    needKey(`countermeasure ${c.id}`, c.nameKey);
    needKey(`countermeasure ${c.id}`, c.dossierLineKey);
    for (const eff of c.effects) {
      if ((eff.kind === 'addEnemies' || eff.kind === 'modifyEnemy') && !enemyIds.has(eff.enemyId)) {
        problems.push(`countermeasure ${c.id}: unknown enemy '${eff.enemyId}'`);
      }
    }
  }
  for (const r of pack.rooms) {
    const legend = { ...DEFAULT_LEGEND, ...r.legend };
    const used = new Set(r.rows.join(''));
    for (const ch of used) {
      const spawn = legend[ch]?.spawn;
      if (spawn && spawn !== 'player' && spawn !== 'loot' && !enemyIds.has(spawn) && !toolIds.has(spawn)) {
        problems.push(`room ${r.id}: char '${ch}' spawns unknown '${spawn}'`);
      }
    }
    for (const d of r.districts ?? []) {
      if (!districtIds.has(d)) problems.push(`room ${r.id}: unknown district '${d}'`);
    }
  }
  return problems;
}

/** Parse + cross-check. Throws with every problem listed. */
export function validateContentPack(raw: unknown): ContentPack {
  const parsed = ContentPackSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`content pack schema errors:\n${z.prettifyError(parsed.error)}`);
  }
  const problems = crossCheck(parsed.data);
  if (problems.length) throw new Error(`content pack cross-check errors:\n- ${problems.join('\n- ')}`);
  return parsed.data;
}
