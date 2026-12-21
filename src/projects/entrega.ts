import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, isAbsolute, join, relative, resolve } from "node:path";
import { tocouSeguranca } from "../core/loop/seguranca.js";
import { detectarSlopNoDiff } from "../core/loop/slop.js";
import { ehArquivoTeste } from "../core/loop/detectors.js";
import { testeFocado, verificarIntegridadeDiff } from "../core/loop/integridade.js";
import type { CriterioAceite } from "./aceite.js";
import { verificarContratosCruzados, type DivergenciaCruzada } from "./contratos.js";
import type { RegistroDecisao } from "./decisoes.js";
import type { HandoffRegistro } from "./handoff.js";
import type { Ask } from "./store.js";
import { detectarComandos, rodarG0, type ResultadoG0 } from "./verificacao-projeto.js";

/**
 * Integração, Revisão Final e Gate único de Entrega (CHEF-18 + CHEF-19).
 * Toda a camada determinística roda sem LLM (US$ 0) sobre a árvore real do projeto.
 */

export const OPC_GERAR_VERSAO = "Gerar versão";
export const OPC_PUBLICAR = "Publicar";
export const OPC_MANTER_COMO_ESTA = "Manter como está";
export const OPC_RESOLVER_ENTREGA = "Resolver pendências";

export interface ResultadoIntegracao {
  ok: boolean;
  g0: ResultadoG0;
  divergencias: DivergenciaCruzada[];
  smokeOk: boolean;
  smokeNota: string;
  itensPorBancada: Record<string, string[]>;
  resumo: string;
}

export interface ResultadoRevisaoFinal {
  ok: boolean;
  g0: ResultadoG0;
  achadosDuros: string[];
  pendenciasBloqueantes: string[];
  suposicoesAltoCusto: { id: string; tema: string; texto: string }[];
  resumo: string;
}

export interface ItemGateEntrega {
  id: string;
  rotulo: string;
  ok: boolean;
  detalhe: string;
}

export interface ResultadoGateEntrega {
  pronto: boolean;
  itens: ItemGateEntrega[];
  bloqueios: string[];
  criteriosManuais: { id: string; titulo: string }[];
  suposicoesAltoCusto: { id: string; tema: string; texto: string }[];
}

export type ExecutorProjeto = (cmd: string) => Promise<{ exit: number | null; saida: string; ms: number }>;

/** Roda tipos, lint, build e testes do projeto. Comando que existe e não foi rodado nunca conta como aprovado. */
export async function conferirComandos(dirProjeto: string, opts: { rodarComandos?: boolean; executar?: ExecutorProjeto } = {}): Promise<ResultadoG0> {
  const { comandos } = detectarComandos(dirProjeto);
  const semComandos = !Object.keys(comandos).length;
  if (!semComandos && opts.rodarComandos !== false && opts.executar) return rodarG0(dirProjeto, { comandos, executar: opts.executar });
  return {
    veredito: "inconclusive",
    resumo: semComandos ? "o projeto não tem build nem testes para rodar" : "os comandos do projeto não foram rodados",
    bloqueios: [],
    avisos: [],
    comandos: [],
    nivel: "equilibrada",
    ...(semComandos ? { semComandos: true } : {}),
  };
}

const g0Aprova = (g0: ResultadoG0) => g0.veredito === "pass" || !!g0.semComandos;

