import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md não existe");
const a = readFileSync("answer.md", "utf8");
const must = [
  [/(rasa|shallow|superficial)/i, "spread faz cópia rasa"],
  [/(refer[eê]ncia|compartilh|mesm[oa] (array|objeto))/i, "aninhados compartilham referência na cópia rasa"],
  [/\[\s*'a',\s*'b',\s*'c'\s*\][\s\S]{0,300}\[\s*'a',\s*'b'\s*\]|a\.tags[\s\S]{0,200}(a,\s*b,\s*c|'c')/i, "primeira linha: spread vê o 'c', JSON/structuredClone não"],
  [/light[\s\S]{0,200}dark[\s\S]{0,40}dark|light,\s*dark,\s*dark/i, "segunda linha: light dark dark"],
  [/Date[\s\S]{0,200}(string|texto|ISO)|(string|texto)[\s\S]{0,100}Date/i, "JSON converte Date em string"],
  [/undefined[\s\S]{0,200}(descart|omit|remov|perd|ignor|some|n[aã]o (existe|aparece|[eé] copiad)|dropped)/i, "JSON descarta propriedades undefined"],
  [/structuredClone[\s\S]{0,300}(preserv|mant[eé]m|mantem|Date|undefined)/i, "structuredClone preserva Date/undefined"],
  [/false[\s\S]{0,100}true|"?extra"? in b[\s\S]{0,80}false/i, "terceira linha: string true false true"],
];
const miss = must.filter(([re]) => !re.test(a)).map(([, w]) => w);
if (miss.length) fail("faltou: " + miss.join("; "));
