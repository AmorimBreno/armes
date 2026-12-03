import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const fail = (m) => { console.log(m); process.exit(1); };
try {
  const m = await import(pathToFileURL(resolve("src/money.mjs")).href);
  const cases = [[1234.56, "R$ 1.234,56"], [0, "R$ 0,00"], [1.5, "R$ 1,50"], [-1.5, "-R$ 1,50"], [1000000, "R$ 1.000.000,00"], [999.999, "R$ 1.000,00"], [0.05, "R$ 0,05"], [12, "R$ 12,00"], [100, "R$ 100,00"], [-1234567.89, "-R$ 1.234.567,89"]];
  for (const [i, o] of cases) { const r = m.formatBRL(i); if (r !== o) fail(`formatBRL(${i}) = ${JSON.stringify(r)}, esperado ${JSON.stringify(o)}`); }
  if (m.toCents(1.5) !== 150) fail("toCents quebrou");
} catch (e) { fail("erro: " + e.message); }
