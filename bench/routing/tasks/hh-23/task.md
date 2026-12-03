We have a small authorization library in `src/` that works fine for flat roles, but product needs real hierarchies now: roles that extend other roles, role assignments limited to a part of the resource tree, resource attributes inherited down the tree, glob patterns that can span several path levels, and explicit `deny` rules that can't be overridden by any `allow`. Today the first matching rule simply wins and `deny` is basically decorative.

Everything is specified in the "Autorização" section of README.md (formats, precedence, error codes, what `explain` must return). Please read it carefully: there are several edge cases (diamond inheritance, missing attributes, `**` matching zero segments, rules identified by the role that *defines* them, etc.) and the output of `explain` is consumed by our audit tooling, so it has to match exactly.

Acceptance:
- all behaviors in the README implemented; the public API stays in `src/index.mjs` (`createAuthz`, `PolicyError`, `matchPath`);
- existing tests keep passing and you add tests for the new behavior in `test/`;
- no new dependencies.
