import { spawnSync } from "node:child_process";
const code = `
import sys
sys.path.insert(0, '.')
from intervals import merge_intervals as m
fails = []
def chk(n, got, exp):
    if got != exp: fails.append(f"{n}: {got!r} != {exp!r}")
chk("unsorted", m([(5,8),(1,3),(2,6)]), [(1,8)])
chk("touching", m([(1,2),(2,3)]), [(1,3)])
chk("contained", m([(1,10),(2,3),(4,5)]), [(1,10)])
chk("contained2", m([(1,10),(2,3)]), [(1,10)])
chk("disjoint", m([(1,2),(4,5)]), [(1,2),(4,5)])
chk("vazio", m([]), [])
chk("um", m([(3,4)]), [(3,4)])
chk("cadeia", m([(1,3),(3,5),(5,7),(9,10)]), [(1,7),(9,10)])
chk("iguais", m([(1,2),(1,2)]), [(1,2)])
inp=[(5,8),(1,3)]; m(inp); chk("nao muta", inp, [(5,8),(1,3)])
if fails:
    print("\\n".join(fails)); sys.exit(1)
`;
const r = spawnSync("python3", ["-c", code], { cwd: process.cwd(), encoding: "utf8" });
if (r.status !== 0) { console.log((r.stdout + r.stderr).slice(0, 500)); process.exit(1); }
