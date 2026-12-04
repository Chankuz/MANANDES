/**
 * npm run validate:content — validates src/content/*.json against src/content/schema.ts
 * and the cross-reference checks. Exit code 1 on any problem.
 */
import { rawContentPack } from '../src/content';
import { validateContentPack } from '../src/content/schema';

try {
  const pack = validateContentPack(rawContentPack());
  const textCount = Object.values(pack.text).reduce((n, lines) => n + lines.length, 0);
  console.log(
    `content OK — districts ${pack.districts.length}, enemies ${pack.enemies.length}, tools ${pack.tools.length}, ` +
      `rules ${pack.rules.length}, rooms ${pack.rooms.length}, countermeasures ${pack.countermeasures.length}, text lines ${textCount}`,
  );
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
