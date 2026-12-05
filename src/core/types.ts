/**
 * Barn to Bank — shared contracts.
 *
 * CONTRACTS_VERSION 4 (2026-12-05). Owned by the Lead. Other agents: do NOT edit.
 * Need a change? Write docs/handoff/<you>-to-L-contracts-<topic>.md.
 * Human-readable explanation: docs/CONTRACTS.md.
 *
 * Rules for this file:
 * - Pure types plus a few `as const` lists. No Phaser, no DOM, no logic.
 * - Everything serialisable (plain JSON) so GameState can be cloned, saved and replayed.
 */

export const CONTRACTS_VERSION = 4;

// ─── Basics ──────────────────────────────────────────────────────────────────

export interface Vec2 {
  x: number;
  y: number;
}

export const DIRS = ['N', 'E', 'S', 'W'] as const;
export type Dir = (typeof DIRS)[number];

/** Seeded RNG. State lives in GameState.rngState so replays are exact. Implemented in src/core/rng.ts (E). */
export interface Rng {
  /** float in [0, 1) */
  next(): number;
  /** integer in [min, max] inclusive */
  int(min: number, max: number): number;
  /** current internal state, to store back into GameState */
  state(): number;
}

// ─── Tags ────────────────────────────────────────────────────────────────────

/**
 * Tags drive the reaction table (02 Game Design → ตารางปฏิกิริยา).
 * Tool tags: decoy, animal, noise, slippery, sightBlock, heavy.
 * Enemy traits: electric, shield, flying.
 * Identity tags let rules target a family of things (e.g. "canine + chicken").
 */
export const TAGS = [
  // tool tags
  'decoy',
  'animal',
  'noise',
  'slippery',
  'sightBlock',
  'heavy',
  // enemy traits
  'electric',
  'shield',
  'flying',
  // identity tags
  'guard',
  'camera',
  'canine',
  'staff',
  'cleaner',
  'laser',
  'boss',
  'chicken',
  'bee',
  'scarecrow',
  'player',
  // map features (v2)
  'sensor',
] as const;
export type Tag = (typeof TAGS)[number];

export interface TagQuery {
  /** must have every tag */
  all?: Tag[];
  /** must have at least one */
  any?: Tag[];
  /** must have none */
  none?: Tag[];
}

// ─── Map ─────────────────────────────────────────────────────────────────────

export const TILE_KINDS = ['floor', 'wall', 'door', 'exit', 'entry', 'vault'] as const;
export type TileKind = (typeof TILE_KINDS)[number];

export interface Grid {
  width: number;
  height: number;
  /** row-major, length = width * height; index = y * width + x */
  tiles: TileKind[];
}

/** Temporary ground effect, e.g. mud (slippery) or a stamped tile (boss). */
export interface TileEffect {
  pos: Vec2;
  tags: Tag[];
  /** null = permanent until removed (e.g. cleaned by a robot) */
  turnsLeft: number | null;
  sourceId?: string;
  /** stamped tiles cannot be entered */
  blocksMovement?: boolean;
}

// ─── Entities ────────────────────────────────────────────────────────────────

export const ENTITY_KINDS = ['player', 'enemy', 'object', 'animal', 'loot'] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

export const AWARENESS = ['unaware', 'suspicious', 'alert'] as const;
export type Awareness = (typeof AWARENESS)[number];

export const STATUS_KINDS = ['stunned', 'lured', 'knockedOut', 'disabled'] as const;
export type StatusKind = (typeof STATUS_KINDS)[number];

export interface Status {
  kind: StatusKind;
  turnsLeft: number;
  /** for 'lured': the entity it is drawn to */
  targetId?: string;
}

export interface Entity {
  id: string;
  kind: EntityKind;
  /** key into ContentPack (enemies / tools / loot), or 'player' */
  defId: string;
  pos: Vec2;
  facing: Dir;
  tags: Tag[];
  statuses: Status[];
  /** enemies only */
  awareness?: Awareness;
  /** enemies only — what it WILL do next enemy phase; always shown to the player */
  intent?: Intent;
  /** enemies with a patrol: index into patrol route */
  patrolIndex?: number;
  patrol?: Vec2[];
  /** loot only */
  value?: number;
  /** temporary entities (chickens, bees, decoys): turns until removed; omitted = permanent */
  lifetime?: number;
}

// ─── Intents (enemy) ─────────────────────────────────────────────────────────

/**
 * An enemy's announced next move. The engine MUST execute exactly this intent
 * unless a reaction rule interrupts it during the player's turn (then intent is
 * recomputed and an 'intentChanged' event is emitted before the enemy acts).
 */
export type Intent =
  | { kind: 'wait' }
  | { kind: 'move'; path: Vec2[] }
  | { kind: 'turn'; facing: Dir }
  | { kind: 'investigate'; target: Vec2; path: Vec2[] }
  | { kind: 'chase'; targetId: string; path: Vec2[] }
  | { kind: 'alarm' }
  | { kind: 'stamp'; tiles: Vec2[] };

