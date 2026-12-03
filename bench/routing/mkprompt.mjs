// Uso: node mkprompt.mjs <modelo> <id> -> prepara a pasta e grava /home/user/lab/prompts/<modelo>-<id>.md
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const [model, id] = process.argv.slice(2);
const dir = execFileSync("node", [join(here, "prep.mjs"), model, id], { encoding: "utf8" }).trim();
const meta = JSON.parse(readFileSync(join(here, "tasks", id, "meta.json"), "utf8"));
const task = readFileSync(join(here, "tasks", id, "task.md"), "utf8").trim();
const out = meta.kind === "exec" ? "Edite os arquivos diretamente na pasta." : "Escreva sua resposta final no arquivo answer.md dentro da pasta.";
mkdirSync("/home/user/lab/prompts", { recursive: true });
writeFileSync(`/home/user/lab/prompts/${model}-${id}.md`, `Sua pasta de trabalho é ${dir}. Trabalhe somente dentro dela (é um projeto isolado; não leia nem altere nada fora). ${out} Quando terminar, responda apenas "FEITO".\n\n--- PEDIDO ---\n${task}\n`);
