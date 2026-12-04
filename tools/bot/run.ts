/**
 * npm run bot -- --seeds N [--turns T] [--bot greedy-walker] [--all-rooms] [--verbose]
 *
 * Plays seeds 1..N headless (pure engine, no Phaser), prints a summary table, and exits 1 if any
 * seed threw. The batch is run twice and must produce identical results (determinism check).
 *
 * --all-rooms  every room in the pack becomes a branch floor-0 start room, so seeds cover all of
 *              them (the real pack only has one 'start' room today).
 */
import { loadContentPack } from '../../src/content';
import { validateContentPack } from '../../src/content/schema';
import type { ContentPack } from '../../src/core/types';
import { greedyWalker } from './policies/greedyWalker';
import { DEFAULT_RUN_OPTIONS, runBatch, type BotPolicy, type SeedResult } from './runner';

const BOTS: Record<string, BotPolicy> = { [greedyWalker.name]: greedyWalker };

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

function summarise(results: SeedResult[]) {
  const n = results.length || 1;
  const avg = (f: (r: SeedResult) => number) => results.reduce((s, r) => s + f(r), 0) / n;
  return {
    runs: results.length,
    errors: results.filter((r) => r.end === 'error'),
    exitRate: results.filter((r) => r.exitReached).length / n,
    avgTurns: avg((r) => r.turns),
    avgSteps: avg((r) => r.steps),
    avgPickups: avg((r) => r.pickups),
    avgLoot: avg((r) => r.lootValue),
  };
}

const args = process.argv.slice(2);
const seeds = positiveInt(argValue(args, '--seeds'), 10, '--seeds');
const maxTurns = positiveInt(argValue(args, '--turns'), DEFAULT_RUN_OPTIONS.maxTurns, '--turns');
const botName = argValue(args, '--bot') ?? greedyWalker.name;
const bot = BOTS[botName];
if (!bot) {
  console.error(`[bot] unknown bot '${botName}'. Known: ${Object.keys(BOTS).join(', ')}`);
  process.exit(2);
}
const allRooms = args.includes('--all-rooms');
const verbose = args.includes('--verbose');

const pack = allRooms ? allRoomsPack(loadContentPack()) : loadContentPack();
const seedList = Array.from({ length: seeds }, (_, i) => i + 1);
const runOpts = { ...DEFAULT_RUN_OPTIONS, maxTurns };

const t0 = performance.now();
const first = runBatch(pack, seedList, bot, runOpts);
const second = runBatch(pack, seedList, bot, runOpts);
const ms = performance.now() - t0;

const mismatches = first.filter((r, i) => JSON.stringify(r) !== JSON.stringify(second[i]));
const s = summarise(first);

if (verbose) {
  console.table(
    first.map((r) => ({
      seed: r.seed,
      end: r.end,
      turns: r.turns,
      steps: r.steps,
      pickups: r.pickups,
      loot: r.lootValue,
      pos: r.finalPos ? `${r.finalPos.x},${r.finalPos.y}` : '-',
      hash: r.stateHash,
    })),
  );
}

console.log(
  `[bot] ${bot.name} · seeds 1..${seeds} · max ${maxTurns} turns · ${allRooms ? 'all rooms as start' : 'real pack'} · ` +
    `${ms.toFixed(0)} ms (2 passes)`,
);
console.table({
  summary: {
    runs: s.runs,
    errors: s.errors.length,
    'exit reached': `${(s.exitRate * 100).toFixed(0)}%`,
    'avg turns': Number(s.avgTurns.toFixed(2)),
    'avg steps': Number(s.avgSteps.toFixed(2)),
    'avg pickups': Number(s.avgPickups.toFixed(2)),
    'avg loot': Number(s.avgLoot.toFixed(1)),
    deterministic: mismatches.length === 0 ? 'yes' : `NO (${mismatches.length} differ)`,
  },
});

for (const r of s.errors) console.error(`[bot] seed ${r.seed} threw: ${r.error}`);
for (const r of mismatches) {
  console.error(`[bot] seed ${r.seed} not deterministic: ${JSON.stringify(r)} vs ${JSON.stringify(second[r.seed - 1])}`);
}

if (s.errors.length > 0 || mismatches.length > 0) process.exit(1);
