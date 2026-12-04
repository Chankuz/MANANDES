/**
 * npm run e2e — Playwright smoke test against the production build.
 *
 * 1. `npm run build`
 * 2. `vite preview --port 4180 --strictPort` (started and stopped here)
 * 3. Local Google Chrome, headless (channel 'chrome' — no Playwright browser download)
 * 4. Wait for the canvas, press keys, click tiles, and FAIL on any console error, page error,
 *    failed request or HTTP >= 400.
 *
 * Deliberately scene-agnostic: it only assumes there is one <canvas> and that input must not crash.
 * Flags: --skip-build (reuse dist/), --headed.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from '@playwright/test';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 4180;
const URL = `http://localhost:${PORT}/`;
const OUT_DIR = resolve(ROOT, 'test-results/e2e');
const args = process.argv.slice(2);

const problems: string[] = [];
const log = (msg: string) => console.log(`[e2e] ${msg}`);

function build(): void {
  log('npm run build');
  const r = spawnSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`build failed (exit ${r.status})`);
}

function startPreview(): ChildProcess {
  log(`vite preview on :${PORT}`);
  const child = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true, // own process group, so we can kill npx and vite together
  });
  child.stderr?.on('data', (d: Buffer) => process.stderr.write(`[preview] ${d}`));
  return child;
}

function stopPreview(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

async function waitForServer(child: ChildProcess, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`vite preview exited early (code ${child.exitCode}) — is port ${PORT} in use?`);
    try {
      const res = await fetch(URL);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`vite preview did not answer on ${URL} within ${timeoutMs} ms`);
}

async function smoke(browser: Browser): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const at = m.location().url;
    // Chrome's own automatic favicon probe, not a game request. Drop once index.html declares an icon.
    if (at === `${URL}favicon.ico`) return;
    problems.push(`console.error: ${m.text()}${at ? ` @ ${at}` : ''}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.stack ?? e.message}`));
  page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()} (${r.failure()?.errorText})`));
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`);
  });

  log(`open ${URL}`);
  await page.goto(URL, { waitUntil: 'load' });
  const canvas = page.locator('canvas');
  await canvas.first().waitFor({ state: 'visible', timeout: 15_000 });
  const count = await canvas.count();
  if (count !== 1) problems.push(`expected 1 canvas, found ${count}`);
  const box = await canvas.first().boundingBox();
  if (!box || box.width < 100 || box.height < 50) throw new Error(`canvas too small or not laid out: ${JSON.stringify(box)}`);
  log(`canvas ${box.width}x${box.height}`);
  await page.waitForTimeout(800); // let Boot → first scene settle

  mkdirSync(OUT_DIR, { recursive: true });
  await page.screenshot({ path: resolve(OUT_DIR, 'smoke-start.png') });

  await canvas.first().focus().catch(() => undefined);
  const keys = ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'd', 'w', 'a', 's', 'Space', 'Enter', 'e', 'Escape'];
  for (const k of keys) {
    await page.keyboard.press(k);
    await page.waitForTimeout(60);
  }
  log(`pressed ${keys.length} keys`);

  // Click a 5x3 spread of points over the canvas (tiles, HUD, empty space — whatever is there).
  for (const fx of [0.15, 0.35, 0.5, 0.65, 0.85]) {
    for (const fy of [0.25, 0.5, 0.75]) {
      await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
      await page.waitForTimeout(60);
    }
  }
  log('clicked 15 points');

  // Resize exercises the integer-zoom handler.
  await page.setViewportSize({ width: 800, height: 500 });
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(500);

  await page.screenshot({ path: resolve(OUT_DIR, 'smoke-end.png') });
  if ((await page.locator('canvas').count()) < 1) problems.push('canvas disappeared after input');
  await page.close();
}

async function main(): Promise<number> {
  try {
    if (!args.includes('--skip-build')) build();
  } catch (err) {
    console.error(`[e2e] FAIL — ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
  const preview = startPreview();
  let browser: Browser | undefined;
  const cleanup = () => stopPreview(preview);
  process.on('SIGINT', () => {
    cleanup();
    process.exit(130);
  });
  try {
    await waitForServer(preview);
    browser = await chromium.launch({ channel: 'chrome', headless: !args.includes('--headed') });
    await smoke(browser);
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
  log(`PASS — no console/page errors (screenshots in ${OUT_DIR})`);
  return 0;
}

main().then((code) => process.exit(code));
