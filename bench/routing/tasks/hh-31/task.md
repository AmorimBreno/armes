We need to replace the placeholder shift picker in `shifts/picker.py`. Ops gives us a list of candidate shifts and we must choose which to staff to maximise the total value, under these rules:

- `pick_shifts(jobs, k, gap)` where each job is a `(start, end, weight, group)` tuple of ints (`group` is any hashable). `jobs` is in arbitrary order; the result refers to positions in the input list.
- Chosen shifts must not overlap, and between two chronologically consecutive chosen shifts there must be at least `gap` time units: `prev.end + gap <= next.start`.
- Two chronologically consecutive chosen shifts must not have the same `group` (a group may appear again later as long as another group's shift sits between them).
- At most `k` shifts in total. Weights can be negative or zero; picking nothing is allowed.
- Return `(total_weight, indices)` where `indices` is the list of input positions of the chosen shifts in chronological order. When several selections reach the maximum total weight, return the one whose `indices` list is smallest under normal Python list comparison (so a proper prefix beats a longer list, e.g. `[3]` beats `[3, 5]` when shift 5 has weight 0).
- Validation: `ValueError` if any job has `start >= end`, if `k < 0`, or if `gap < 0`.
- Inputs of a few hundred jobs with `k` around 15 must run in a couple of seconds.

The existing tests in `tests/` must keep passing; add some of your own. Python 3.13, stdlib only.
