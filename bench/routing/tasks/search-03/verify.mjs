import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md não existe");
const a = readFileSync("answer.md", "utf8");
if (a.trim().length < 20) fail("resposta curta demais");
const must = [
  [/register\.mjs/, "src/signup/register.mjs (registrarUsuario)"],
  [/payer\.mjs/, "src/billing/payer.mjs (resolverPagador, via import namespace)"],
  [/bulk-import\.mjs/, "src/admin/bulk-import.mjs (importarLote, via alias vCpf)"],
  [/documento\.mjs/, "src/validators/documento.mjs (validarCpfOuCnpj)"],
];
const miss = must.filter(([re]) => !re.test(a)).map(([, why]) => why);
if (miss.length) fail("faltou: " + miss.join("; "));