const detalheG0 = (g0: ResultadoG0) =>
  g0.veredito === "pass" ? `Passou: ${g0.comandos.filter((c) => c.passou).map((c) => `\`${c.comando}\``).join(", ")}.` : g0.bloqueios[0] ?? g0.resumo;

/**
 * Executa a etapa de Integração determinística (CHEF-18, US$ 0):
 * - Checagens cruzadas entre bancadas (rotas Front × OpenAPI, tabelas API × migrações, arquivos de tarefas)
 * - G0 na raiz do projeto (build, tipos, lint, testes detectados)
 * - Smoke determinístico de presença de ponto de entrada / configuração executável
 */
export async function executarIntegracao(
  dirProjeto: string,
  opts: {
    temApi?: boolean;
    temBanco?: boolean;
    temFront?: boolean;
    arquivosEsperados?: { bancada: string; caminho: string }[];
    rodarComandos?: boolean;
    executar?: ExecutorProjeto;
    /** resultado dos comandos já rodados nesta mesma conferência */
    g0?: ResultadoG0;
  } = {},
): Promise<ResultadoIntegracao> {
  const cruzado = verificarContratosCruzados(dirProjeto, opts);
  const g0 = opts.g0 ?? (await conferirComandos(dirProjeto, opts));

  // Smoke determinístico: verifica se há ponto de entrada ou arquivo buildado/readme coerente
  const temPkg = existsSync(join(dirProjeto, "package.json"));
  const temIndexHtml = existsSync(join(dirProjeto, "index.html")) || existsSync(join(dirProjeto, "public/index.html")) || existsSync(join(dirProjeto, "src/index.html"));
  const temSrc = existsSync(join(dirProjeto, "src")) || existsSync(join(dirProjeto, "app"));
  const smokeOk = temPkg || temIndexHtml || temSrc;
  const smokeNota = smokeOk
    ? "Estrutura executável encontrada no projeto."
    : "Nenhum ponto de entrada (package.json, index.html ou src/) encontrado.";

  const itensPorBancada: Record<string, string[]> = {};
  for (const d of cruzado.divergencias) {
    itensPorBancada[d.bancadaDona] = [...(itensPorBancada[d.bancadaDona] ?? []), d.mensagem];
  }
  const g0Falhou = !g0Aprova(g0);
  if (g0Falhou) {
    itensPorBancada.geral = [...(itensPorBancada.geral ?? []), g0.resumo];
  }

  const ok = cruzado.ok && !g0Falhou && smokeOk;
  const partes: string[] = [];
  partes.push(ok ? "Integração aprovada." : "Integração encontrou pendências.");
  if (cruzado.divergencias.length) partes.push(`${cruzado.divergencias.length} divergência(s) entre bancadas.`);
  partes.push(`Verificação automática: ${detalheG0(g0).replace(/\.$/, "")}.`);
  if (!smokeOk) partes.push(smokeNota);

  return {
    ok,
    g0,
    divergencias: cruzado.divergencias,
    smokeOk,
    smokeNota,
    itensPorBancada,
    resumo: partes.join(" "),
  };
}

/**
 * Executa a etapa de Revisão Final determinística (CHEF-18, US$ 0):
 * - G0 na árvore toda
 * - Slop duro, integridade de testes e segredos sobre o diff informado (se houver)
 * - Pendências bloqueantes dos últimos handoffs e suposições de custo alto ainda não revisadas
 */
export async function executarRevisaoFinal(
  dirProjeto: string,
  opts: {
    diffCompleto?: string;
    handoffsAtivos?: readonly HandoffRegistro[];
    decisoes?: readonly RegistroDecisao[];
    rodarComandos?: boolean;
    executar?: ExecutorProjeto;
    /** resultado dos comandos já rodados nesta mesma conferência */
    g0?: ResultadoG0;
  } = {},
): Promise<ResultadoRevisaoFinal> {
  const g0 = opts.g0 ?? (await conferirComandos(dirProjeto, opts));

  const achadosDuros = varrerArvore(dirProjeto);
  if (opts.diffCompleto) {
    const seg = tocouSeguranca(opts.diffCompleto);
    if (seg.bloqueia) {
      achadosDuros.push(`Segredo detectado no código (${seg.segredos.map((s) => s.arquivo).join(", ")}).`);
    }
    const integ = verificarIntegridadeDiff(opts.diffCompleto);
    if (integ.bloqueia) {
      for (const d of integ.duros) achadosDuros.push(d.mensagem);
    }
    const slop = detectarSlopNoDiff(opts.diffCompleto);
    for (const d of slop) {
      if (d.severidade === "duro") achadosDuros.push(d.mensagem);
    }
  }

  const pendenciasBloqueantes: string[] = [];
  for (const h of opts.handoffsAtivos ?? []) {
    for (const p of h.pendente) {
      if (p.bloqueante) pendenciasBloqueantes.push(`[${h.bancada}] ${p.item}`);
    }
  }

  const suposicoesAltoCusto = (opts.decisoes ?? [])
    .filter((d) => d.tipo === "suposicao" && d.status === "ativa" && !d.revisada && d.custoSeErrado === "alto")
    .map((d) => ({ id: d.id, tema: d.tema, texto: d.texto }));

  const ok = g0Aprova(g0) && achadosDuros.length === 0 && pendenciasBloqueantes.length === 0;
  const resumo = ok
    ? `Revisão final aprovada.${suposicoesAltoCusto.length ? ` Há ${suposicoesAltoCusto.length} suposição(ões) de alto custo para conferir na entrega.` : ""}`
    : `Revisão final encontrou pendências: ${[...(g0Aprova(g0) ? [] : [detalheG0(g0)]), ...achadosDuros, ...pendenciasBloqueantes].slice(0, 5).join("; ")}.`;

  return { ok, g0, achadosDuros, pendenciasBloqueantes, suposicoesAltoCusto, resumo };
}

/**
 * Avalia o Gate de Entrega na árvore atual (CHEF-19, US$ 0).
 * "Entregue" só é alcançável passando por este gate + escolha explícita do usuário.
 */
export function avaliarGateEntrega(o: {
  dirProjeto: string;
  handoffsAtivos: readonly HandoffRegistro[];
  criterios?: readonly CriterioAceite[];
  decisoes?: readonly RegistroDecisao[];
  g0: ResultadoG0;
  achadosDuros?: readonly string[];
  temIntegracaoExterna?: boolean;
  /** nomes das bancadas que ainda não terminaram */
  bancadasAbertas?: readonly string[];
  /** o que a conferência entre as bancadas encontrou (rotas, contratos, arquivos que faltam) */
  divergencias?: readonly string[];
}): ResultadoGateEntrega {
  const itens: ItemGateEntrega[] = [];
  const bloqueios: string[] = [];

  // 0. Trabalho terminado e partes que se encaixam
  if (o.bancadasAbertas) {
    const abertas = o.bancadasAbertas;
    const detalhe = abertas.length ? `Ainda não terminaram: ${abertas.join(", ")}.` : "Todas terminaram.";
    itens.push({ id: "bancadas", rotulo: "Bancadas", ok: !abertas.length, detalhe });
    if (abertas.length) bloqueios.push(detalhe);
  }
  if (o.divergencias) {
    const ok = !o.divergencias.length;
    const detalhe = ok ? "As partes do projeto se encaixam." : o.divergencias.slice(0, 3).join("; ");
    itens.push({ id: "integracao", rotulo: "Integração", ok, detalhe });
    if (!ok) bloqueios.push(`Integração: ${o.divergencias[0]}`);
  }

  // 1. Bancadas sem pendência bloqueante
  const pendBloq = o.handoffsAtivos.flatMap((h) =>
    h.pendente.filter((p) => p.bloqueante).map((p) => `${h.bancada}: ${p.item}`),
  );
  itens.push({
    id: "pendencias",
    rotulo: "Pendências das bancadas",
    ok: pendBloq.length === 0,
    detalhe: pendBloq.length === 0 ? "Nenhuma pendência bloqueante." : pendBloq.slice(0, 3).join("; "),
  });
  if (pendBloq.length) bloqueios.push(`Há ${pendBloq.length} pendência(s) bloqueante(s) aberta(s).`);

  // 2. Verificação automática (build/testes/lint)
  const g0Passou = g0Aprova(o.g0);
  itens.push({
    id: "verificacao",
    rotulo: "Verificação automática",
    ok: g0Passou,
    detalhe: detalheG0(o.g0),
  });
  if (!g0Passou) bloqueios.push(`Verificação automática: ${detalheG0(o.g0)}`);

  // 3. Achados duros de qualidade/segurança
  const duros = o.achadosDuros ?? [];
  itens.push({
    id: "qualidade",
    rotulo: "Qualidade e segurança",
    ok: duros.length === 0,
    detalhe: duros.length === 0 ? "Nenhum problema crítico encontrado." : duros.slice(0, 3).join("; "),
  });
  if (duros.length) bloqueios.push(`Problemas críticos abertos: ${duros[0]}`);

  // 4. README com instruções de como rodar
  const readmePath = join(o.dirProjeto, "README.md");
  let readmeOk = false;
  if (existsSync(readmePath)) {
    try {
      const txt = readFileSync(readmePath, "utf8");
      readmeOk = txt.trim().length >= 30 && /(como rodar|instala|iniciar|npm|yarn|pnpm|uso|executar)/i.test(txt);
    } catch {
      readmeOk = false;
    }
  }
  itens.push({
    id: "readme",
    rotulo: "README com instruções",
    ok: readmeOk,
    detalhe: readmeOk ? "README.md inclui instruções de uso." : "Adicione como instalar e rodar no README.md.",
  });
  if (!readmeOk) bloqueios.push("README.md sem instruções de como rodar o projeto.");

  // 5. .env.example sem segredo (quando existir)
  const envExPath = join(o.dirProjeto, ".env.example");
  let envOk = true;
  let envDetalhe = "Sem variáveis sensíveis expostas.";
  if (existsSync(envExPath)) {
    try {
      const txt = readFileSync(envExPath, "utf8");
      const seg = tocouSeguranca(`+++ b/.env.example\n@@ -0,0 +1,1 @@\n+${txt.replace(/\n/g, "\n+")}`);
      if (seg.bloqueia) {
        envOk = false;
        envDetalhe = "Possível segredo real encontrado em .env.example.";
        bloqueios.push(envDetalhe);
      }
    } catch {
      /* ok */
    }
  }
  itens.push({ id: "env", rotulo: "Configuração sem segredos", ok: envOk, detalhe: envDetalhe });

  // 6. Critérios manuais e suposições de alto custo
  const criteriosManuais = (o.criterios ?? [])
    .filter((c) => c.executavel?.tipo === "manual")
    .map((c) => ({ id: c.id, titulo: c.titulo || c.esperado }));
  // nada automático provou que funciona: o teste é da pessoa, e o cartão diz isso
  if (o.g0.semComandos) criteriosManuais.unshift({ id: ID_TESTE_MANUAL, titulo: "abrir e testar o projeto (não há build nem testes automáticos)" });

  const suposicoesAltoCusto = (o.decisoes ?? [])
    .filter((d) => d.tipo === "suposicao" && d.status === "ativa" && !d.revisada && d.custoSeErrado === "alto")
    .slice(0, 10)
    .map((d) => ({ id: d.id, tema: d.tema, texto: d.texto }));

  return {
    pronto: bloqueios.length === 0,
    itens,
    bloqueios,
    criteriosManuais,
    suposicoesAltoCusto,
  };
}

const ID_TESTE_MANUAL = "teste-manual";
const ARQUIVO_MAX = 1_000_000;

/** Problemas que barram a entrega na árvore inteira do projeto: segredo gravado em arquivo e teste focado (`.only`). */
export function varrerArvore(dirProjeto: string): string[] {
  const achados: string[] = [];
  for (const rel of listarArquivosTextoProjeto(dirProjeto)) {
    if (/(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml)$/.test(rel)) continue;
    let texto: string;
    try {
      const abs = join(dirProjeto, rel);
      if (statSync(abs).size > ARQUIVO_MAX) continue;
      texto = readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    const linhas = texto.split(/\r?\n/);
    if (tocouSeguranca(`--- /dev/null\n+++ b/${rel}\n@@ -0,0 +1,${linhas.length} @@\n${linhas.map((l) => `+${l}`).join("\n")}`).bloqueia) achados.push(`Segredo gravado em ${rel}`);
    if (ehArquivoTeste(rel) && linhas.some(testeFocado)) achados.push(`Teste focado (.only) em ${rel}: o resto dos testes não roda`);
  }
  return achados;
}

/** Assinatura da árvore conferida: se mudar, o cartão de entrega aberto não vale mais. */
export function assinaturaDaArvore(dirProjeto: string): string {
  const h = createHash("sha256");
  const walk = (d: string, rel: string) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isSymbolicLink() || CONFORMIDADE_IGNORE_DIRS.has(e.name)) continue;
      const abs = join(d, e.name);
      if (e.isDirectory()) walk(abs, `${rel}${e.name}/`);
      else if (e.isFile()) {
        try {
          const st = statSync(abs);
          h.update(`${rel}${e.name}:${st.size}:${st.mtimeMs}\n`);
        } catch {
          /* sumiu durante a leitura */
        }
      }
    }
  };
  walk(dirProjeto, "");
  return h.digest("hex").slice(0, 16);
}

/** Monta o cartão único da etapa de Entrega (CHEF-19, sem jargão interno). */
export function montarCartaoEntrega(o: {
  id: string;
  projetoNome: string;
  gate: ResultadoGateEntrega;
}): { texto: string; ask: Ask } {
  const linhas = o.gate.itens.map((it) => `- ${it.ok ? "✓" : "✗"} **${it.rotulo}**: ${it.detalhe}`);
  if (o.gate.criteriosManuais.length) {
    linhas.push(`- Conferência manual (${o.gate.criteriosManuais.length}): ${o.gate.criteriosManuais.slice(0, 5).map((c) => c.titulo).join("; ")}`);
  }
  const opts = o.gate.pronto
    ? [OPC_GERAR_VERSAO, OPC_PUBLICAR, OPC_MANTER_COMO_ESTA]
    : [OPC_RESOLVER_ENTREGA, OPC_MANTER_COMO_ESTA];

  const texto = [
    o.gate.pronto
      ? `${o.projetoNome} passou na conferência de entrega:`
      : `${o.projetoNome} ainda tem itens para fechar antes da entrega:`,
    linhas.join("\n"),
  ].join("\n\n");

  const testeManual = o.gate.criteriosManuais.some((c) => c.id === ID_TESTE_MANUAL);
  const ask: Ask = {
    q: !o.gate.pronto
      ? "Resolva as pendências antes de gerar a versão?"
      : testeManual
        ? "Não há testes automáticos neste projeto: teste você mesmo antes. Como quer finalizar a entrega?"
        : "Tudo conferido. Como você quer finalizar a entrega?",
    opts,
    recomendada: o.gate.pronto ? OPC_GERAR_VERSAO : OPC_RESOLVER_ENTREGA,
    picked: null,
    kind: "portao",
    ref: o.id,
    pending: true,
    resumo: linhas.join("\n"),
    ...(o.gate.bloqueios.length ? { avisos: o.gate.bloqueios } : {}),
    ...(o.gate.suposicoesAltoCusto.length
      ? {
          suposicoes: o.gate.suposicoesAltoCusto.map((s) => ({
            id: s.id,
            tema: s.tema,
            texto: s.texto,
            custoSeErrado: "alto" as const,
          })),
          suposicoesTotal: o.gate.suposicoesAltoCusto.length,
        }
      : {}),
  };

  return { texto, ask };
}

// ---------------------------------------------------------------- VERI-15: Passada de conformidade na revisão final

export interface PacoteCriterio {
  criterioId: string;
  prioridade?: string;
  descricao: string;
  arquivos: string[];
  conteudo: string;
  truncado: boolean;
}

export type StatusConformidade = "cumprido" | "nao_cumprido" | "nao_verificavel";

export interface RespostaConformidade {
  criterioId: string;
  status: StatusConformidade;
  evidencia: string;
}

export interface ValidacaoConformidadeResultado {
  ok: boolean;
  erros: string[];
  p0Faltando: string[];
  cumpridos: string[];
  naoCumpridos: string[];
  naoVerificaveis: string[];
  precisaCorrecao: boolean;
}

const CONFORMIDADE_IGNORE_DIRS = new Set([
  "node_modules",
  ".git",
  ".armes",
  ".scratch",
  "dist",
  "build",
  ".next",
  "coverage",
]);

const CONFORMIDADE_TEXT_EXTS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".yaml",
  ".yml",
  ".md",
  ".sql",
  ".css",
  ".html",
  ".py",
  ".go",
  ".rs",
  ".txt",
  ".vue",
  ".svelte",
]);

const CONFORMIDADE_STOPWORDS = new Set([
  "para",
  "como",
  "com",
  "sem",
  "que",
  "dos",
  "das",
  "uma",
  "uns",
  "umas",
  "pelo",
  "pela",
  "nos",
  "nas",
  "nao",
  "pode",
  "deve",
  "quando",
  "onde",
  "entre",
  "sobre",
  "usuario",
  "sistema",
  "tela",
  "retorna",
  "exibe",
  "the",
  "and",
  "with",
  "from",
  "that",
  "this",
]);

const STATUS_CONFORMIDADE_SET = new Set<StatusConformidade>(["cumprido", "nao_cumprido", "nao_verificavel"]);
const NOTA_GERAL_TEXTO_RE =
  /\b(?:nota\s+geral|pontua[çc][aã]o\s+geral|avalia[çc][aã]o\s+geral|score\s+geral|overall\s+score|nota\s*[:=]\s*\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?)\b/i;

function normRelPosix(p: string): string {
  return p.trim().replace(/\\/g, "/").replace(/^\.\//, "");
}

function dentroDeDir(raiz: string, alvo: string): boolean {
  const rel = relative(raiz, alvo);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

function listarArquivosTextoProjeto(dirProjeto: string): string[] {
  if (!dirProjeto || !existsSync(dirProjeto)) return [];
  const raiz = resolve(dirProjeto);
  const out: string[] = [];
  const walk = (d: string) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isSymbolicLink()) continue;
      const abs = join(d, e.name);
      if (e.isDirectory()) {
        if (CONFORMIDADE_IGNORE_DIRS.has(e.name)) continue;
        walk(abs);
      } else if (e.isFile()) {
        const ext = extname(e.name).toLowerCase();
        if (!CONFORMIDADE_TEXT_EXTS.has(ext) && e.name !== "README" && e.name !== "Dockerfile") continue;
        out.push(normRelPosix(relative(raiz, abs)));
      }
    }
  };
  walk(raiz);
  return out.sort();
}

function extrairCaminhosCitados(texto: string): string[] {
  const encontrados = new Set<string>();
  const re = /(?:^|[\s`"'(\[,])((?:[a-zA-Z0-9_.-]+\/)+[a-zA-Z0-9_.-]+\.[a-zA-Z0-9]{1,8}|[a-zA-Z0-9_-]+\.(?:ts|tsx|js|jsx|mjs|cjs|json|ya?ml|md|sql|css|html|py|go|rs))\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) !== null) {
    const p = normRelPosix(m[1]);
    if (p && !p.includes("..")) encontrados.add(p);
  }
  return [...encontrados];
}

