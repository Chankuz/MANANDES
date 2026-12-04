---
name: run-art-pipeline
description: Use when generating or converting sprites with the local image model for Barn to Bank.
---
1. Check free RAM first (close other apps); generate 5-10 candidates at 512-768 px with the fixed prompt template. Check CLI flags with --help first.
2. Ask the human to pick; run tools/art/pipeline on the pick (bg removal -> 32 px nearest -> 28-colour palette -> outline -> sheet).
3. Verify with tools/art/check-palette (fails if any pixel is outside palette.json).
4. Log tool, version, licence, date, prompt, seed in ASSETS.md (hackathon-asset-log).
