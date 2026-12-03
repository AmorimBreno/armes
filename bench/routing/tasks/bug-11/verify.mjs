import { spawnSync } from "node:child_process";
const code = `
import sys
sys.path.insert(0, '.')
from datetime import date as D
from billing.dates import add_months as a
from billing.schedule import build_schedule as b
fails = []
def chk(n, f, exp):
    try: got = f()
    except Exception as e: got = type(e).__name__ + ":" + str(e)
    if got != exp: fails.append(f"{n}: {got!r} != {exp!r}")
chk("dez->jan", lambda: a(D(2024,12,15),1), D(2025,1,15))
chk("nov+1", lambda: a(D(2024,11,30),1), D(2024,12,30))
chk("dez+12", lambda: a(D(2024,12,15),12), D(2025,12,15))
chk("jan31 bissexto", lambda: a(D(2024,1,31),1), D(2024,2,29))
chk("jan31 normal", lambda: a(D(2023,1,31),1), D(2023,2,28))
chk("+0", lambda: a(D(2024,3,31),0), D(2024,3,31))
chk("-1 bissexto", lambda: a(D(2024,3,31),-1), D(2024,2,29))
chk("-3 cruza ano", lambda: a(D(2024,2,10),-3), D(2023,11,10))
chk("-12", lambda: a(D(2024,12,31),-12), D(2023,12,31))
chk("+24 feb29", lambda: a(D(2024,2,29),12), D(2025,2,28))
chk("+48 feb29", lambda: a(D(2024,2,29),48), D(2028,2,29))
chk("sched 31", lambda: b(D(2023,1,31),5), [D(2023,1,31),D(2023,2,28),D(2023,3,31),D(2023,4,30),D(2023,5,31)])
chk("sched dez31", lambda: b(D(2024,12,31),3), [D(2024,12,31),D(2025,1,31),D(2025,2,28)])
chk("sched 30 bissexto", lambda: b(D(2024,1,30),3), [D(2024,1,30),D(2024,2,29),D(2024,3,30)])
chk("sched 1", lambda: b(D(2024,6,5),1), [D(2024,6,5)])
chk("sched 13 anual", lambda: b(D(2024,10,31),14)[-1], D(2025,11,30))
if fails:
    print("\\n".join(fails)); sys.exit(1)
`;
const r = spawnSync("python3", ["-c", code], { cwd: process.cwd(), encoding: "utf8" });
if (r.status !== 0) { console.log((r.stdout + r.stderr).slice(0, 600)); process.exit(1); }
