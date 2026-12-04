---
name: add-content-pack
description: Use when adding an enemy, tool, room template, district or text pool to Barn to Bank.
---
1. Copy the nearest existing entry in src/content/; keep keys stable. Every nameKey/descKey/dossierLineKey needs a matching line in src/content/text.json.
2. Run `npm run validate:content` until it passes.
3. If it needs a new sprite, add an A-task to docs/TASKS.md instead of inventing a file name.
4. Add the entry to docs/content-notes.md (one line: what it counters).
