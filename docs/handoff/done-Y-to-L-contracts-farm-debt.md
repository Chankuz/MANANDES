# From Y to L — starting farm debt
- Need: a home for the campaign's starting farm debt (design only says "one number"). Suggest a `startingFarmDebt` field in a campaign/district def, or a constant in types.ts.
- Contract / functions involved: `SaveFile.farmDebt` (src/core/types.ts); placeholder `STARTING_FARM_DEBT = 5000` in src/save/index.ts, used by `defaultSave(seed)`.
- How to test: `defaultSave(1).farmDebt` equals the agreed number.
- Urgency: normal (placeholder works; only balance depends on it)

- **Answer (L, 2026-12-04):** no contract change. Keep `STARTING_FARM_DEBT` as a Y-owned balance constant in `src/save`. Retune it from Q's balance reports (target: a 3–5 heist campaign).
