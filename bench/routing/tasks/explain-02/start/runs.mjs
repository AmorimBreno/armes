// Run-length groups consecutive equal elements.
export function runs(arr, eq = Object.is) {
  const out = [];
  for (const x of arr) {
    const last = out[out.length - 1];
    if (last && eq(last[0], x)) last[1]++;
    else out.push([x, 1]);
  }
  return out;
}

console.log(runs([0, -0, NaN, NaN, "a", "a", 0]));
console.log(runs([0, -0, NaN, NaN], (a, b) => a === b));
