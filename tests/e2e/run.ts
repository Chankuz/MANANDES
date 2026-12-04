/**
 * npm run e2e — Playwright checks in local Google Chrome, headless (channel 'chrome' — no
 * Playwright browser download). Two checks, each FAILS on any console error, page error,
 * failed request or HTTP >= 400:
 *
 * 1. smoke (production build): `npm run build`, `vite preview :4180`, wait for the canvas, press
 *    keys, click tiles, resize. Scene-agnostic: only assumes one <canvas> and that input must not crash.
 * 2. turn (dev server): `vite :4181`, read the dev-only `window.__btb.state()` and assert that
 *    a WASD step onto a free neighbour uses 1 move and Space advances the turn by exactly one.
 *
 * Both open `?seed=1` so failures reproduce. Flags: --skip-build (reuse dist/), --headed.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import type { GameState } from '../../src/core/types';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PREVIEW_PORT = 4180;
const DEV_PORT = 4181;
const SEED = 1;
const OUT_DIR = resolve(ROOT, 'test-results/e2e');
const args = process.argv.slice(2);

const problems: string[] = [];
const log = (msg: string) => console.log(`[e2e] ${msg}`);
const baseUrl = (port: number) => `http://localhost:${port}/`;

function build(): void {
  log('npm run build');
  const r = spawnSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`build failed (exit ${r.status})`);
}

/** `vite preview` or `vite` dev, in its own process group so npx and vite die together. */
function startServer(mode: 'preview' | 'dev', port: number): ChildProcess {
  log(`vite ${mode} on :${port}`);
  const viteArgs = mode === 'preview' ? ['vite', 'preview'] : ['vite'];
  const child = spawn('npx', [...viteArgs, '--port', String(port), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  child.stderr?.on('data', (d: Buffer) => process.stderr.write(`[${mode}] ${d}`));
  return child;
}

function stopServer(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

async function waitForServer(child: ChildProcess, port: number, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`vite exited early (code ${child.exitCode}) — is port ${port} in use?`);
    try {
      const res = await fetch(baseUrl(port));
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`vite did not answer on ${baseUrl(port)} within ${timeoutMs} ms`);
}

/** New page that records every console error, page error, failed request and HTTP >= 400 under `label`. */
async function watchedPage(browser: Browser, label: string): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const add = (msg: string) => problems.push(`[${label}] ${msg}`);
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const at = m.location().url;
    add(`console.error: ${m.text()}${at ? ` @ ${at}` : ''}`);
  });
  page.on('pageerror', (e) => add(`pageerror: ${e.stack ?? e.message}`));
  page.on('requestfailed', (r) => add(`request failed: ${r.url()} (${r.failure()?.errorText})`));
  page.on('response', (r) => {
    if (r.status() >= 400) add(`HTTP ${r.status()}: ${r.url()}`);
  });
  return page;
}

async function smoke(browser: Browser): Promise<void> {
  const page = await watchedPage(browser, 'smoke');
  const url = `${baseUrl(PREVIEW_PORT)}?seed=${SEED}`;
  log(`smoke: open ${url}`);
  await page.goto(url, { waitUntil: 'load' });
  const canvas = page.locator('canvas');
  await canvas.first().waitFor({ state: 'visible', timeout: 15_000 });
  const count = await canvas.count();
  if (count !== 1) problems.push(`[smoke] expected 1 canvas, found ${count}`);
  const box = await canvas.first().boundingBox();
  if (!box || box.width < 100 || box.height < 50) throw new Error(`canvas too small or not laid out: ${JSON.stringify(box)}`);
  log(`smoke: canvas ${box.width}x${box.height}`);
  await page.waitForTimeout(800); // let Boot → first scene settle

  mkdirSync(OUT_DIR, { recursive: true });
  await page.screenshot({ path: resolve(OUT_DIR, 'smoke-start.png') });

  await canvas.first().focus().catch(() => undefined);
  const keys = ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'd', 'w', 'a', 's', 'Space', 'Enter', 'e', 'Escape'];
  for (const k of keys) {
    await page.keyboard.press(k);
    await page.waitForTimeout(60);
  }
  log(`smoke: pressed ${keys.length} keys`);

  // Click a 5x3 spread of points over the canvas (tiles, HUD, empty space — whatever is there).
  for (const fx of [0.15, 0.35, 0.5, 0.65, 0.85]) {
    for (const fy of [0.25, 0.5, 0.75]) {
      await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
      await page.waitForTimeout(60);
    }
  }
  log('smoke: clicked 15 points');

  // Resize exercises the integer-zoom handler.
  await page.setViewportSize({ width: 800, height: 500 });
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(500);

  await page.screenshot({ path: resolve(OUT_DIR, 'smoke-end.png') });
  if ((await page.locator('canvas').count()) < 1) problems.push('[smoke] canvas disappeared after input');
  await page.close();
}

