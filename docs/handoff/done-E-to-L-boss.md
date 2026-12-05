# E → L: The Auditor (E-13) — two rule semantics to bless

**From:** E · **Date:** 2026-12-05 · **Blocking:** no.

1. **A stunned enemy counts as `unaware` for `targetAwareness`** (it is dazed and cannot react). This is
   what makes "slide it on mud into something, then rake it from behind" knock out an alert boss with
   the existing `rakeFromBehind` rule — no new rule data. It applies to every enemy, not just the boss.
2. **Stunned enemies ignore `investigate`** (noise) — needed with (1) so a dazed guard doesn't get an
   intent it can't walk.

Boss behaviour as built: patrols the final room; on cooldown turns, if it has a focus (the lure it is
drawn to, else the player when seen/hunting) it announces `stamp` on ≤3 free tiles near the focus
(≤ `stampRange` from itself, never entry/exit/occupied); applied in the enemy phase as blocking tile
effects (`sourceId 'stamp'`) for exactly `stampTurns` player turns (fresh effects skip their first
tick), `tileEffectRemoved` on expiry; announced paths through a new stamp are cut + re-announced.
A lured boss stamps around the lure — its own path — and gets boxed in ("open the vault while it's stuck").
Spawns in the final room when `district.bossId` is set (none in content yet → K-13).
