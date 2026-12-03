import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md não existe");
const a = readFileSync("answer.md", "utf8");
if (a.trim().length < 20) fail("resposta curta demais");
const must = [
  [/pricing\/frete\.mjs/, "caminho src/pricing/frete.mjs"],
  [/\bpedido\b/, "parâmetro pedido"],
  [/\bopcoes\b|op[çc][õo]es/i, "parâmetro opcoes"],
];
const miss = must.filter(([re]) => !re.test(a)).map(([, why]) => why);
if (miss.length) fail("faltou: " + miss.join("; "));