// ─── Actions (player) ────────────────────────────────────────────────────────

/**
 * One player turn = up to `movesLeft` steps (3, reduced by greed) + 1 action, in any order,
 * then 'endTurn'. Moves may be split ("move 1, use tool, move 2").
 */
export type Action =
  | { kind: 'move'; path: Vec2[] }
  | { kind: 'useTool'; slot: number; target: Vec2 }
  | { kind: 'push'; targetId: string; dir: Dir }
  | { kind: 'pickup'; targetId: string }
  | { kind: 'openVault' }
  | { kind: 'endTurn' };

// ─── Game state ──────────────────────────────────────────────────────────────

export const PHASES = ['player', 'enemy', 'won', 'lost'] as const;
export type Phase = (typeof PHASES)[number];

export interface ToolSlot {
  toolId: string;
  usesLeft: number;
}

export interface PlayerState {
  entityId: string;
  hearts: number;
  maxHearts: number;
  /** steps left this turn */
  movesLeft: number;
  actionUsed: boolean;
  loadout: ToolSlot[];
  /** total value carried — drives greed (fewer steps, louder) */
  carriedValue: number;
}

export interface GameState {
  contractsVersion: number;
  seed: number;
  rngState: number;
  districtId: string;
  /** 0-based floor index; the boss/vault is on the last floor */
  floor: number;
  /** room index within the floor */
  room: number;
  turn: number;
  phase: Phase;
  grid: Grid;
  entities: Record<string, Entity>;
  tileEffects: TileEffect[];
  player: PlayerState;
  /** level-wide alert meter, 0..100 */
  heat: number;
  /** null until the vault opens; then counts down each turn */
  escapeTurnsLeft: number | null;
  activeCountermeasures: CountermeasureId[];
  /** running stats the city reads after the heist */
  stats: HeistStats;
  /** v4: copied from HeistOptions.favoriteRoutes so every room (not only the first) can place routeGuards */
  favoriteRoutes?: string[];
}

/** Things that happened during a step. The client animates these; the engine never touches Phaser. */
export type GameEvent =
  | { kind: 'moved'; entityId: string; from: Vec2; to: Vec2 }
  | { kind: 'turned'; entityId: string; facing: Dir }
  | { kind: 'intentChanged'; entityId: string; intent: Intent }
  | { kind: 'awarenessChanged'; entityId: string; from: Awareness; to: Awareness }
  | { kind: 'noise'; at: Vec2; radius: number; sourceId?: string }
  | { kind: 'spotted'; byId: string; targetId: string }
  | { kind: 'toolUsed'; toolId: string; target: Vec2 }
  | { kind: 'spawned'; entity: Entity }
  | { kind: 'removed'; entityId: string }
  | { kind: 'ruleFired'; ruleId: string; sourceId?: string; targetId?: string }
  | { kind: 'statusAdded'; entityId: string; status: Status }
  | { kind: 'tileEffectAdded'; effect: TileEffect }
  /** v3: a tile effect disappeared (mud mopped, scent aged out, expiry) */
  | { kind: 'tileEffectRemoved'; pos: Vec2; sourceId?: string }
  | { kind: 'heatChanged'; from: number; to: number }
  | { kind: 'caught'; byId: string; heartsLeft: number }
  | { kind: 'lootTaken'; entityId: string; value: number }
  | { kind: 'vaultOpened'; escapeTurns: number }
  | { kind: 'roomCleared'; nextFloor: number; nextRoom: number }
  | { kind: 'phaseChanged'; from: Phase; to: Phase }
  | { kind: 'bark'; lineKey: string };

export interface StepResult {
  state: GameState;
  events: GameEvent[];
}

export interface HeistOptions {
  seed: number;
  districtId: string;
  /** tool ids, length 3 */
  loadout: string[];
  /** chosen by the city before the heist */
  countermeasures: CountermeasureId[];
  /** "ผ่อนผัน" assist: 4 hearts instead of 3 */
  graceMode?: boolean;
  /**
   * v2: the city's favourite choice per decision point, same format as HeistStats.routeChoices
   * ("f<floor>r<room>:<left|middle|right>"). Used by addEnemies placement 'favoriteRoute'.
   */
  favoriteRoutes?: string[];
}

/**
 * Engine API (implemented by E in src/core). Pure and deterministic:
 * same input state + action => same output; never mutates the input state.
 */
export interface EngineApi {
  newHeist(pack: ContentPack, opts: HeistOptions): GameState;
  legalActions(state: GameState, pack: ContentPack): Action[];
  step(state: GameState, action: Action, pack: ContentPack): StepResult;
  /** non-null once phase is 'won' or 'lost' */
  heistResult(state: GameState): HeistResult | null;
}

