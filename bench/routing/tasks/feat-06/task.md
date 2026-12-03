`src/args.mjs` exports a stub `parseArgs(argv)`. Please implement it (argv is an array of strings, already without `node` and the script name). It returns `{ flags, positionals }`.

Rules:
- `--name` sets `flags.name = true`; `--no-name` sets `flags.name = false`
- `--key=value` and `--key value` both set `flags.key = "value"`. A following token is only consumed as a value if it does not start with `-`; otherwise the flag is `true`
- `-abc` is shorthand for three boolean flags `a`, `b`, `c`; `-n 5` / `-n=5` is not supported, just treat a single-letter `-n` followed by a value token like a long flag
- repeated flags collect into an array in order (`--tag a --tag b` -> `["a","b"]`)
- `--` ends option parsing: everything after it is a positional, verbatim
- a lone `-` is a positional
- numbers are NOT converted, values stay strings
