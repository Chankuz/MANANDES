# Barn to Bank

> The bank took your farm. Rob it back with things from the farm.

A comedic turn-based 2D roguelite heist on a grid. You play a farmer who uses chickens, bees, scarecrows and hay bales against a neon-noir city. **The city remembers how you play and learns to catch you.**

Status: Phase 0 scaffold (Dec 2026). Built for the Ultimate AI Game Hackathon.

## Run

```bash
npm install
npm run dev      # play locally
npm run check    # typecheck + tests + content validation + build
```

## How AI is used
_To be completed before submission (see `docs/LOG.md` and `ASSETS.md`)._

| Tool / model | What for | When | Shipped as |
|---|---|---|---|
| Claude Code | Game code, tests, bots, pipeline scripts | Development | Code in this repo |
| City memory (Thompson-sampling bandit) | The city picks 2 of 6 countermeasures against your habits | **In game**, local, free | Code |