function extrairPalavrasChave(texto: string): string[] {
  const norm = texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const tokens = norm.split(/[^a-z0-9_]+/).filter((t) => t.length >= 3 && !CONFORMIDADE_STOPWORDS.has(t));
  return [...new Set(tokens)];
}

function selecionarArquivosParaItem(
  dirProjeto: string,
  todosArquivos: readonly string[],
  textoItem: string,
  arquivosExplicitos: readonly string[] = [],
  maxArquivos = 8,
): string[] {
  const raiz = resolve(dirProjeto);
  const escolhidos: string[] = [];
  const vistos = new Set<string>();

  const tentarAdicionar = (relBruto: string) => {
    const rel = normRelPosix(relBruto);
    if (!rel || rel.includes("..") || vistos.has(rel)) return;
    const abs = resolve(raiz, rel);
    if (!dentroDeDir(raiz, abs) || !existsSync(abs)) return;
    try {
      if (!statSync(abs).isFile()) return;
    } catch {
      return;
    }
    vistos.add(rel);
    escolhidos.push(rel);
  };

  for (const a of arquivosExplicitos) tentarAdicionar(a);
  for (const a of extrairCaminhosCitados(textoItem)) tentarAdicionar(a);

  const palavras = extrairPalavrasChave(textoItem);
  if (palavras.length > 0 && escolhidos.length < maxArquivos) {
    const pontuados: Array<{ rel: string; score: number }> = [];
    for (const rel of todosArquivos) {
      if (vistos.has(rel)) continue;
      const relNorm = rel.toLowerCase();
      let score = 0;
      for (const p of palavras) {
        if (relNorm.includes(p)) score += 4;
      }
      if (score === 0) {
        try {
          const abs = resolve(raiz, rel);
          if (statSync(abs).size <= 200_000) {
            const corpo = readFileSync(abs, "utf8")
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .toLowerCase();
            for (const p of palavras) {
              if (corpo.includes(p)) score += 1;
            }
          }
        } catch {
          /* ignora arquivo ilegível */
        }
      }
      if (score > 0) pontuados.push({ rel, score });
    }
    pontuados.sort((a, b) => b.score - a.score || a.rel.localeCompare(b.rel));
    for (const item of pontuados) {
      if (escolhidos.length >= maxArquivos) break;
      tentarAdicionar(item.rel);
    }
  }

  return escolhidos;
}

