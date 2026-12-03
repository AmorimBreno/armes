import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("falta answer.md");
const t = readFileSync("answer.md", "utf8");
const checks = [
  ["TOCTOU no acquire", /(toctou|check.?then|time.of.check|corrida|race|n[aã]o[- ]at[oô]mic)/i, /(existsSync|acquire)/i, /(wx|at[oô]mic|exclusiv|O_EXCL|flag)/i],
  ["finally libera lock sem ser dono", /finally/i, /(release|libera|unlink|apaga|remove)/i, /(dono|owner|propriet|pid|n[aã]o (foi )?adquir|not acquired|mesmo (quando )?(sem|falh)|lock de outro|outro (processo|worker))/i],
  ["forEach async nao aguardado", /forEach/i, /(promise\.all|allSettled|for\s*\.\.\.\s*of|for\s*\(const|for of|n[aã]o (é |e |foi )?aguard|sem await|n[aã]o espera|retorna antes)/i],
  ["timer do withTimeout nao limpo", /(withTimeout|setTimeout|timer)/i, /(clearTimeout|n[aã]o (é |e )?(limpo|cancelad)|vaza|leak|mant[eé]m (o )?processo|unref)/i],
];
for (const [nome, ...res] of checks) for (const re of res) if (!re.test(t)) fail("não apontou: " + nome + " (" + re + ")");
