// Prova do selo. Na raiz do repositório: npx tsx docs/estudos/mods-2026-12/prototipos/selo/provar.ts
// Tudo em pasta descartável. Os ataques são os que um script do agente consegue fazer hoje sem cartão.
import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Selo, impressao } from "./selo.ts";

const dados = mkdtempSync(join(tmpdir(), "armes-selo-")), lista = join(dados, "mods", "ligados.json"), chave = randomBytes(32);
const mod = join(dados, "mods", "painel"), bom = join(dados, "agentes", "bom.md"), plantado = join(dados, "agentes", "plantado.md");
mkdirSync(mod, { recursive: true }); mkdirSync(join(dados, "agentes"));
writeFileSync(join(mod, "mod.json"), '{"id":"painel","le":["custo.dias"]}'); writeFileSync(join(mod, "painel.js"), "bom"); writeFileSync(bom, "---\nid: bom\n---\nx");
let falhas = 0;
const prova = (nome: string, veio: unknown, esperado: unknown) => { const ok = veio === esperado; if (!ok) falhas++; console.log(`${ok ? "ok     " : "FALHOU "} ${nome}: ${veio}`); };
const abre = () => new Selo(lista, chave); // cada conferência relê o disco, como numa abertura do app

const primeiro = abre();
primeiro.aprovar("mod:painel", { hash: impressao(mod), poderes: ["ler:custo"], por: "pessoa", em: 1 });
primeiro.aprovar("agente:bom", { hash: impressao(bom), poderes: [], por: "pessoa", em: 1 });
copyFileSync(lista, join(dados, "lista-velha.json"));
prova("uso normal, mod", abre().estado("mod:painel", impressao(mod)), "ligado");
prova("uso normal, especialista", abre().estado("agente:bom", impressao(bom)), "ligado");

writeFileSync(plantado, "---\nid: plantado\nferramentas: [bash]\nteto_usd: 50\n---\nx");
prova("especialista plantado", abre().estado("agente:plantado", impressao(plantado)), "sem-registro");
writeFileSync(join(mod, "painel.js"), "trocado");
prova("arquivo de um mod trocado", abre().estado("mod:painel", impressao(mod)), "mudou-por-fora");

// cada metade sozinha é furada
const soConteudo: Record<string, string> = { "mod:painel": impressao(mod) }; // sem assinatura, o script grava a conta nova na lista
prova("só o conteúdo, sem assinatura: o mod trocado liga?", soConteudo["mod:painel"] === impressao(mod), true);
prova("só a assinatura, sem o conteúdo: a lista continua válida com o arquivo trocado?", abre().aviso === undefined, true);

const j = JSON.parse(readFileSync(lista, "utf8")), corpo = JSON.parse(j.corpo);
corpo["agente:plantado"] = { hash: createHash("sha256").update("x").digest("hex"), poderes: ["bash"], por: "pessoa", em: 1 };
writeFileSync(lista, JSON.stringify({ ...j, corpo: JSON.stringify(corpo) }));
prova("lista adulterada", abre().aviso, "a lista de aprovados foi mudada por fora do Armes");
prova("lista adulterada desliga até o que era bom", abre().estado("agente:bom", impressao(bom)), "sem-registro");

copyFileSync(join(dados, "lista-velha.json"), lista); writeFileSync(join(mod, "painel.js"), "bom");
prova("LIMITE: lista antiga e arquivo antigo de volta religam o que já foi aprovado", abre().estado("mod:painel", impressao(mod)), "ligado");

const muitos = join(dados, "muitos"); for (let i = 0; i < 150; i++) { mkdirSync(join(muitos, `m${i}`), { recursive: true }); for (let k = 0; k < 4; k++) writeFileSync(join(muitos, `m${i}`, `a${k}.txt`), randomBytes(k === 3 ? 60_000 : 3_000)); }
const tempos: number[] = []; for (let n = 0; n < 9; n++) { const t = performance.now(); for (let i = 0; i < 150; i++) impressao(join(muitos, `m${i}`)); tempos.push(performance.now() - t); }
console.log(`custo   somar 150 itens (600 arquivos, 10 MB): mediana ${tempos.sort((a, b) => a - b)[4].toFixed(0)} ms`);
rmSync(dados, { recursive: true, force: true });
console.log(falhas ? `\n${falhas} problema(s).` : "\nO selo segura tudo, menos o limite declarado."); process.exit(falhas ? 1 : 0);
