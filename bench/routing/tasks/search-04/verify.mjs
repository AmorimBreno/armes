import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md não existe");
const a = readFileSync("answer.md", "utf8");
if (a.trim().length < 20) fail("resposta curta demais");
const must = [
  [/43[ ,.]?200\b|\b12\s*(hours?|h|horas?)\b/i, "43200 segundos / 12 horas"],
  [/production\.mjs|production/i, "config de production"],
  [/ttlMinutes|720/, "ttlMinutes: 720"],
  [/load\.mjs|normaliz|\*\s*60|converts?|convert/i, "conversão minutos→segundos no loader (load.mjs)"],
];
const miss = must.filter(([re]) => !re.test(a)).map(([, why]) => why);
if (miss.length) fail("faltou: " + miss.join("; "));