function montarConteudoPacoteEscopado(
  dirProjeto: string,
  cabecalho: string,
  arquivosCandidatos: readonly string[],
  tetoChars: number,
): { arquivos: string[]; conteudo: string; truncado: boolean } {
  const teto = Math.max(1, Math.floor(tetoChars));
  if (cabecalho.length >= teto) {
    return {
      arquivos: [],
      conteudo: cabecalho.slice(0, teto),
      truncado: cabecalho.length > teto,
    };
  }

  const raiz = resolve(dirProjeto);
  let conteudo = cabecalho;
  const arquivosIncluidos: string[] = [];
  let truncado = false;

  if (arquivosCandidatos.length === 0) {
    const aviso = "\n[sem arquivos correspondentes encontrados no projeto]";
    if (conteudo.length + aviso.length <= teto) conteudo += aviso;
    return { arquivos: [], conteudo, truncado: false };
  }

  for (const rel of arquivosCandidatos) {
    let textoArq: string;
    try {
      textoArq = readFileSync(resolve(raiz, rel), "utf8");
    } catch {
      continue;
    }
    const prefixo = `\n\n--- arquivo: ${rel} ---\n`;
    const restante = teto - conteudo.length;
    if (restante <= prefixo.length + 1) {
      truncado = true;
      break;
    }
    const blocoCompleto = `${prefixo}${textoArq}`;
    if (blocoCompleto.length <= restante) {
      conteudo += blocoCompleto;
      arquivosIncluidos.push(rel);
    } else {
      const espacoTexto = restante - prefixo.length;
      conteudo += `${prefixo}${textoArq.slice(0, Math.max(0, espacoTexto))}`;
      arquivosIncluidos.push(rel);
      truncado = true;
      break;
    }
  }

  return { arquivos: arquivosIncluidos, conteudo, truncado };
}

