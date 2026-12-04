import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Rule (CLAUDE.md / ORCHESTRATION.md §1.3): game logic must not depend on Phaser or the DOM.
const PURE_DIRS = ['src/core', 'src/rules', 'src/combat', 'src/city', 'src/save', 'src/content'];
const FORBIDDEN = [/from\s+['"]phaser['"]/, /import\(\s*['"]phaser['"]\s*\)/, /require\(\s*['"]phaser['"]\s*\)/];

function tsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return tsFiles(p);
    return p.endsWith('.ts') ? [p] : [];
  });
}

describe('architecture', () => {
  it.each(PURE_DIRS)('%s does not import Phaser', (dir) => {
    const offenders = tsFiles(dir).filter((f) => FORBIDDEN.some((re) => re.test(readFileSync(f, 'utf8'))));
    expect(offenders).toEqual([]);
  });
});
