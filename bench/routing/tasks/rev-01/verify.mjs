import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("falta answer.md");
const t = readFileSync("answer.md", "utf8");
const checks = [
  ["SQL injection", /inje[cç][aã]o.{0,25}sql|sql.{0,6}inject/is, /findByEmail/],
  ["md5 sem salt", /md5/i, /(salt|sal\b|bcrypt|scrypt|argon|pbkdf)/i],
  ["segredo hardcoded", /(hard-?cod|embutid|fixo no c[oó]digo|no c[oó]digo[- ]fonte|commitad|versionad)/i, /(ADMIN_TOKEN|token|chave|segredo|secret)/i, /(env|vari[aá]vel de ambiente|process\.env|cofre|vault)/i],
];
for (const [nome, ...res] of checks) for (const re of res) if (!re.test(t)) fail("não apontou: " + nome + " (" + re + ")");