// ─── Reaction rules (data: src/content/rules.json) ───────────────────────────

export const RULE_TRIGGERS = [
  /** a tool/object was placed or spawned */
  'onPlace',
  /** a noise was emitted */
  'onNoise',
  /** an entity entered a tile (or tile effect) */
  'onEnterTile',
  /** a sight cone is computed */
  'onSightCheck',
  /** the player attacks (rake) */
  'onAttack',
  /** something is pushed */
  'onPush',
  /** start of every enemy phase */
  'everyTurn',
] as const;
export type RuleTrigger = (typeof RULE_TRIGGERS)[number];

export type RuleSubject = 'source' | 'target';

export type Effect =
  /** subject moves toward the other party for N turns (lure / swarm) */
  | { kind: 'lure'; who: RuleSubject; toward: RuleSubject; turns: number }
  /** subject (enemy) becomes suspicious and investigates the other's position */
  | { kind: 'investigate'; who: RuleSubject; at: RuleSubject }
  /** subject keeps sliding N tiles in its move direction; onCollide effects apply to both */
  | { kind: 'slide'; who: RuleSubject; tiles: number; onCollide?: Effect[] }
  /** sight lines through the source tile are cut */
  | { kind: 'blockSight' }
  | { kind: 'stun'; who: RuleSubject; turns: number }
  | { kind: 'knockOut'; who: RuleSubject }
  /** the triggering interaction does nothing (e.g. bees vs shield) */
  | { kind: 'nullify' }
  | { kind: 'loseHeart' }
  | { kind: 'addHeat'; amount: number }
  | { kind: 'bark'; lineKey: string };

export interface RuleCondition {
  source: TagQuery;
  target?: TagQuery;
  /** Manhattan distance between source and target */
  maxDistance?: number;
  targetAwareness?: Awareness[];
  /** attacker is behind the target (opposite its facing) */
  fromBehind?: boolean;
}

export interface RuleDef {
  id: string;
  /** one line, English, for docs and the debug overlay */
  description: string;
  trigger: RuleTrigger;
  when: RuleCondition;
  then: Effect[];
  /** higher runs first; a 'nullify' stops lower-priority rules for the same pair */
  priority: number;
}

// ─── Content pack (data: src/content/*.json, validated by schema.ts) ─────────

export const ENEMY_BEHAVIOURS = [
  'patrol',
  'rotate',
  'scent',
  'stationaryAlarm',
  'fly',
  'cleaner',
  'cycle',
  'boss',
] as const;
export type EnemyBehaviour = (typeof ENEMY_BEHAVIOURS)[number];

export interface EnemyDef {
  id: string;
  /** i18n key into text pack */
  nameKey: string;
  tags: Tag[];
  behaviour: EnemyBehaviour;
  /** sight cone length in tiles; 0 = no sight (e.g. dog uses scent) */
  sightRange: number;
  /** hearing radius in tiles */
  hearingRange: number;
  /** tiles per enemy phase */
  speed: number;
  /** heat added when this enemy spots the player */
  heatOnSpot: number;
  /** free-form numbers per behaviour (e.g. rotateEvery, cycleOn, cycleOff, scentTrail) */
  params?: Record<string, number>;
  spriteKey: string;
}

export const TOOL_EFFECTS = [
  'spawnDecoy',
  'spawnAnimals',
  'throwHive',
  'placeBlock',
  'spillSlippery',
  'melee',
  'noiseLure',
] as const;
export type ToolEffect = (typeof TOOL_EFFECTS)[number];

export interface ToolDef {
  id: string;
  nameKey: string;
  descKey: string;
  tags: Tag[];
  effect: ToolEffect;
  /** uses per heist (design: 2) */
  uses: number;
  /** max target distance in tiles; 1 = adjacent */
  range: number;
  /** effect-specific numbers (e.g. count, turns, radius, tiles) */
  params?: Record<string, number>;
  /** Tier gate: 0 = available in Tier 0 */
  tier: 0 | 1 | 2;
  iconKey: string;
  spriteKey?: string;
}

/** What a character in a room template means. */
export interface LegendEntry {
  tile: TileKind;
  /** spawn on this tile: an enemy id, 'player', 'loot', or a tool/object id */
  spawn?: string;
}

export interface RoomTemplate {
  id: string;
  /** ASCII rows, all the same length */
  rows: string[];
  /** extra/override legend chars; defaults in schema.ts DEFAULT_LEGEND */
  legend?: Record<string, LegendEntry>;
  /** which floors it may appear on (0-based); omitted = any */
  floors?: number[];
  /** which districts; omitted = any */
  districts?: string[];
  tags?: ('start' | 'vault' | 'boss' | 'tutorial' | 'normal')[];
}