/**
 * Monta um pacote escopado POR critério de aceite (e por item do "Foco de revisão"),
 * respeitando estritamente `<= tetoChars` (padrão 40.000) e nunca colando o diff do projeto inteiro (VERI-15).
 */
export function montarPacotesPorCriterio(
  dirProjeto: string,
  criterios: CriterioAceite[],
  focoRevisao?: string[],
  tetoChars = 40_000,
): PacoteCriterio[] {
  const todosArquivos = listarArquivosTextoProjeto(dirProjeto);
  const pacotes: PacoteCriterio[] = [];

  for (const c of criterios) {
    const descricao = [c.titulo, c.esperado].filter(Boolean).join(" — ") || c.id;
    const textoBusca = [c.id, c.titulo, c.cenario, c.acao, c.esperado, c.naoPode, c.verificacao, c.executavel?.comando ?? ""].join(" ");
    const candidatos = selecionarArquivosParaItem(
      dirProjeto,
      todosArquivos,
      textoBusca,
      c.executavel?.arquivos ?? [],
    );
    const cabecalho = [
      `Critério: ${c.id} [${c.prioridade}]`,
      c.titulo ? `Título: ${c.titulo}` : "",
      c.cenario ? `Cenário: ${c.cenario}` : "",
      c.acao ? `Ação: ${c.acao}` : "",
      c.esperado ? `Esperado: ${c.esperado}` : "",
      c.naoPode ? `Não pode: ${c.naoPode}` : "",
      c.verificacao ? `Verificação: ${c.verificacao}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const montado = montarConteudoPacoteEscopado(dirProjeto, cabecalho, candidatos, tetoChars);
    pacotes.push({
      criterioId: c.id,
      prioridade: c.prioridade,
      descricao,
      arquivos: montado.arquivos,
      conteudo: montado.conteudo,
      truncado: montado.truncado,
    });
  }

  const focos = (focoRevisao ?? []).map((f) => f.trim()).filter(Boolean);
  for (let i = 0; i < focos.length; i++) {
    const item = focos[i];
    const criterioId = `FOCO-${String(i + 1).padStart(2, "0")}`;
    const candidatos = selecionarArquivosParaItem(dirProjeto, todosArquivos, item);
    const cabecalho = `Foco de revisão: ${criterioId}\nItem: ${item}`;
    const montado = montarConteudoPacoteEscopado(dirProjeto, cabecalho, candidatos, tetoChars);
    pacotes.push({
      criterioId,
      descricao: item,
      arquivos: montado.arquivos,
      conteudo: montado.conteudo,
      truncado: montado.truncado,
    });
  }

  return pacotes;
}

/**
 * Valida as respostas da passada de conformidade final (VERI-15):
 * - Proíbe nota geral (em campos extras ou no texto das respostas).
 * - Exige resposta para todos os critérios P0.
 * - Exige evidência não vazia em cada item.
 * - Aceita `nao_verificavel` explicitamente.
 */
export function validarConformidadeCriterios(
  respostas: RespostaConformidade[],
  criterios: CriterioAceite[],
): ValidacaoConformidadeResultado {
  const erros: string[] = [];
  const vistos = new Set<string>();
  const cumpridos: string[] = [];
  const naoCumpridos: string[] = [];
  const naoVerificaveis: string[] = [];

  if (!Array.isArray(respostas)) {
    return {
      ok: false,
      erros: ["respostas precisa ser uma lista de itens por critério."],
      p0Faltando: criterios.filter((c) => c.prioridade === "P0").map((c) => c.id),
      cumpridos: [],
      naoCumpridos: [],
      naoVerificaveis: [],
      precisaCorrecao: true,
    };
  }

  for (let i = 0; i < respostas.length; i++) {
    const raw = respostas[i] as RespostaConformidade & Record<string, unknown>;
    if (!raw || typeof raw !== "object") {
      erros.push(`respostas[${i}] inválido.`);
      continue;
    }

    if (
      raw.notaGeral !== undefined ||
      raw.nota_geral !== undefined ||
      raw.nota !== undefined ||
      raw.score !== undefined ||
      raw.pontuacao !== undefined
    ) {
      erros.push(`respostas[${i}]: nota geral é proibida na passada de conformidade.`);
    }

    const id = typeof raw.criterioId === "string" ? raw.criterioId.trim() : "";
    const status = raw.status;
    const evidencia = typeof raw.evidencia === "string" ? raw.evidencia.trim() : "";

    if (!id) {
      erros.push(`respostas[${i}]: criterioId obrigatório.`);
      continue;
    }

    if (/^(?:nota(?:_?geral)?|geral|score|pontuacao)$/i.test(id)) {
      erros.push(`Critério "${id}": nota geral é proibida na passada de conformidade.`);
      continue;
    }

    const idNorm = id.toUpperCase();
    if (vistos.has(idNorm)) {
      erros.push(`Critério ${id} respondido mais de uma vez.`);
      continue;
    }
    vistos.add(idNorm);

    if (!STATUS_CONFORMIDADE_SET.has(status)) {
      erros.push(`Critério ${id}: status inválido (use cumprido, nao_cumprido ou nao_verificavel).`);
    }

    if (!evidencia) {
      erros.push(`Critério ${id}: informe evidência concreta.`);
    } else if (NOTA_GERAL_TEXTO_RE.test(evidencia)) {
      erros.push(`Critério ${id}: nota geral é proibida na evidência de conformidade.`);
    }

    if (status === "cumprido") cumpridos.push(id);
    else if (status === "nao_cumprido") naoCumpridos.push(id);
    else if (status === "nao_verificavel") naoVerificaveis.push(id);
  }

  const p0Faltando = criterios
    .filter((c) => c.prioridade === "P0")
    .filter((c) => !vistos.has(c.id.trim().toUpperCase()))
    .map((c) => c.id);

  if (p0Faltando.length > 0) {
    erros.push(`Critérios P0 sem resposta de conformidade: ${p0Faltando.join(", ")}.`);
  }

  return {
    ok: erros.length === 0,
    erros,
    p0Faltando,
    cumpridos,
    naoCumpridos,
    naoVerificaveis,
    precisaCorrecao: naoCumpridos.length > 0,
  };
}
