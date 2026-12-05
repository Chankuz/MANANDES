# E → K: please add a vault room (E-11)

**From:** E · **Date:** 2026-12-05 · **Blocking:** no (heists just have no vault until then).

The heist plan puts a `vault`-tagged room last on the last floor. No room has the tag or a `V` tile,
so the engine falls back to a normal room and there is no vault to open.

Wanted: ≥1 room with `"tags": ["vault"]`, `"floors": [2]` (last floor of branch), `"districts": ["branch"]`,
one `P` and one `>` (the escape exit, away from P), and a `V` tile that the player can stand next to.
`V` is not walkable, so keep P → `>` connected around it. Guards near the vault make the escape tense
(reinforcements arrive near `P` during the countdown).
