/**
 * npm run bot -- --seeds N
 * Phase 0 stub (passes). Q-01 replaces this with the headless runner + bots.
 */
const args = process.argv.slice(2);
const i = args.indexOf('--seeds');
const seeds = i >= 0 ? Number(args[i + 1] ?? 0) : 10;

console.log(`[bot] stub: engine not implemented yet (E-01/E-02). Requested ${seeds} seeds, ran 0. Owner: Q-01.`);
