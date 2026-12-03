The `ledger` package generates three reports (`csv_report`, `json_report`, `text_report`) and each module carries its own copy of the parsing, the line reader, the category rules and the aggregation. Every time finance wants a new category I have to edit three files, and they have already drifted apart (same keyword, different matching). I want this cleaned up, but without changing what any of the three functions returns: the output must stay byte-for-byte identical for any input text, including the odd cases (header detection, ignored lines, decimal/thousands separators, rounding, the dedupe in the JSON report, amounts of zero, and so on). Those differences between formats are intentional, so keep them; please don't "fix" them.

What I need:

1. A single category registry in `ledger/categories.py`:
   - `register(name, predicate, priority=0, formats=None)` where `predicate(tx)` receives an object with attributes `date` (`datetime.date`), `description` (the stripped description string as parsed) and `cents` (signed int); `formats` is `None` (all) or an iterable with any of `"csv"`, `"json"`, `"text"`.
   - Categories are tried by descending priority (ties: registration order) and the first match wins for that format; if nothing matches, the existing fallback applies, whatever it is for that format today.
   - `unregister(name)` removes every registration with that name.
   - All the keyword rules that exist today become registrations in that module, with priorities between -100 and 100, and each report must go through the registry. No keyword literal such as `"padaria"` or `"condominio"` may remain in any other module.
2. One shared pipeline for reading, parsing and aggregating, so the three `report_*` modules only render. The public functions stay importable from `ledger` and from their current modules.

Add tests for the registry. Python 3.13, stdlib only.
