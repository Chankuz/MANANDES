/**
 * npm run bot -- --seeds N [--turns T] [--bot <name>] [--no-enemies] [--qa-vault-room] [--verbose]
 *
 * Plays full heists for seeds 1..N headless (pure engine, no Phaser) with every bot (or only
 * --bot <name>), prints per-bot summaries, and exits 1 if any seed threw or broke an invariant.
 * Each batch is run twice and must produce identical results (determinism check).
 *
 * --no-enemies  rooms spawn no enemies (escape reinforcements still come), so bots reach the
 *               final room and the vault/escape code gets exercised even while heists are hard.
 * --qa-vault-room  adds a synthetic QA-only 'vault' room (never shipped) so every heist ends in a
 *               vault room; the real pack has none yet. Exercises openVault + the escape countdown.
 * (--all-rooms is gone: since E-11 every heist walks a whole room plan, which covers the pack.)
 */
import { loadContentPack } from '../../src/content';
import { DEFAULT_LEGEND, validateContentPack } from '../../src/content/schema';
import type { ContentPack } from '../../src/core/types';
import { chaotic } from './policies/chaotic';
import { greedyWalker } from './policies/greedyWalker';
import { sneaky } from './policies/sneaky';
import { DEFAULT_RUN_OPTIONS, runBatch, type BotPolicy, type SeedResult } from './runner';

const BOTS: BotPolicy[] = [greedyWalker, sneaky, chaotic];

function argValue(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

function positiveInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    console.error(`[bot] ${name} must be a positive integer, got '${raw}'`);
    process.exit(2);
  }
  return n;
}

/** Every legend char that spawns an enemy becomes plain floor of the same tile kind. */
function withoutEnemies(base: ContentPack): ContentPack {
  const enemyIds = new Set(base.enemies.map((e) => e.id));
  const rooms = base.rooms.map((room) => {
    const legend = { ...DEFAULT_LEGEND, ...room.legend };
    const stripped = Object.fromEntries(
      Object.entries(legend)
        .filter(([, entry]) => entry.spawn !== undefined && enemyIds.has(entry.spawn))
        .map(([ch, entry]) => [ch, { tile: entry.tile }]),
    );
    return { ...room, legend: { ...room.legend, ...stripped } };
  });
  return validateContentPack({ ...base, rooms });
}

/** QA-only final room: vault 2 tiles from the entry, exit 5 steps from the vault side. */
const QA_VAULT_ROOM = {
  id: 'qaVaultRoom',
  rows: ['#########', '#...V...#', '#.......#', 'P...$...>', '#..g....#', '#########'],
  floors: [2],
  districts: ['branch'],
  tags: ['vault' as const],
};

const pct = (n: number, d: number) => `${((n / (d || 1)) * 100).toFixed(0)}%`;
const avg = (rs: SeedResult[], f: (r: SeedResult) => number) => Number((rs.reduce((s, r) => s + f(r), 0) / (rs.length || 1)).toFixed(2));
const totalUses = (r: SeedResult) => Object.values(r.toolUses).reduce((a, b) => a + b, 0);

function summaryRow(results: SeedResult[], deterministic: boolean) {
  const n = results.length;
  const count = (o: SeedResult['outcome']) => results.filter((r) => r.outcome === o).length;
  return {
    runs: n,
    errors: count('error'),
    won: pct(count('won'), n),
    lost: pct(count('lost'), n),
    timeout: pct(count('timeout'), n),
    'avg rooms': avg(results, (r) => r.rooms),
    'avg turns': avg(results, (r) => r.turns),
    'vault opened': pct(results.filter((r) => r.vaultOpened).length, n),
    'avg loot': avg(results, (r) => r.lootValue),
    'avg hearts': avg(results, (r) => r.hearts),
    'tools/run': avg(results, totalUses),
    deterministic: deterministic ? 'yes' : 'NO',
  };
}

/** How heists end, split by whether the vault was opened (escape phase) or not. */
function endingRow(results: SeedResult[]) {
  const row = (rs: SeedResult[]) => {
    const n = rs.length;
    const of = (f: (r: SeedResult) => boolean) => (n ? pct(rs.filter(f).length, n) : '-');
    return {
      runs: n,
      escaped: of((r) => r.outcome === 'won'),
      'caught (0 hearts)': of((r) => r.lostBy === 'caught'),
      'countdown ran out': of((r) => r.lostBy === 'escapeExpired'),
      timeout: of((r) => r.outcome === 'timeout'),
      'avg rooms': n ? avg(rs, (r) => r.rooms) : '-',
    };
  };
  return { vault: row(results.filter((r) => r.vaultOpened)), 'no vault': row(results.filter((r) => !r.vaultOpened)) };
}