interface Snap {
  turn: number;
  phase: string;
  movesLeft: number;
  pos: { x: number; y: number };
}

function snap(page: Page): Promise<Snap | null> {
  return page.evaluate(() => {
    const s = (window as Window & { __btb?: { state(): GameState } }).__btb?.state();
    const p = s?.entities[s.player.entityId];
    if (!s || !p) return null;
    return { turn: s.turn, phase: s.phase, movesLeft: s.player.movesLeft, pos: { ...p.pos } };
  });
}

/** WASD key → step vector, matching GameScene's KEY_DIRS. */
const STEP_KEYS: [string, number, number][] = [
  ['w', 0, -1],
  ['d', 1, 0],
  ['s', 0, 1],
  ['a', -1, 0],
];

interface StepTarget {
  key: string;
  to: { x: number; y: number };
  tile: string;
}

/**
 * A walkable (floor, door or exit), unoccupied orthogonal neighbour of the player and the key that
 * steps onto it, or null. Floor is preferred so the step has no side effects (doors/exits may
 * trigger room logic later). The state is copied out of the page and searched here, because
 * tsx/esbuild adds a `__name` helper to named inner functions that does not exist in the page.
 */
async function freeNeighbour(page: Page): Promise<StepTarget | null> {
  const s = await page.evaluate(() => {
    const st = (window as Window & { __btb?: { state(): GameState } }).__btb?.state();
    return st ? (JSON.parse(JSON.stringify(st)) as GameState) : null;
  });
  const p = s?.entities[s.player.entityId];
  if (!s || !p) return null;
  const { width, height, tiles } = s.grid;
  const occupied = (x: number, y: number) =>
    s.tileEffects.some((t) => t.blocksMovement && t.pos.x === x && t.pos.y === y) ||
    Object.values(s.entities).some((e) => (e.kind === 'enemy' || e.kind === 'object') && e.pos.x === x && e.pos.y === y);
  for (const wanted of ['floor', 'door', 'exit']) {
    for (const [key, dx, dy] of STEP_KEYS) {
      const x = p.pos.x + dx;
      const y = p.pos.y + dy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const tile = tiles[y * width + x];
      if (tile === wanted && !occupied(x, y)) return { key, to: { x, y }, tile };
    }
  }
  return null;
}

/** Polls state until `ok` holds or the timeout ends; returns the last snapshot either way. */
async function waitForSnap(page: Page, ok: (s: Snap) => boolean, timeoutMs: number): Promise<Snap | null> {
  const deadline = Date.now() + timeoutMs;
  let last = await snap(page);
  while (Date.now() < deadline && !(last && ok(last))) {
    await page.waitForTimeout(50);
    last = await snap(page);
  }
  return last;
}

/**
 * GameScene drops input while a move animates, so a key press may be ignored. Press, wait, and
 * press again only if nothing changed; a dropped press can't double-apply.
 */
