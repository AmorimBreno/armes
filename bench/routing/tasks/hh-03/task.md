Our taskboard API currently hard-deletes projects and tasks, and support keeps getting "I deleted the wrong thing, can you bring it back?" requests. Product signed off on a trash bin. The full behaviour is written up in the "Lixeira (a implementar)" section of README.md (it is in Portuguese, sorry) — soft delete with cascade, `trashed` query modes, restore, trash listing, purge by retention, and the audit trail. Please implement all of it in `src/`, keeping the existing routes, status codes and error shapes working exactly as before for anything the new section doesn't change.

A few things I care about, because we got bitten by them in the last feature:
- every rule in that section, including the small ones (who gets 403 vs 404, which conflicts are checked on restore and what must NOT change when a restore is refused, what counts toward counters and uniqueness, ordering of audit entries);
- the existing tests in `test/` must keep passing, and please add tests for the new behaviour;
- no new dependencies, plain Node 22 ESM.
