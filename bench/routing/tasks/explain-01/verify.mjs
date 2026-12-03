import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md não existe");
const a = readFileSync("answer.md", "utf8");
const must = [
  [/radix|base\b|raiz/i, "segundo parâmetro do parseInt é a base (radix)"],
  [/[ií]ndice|index/i, "map passa o índice como segundo argumento"],
  [/NaN[\s\S]{0,200}(base|radix)\s*1|(base|radix)\s*1[\s\S]{0,200}NaN|1[\s\S]{0,40}(inv[aá]lid|n[aã]o existe|n[aã]o [eé] (v[aá]lid|suportad))/i, "base 1 é inválida -> NaN"],
  [/\b(base|radix)\s*2\b|bin[aá]ri|\b10\b[\s\S]{0,20}\b2\b|\b2\b[\s\S]{0,40}bin/i, "índice 2 interpreta '10' em binário = 2"],
  [/parseInt\(\s*\w+\s*,\s*10\s*\)|Number\b|x\s*=>\s*parseInt|\(\s*\w+\s*\)\s*=>\s*parseInt|\.map\(\s*Number\s*\)/, "correção (arrow com parseInt(x, 10) ou Number)"],
];
const miss = must.filter(([re]) => !re.test(a)).map(([, w]) => w);
if (miss.length) fail("faltou: " + miss.join("; "));
