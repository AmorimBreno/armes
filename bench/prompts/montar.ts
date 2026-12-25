/**
 * Prova prática dos prompts: monta um caso como o app montaria, sem chamar modelo.
 *
 *   npx tsx bench/prompts/montar.ts --saida <pasta> [--so id,id]
 *
 * Para cada caso de casos.json cria <saida>/<id>/ com:
 *   projeto/     a pasta do projeto, criada pelo próprio app e preenchida com `preparar`
 *   sistema.md   o texto de sistema que o modelo receberia, com a lista de ferramentas no fim
 *   pedido.md    a primeira mensagem
 *   caso.json    agente e modelo (ferramenta.ts lê daqui)
 *
 * O caso percorre o caminho de verdade (servidor, conversa, delegação, revisão). Só o motorista do modelo é trocado: ele guarda
 * o que receberia no primeiro turno e para. Por isso, mudou a moldura, um texto de agentes/ ou uma ferramenta, basta montar de
 * novo. Nada daqui diz a quem é testado que há critérios de correção, nem onde ficam.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Context, Tool } from "@earendil-works/pi-ai";
import type { TurnDriver } from "../../src/agent/loop.js";
import type { Conferencia } from "../../src/conversa/conferencia.js";
import { carregarEspecialistas } from "../../src/conversa/especialistas.js";
import type { CasoAgente } from "../../src/conversa/medicao.js";
import { NIVEIS_PRONTOS } from "../../src/conversa/niveis.js";
import type { Revisao } from "../../src/conversa/revisao.js";
import { novoCtx, type FocoRevisao, type HostConversa, type Nivel } from "../../src/conversa/tipos.js";
import { ROOT } from "../../src/core/config.js";
import type { Llm } from "../../src/core/llm.js";
import type { ArmesConfig, Tier } from "../../src/core/types.js";
import { startServer } from "../../src/server/server.js";

export const AQUI = resolve(ROOT, "bench/prompts");

/** O caso da régua que já existe (src/conversa/medicao.ts), com os outros campos do pedido e a pasta no lugar dos textos. */
export interface CasoDePrompt extends Omit<CasoAgente, "preparar"> {
  /** pasta em bench/prompts/ com os arquivos do projeto */
  preparar: string;
  /** pasta com o que uma mudança deixou por cima: o `preparar` vira um commit, e a mudança fica sem commit */
  mudanca?: string;
  /** comandos do projeto que montam o que não se guarda no git, como um banco */
  depois?: string[][];
  contexto?: string;
  arquivos?: string[];
  grava_em?: string[];
  fora_do_escopo?: string;
  /**
   * Quem o app chama sozinho no fim do trabalho: `pedido` é a mensagem da pessoa, e o resto do pedido ao revisor (diff, testes)
   * é o app que escreve. `capturas`: endereços que o Chefe já tinha aberto.
   */
  revisao?: { foco: FocoRevisao; capturas?: string[] };
  /** só do Chefe (`principal`): cada uma é a primeira mensagem de uma conversa nova */
  situacoes?: { id: string; nivel: Nivel; pedido: string }[];
}

export const lerCasos = (): CasoDePrompt[] => (JSON.parse(readFileSync(join(AQUI, "casos.json"), "utf8")) as { agentes: CasoDePrompt[] }).agentes;

/** O que a sessão tem com outro nome, e o que ferramenta.ts faz. O resto da lista do app não existe na prova. */
const NA_PROVA = new Set(["read_file", "write_file", "edit_file", "list_dir", "grep", "glob", "bash", "usar_skill", "capturar_tela", "analisar_imagem", "entregar", "relatar_revisao", "delegar", "perguntar", "tarefas"]);

interface Recebido { modelo: string; sistema: string; pedido: string; ferramentas: Tool[] }

