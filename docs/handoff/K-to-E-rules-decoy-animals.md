# K → E: core rule #1 (animal + decoy) is now data

Two rules were added to `src/content/rules.json` (commit on `agent/content`, task K-01 follow-up):

| id | trigger | source | target | then |
|---|---|---|---|---|
| `decoyDrawsAnimals` | `onPlace` | `any:[decoy]` (e.g. scarecrow) | `any:[animal]` | `lure target → source, 3 turns` |
| `animalsFindDecoy` | `onPlace` | `any:[animal]` (e.g. chickens) | `any:[decoy]` | `lure source → target, 3 turns` |

Two rules so the order the player uses the tools does not matter.

What E needs:
1. `onPlace` must fire for **every** placed/spawned entity, with each other entity in the room as a candidate target. For `spawnAnimals` that means one `onPlace` per chicken, so each chicken gets its own lure.
2. A `lure` on an animal overrides its wander for the given turns (chickens' own `params.turns` = 4 lifetime; the lure should not extend it).
3. Tests in `tests/engine/rules/` (per the add-reaction-rule skill — that folder is not K's): rule fires, rule does not fire (e.g. a non-animal guard next to a placed scarecrow is NOT lured by this rule; that is the tool's own spawnDecoy sight effect), and one interaction: chickens lured to the scarecrow still emit noise → `noiseDrawsGuards` sends the guard there too.

Open question for E/L: if both rules can match in the same step (an animal and a decoy placed together), the engine should dedupe so the animal is lured once.
