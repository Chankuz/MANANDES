# Content notes

One line per content entry: what it is and what it counters. Owner: Content agent (K).

- `mallGuard` — patrolling guard, 3-tile sight cone. Countered by noise/decoy lures, rake from behind.
- `chickens` — 3 wandering noisy chickens. Draw guards (rule `noiseDrawsGuards`); dogs chase them.
- `scarecrow` — placed decoy (range 2, 2 uses); enemies that see it go to it for 3 turns (`params.turns`). Counters guards blocking a route and counter clerks; animals rush it (core rule #1, not yet in rules.json).
- `lobbySimple` (room, start/tutorial, 11×7) — one guard patrols an open row; straight walk P→exit, 2 loot off the path. Teaches intent reading.
- `tellerHall` (room, normal, 17×9) — wall with a door splits the hall; 2 guards (one per half), loot in the 4 corners. Rewards lures that pull a guard off the door.
- `depositBoxes` (room, normal, 19×11) — enter bottom, exit top via a 1-wide corridor a guard patrols; box blocks give cover. Counters rushing the exit; wants a decoy or noise to clear the corridor.
- `animalSpeakers` (countermeasure) — answers heavy animal use: animals are ignored.
- `decoyDrawsAnimals` + `animalsFindDecoy` (rules) — core rule #1 in both placement orders: animals run to a decoy for 3 turns (scarecrow + chickens = guards watch a chicken party). No maxDistance, rooms are small.
