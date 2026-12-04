/**
 * npm run bot -- --seeds N [--turns T] [--bot <name>] [--all-rooms] [--verbose]
 *
 * Plays seeds 1..N headless (pure engine, no Phaser) with every bot (or only --bot <name>),
 * prints a per-bot summary, and exits 1 if any seed threw or broke an invariant. Each batch is
 * run twice and must produce identical results (determinism check).
 *
 * --all-rooms  every room in the pack becomes a branch floor-0 start room, so seeds cover all of them.
 */
import { loadContentPack } from '../../src/content';
import { validateContentPack } from '../../src/content/schema';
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

function allRoomsPack(base: ContentPack): ContentPack {
  const rooms = base.rooms.map((r) => ({ ...r, floors: [0], districts: ['branch'], tags: ['start' as const] }));
  return validateContentPack({ ...base, rooms });
}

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
    'avg turns': avg(results, (r) => r.turns),
    'avg loot': avg(results, (r) => r.lootValue),
    'avg hearts': avg(results, (r) => r.hearts),
    'tools/run': avg(results, totalUses),
    deterministic: deterministic ? 'yes' : 'NO',
  };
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
const allRooms = args.includes('--all-rooms');
const verbose = args.includes('--verbose');

const pack = allRooms ? allRoomsPack(loadContentPack()) : loadContentPack();
const seedList = Array.from({ length: seeds }, (_, i) => i + 1);
const runOpts = { ...DEFAULT_RUN_OPTIONS, maxTurns };

const summary: Record<string, ReturnType<typeof summaryRow>> = {};
const tools: Record<string, Record<string, number>> = {};
let failed = false;
const t0 = performance.now();

for (const bot of bots) {
  const first = runBatch(pack, seedList, bot, runOpts);
  const second = runBatch(pack, seedList, bot, runOpts);
  const mismatches = first.filter((r, i) => JSON.stringify(r) !== JSON.stringify(second[i]));
  summary[bot.name] = summaryRow(first, mismatches.length === 0);
  if (first.some((r) => r.loadout.length > 0 && Object.keys(r.toolUses).length > 0)) tools[bot.name] = toolRow(first);

  if (verbose) {
    console.log(`[bot] ${bot.name}`);
    console.table(
      first.map((r) => ({
        seed: r.seed,
        outcome: r.outcome,
        turns: r.turns,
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
  `[bot] seeds 1..${seeds} · max ${maxTurns} turns · ${allRooms ? 'all rooms as start' : 'real pack'} · ` +
    `${(performance.now() - t0).toFixed(0)} ms (2 passes per bot)`,
);
console.table(summary);
if (Object.keys(tools).length) {
  console.log('[bot] uses per run of each tool (runs that carried it)');
  console.table(tools);
}

if (failed) process.exit(1);
