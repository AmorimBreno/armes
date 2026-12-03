import { spawnSync } from "node:child_process";
const py = `
import sys
sys.dont_write_bytecode = True
from durations import parse_duration, format_duration
ok = {"1h30m": 5400, "2d 4h": 187200, "45s": 45, "90m": 5400, "1H 30M": 5400, "0s": 0, " 1d1h1m1s ": 90061, "1d 2h 3m 4s": 93784}
for k, v in ok.items():
    r = parse_duration(k)
    assert r == v and isinstance(r, int), (k, r)
for bad in ["", "   ", "10", "3w", "-1h", "1.5h", "1h1h", "30m1h", "h", "1h 30", "1h,30m", "m5"]:
    try:
        parse_duration(bad)
    except ValueError:
        continue
    raise SystemExit("deveria falhar: %r" % bad)
assert format_duration(3661) == "1h1m1s" and format_duration(0) == "0s"
`;
const r = spawnSync("python3", ["-c", py], { encoding: "utf8" });
if (r.status !== 0) { console.log((r.stderr || r.stdout).trim().split("\n").slice(-2).join(" ")); process.exit(1); }