export const COUNTERMEASURE_IDS = [
  'routeGuards',
  'motionSensors',
  'animalSpeakers',
  'extraCleaners',
  'fastCameras',
  'extraRiot',
] as const;
export type CountermeasureId = (typeof COUNTERMEASURE_IDS)[number];

export type CountermeasureEffect =
  | { kind: 'addEnemies'; enemyId: string; count: number; placement: 'favoriteRoute' | 'random' }
  | { kind: 'addSensors'; count: number }
  | { kind: 'ignoreTag'; tag: Tag }
  | { kind: 'modifyEnemy'; enemyId: string; param: string; delta: number };

/** Which part of the player profile a countermeasure answers. */
export const PROFILE_FEATURES = ['routeRepeat', 'stealth', 'animalUse', 'terrainUse', 'blindSpots', 'loudGreedy'] as const;
export type ProfileFeature = (typeof PROFILE_FEATURES)[number];

export interface CountermeasureDef {
  id: CountermeasureId;
  nameKey: string;
  counters: ProfileFeature;
  effects: CountermeasureEffect[];
  /** icon shown on the map and in the dossier */
  iconKey: string;
  dossierLineKey: string;
}

export interface DistrictDef {
  id: string;
  nameKey: string;
  tier: 0 | 1 | 2;
  floors: number;
  roomsPerFloor: { min: number; max: number };
  enemyPool: { enemyId: string; weight: number }[];
  bossId?: string;
  paletteKey: string;
  /** escape countdown after the vault opens (design: 6–8) */
  escapeTurns: number;
  /** v4: value of the vault (optional prize on the last floor); engine falls back to 5 × lootValue.max */
  vaultValue?: number;
  /** value of one '$' pile, rolled per pile with the seeded RNG (v1) */
  lootValue: { min: number; max: number };
  /**
   * Greed (v1): ascending carried-value thresholds. Steps per turn =
   * max(1, 3 - number of thresholds reached). E.g. [300, 600] → 3 / 2 / 1 steps.
   */
  greedThresholds: number[];
}

export const TEXT_POOLS = ['ui', 'names', 'headlines', 'dossier', 'barks', 'bankLetters'] as const;
export type TextPool = (typeof TEXT_POOLS)[number];

export interface TextLine {
  key: string;
  text: string;
  /** free-form condition tags used by the picker, e.g. "caught", "greedy", "cm:animalSpeakers" */
  when?: string[];
}

export type TextPack = Record<TextPool, TextLine[]>;

export interface ContentPack {
  version: number;
  districts: DistrictDef[];
  enemies: EnemyDef[];
  tools: ToolDef[];
  rules: RuleDef[];
  rooms: RoomTemplate[];
  countermeasures: CountermeasureDef[];
  text: TextPack;
}

// ─── City memory (src/city) ──────────────────────────────────────────────────

export interface HeistStats {
  turns: number;
  roomsEntered: number;
  /** one per room, "f<floor>r<room>:<left|middle|right>" (v2 format) — feeds favourite route */
  routeChoices: string[];
  toolUses: Record<string, number>;
  tagUses: Partial<Record<Tag, number>>;
  /** sum of noise radii emitted by the player */
  noise: number;
  timesSpotted: number;
  timesCaught: number;
  maxHeat: number;
  lootTaken: number;
  lootAvailable: number;
  takedowns: number;
}

export interface HeistResult {
  seed: number;
  districtId: string;
  outcome: 'escaped' | 'caught' | 'abandoned';
  /** money brought home (reduces farm debt) */
  lootValue: number;
  countermeasures: CountermeasureId[];
  stats: HeistStats;
}

/** Long-run habits, aggregated across heists. */
export interface PlayerProfile {
  heists: number;
  routeCounts: Record<string, number>;
  toolCounts: Record<string, number>;
  tagCounts: Partial<Record<Tag, number>>;
  totalNoise: number;
  totalTurns: number;
  totalRooms: number;
  totalLootTaken: number;
  totalLootAvailable: number;
  totalSpotted: number;
  totalCaught: number;
  totalTakedowns: number;
}

export interface BanditArm {
  alpha: number;
  beta: number;
}

export type BanditState = Record<CountermeasureId, BanditArm>;

export interface DossierEntry {
  heist: number;
  countermeasures: CountermeasureId[];
  headlineKey: string;
  lineKeys: string[];
}

export interface Settings {
  graceMode: boolean;
  muted: boolean;
  volume: number;
}

export const SAVE_SCHEMA_VERSION = 1;

export interface SaveFile {
  schemaVersion: number;
  campaignSeed: number;
  farmDebt: number;
  profile: PlayerProfile;
  bandit: BanditState;
  dossier: DossierEntry[];
  settings: Settings;
  /** judge-mode sample profile loaded, if any */
  sampleProfile?: 'sneaky' | 'chaotic' | 'greedy';
}
