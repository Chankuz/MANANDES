/**
 * Assembles the content pack from the JSON files in this folder.
 * Owned by the Lead (wiring only). Content agent edits the *.json files.
 */
import type { ContentPack } from '../core/types';
import { validateContentPack } from './schema';
import countermeasures from './countermeasures.json';
import districts from './districts.json';
import enemies from './enemies.json';
import rooms from './rooms.json';
import rules from './rules.json';
import text from './text.json';
import tools from './tools.json';

export const CONTENT_VERSION = 0;

export function rawContentPack(): unknown {
  return { version: CONTENT_VERSION, districts, enemies, tools, rules, rooms, countermeasures, text };
}

let cached: ContentPack | null = null;

/** Validated content pack. Throws (with every problem listed) if the JSON is invalid. */
export function loadContentPack(): ContentPack {
  cached ??= validateContentPack(rawContentPack());
  return cached;
}
