import json, os, sys
cwd, inp, wd, crash, log = sys.argv[1:6]
crash = int(crash)
sys.path.insert(0, cwd)
from etl.pipeline import run

class H:
    n = 0
    def at(self, p, i):
        self.n += 1
        with open(log, "a") as f:
            f.write("%s %d\n" % (p, i))
        if crash and self.n == crash:
            os._exit(137)

print(json.dumps(run(inp, wd, H()), sort_keys=True))