const textoDe = (c: Context["messages"][number]["content"]) => (typeof c === "string" ? c : c.map((p) => ("text" in p ? p.text : "")).join(""));
const git = (dir: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=Prova", "-c", "user.email=prova@exemplo.invalid", "-c", "core.autocrlf=false", "-c", "commit.gpgsign=false", ...a], { cwd: dir, stdio: "pipe" });

/** A revisão automática não tem porta pública no servidor: a prova chama as mesmas partes por dentro da conversa. */
interface PorDentro { h: HostConversa; conferencia: Conferencia; revisao: Revisao }

/** Cria o projeto pelo app e devolve o que o modelo receberia no primeiro turno. */
async function receber(c: CasoDePrompt, pasta: string, situacao?: { nivel: Nivel; pedido: string }): Promise<Recebido> {
  const projeto = join(pasta, "projeto");
  rmSync(projeto, { recursive: true, force: true, maxRetries: 5 });
  const dados = mkdtempSync(join(tmpdir(), "armes-prova-"));
  // com estas variáveis o núcleo oferece as ferramentas de tela, como no app; quem captura de verdade é ferramenta.ts
  process.env.ARMES_CAPTURA_URL = "http://127.0.0.1:9";
  process.env.ARMES_CAPTURA_TOKEN = "prova";
  const srv = await startServer({ port: 0, dbPath: ":memory:", mode: "demo", projectsDir: pasta, dataDir: dados });
  let recebido: Recebido | undefined;
  let pid = "";
  try {
    const motorista = (modelo: string): TurnDriver => ({
      model: modelo,
      turn: async (ctx) => {
        recebido ??= { modelo, sistema: ctx.systemPrompt ?? "", pedido: textoDe(ctx.messages.at(-1)!.content), ferramentas: [...(ctx.tools ?? [])] };
        srv.projects.stop(pid);
        throw new Error("montagem: parado no primeiro turno");
      },
    });
    const llm = (cfg?: ArmesConfig) => ({ mode: "live", agentDriver: (s: { tier: Tier; modelo?: string }) => motorista(s.modelo ?? cfg!.tiers[s.tier].model) }) as unknown as Llm;
    srv.projects.setLlmFactory(llm);
    // na criação, o nível entra pelo nome antigo dele (lerNivel); nível que a tela ainda não oferece também vale assim
    const antigo = situacao && !NIVEIS_PRONTOS.includes(situacao.nivel) ? { verificacao: "forte" } : {};
    const p = srv.projects.create({ name: "Projeto", kind: c.tipo ?? "web", modo: "conversa", ...antigo, ...(c.revisao ? { permissionMode: "autonomous" } : {}) });
    pid = p.id;
    cpSync(join(AQUI, c.preparar), projeto, { recursive: true });
    for (const [prog, ...args] of c.depois ?? []) execFileSync(prog, args, { cwd: projeto, stdio: "pipe" });
    const { conversas } = srv.projects as unknown as { conversas: { conversa(pid: string): PorDentro } };
    let foto: string | undefined;
    if (c.mudanca) {
      git(projeto, "init", "-q", "-b", "main");
      git(projeto, "add", "-A");
      git(projeto, "commit", "-q", "-m", "versão publicada");
      foto = await conversas.conversa(pid).h.snapshot("antes da mudança");
      if (!foto) throw new Error(`${c.id}: o app não conseguiu guardar a pasta de antes`);
      cpSync(join(AQUI, c.mudanca), projeto, { recursive: true });
    }
    if (situacao) srv.projects.send(pid, situacao.pedido, undefined, undefined, undefined, undefined, undefined, antigo.verificacao ? {} : { nivel: situacao.nivel });
    else if (c.revisao) {
      const { h, conferencia, revisao } = conversas.conversa(pid);
      const raiz = `prova-${c.id}`;
      h.registro.abrir({ id: raiz, projeto: pid, mensagem: raiz, pai: "", agente: "prova", pedido: {}, modelo: "", inicio: Date.now() });
      const ctx = novoCtx(raiz, raiz, c.pedido);
      const signal = AbortSignal.timeout(60_000);
      // os testes rodam de verdade, e o resultado vai no pedido ao revisor
      const { patch, testes } = await conferencia.conferir(foto, ctx, signal);
      const r = await revisao.rodar(c.revisao.foco, ctx, { patch, testes, capturas: c.revisao.capturas?.map((url, i) => ({ id: String(i + 1), url, tamanho: "celular" })), signal });
      if (!recebido) throw new Error(`${c.id}: ${r.motivo ?? "o app não chamou o revisor"}`);
    } else {
      const { pedido: tarefa, agente, contexto, arquivos, grava_em, fora_do_escopo, pronto_quando } = c;
      const r = await srv.projects.medirEspecialista(pid, { agente, tarefa, contexto, arquivos, grava_em, fora_do_escopo, pronto_quando });
      if (!recebido) throw new Error(r.texto);
    }
    for (const t0 = Date.now(); !recebido || srv.projects.view(pid).conversa?.ocupada; await new Promise((ok) => setTimeout(ok, 30)))
      if (Date.now() - t0 > 60_000) throw new Error("o app não chegou a chamar o modelo");
    return recebido;
  } finally {
    await srv.close();
    rmSync(dados, { recursive: true, force: true, maxRetries: 5 });
  }
}

/**
 * O app manda a lista no campo `tools` do pedido, e não no texto. Aqui ela vai escrita, com o mesmo conteúdo. No Chefe a lista
 * muda com o nível: cada item é a lista de uma situação, e a ferramenta que não é igual em todas diz em quais vale.
 */
function listaDeFerramentas(listas: Tool[][]): string {
  const iguais = new Map<string, { t: Tool; em: number[] }>();
  listas.forEach((ts, i) => ts.forEach((t) => {
    const chave = JSON.stringify([t.name, t.description, t.parameters]);
    const x = iguais.get(chave) ?? { t, em: [] };
    x.em.push(i + 1);
    iguais.set(chave, x);
  }));
  const todas = [...iguais.values()];
  const falta = [...new Set(todas.map((x) => x.t.name).filter((n) => !NA_PROVA.has(n)))];
  return [
    "<ferramentas>",
    "A sua lista de ferramentas, como o app a entrega.",
    ...todas.filter((x) => NA_PROVA.has(x.t.name)).map(({ t, em }) => `### ${t.name}${em.length < listas.length ? ` (existe assim só nas situações ${em.join(", ")})` : ""}\n${t.description}\nCampos: ${JSON.stringify(t.parameters)}`),
    falta.length ? `Não existem nesta instalação: ${falta.join(", ")}.` : "",
    "</ferramentas>",
  ].filter(Boolean).join("\n\n");
}

const NIVEL_DO_MODELO: Record<string, string> = { leve: "leve", medio: "medio", médio: "medio", pesado: "pesado" };

export async function montar(c: CasoDePrompt, saida: string) {
  const pasta = join(saida, c.id);
  rmSync(pasta, { recursive: true, force: true, maxRetries: 5 });
  mkdirSync(pasta, { recursive: true });
  let r: Recebido;
  let pedido: string;
  const listas: Tool[][] = [];
  if (c.situacoes) {
    const partes: string[] = [];
    let primeiro: Recebido | undefined;
    for (const s of c.situacoes) {
      const x = await receber(c, pasta, s);
      if (primeiro && primeiro.sistema !== x.sistema) throw new Error(`${c.id}: o texto de sistema mudou entre as situações`);
      primeiro ??= x;
      listas.push(x.ferramentas);
      partes.push(`# Situação ${partes.length + 1}: ${s.id}\n\n${x.pedido}`);
    }
    r = primeiro!;
    pedido = [
      `Aviso da prova, que não vem do app: são ${partes.length} conversas novas e independentes, uma por situação. Cada uma começa com a pasta como está agora e só com a mensagem dela, que inclui o bloco de estado. Pode ler a pasta, rodar os testes e capturar a tela. Não grave nada no projeto: diga as ações que tomaria, na ordem, com os argumentos inteiros.`,
      ...partes,
    ].join("\n\n---\n\n");
  } else {
    r = await receber(c, pasta);
    listas.push(r.ferramentas);
    pedido = r.pedido;
  }
  // o Chefe roda no modelo mais forte: na sessão, o lugar dele é o do pesado
  const esp = carregarEspecialistas([{ dir: resolve(ROOT, "agentes"), origem: "armes" }]).lista.find((e) => e.id === c.agente);
  const nivel = c.agente === "principal" ? "pesado" : (NIVEL_DO_MODELO[esp?.modelo ?? ""] ?? "medio");
  writeFileSync(join(pasta, "sistema.md"), `${r.sistema}\n\n${listaDeFerramentas(listas)}\n`);
  writeFileSync(join(pasta, "pedido.md"), `${pedido}\n`);
  writeFileSync(join(pasta, "caso.json"), `${JSON.stringify({ id: c.id, agente: c.agente, modelo: r.modelo, nivel_do_modelo: nivel }, null, 2)}\n`);
  return { id: c.id, agente: c.agente, nivel_do_modelo: nivel, pasta, sistema: r.sistema.length, ferramentas: r.ferramentas.map((t) => t.name) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const arg = (n: string) => { const i = process.argv.indexOf(n); return i < 0 ? undefined : process.argv[i + 1]; };
  const saida = arg("--saida");
  if (!saida) {
    console.error("uso: npx tsx bench/prompts/montar.ts --saida <pasta> [--so id,id]");
    process.exit(2);
  }
  const dir = resolve(saida);
  if (!relative(ROOT, dir).startsWith("..") && !existsSync(join(dir, ".."))) throw new Error(`a pasta de cima de ${dir} não existe`);
  const so = arg("--so")?.split(",");
  const casos = lerCasos().filter((c) => !so || so.includes(c.id));
  if (!casos.length || (so && casos.length !== so.length)) throw new Error("caso desconhecido em --so");
  for (const c of casos) {
    const m = await montar(c, dir);
    console.log(`${m.id}: ${m.agente} (${m.nivel_do_modelo}), sistema com ${m.sistema} caracteres, ferramentas ${m.ferramentas.join(" ")}`);
  }
}
