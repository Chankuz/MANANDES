---
name: integrate-and-verify
description: Use before merging an agent branch into main in Barn to Bank (Lead only).
---
1. In the main checkout: `git merge --no-ff agent/<role>`
2. `npm run check` (typecheck + test + validate:content + build)
3. `npm run bot -- --seeds 100` (all bots finish without error)
4. Run the web-game-playtest skill on the built game if available; read console errors and FPS.
5. Optionally run the `reviewer` subagent on the merged diff.
6. Only then mark the task done in docs/TASKS.md and add a line to docs/LOG.md. If anything fails: `git merge --abort` (or reset the merge commit before pushing) and write the failure back to the agent as a handoff.
