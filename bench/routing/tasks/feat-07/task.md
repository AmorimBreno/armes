Our todo CLI needs priorities. Add a `priority` field to todos, wired through the whole thing:

- model: every todo has `priority`, one of `"low" | "normal" | "high"`, default `"normal"`
- validation: `validateTodo` must report an error mentioning `priority` for any other value
- serialization: it must be saved/loaded. Existing saved files (no `priority` key) must still load, as `"normal"`. Loading a file with an invalid priority should throw
- CLI: `add "title" --priority high` (flag optional; an invalid value throws an Error whose message mentions `priority`). `list` now prints `<id>. [ ] <title> (<priority>)` (use `[x]` when done) and sorts by priority (high, normal, low), then by id
- update the tests in `test/` accordingly

Look at `src/cli.mjs` for how commands are run.