async function pressUntil(page: Page, key: string, ok: (s: Snap) => boolean, tries = 3): Promise<Snap | null> {
  let last: Snap | null = null;
  for (let i = 0; i < tries; i++) {
    await page.keyboard.press(key);
    last = await waitForSnap(page, ok, 1000);
    if (last && ok(last)) return last;
  }
  return last;
}

async function turnCheck(browser: Browser): Promise<void> {
  const page = await watchedPage(browser, 'turn');
  const url = `${baseUrl(DEV_PORT)}?seed=${SEED}`;
  log(`turn: open ${url} (dev server)`);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => 'state' in ((window as Window & { __btb?: object }).__btb ?? {}), null, { timeout: 30_000 });
  await page.locator('canvas').first().focus().catch(() => undefined);

  const s0 = await snap(page);
  if (!s0) throw new Error('window.__btb.state() returned no state/player');
  const fmt = (s: Snap | null) => (s ? `turn ${s.turn}, phase ${s.phase}, moves ${s.movesLeft}, pos ${s.pos.x},${s.pos.y}` : 'no state');
  log(`turn: start ${fmt(s0)}`);
  if (s0.phase !== 'player' || s0.movesLeft < 1) problems.push(`[turn] bad start state: ${fmt(s0)}`);

  // Layout-independent: step onto any free orthogonal neighbour, whatever the room or start.
  const step = await freeNeighbour(page);
  if (!step) {
    log('turn: no free neighbour next to the player — skipping the move assert');
  } else {
    const at = (s: Snap) => s.pos.x === step.to.x && s.pos.y === step.to.y;
    const moved = await pressUntil(page, step.key, at);
    if (!moved || !at(moved) || moved.movesLeft !== s0.movesLeft - 1) {
      problems.push(
        `[turn] ${step.key.toUpperCase()} should move to ${step.to.x},${step.to.y} (${step.tile}) and use 1 move: ` +
          `before ${fmt(s0)}, after ${fmt(moved)}`,
      );
    } else {
      log(`turn: after ${step.key.toUpperCase()} ${fmt(moved)}`);
    }
  }

  const ended = await pressUntil(page, 'Space', (s) => s.turn !== s0.turn);
  if (!ended || ended.turn !== s0.turn + 1 || ended.phase !== 'player' || ended.movesLeft !== s0.movesLeft) {
    problems.push(`[turn] Space should advance exactly one turn and reset moves: before ${fmt(s0)}, after ${fmt(ended)}`);
  } else {
    log(`turn: after Space ${fmt(ended)}`);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  await page.waitForTimeout(800); // let the enemy-phase tweens finish so the shot matches the state
  await page.screenshot({ path: resolve(OUT_DIR, 'turn-end.png') });
  await page.close();
}

async function main(): Promise<number> {
  try {
    if (!args.includes('--skip-build')) build();
  } catch (err) {
    console.error(`[e2e] FAIL — ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
  const servers: ChildProcess[] = [];
  let browser: Browser | undefined;
  const cleanup = () => servers.forEach(stopServer);
  process.on('SIGINT', () => {
    cleanup();
    process.exit(130);
  });
  try {
    const preview = startServer('preview', PREVIEW_PORT);
    const dev = startServer('dev', DEV_PORT);
    servers.push(preview, dev);
    await Promise.all([waitForServer(preview, PREVIEW_PORT), waitForServer(dev, DEV_PORT)]);
    browser = await chromium.launch({ channel: 'chrome', headless: !args.includes('--headed') });
    for (const [name, check] of [
      ['smoke', smoke],
      ['turn', turnCheck],
    ] as const) {
      try {
        await check(browser);
      } catch (err) {
        problems.push(`[${name}] fatal: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } catch (err) {
    problems.push(`fatal: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    await browser?.close().catch(() => undefined);
    cleanup();
  }

  if (problems.length) {
    console.error(`[e2e] FAIL — ${problems.length} problem(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    return 1;
  }
  log(`PASS — smoke + turn checks, no console/page errors (screenshots in ${OUT_DIR})`);
  return 0;
}

main().then((code) => process.exit(code));
