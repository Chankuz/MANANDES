# From Y to K — `when` tags the city picker emits (Y-04)
- Need: tag headlines / dossier / barks / bankLetters with these tags (K-08). A line matches when ALL its `when` tags are present; the most specific match wins; lines with no `when` are the generic fallback — keep ≥1 generic line per pool.
- Heist tags (headlines, dossier): outcome `escaped` | `caught` | `abandoned`; strong habits (feature ≥ 0.5) `routeRepeat` `stealth` `animalUse` `terrainUse` `blindSpots` `loudGreedy` + aliases `sneaky` (stealth) `chaotic` (animalUse) `greedy` (loudGreedy); `cm:<countermeasureId>` per deployed countermeasure; `firstHeist`.
- Dossier: one line per deployed countermeasure — tag it `cm:<id>` (may add e.g. `caught`); until tagged, the key `dossier.cm<Id>` is used. Plus one "habit" line: a dossier line WITHOUT `cm:` tags (e.g. `when: ["chaotic"]`), else a generic one.
- Bank letters: `paidOff` (debt ≤ 0), `debtDown` or `noPayment`, `bigPayment` (paid ≥ 25% of the debt).
- Barks: whatever tags the client passes for the event (e.g. `caught`, `rakeFail`).
- Contract / functions involved: src/city/dossier.ts (`heistTags`, `pickLine`, `buildDossierEntry`, `pickBark`, `bankLetterFor`, `bankLetterTags`).
- How to test: `npm test -- tests/city/dossier.test.ts`.
- Urgency: normal (fallbacks work with today's pools)
- Resolved by K-08 (2026-12-05): headline/dossier tags match; Y switched bank letters to K's tags (debtCleared > debtHalf > paymentReceived > countermeasureAdded > debtUpdate; untagged foreclosure = fallback).
