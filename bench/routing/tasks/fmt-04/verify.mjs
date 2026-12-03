import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("scripts/csv2json.mjs")) fail("scripts/csv2json.mjs não existe");
const run = () => spawnSync("node", ["scripts/csv2json.mjs"], { encoding: "utf8", timeout: 10000 });
const exp1 = [
  { id: 1, name: "Ana Souza", age: 34, active: true, tags: ["dev", "lead"], notes: "Gosta de café, chá e mate" },
  { id: 2, name: "Bruno Lima", age: null, active: false, tags: [], notes: "Sem notas" },
  { id: 3, name: 'Carla "Cacá" Dias', age: 28, active: true, tags: ["design"], notes: "Linha 1\nLinha 2" },
  { id: 4, name: "Davi Rocha", age: 41, active: false, tags: ["ops", "dev", "oncall"], notes: "" },
];
if (!existsSync("data/people.json")) fail("data/people.json não foi gerado");
const txt = readFileSync("data/people.json", "utf8");
let got; try { got = JSON.parse(txt); } catch { fail("people.json inválido"); }
if (!isDeepStrictEqual(got, exp1)) fail("people.json atual não bate com o esperado");
if (!/^\[\n  \{\n    "id": 1,/.test(txt)) fail("indentação de 2 espaços esperada");
// CSV oculto: mesmo formato, outros dados e bordas
const csv2 = 'id,name,age,active,tags,notes\n10,"Silva, João",7,true,a,"x, ""y"", z"\n11,Eva,,false,"p;q;r","a\nb\n\nc"\n12,Zé,100,true,,\n13,"",0,false,solo,"""aspas"""\n';
const exp2 = [
  { id: 10, name: "Silva, João", age: 7, active: true, tags: ["a"], notes: 'x, "y", z' },
  { id: 11, name: "Eva", age: null, active: false, tags: ["p", "q", "r"], notes: "a\nb\n\nc" },
  { id: 12, name: "Zé", age: 100, active: true, tags: [], notes: "" },
  { id: 13, name: "", age: 0, active: false, tags: ["solo"], notes: '"aspas"' },
];
const orig = readFileSync("data/people.csv", "utf8");
writeFileSync("data/people.csv", csv2);
let r;
try { r = run(); } finally { writeFileSync("data/people.csv", orig); }
if (r.status !== 0) fail("script falhou com CSV novo: " + (r.stderr || "").slice(0, 200));
let got2; try { got2 = JSON.parse(readFileSync("data/people.json", "utf8")); } catch { fail("saída inválida com CSV novo"); }
if (!isDeepStrictEqual(got2, exp2)) fail("CSV novo convertido incorretamente: " + JSON.stringify(got2).slice(0, 300));
run(); // restaura people.json
