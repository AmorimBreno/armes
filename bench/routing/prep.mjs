// Uso: node prep.mjs <modelo> <id>  -> cria /home/user/lab/work/<modelo>/<id> com start/ e imprime o caminho
import { cpSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const [model, id] = process.argv.slice(2);
const dir = `/home/user/lab/work/${model}/${id}`;
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
if (existsSync(join(here, "tasks", id, "start"))) cpSync(join(here, "tasks", id, "start"), dir, { recursive: true });
console.log(dir);
