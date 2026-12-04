---
name: add-reaction-rule
description: Use when adding or changing a tag/reaction rule for the Barn to Bank engine.
---
1. Add or edit the rule in src/content/rules.json (data only; follow RuleDef in src/core/types.ts and the rule table in docs/CONTRACTS.md).
2. Add a test in tests/engine/rules/ covering: the rule firing, the rule NOT firing, and one interaction with an existing rule.
3. Run `npm test` and `npm run bot -- --seeds 50`; no crashes, no infinite loops.
4. Update the rules table in docs/design/02 Game Design.md only if the Lead approved a scope change.
