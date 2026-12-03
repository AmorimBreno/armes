We want gradual rollouts and targeted overrides in our feature-flag library (`src/`). Right now a flag is just `{ "enabled": true|false }`. Please extend it end to end: schema validation, parsing/dumping, evaluation, the CLI, and the tests in `test/`.

New flag shape (all new keys optional):

```json
{ "flags": { "new-checkout": { "enabled": true, "rollout": 12.5,
    "overrides": { "users": { "u1": true }, "groups": { "beta": true, "banned": false } } } } }
```

Acceptance criteria:

1. Validation (`validateConfig`, used by `parseConfig`): `rollout` must be a finite number in [0, 100] (fractions allowed); `overrides.users` / `overrides.groups` must be plain objects whose values are booleans; unknown keys inside a flag or inside `overrides` are errors. Every error message names the flag and the offending key (e.g. `new-checkout: rollout must be ...`). `parseConfig` throws one Error containing all messages. Existing validation keeps working.
2. Evaluation, `isEnabled(config, flagName, ctx)` with `ctx = { userId?, groups? }` (`groups` is an array). Precedence, first match wins:
   a. unknown flag, or `enabled: false` -> `false` (`enabled: false` is a kill switch: nothing overrides it)
   b. `overrides.users[userId]` if present
   c. group overrides: if ANY of the user's groups maps to `false` the result is `false` (deny wins); otherwise if any maps to `true` the result is `true`
   d. no `rollout` key -> `true`; `rollout` >= 100 -> `true`
   e. otherwise the user is in the rollout iff `bucket(flagName, userId) < rollout`; with no `userId` the answer is `false`
3. `bucket(flagName, userId)` lives in a new `src/hash.mjs` and is deterministic: take the UTF-8 bytes of `` `${flagName}:${userId}` ``, compute FNV-1a 32-bit (offset basis `0x811c9dc5`, prime `0x01000193`, multiply with `Math.imul`, keep unsigned with `>>> 0`), then return `(hash % 10000) / 100`, a number in [0, 100).
4. `stringifyConfig` stays stable: flags sorted by name; inside a flag the key order is `enabled`, `rollout`, `overrides` (with `users` then `groups`, each sorted by key); absent keys are omitted; 2-space indent and a trailing newline. `parseConfig(stringifyConfig(c))` deep-equals `c`.
5. CLI (`run(argv, configText)` returns the text to print): `eval <flag> [--user ID] [--group NAME]...` prints `true` or `false`; `dump` prints the normalized config. `eval` honours everything above.
