#!/usr/bin/env node
/**
 * Skills de terceiros que os especialistas do chat podem abrir.
 *
 * O manifesto (`agentes/skills-externas/manifesto.json`) diz de onde cada uma veio (repositório e commit), a licença,
 * quais arquivos entram e que aviso o agente recebe. Este script copia os arquivos SEM ALTERAR e confere se continuam
 * iguais. Ele nunca executa nada do que copia.
 *
 *   node scripts/skills-externas.mjs conferir
 *   node scripts/skills-externas.mjs trazer --origem <pasta com um clone por repositório> [--so <pasta>]
 *   node scripts/skills-externas.mjs baixar --destino <pasta> [--so <pasta>]     (usa a rede: codeload.github.com)
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const RAIZ_SKILLS_EXTERNAS = resolve(dirname(fileURLToPath(import.meta.url)), "..", "agentes", "skills-externas");
const LISTA = "ARQUIVOS.sha256";

export const lerManifesto = (raiz = RAIZ_SKILLS_EXTERNAS) => JSON.parse(readFileSync(join(raiz, "manifesto.json"), "utf8"));

const sha256 = (dados) => createHash("sha256").update(dados).digest("hex");
const barra = (p) => p.replaceAll("\\", "/");

/** `**` casa qualquer caminho; `*` casa dentro de uma pasta. */
export function casa(padrao, caminho) {
  const re = padrao
    .split("**")
    .map((p) => p.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*"))
    .join(".*");
  return new RegExp(`^${re}$`).test(caminho);
}

function listar(pasta) {
  const saida = [];
  const andar = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === ".git" || e.name === "node_modules") continue;
      const abs = join(dir, e.name);
      if (lstatSync(abs).isSymbolicLink()) throw new Error(`Link simbólico recusado: ${abs}`);
      if (e.isDirectory()) andar(abs);
      else saida.push(barra(relative(pasta, abs)));
    }
  };
  andar(pasta);
  return saida.sort();
}

/** Arquivos de uma skill dentro do clone, já filtrados por `inclui` e `exclui` (caminhos relativos à origem dela). */
export function arquivosDaSkill(clone, skill) {
  const base = join(clone, skill.origem);
  if (!existsSync(base)) throw new Error(`Não achei ${skill.origem} em ${clone}`);
  if (!lstatSync(base).isDirectory()) return [""];
  const inclui = skill.inclui?.length ? skill.inclui : ["**"];
  return listar(base).filter((f) => inclui.some((p) => casa(p, f)) && !(skill.exclui ?? []).some((p) => casa(p, f)));
}

function trazer(origem, so) {
  const m = lerManifesto();
  for (const r of m.repositorios) {
    if (so && r.pasta !== so) continue;
    const clone = join(resolve(origem), r.pasta);
    const destino = join(RAIZ_SKILLS_EXTERNAS, r.pasta);
    rmSync(destino, { recursive: true, force: true });
    const linhas = [];
    const copiar = (de, para) => {
      mkdirSync(dirname(join(destino, para)), { recursive: true });
      copyFileSync(de, join(destino, para));
      const dados = readFileSync(join(destino, para));
      linhas.push([barra(para), sha256(dados), dados.length]);
    };
    for (const l of r.licencaArquivos) copiar(join(clone, l), l);
    for (const s of r.skills) {
      const feitos = arquivosDaSkill(clone, s);
      const inicio = linhas.length;
      for (const f of feitos) copiar(join(clone, s.origem, f), f ? `${s.destino}/${f}` : s.destino);
      const meus = linhas.slice(inicio);
      s.arquivos = meus.length;
      s.bytes = meus.reduce((t, x) => t + x[2], 0);
      s.sha256 = sha256(meus.map(([p, h]) => `${h}  ${p}\n`).join(""));
      if (!meus.some(([p]) => p === s.entrada) && s.tipo !== "biblioteca") throw new Error(`${s.id}: a entrada ${s.entrada} não foi copiada`);
    }
    linhas.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    writeFileSync(join(destino, LISTA), linhas.map(([p, h]) => `${h}  ${p}\n`).join(""), "utf8");
    console.log(`${r.pasta}: ${linhas.length} arquivos, ${Math.round(linhas.reduce((t, x) => t + x[2], 0) / 1024)} KB`);
  }
  writeFileSync(join(RAIZ_SKILLS_EXTERNAS, "manifesto.json"), `${JSON.stringify(m, null, 2)}\n`, "utf8");
}

/** Problemas achados; lista vazia quer dizer que tudo está como veio. */
export function conferir(raiz = RAIZ_SKILLS_EXTERNAS) {
  const m = lerManifesto(raiz);
  const problemas = [];
  const ids = new Set();
  for (const r of m.repositorios) {
    const pasta = join(raiz, r.pasta);
    if (!existsSync(join(pasta, LISTA))) {
      problemas.push(`${r.pasta}: falta ${LISTA}`);
      continue;
    }
    const esperado = new Map(
      readFileSync(join(pasta, LISTA), "utf8").split("\n").filter(Boolean).map((l) => [l.slice(66).trim(), l.slice(0, 64)]),
    );
    for (const f of listar(pasta)) {
      if (f === LISTA) continue;
      const h = esperado.get(f);
      if (!h) problemas.push(`${r.pasta}/${f}: arquivo que não veio da origem`);
      else if (h !== sha256(readFileSync(join(pasta, f)))) problemas.push(`${r.pasta}/${f}: conteúdo mudou`);
      esperado.delete(f);
    }
    for (const f of esperado.keys()) problemas.push(`${r.pasta}/${f}: arquivo sumiu`);
    for (const l of r.licencaArquivos) if (!existsSync(join(pasta, l))) problemas.push(`${r.pasta}: falta a licença ${l}`);
    for (const s of r.skills) {
      if (ids.has(s.id)) problemas.push(`${s.id}: id repetido no manifesto`);
      ids.add(s.id);
      if (!existsSync(join(pasta, s.entrada))) problemas.push(`${s.id}: falta a entrada ${s.entrada}`);
      if (s.veredito === "com aviso" && !s.aviso) problemas.push(`${s.id}: entra com aviso, mas o aviso está vazio`);
    }
  }
  return problemas;
}

function baixar(destino, so) {
  const pasta = resolve(destino);
  for (const r of lerManifesto().repositorios) {
    if (so && r.pasta !== so) continue;
    const alvo = join(pasta, r.pasta);
    mkdirSync(alvo, { recursive: true });
    const tar = join(pasta, `${r.pasta}.tar.gz`);
    execFileSync("curl", ["-sSfL", "-o", tar, `https://codeload.github.com/${r.repo}/tar.gz/${r.commit}`], { stdio: "inherit" });
    execFileSync("tar", ["-xzf", tar, "-C", alvo, "--strip-components=1"], { stdio: "inherit" });
    console.log(`${r.pasta}: ${r.repo}@${r.commit.slice(0, 10)}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [acao] = process.argv.slice(2);
  const valor = (n) => {
    const i = process.argv.indexOf(n);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  if (acao === "trazer" && valor("--origem")) trazer(valor("--origem"), valor("--so"));
  else if (acao === "baixar" && valor("--destino")) baixar(valor("--destino"), valor("--so"));
  else if (acao === "conferir") {
    const p = conferir();
    console.log(p.length ? p.join("\n") : "Skills de terceiros: tudo igual à origem.");
    process.exitCode = p.length ? 1 : 0;
  } else {
    console.error("Uso: node scripts/skills-externas.mjs conferir | trazer --origem <pasta> [--so <repo>] | baixar --destino <pasta> [--so <repo>]");
    process.exitCode = 2;
  }
}
