// Uso: node score.mjs <modelo> <id> -> roda o verificador oculto na pasta de trabalho e imprime JSON {passed, detail}
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const [model, id] = process.argv.slice(2);
const dir = `/home/user/lab/work/${model}/${id}`;
const r = spawnSync("node", [join(here, "tasks", id, "verify.mjs")], { cwd: dir, encoding: "utf8", timeout: 60000 });
console.log(JSON.stringify({ model, id, passed: r.status === 0, detail: ((r.stdout || "") + (r.stderr || "")).trim().slice(0, 300) }));
