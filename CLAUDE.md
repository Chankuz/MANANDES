# Barn to Bank — project rules for every agent

Turn-based 2D roguelite heist (a farmer robs the bank that foreclosed the farm). Phaser 3 + TypeScript + Vite. Solo hackathon entry, target submit **28 Jan 2027** (hard deadline 31 Jan).

## Read only what you need
- Your role, folders and workflow: `ORCHESTRATION.md` §3 (ownership) and §6 (your prompt).
- Data contracts: `src/core/types.ts` + `docs/CONTRACTS.md`.
- Work board: `docs/TASKS.md` — take only tasks tagged with your role letter.
- Design (only the section your task needs): `docs/design/02 Game Design.md`, scope: `docs/design/03 Scope Tiers.md`.

## Hard rules
1. **Pure logic** — `src/core`, `src/rules`, `src/combat`, `src/city`, `src/save`, `src/content` never import Phaser or touch the DOM (enforced by `tests/architecture.test.ts`). `src/save` may use `localStorage` only through a try/catch adapter.
2. **Deterministic** — all randomness via the seeded RNG (`Rng` in types.ts). Never `Math.random()` in game logic.
3. **Content is data** — enemies, tools, reaction rules, rooms, countermeasures, text live in `src/content/*.json`, validated by `src/content/schema.ts`.
4. **Folder ownership** — edit only your folders (ORCHESTRATION.md §3). Need something elsewhere → `docs/handoff/<you>-to-<owner>-<topic>.md`. Only the Lead edits `src/core/types.ts`, `src/content/schema.ts`, `src/content/index.ts`, `package.json`, configs, `CLAUDE.md`.
5. **Scope lock** — current tier: **Tier 0**. No features outside it. Good idea? Add one line to `docs/IDEAS.md`.
6. **No backend, no paid APIs at runtime, no secrets** — never commit keys or `.env`.
7. **Copyright** — no names of existing games, brands, banks, artists or real people in code, text, or image prompts. Every asset gets a row in `ASSETS.md`.

## Commands
`npm run dev` · `npm test` · `npm run validate:content` · `npm run bot -- --seeds N` · `npm run e2e` · `npm run build` · **`npm run check`** (run before every hand-in).

## Workflow
- Start of task: `git fetch && git merge main`. Conflict → stop, write a handoff to L.
- Small commits: `[E-02] guard patrol + intent`.
- End of task: `npm run check` passes → commit → set task to `review` in `docs/TASKS.md` → add 1–3 lines to `docs/LOG.md` → print a 3-line summary and stop.
