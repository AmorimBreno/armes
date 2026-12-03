# jsonpatch mini

`applyPatch(doc, patch)` -> new document. Throws `Error` on any failure; never mutates `doc`; the returned document shares no
object/array with `doc` or with `patch` (values from `add`/`replace`/`copy` are deep-copied).

## Pointers
- `""` is the whole document. Otherwise must start with `/`; tokens split on `/`; in a token `~1` -> `/`, then `~0` -> `~`.
  A `~` followed by anything other than `0`/`1` (or at the end) is an invalid pointer -> Error. Non-string pointer -> Error.
- Array tokens must be `0` or a positive integer without leading zeros or sign (`"01"`, `"-1"`, `"1.0"`, `"1e0"`, `" 1"` are invalid).
  `-` is only valid as the last token of the `path` of `add` (append). Anywhere else it is an Error.
- Object tokens only match OWN keys. A key named `__proto__` is an ordinary key: it must become an own property
  (and never change the prototype of anything). Navigating through a primitive/null -> Error.

## Operations (each applied to the result of the previous one)
- `add`: needs `path`, `value` (key present; `null` is a valid value, a missing key is not). Object: sets/overwrites key; parent must exist.
  Array: inserts BEFORE index (index <= length; index == length appends). Path `""` replaces the whole document.
- `remove`: target must exist. Array: removes and shifts left. Path `""` -> Error.
- `replace`: target must exist (unlike `add`); needs `value`. Path `""` replaces the whole document.
- `move`: needs `from`. `from` must exist; first REMOVE at `from`, then ADD at `path` (indices of `path` refer to the array AFTER removal).
  Error if `from` is a proper prefix of `path` (moving a value into its own child). `from` equal to `path` is a no-op (but `from` must still exist).
  Moving from `""` is therefore an Error unless `path` is also `""`.
- `copy`: needs `from` (must exist); deep-copies the value and ADDs at `path`.
- `test`: needs `path` and `value`; Error unless the value at `path` is deeply equal (object key order irrelevant, array order relevant,
  `1` !== `"1"`, `null` !== missing, `0` equals `-0`).
- Unknown/missing `op`, an operation that is not an object, or a patch that is not an array -> Error.
- Atomic: if any op throws, nothing is applied.
