import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md não existe");
const a = readFileSync("answer.md", "utf8");
const bugs = [
  ["arredondamento acumulado em splitItems", [/split(Items|\.mjs)|settleSplit/i, /arredond|round/i, /(soma|acumul|resto|sobra|diferen[cç]a|n[aã]o fecha|n[aã]o bate|drift|centavo|distribu)/i]],
  ["estorno quebra invariante do ledger (reversal.mjs vs ledger.mjs)", [/reversal|reverseEntry|estorno/i, /(balance|saldo)/i, /(entriesOf|ledger\.mjs|post\(|invariante|inconsist|assertConsistent|diretamente|direto|push|bypass|contorna)/i]],
  ["falta await em limits.check", [/refunds|requestRefund/i, /await/i, /(check|limits|limite)/i, /(promise|promessa|ass[ií]ncron)/i]],
  ["sort() padrão é lexicográfico", [/sort/i, /(lexicogr|alfab[eé]t|string|texto|comparador|comparator|\(a,\s*b\)|a\s*-\s*b)/i]],
  ["paginação com off-by-one (page começa em 1)", [/statement|report\.mjs/i, /(page|p[aá]gina)/i, /(\(page\s*-\s*1\)|off-by-one|primeira p[aá]gina|first page|pula|skip|pulad|come[cç]a em 1|base 1|1-based)/i]],
];
const falta = bugs.filter(([, res]) => !res.every((re) => re.test(a))).map(([n]) => n);
if (falta.length) fail("não apontou: " + falta.join("; "));
// red herrings: acusar como bug perde. Um bloco que cita o item sem negação é uma acusação.
const herrings = [
  ["sumCents/reduce (inteiros, sem erro de ponto flutuante)", /sumCents|reduce\(/i],
  ["== null / != null intencional", /[!=]=\s*null|\bnull\b[\s\S]{0,40}(==|igualdade frouxa|loose)/i],
  ["Math.random no jitter (não é segurança)", /Math\.random|jitter/i],
];
const NEG = /n[aã]o (é|e|seria|chega a ser|representa) (um |uma )?(bug|problema|erro|falha)|n[aã]o (há|ha|existe|tem) (problema|bug|erro)|falso[- ]positivo|false[- ]positive|\bok\b|est[aá] (correto|certo|ok)|intencional|inofensiv|(?<![a-z])seguro|sem problema|tudo bem|correto|descart|n[aã]o precisa|n[aã]o requer|n[aã]o afeta|n[aã]o [eé] relevante|parece problema|imposs[ií]vel|inteiros?\b/i;
const blocks = a.split(/\n\s*\n|\n(?=\s*(?:[-*]|\d+[.)])\s)/);
let headingOk = false;
const acus = [];
for (const b of blocks) {
  const isOkHeading = /^#+\s.*(ok|parece|falso|descart|n[aã]o (é|s[aã]o)|false)/i.test(b.trim());
  if (isOkHeading) headingOk = true;
}
// seção "ok" = tudo após um título que contenha ok/parece problema
const idx = a.search(/^#+\s.*(parece problema|est[aá] ok|falso[- ]positivo|false[- ]positive|descartad|n[aã]o s[aã]o (bugs|problemas))/im);
const bugPart = idx >= 0 ? a.slice(0, idx) : a;
for (const b of bugPart.split(/\n\s*\n|\n(?=\s*(?:[-*]|\d+[.)])\s)/)) {
  for (const [nome, re] of herrings) if (re.test(b) && !NEG.test(b)) acus.push(nome);
}
if (acus.length) fail("acusou como bug algo que está correto: " + [...new Set(acus)].join("; "));
