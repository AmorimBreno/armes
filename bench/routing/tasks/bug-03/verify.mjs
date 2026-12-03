import { spawnSync } from "node:child_process";
const code = `
import sys
sys.path.insert(0, '.')
from stats import median
fails = []
def chk(n, got, exp):
    if got != exp: fails.append(f"{n}: {got!r} != {exp!r}")
chk("impar", median([3,1,2]), 2)
chk("par", median([4,1,3,2]), 2.5)
chk("par2", median([1,2]), 1.5)
chk("um", median([7]), 7)
chk("neg", median([-1,-3]), -2)
chk("floats", median([0.5,1.5,2.5,3.5]), 2.0)
xs=[3,1,2,5]; median(xs); chk("nao muta", xs, [3,1,2,5])
try:
    median([]); fails.append("vazia nao levantou")
except ValueError: pass
except Exception as e: fails.append("vazia levantou " + type(e).__name__)
if fails:
    print("\\n".join(fails)); sys.exit(1)
`;
const r = spawnSync("python3", ["-c", code], { cwd: process.cwd(), encoding: "utf8" });
if (r.status !== 0) { console.log((r.stdout + r.stderr).slice(0, 500)); process.exit(1); }
