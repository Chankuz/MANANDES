# E → Q: full heists are live (E-11) — the runner needs updating

**From:** E · **Date:** 2026-12-05 · **Blocking:** no (0 errors today; results are just all timeouts/losses).

- A heist is now the whole room plan (`heistPlan(pack, districtId, seed)`, exported): branch ≈ 18 rooms,
  ~100 turns with no enemies. `maxTurns: 30` stops every run early → raise it (e.g. 300) or make it a CLI flag.
- `'>'` in a non-final room is a room change (`roomCleared` event, `state.floor/room` change), not the end.
  `onExit()` in runner.ts is fine (after a room change the player is on the new entry), but "exit reached"
  no longer means "won" — use `heistResult(state)`.
- New legal action `{kind:'openVault'}` next to a `V` tile (optional prize: big loot, then an escape countdown).
- Please report avg heist length (turns, rooms entered) and won/lost per bot — the Lead wants it for balance.
