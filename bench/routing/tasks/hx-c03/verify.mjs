import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md não existe");
const a = readFileSync("answer.md", "utf8");
const first = a.split("\n").find((l) => l.trim()) ?? "";
const m = /total\s*=\s*(\d+)\D+imposto\s*=\s*(\d+)/i.exec(first);
if (!m) fail("primeira linha fora do formato total=<c> imposto=<c>");
if (m[2] !== "8821") fail(`imposto errado: ${m[2]}`);
if (m[1] !== "185250") fail(`total errado: ${m[1]}`);
const must = [
  [/campo de classe|class field|field initiali[sz]|inicializa[cç][aã]o (do|dos) campo|inicializador|rate\s*=\s*0\.18/i, "causa: campo de classe do BrTax"],
  [/construtor|constructor|super\(|init\(\)/i, "init() roda no construtor da base antes do campo da subclasse"],
  [/(antes|before|ainda n[aã]o|not yet|undefined)/i, "campo ainda undefined quando init roda"],
  [/DEFAULT_RATE|5\s?%|0[.,]05/, "cai no DEFAULT_RATE de 5%"],
  [/500\b[\s\S]{0,200}20\s?635[\s\S]{0,200}9\s?286|bulk[\s\S]{0,400}coupon[\s\S]{0,400}vip/i, "ordem bulk(500) -> coupon(20635) -> vip(9286)"],
  [/20\.?635/, "valor do cupom 20635"],
  [/9\.?286|9\.?285/, "valor do vip 9286"],
  [/priority|prioridade/i, "ordenação por priority (engine.mjs), não pela ordem do registro"],
  [/206\.?850/, "subtotal 206850"],
];
const miss = must.filter(([re]) => !re.test(a)).map(([, w]) => w);
if (miss.length) fail("faltou: " + miss.join("; "));
