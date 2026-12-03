import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
const here = dirname(fileURLToPath(import.meta.url));
const fail = (m) => { console.log(m); process.exit(1); };
const t = spawnSync("python3", ["-m", "unittest"], { encoding: "utf8", timeout: 20000 });
if (t.status !== 0) fail("testes visíveis falham: " + (t.stderr || "").slice(-300));
const r = spawnSync("python3", ["-I", join(here, "check.py"), resolve("."), here], { encoding: "utf8", timeout: 120000 });
if (r.status !== 0) fail(((r.stdout || "") + (r.stderr || "")).slice(0, 900));
