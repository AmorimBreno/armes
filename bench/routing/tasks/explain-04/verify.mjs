import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md não existe");
const a = readFileSync("answer.md", "utf8");
const order = ["inicio", "f:1", "fim", "p1", "f:2", "qm", "p2", "f-done", "tick", "timeout"];
let pos = 0;
for (const t of order) {
  const i = a.indexOf(t, pos);
  if (i < 0) fail(`ordem esperada não encontrada a partir de "${t}"`);
  pos = i + t.length;
}
const must = [
  [/f-done[^a-z0-9]{1,30}tick/i, "lista ESM: tick logo depois de f-done"],
  [/m[oó]dulo|ESM|ES modules?|\.mjs/i, "menciona que é módulo ES"],
  [/microtask|fila de micro|promise job|job de promise/i, "menciona a fila de microtasks"],
  [/(m[oó]dulo|ESM|\.mjs)[\s\S]{0,400}(dentro|durante|execu|avali|microtask|promise)|(dentro|durante)[\s\S]{0,200}(m[oó]dulo|ESM)/i, "avaliação do módulo ESM ocorre dentro de um job assíncrono/microtask"],
  [/(esvazi|drena|drain|termina|acaba|conclu|antes)[\s\S]{0,300}nextTick|nextTick[\s\S]{0,300}(depois|ap[oó]s|s[oó]|somente|apenas|only|ap[oó]s esvaziar|esvaziar|drena)/i, "nextTick só roda depois das microtasks no contexto ESM"],
  [/\.cjs|CommonJS|CJS/i, "explica o caso CommonJS"],
  [/(cjs|commonjs)[\s\S]{0,500}(tick[\s\S]{0,80}(primeiro|antes|logo ap[oó]s)|(primeiro|antes)[\s\S]{0,80}tick)|tick[\s\S]{0,120}(primeiro|antes de|logo ap[oó]s)[\s\S]{0,60}(p1|promise|microtask)/i, "em CJS o tick sai antes das promises"],
  [/f:2[\s\S]{0,300}(await|continua[cç][aã]o|microtask)|await[\s\S]{0,300}f:2/i, "explica f:2 como continuação do await (microtask)"],
];
const miss = must.filter(([re]) => !re.test(a)).map(([, w]) => w);
if (miss.length) fail("faltou: " + miss.join("; "));
