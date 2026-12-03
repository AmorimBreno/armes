`runs(arr, eq)` walks the array and compares each element with the first element of the previous group; equal -> bump the counter, otherwise start a new `[value, 1]` group.

First call (default comparator `Object.is`):
`[[0, 1], [-0, 1], [NaN, 2], ['a', 2], [0, 1]]`. `Object.is(0, -0)` is false, so 0 and -0 are different runs (shown as `0` and `-0`). `Object.is(NaN, NaN)` is true, so the two NaNs collapse into `[NaN, 2]`. The final 0 follows "a", so it's its own run.

Second call (`===`):
`[[0, 2], [NaN, 1], [NaN, 1]]`. `0 === -0` is true, so they merge into `[0, 2]` (the stored value is the first one, `0`). `NaN === NaN` is false (NaN is never equal to itself), so each NaN starts its own run.

So the difference is purely the equality semantics: SameValue (`Object.is`) vs strict equality (`===`).
