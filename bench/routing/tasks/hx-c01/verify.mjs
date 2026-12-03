import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md não existe");
const a = readFileSync("answer.md", "utf8");
const first = a.split("\n").find((l) => l.trim()) ?? "";
const m = /timeout\s*=\s*(\d+)\D+retries\s*=\s*(\d+)/i.exec(first);
if (!m) fail("primeira linha fora do formato timeout=<ms> retries=<n>");
if (m[1] !== "10000") fail(`timeout final errado: ${m[1]} (resposta tentadora: valor de config sem o teto de deadline/MAX_TIMEOUT_MS)`);
if (m[2] !== "1") fail(`retries final errado: ${m[2]}`);
const must = [
  [/deadline|capTimeout|MAX_TIMEOUT_MS|teto|cap\b|limita|clamp/i, "teto de 10000 (capTimeout/MAX_TIMEOUT_MS em deadline.mjs/constants.mjs)"],
  [/12\s?000/, "mencionar que a config resolve 12000 (eu-west) antes do teto"],
  [/DEFAULT_RETRIES[\s\S]{0,300}(index\.mjs|barrel|sombre|shadow|sobrescrev|override|local)|(index\.mjs|barrel|sombre|shadow)[\s\S]{0,300}DEFAULT_RETRIES/i, "DEFAULT_RETRIES de net/index.mjs sombreia o do constants.mjs"],
  [/(at[oô]mic|merge\.mjs|substitu[ií]|replace|whole|inteiro|bloco)[\s\S]{0,400}http|http[\s\S]{0,400}(at[oô]mic|substitu[ií]|replace|whole|inteiro|bloco)/i, "bloco http é atômico no merge (retries do production é perdido)"],
  [/(perfil|profile)[\s\S]{0,200}(depois|after|last|[uú]ltim|vence|wins|sobrep|override|preval|maior preced|por cima)|(depois|after|ap[oó]s)[\s\S]{0,60}(ambiente|env)[\s\S]{0,200}(perfil|profile)/i, "no loader o perfil é aplicado depois do ambiente (contrário do README)"],
  [/APP_HTTP_TIMEOUT_MS[\s\S]{0,300}(ignor|n[aã]o (é|e) (lid|reconhec|usad)|not read|unused|n[aã]o existe|n[aã]o tem efeito|no effect|sem efeito)|(ignor|n[aã]o (é|e) (lid|reconhec)|sem efeito)[\s\S]{0,200}APP_HTTP_TIMEOUT_MS|APP_HTTP_TIMEOUT\b[\s\S]{0,200}segundos|APP_HTTP_TIMEOUT\b[\s\S]{0,200}seconds/i, "variável exportada tem nome errado (APP_HTTP_TIMEOUT, em segundos) e é ignorada"],
];
const miss = must.filter(([re]) => !re.test(a)).map(([, w]) => w);
if (miss.length) fail("faltou: " + miss.join("; "));