/** Uses per run of each tool, over the runs that carried it. */
function toolRow(results: SeedResult[]): Record<string, number> {
  const ids = [...new Set(results.flatMap((r) => r.loadout))].sort();
  return Object.fromEntries(
    ids.map((id) => {
      const carried = results.filter((r) => r.loadout.includes(id));
      return [id, avg(carried, (r) => r.toolUses[id] ?? 0)];
    }),
  );
}

const args = process.argv.slice(2);
const seeds = positiveInt(argValue(args, '--seeds'), 10, '--seeds');
const maxTurns = positiveInt(argValue(args, '--turns'), DEFAULT_RUN_OPTIONS.maxTurns, '--turns');
const botName = argValue(args, '--bot');
const bots = botName ? BOTS.filter((b) => b.name === botName) : BOTS;
if (bots.length === 0) {
  console.error(`[bot] unknown bot '${botName}'. Known: ${BOTS.map((b) => b.name).join(', ')}`);
  process.exit(2);
}
if (args.includes('--all-rooms')) console.warn('[bot] --all-rooms is obsolete (full heists cover the room pack); ignored');
const verbose = args.includes('--verbose');

const noEnemies = args.includes('--no-enemies');
const qaVault = args.includes('--qa-vault-room');
const basePack = qaVault ? validateContentPack({ ...loadContentPack(), rooms: [...loadContentPack().rooms, QA_VAULT_ROOM] }) : loadContentPack();
const pack = noEnemies ? withoutEnemies(basePack) : basePack;
const seedList = Array.from({ length: seeds }, (_, i) => i + 1);
const runOpts = { ...DEFAULT_RUN_OPTIONS, maxTurns };

const summary: Record<string, ReturnType<typeof summaryRow>> = {};
const tools: Record<string, Record<string, number>> = {};
const endings: Record<string, ReturnType<typeof endingRow>[keyof ReturnType<typeof endingRow>]> = {};
let failed = false;
const t0 = performance.now();

for (const bot of bots) {
  const first = runBatch(pack, seedList, bot, runOpts);
  const second = runBatch(pack, seedList, bot, runOpts);
  const mismatches = first.filter((r, i) => JSON.stringify(r) !== JSON.stringify(second[i]));
  summary[bot.name] = summaryRow(first, mismatches.length === 0);
  const ending = endingRow(first);
  endings[`${bot.name} · vault`] = ending.vault;
  endings[`${bot.name} · no vault`] = ending['no vault'];
  if (first.some((r) => r.loadout.length > 0 && Object.keys(r.toolUses).length > 0)) tools[bot.name] = toolRow(first);

  if (verbose) {
    console.log(`[bot] ${bot.name}`);
    console.table(
      first.map((r) => ({
        seed: r.seed,
        outcome: r.outcome,
        lostBy: r.lostBy ?? '',
        rooms: r.rooms,
        turns: r.turns,
        vault: r.vaultOpened ? 'yes' : '',
        loot: r.lootValue,
        hearts: r.hearts,
        tools: totalUses(r),
        pos: r.finalPos ? `${r.finalPos.x},${r.finalPos.y}` : '-',
        hash: r.stateHash,
      })),
    );
  }
  for (const r of first.filter((x) => x.outcome === 'error')) {
    console.error(`[bot] ${bot.name} seed ${r.seed} (loadout ${r.loadout.join(',')}): ${r.error}`);
  }
  for (const r of mismatches) {
    console.error(`[bot] ${bot.name} seed ${r.seed} not deterministic: ${JSON.stringify(r)} vs ${JSON.stringify(second[r.seed - 1])}`);
  }
  if (first.some((r) => r.outcome === 'error') || mismatches.length > 0) failed = true;
}

console.log(
  `[bot] full heists${noEnemies ? ' · no room enemies' : ''}${qaVault ? ' · QA vault room' : ''} · seeds 1..${seeds} · max ${maxTurns} turns · ${(performance.now() - t0).toFixed(0)} ms (2 passes per bot)`,
);
console.table(summary);
console.log('[bot] how heists end (vault = escape phase)');
console.table(endings);
if (Object.keys(tools).length) {
  console.log('[bot] uses per run of each tool (runs that carried it)');
  console.table(tools);
}

if (failed) process.exit(1);
