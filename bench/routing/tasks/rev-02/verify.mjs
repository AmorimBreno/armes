import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("falta answer.md");
const t = readFileSync("answer.md", "utf8");
const checks = [
  ["race condition em deposit/withdraw", /(race|condi[cç][aã]o de corrida|concorr[eê]n|lost update|atualiza[cç][aã]o perdida|intercal)/i, /(await|audit)/i, /(deposit|withdraw)/i],
  ["leak do listener em watchBalance", /watchBalance/, /(vazamento|leak|mem[oó]ria|removeListener|\.off\(|unsubscribe|cancelar|no-?op|noop|vazia)/i],
  ["off-by-one na paginação", /(historyPage|pagina[cç][aã]o|page)/i, /(off-by-one|um a menos|\-\s*1|primeiro item|pula|deslocad|[ií]ndice)/i],
];
for (const [nome, ...res] of checks) for (const re of res) if (!re.test(t)) fail("não apontou: " + nome + " (" + re + ")");
