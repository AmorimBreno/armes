import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Tool, ToolCall } from "@earendil-works/pi-ai";
import type { ToolOutput } from "../agent/loop.js";
import { policyForMode, resolveInside } from "../agent/permissions.js";
import { Workspace } from "../agent/tools.js";
import { comandoDeVerificacao } from "../core/loop/comando.js";
import type { ExtraTool } from "../core/session.js";
import type { PapelBancada } from "../workbench/bancada.js";
import type { Cartoes, OpcoesWorkspace } from "./cartoes.js";
import { antesDoOk } from "./condutor.js";
import { bashSoLe } from "./conferencia.js";
import { FERRAMENTAS_ESPECIALISTA, type Especialista, type FerramentaEspecialista } from "./especialistas.js";
import { comQuebraDoArquivo, ferramentasDeArquivo } from "./ferramentas/arquivos.js";
import { TOOL_BASH, TOOL_EDIT_FILE, TOOL_LIST_DIR, TOOL_USAR_SKILL, TOOL_WRITE_FILE } from "./ferramentas/descricoes.js";
import { ferramentaProcesso, Processos, rodarEmSegundoPlano } from "./ferramentas/processos.js";
import { ferramentasDaTela } from "./ferramentas/tela.js";
import { ferramentasDaWeb } from "./ferramentas/web.js";
import { MCP_SO_LE } from "./mcp.js";
import type { ConjuntoDeFerramentas, CtxFerramenta, FeitoPeloAgente, FerramentaDaConversa, HostConversa, MsgCtx } from "./tipos.js";

export { TOOL_PERGUNTAR, TOOL_TAREFAS } from "./ferramentas/descricoes.js";

/** Acesso de um agente à pasta do projeto: política do modo de permissão, áreas de gravação e cartão quando precisa perguntar. */
export function workspace(h: HostConversa, cartoes: Cartoes, signal: AbortSignal, quem: { nome: string; papel?: PapelBancada }, o: OpcoesWorkspace = {}) {
  const politica = policyForMode(h.modoPermissao());
  return new Workspace(h.dir(), {
    policy: { ...politica, ...(o.rede ? { bash: { ...politica.bash, rede: o.rede } } : {}), ...(o.writePaths ? { writePaths: [...o.writePaths] } : {}) },
    ...(h.audit ? { audit: h.audit } : {}),
    ...(h.askTimeoutMs !== undefined ? { askTimeoutMs: h.askTimeoutMs } : {}),
    onAsk: (r, sig) => (r.tool === "bash" && o.liberados?.includes(String((r.args as { command?: unknown }).command ?? "")) ? Promise.resolve("allow" as const) : cartoes.pedirPermissao(r, sig, quem, signal)),
  });
}

export const nadaFeito = (): FeitoPeloAgente => ({ rodados: [], lidos: [], capturas: [], rodadosAntesDaUltimaGravacao: 0 });

// ---------------------------------------------------------------- o que a instalação tem

/** Por que esta ferramenta não existe nesta instalação; undefined = existe. */
export function ferramentaAusente(h: Pick<HostConversa, "desktop" | "web">, nome: FerramentaEspecialista): string | undefined {
  if ((nome === "capturar_tela" || nome === "analisar_imagem" || nome === "analisar_site") && !h.desktop) return "só existe no aplicativo de desktop";
  if (nome === "web_ler" && !h.web) return "a leitura de páginas não está ligada";
  if (nome === "web_buscar" && !h.web?.buscar) return "a busca na web precisa de uma chave da OpenRouter";
  return undefined;
}

/** Por que este especialista não pode ser oferecido aqui (campo `exige` do arquivo dele); undefined = pode. */
export function especialistaIndisponivel(h: Pick<HostConversa, "desktop" | "web">, e: Pick<Especialista, "exige">): string | undefined {
  const faltam = (e.exige ?? []).flatMap((f) => {
    const motivo = ferramentaAusente(h, f);
    return motivo ? [`${f} (${motivo})`] : [];
  });
  return faltam.length ? `precisa de ${faltam.join(" e de ")}` : undefined;
}

// ---------------------------------------------------------------- tamanho dos resultados

const TETO_DO_RESULTADO = 50_000;
/** o mesmo do laço (`truncateChars`): cortado aqui, o texto inteiro fica guardado */
const TETO_DO_BASH = 30_000;
/** as ferramentas que já se limitam a 50 mil põem os avisos delas por cima */
const FOLGA_DOS_AVISOS = 2_000;

function guardarInteiro(dir: string, texto: string): string | undefined {
  try {
    const pasta = resolveInside(dir, ".scratch");
    mkdirSync(pasta, { recursive: true });
    const nome = `saida-${randomUUID().slice(0, 8)}.txt`;
    writeFileSync(join(pasta, nome), texto, { flag: "wx" });
    return `.scratch/${nome}`;
  } catch {
    return undefined;
  }
}

/** Começo e fim do que passou do teto; o texto inteiro fica em `.scratch/`, e o aviso diz como ler o resto. */
function cortarResultado(dir: string, ferramenta: string, texto: string): string {
  const teto = ferramenta === "bash" ? TETO_DO_BASH : TETO_DO_RESULTADO;
  if (texto.length <= (ferramenta === "bash" ? teto : teto + FOLGA_DOS_AVISOS)) return texto;
  const k = Math.floor(teto * 0.45);
  const arquivo = guardarInteiro(dir, texto);
  const resto = arquivo ? `o texto inteiro está em ${arquivo}: leia o que falta com read_file (offset e limit) ou procure nele com grep` : "peça uma parte menor";
  // o corte pode cair no meio de um emoji: metade solta estraga o JSON do próximo pedido
  return `${texto.slice(0, k).replace(/[\ud800-\udbff]$/, "")}\n... [${texto.length - 2 * k} caracteres omitidos; ${resto}] ...\n${texto.slice(-k).replace(/^[\udc00-\udfff]/, "")}`;
}

/** Linhas que o `grep` mostrou no modo `linhas`: o agente viu cada uma, então servem de evidência como um trecho lido. */
export function linhasDoGrep(saida: string): FeitoPeloAgente["lidos"] {
  const lidos: FeitoPeloAgente["lidos"] = [];
  let path = "";
  // cada arquivo começa pelo caminho dele, e uma linha vazia separa os arquivos
  let cabecalho = true;
  for (const l of saida.split("\n")) {
    if (!l) cabecalho = true;
    else if (cabecalho) {
      path = l;
      cabecalho = false;
    } else {
      const n = Number(/^(\d+)[:-]/.exec(l)?.[1]);
      const ultimo = lidos.at(-1);
      if (!n) continue;
      if (ultimo?.path === path && ultimo.ate === n - 1) ultimo.ate = n;
      else lidos.push({ path, de: n, ate: n });
    }
  }
  return lidos;
}

/** O comando rodou até o fim? Só então a saída termina com o código dele: recusado, parado, sem tempo ou ainda em segundo plano não é evidência. */
const rodou = (saida: string) => /\[exit -?\d+\]\s*$/.test(saida);

const doWorkspace = (tool: Tool): FerramentaDaConversa => ({ tool, run: (a, x) => x.ws.execAsync(tool.name, a, x.signal ? { signal: x.signal } : {}) });

/** O que o usuário ainda não viu ou aprovou, e sem o que nada é gravado neste nível. */
function faltaCombinar({ regras, trabalho }: MsgCtx): string | undefined {
  if (regras?.plano) return trabalho && antesDoOk(trabalho) ? "do ok do usuário no plano" : undefined;
  return regras?.contrato && !trabalho?.contrato ? "do contrato" : undefined;
}

/** Só confere, sem instalar nem mudar: o recibo tem a linha dos testes para dizer que não rodou. */
const soConfere = (comando: string) => comando.split(/&&|;|\n/).every((p) => !p.trim() || /^\s*cd\s/.test(p) || comandoDeVerificacao("bash", { command: p }));

/** O que a pessoa não liberou fica no trabalho até rodar: o recibo não pode dizer que ficou tudo pronto. Recusa da política não é resposta dela. */
function anotarNegado(ctx: MsgCtx, c: ToolCall, saida: string) {
  const a = (c.arguments ?? {}) as { command?: unknown; path?: unknown; url?: unknown; servidor?: unknown };
  const oque = typeof a.command === "string" ? a.command.replace(/\s+/g, " ").trim() : typeof a.path === "string" ? `gravar ${a.path}` : typeof a.url === "string" ? `abrir ${a.url}` : c.name === "pedir_mcp" ? `ligar o servidor ${String(a.servidor)}` : c.name.startsWith("mcp__") ? `usar o servidor ${c.name.split("__")[1]}` : "";
  if (!oque || (c.name === "bash" && typeof a.command === "string" && soConfere(a.command))) return;
  if (/^erro: requer aprovação|^O usuário não quis ligar/.test(saida)) (ctx.negados ??= new Set()).add(oque);
  else if (!/^erro/.test(saida)) ctx.negados?.delete(oque);
}

/** Ferramentas de um agente: monta a lista e executa todas, também as próprias de quem chama. Uma por conversa. */
export class CaixaDeFerramentas {
  private abertos?: Processos;

  constructor(private h: HostConversa) {}

  /**
   * `proprias`: as que quem chama executa (perguntar, tarefas, delegar, entregar…); a caixa acrescenta as demais. A ordem
   * faz parte do começo do pedido (cache): pasta, tela e web, próprias, MCP; `usar_skill` vem logo antes de `delegar`.
   * `modelo` como função acompanha a troca para o modelo de reserva, que pode não ver imagem. `aoGastar`: ferramenta paga.
   */
  async montar(o: { quem: string; esp?: Especialista; ctx: MsgCtx; ws: Workspace; signal: AbortSignal; modelo: string | (() => string); proprias: FerramentaDaConversa[]; aoGastar?: (usd: number) => void }): Promise<ConjuntoDeFerramentas> {
    const feito = nadaFeito();
    const quemPede = o.esp?.id ?? "chefe";
    // o Chefe usa a pasta inteira e tudo o que a instalação tem; as de um especialista vêm do arquivo dele
    const nomes: readonly string[] = o.esp?.ferramentas ?? FERRAMENTAS_ESPECIALISTA;
    const existentes = new Map(this.daInstalacao(feito, () => faltaCombinar(o.ctx), o.aoGastar).map((f) => [f.tool.name, f]));
    const locais = FERRAMENTAS_ESPECIALISTA.flatMap((n) => (nomes.includes(n) ? (existentes.get(n) ?? []) : []));
    const proprias = [...o.proprias];
    const guias = this.ferramentaDeGuias(quemPede);
    if (guias) {
      const i = proprias.findIndex((p) => p.tool.name === "delegar");
      proprias.splice(i < 0 ? proprias.length : i, 0, guias);
    }
    const mcp = await this.deMcp(o.esp, o.ctx);
    const porNome = new Map([...proprias, ...locais].map((f) => [f.tool.name, f]));
    const tools: Tool[] = [...locais, ...proprias, ...mcp].map((f) => f.tool);
    // um conjunto só por trabalho: é nele que fica o que o usuário liberou
    const dominios = (o.ctx.dominios ??= new Set());

    const rodar: ConjuntoDeFerramentas["exec"] = async (c, sig) => {
      const args = (c.arguments ?? {}) as Record<string, unknown>;
      const f = porNome.get(c.name);
      if (!f) {
        const x = mcp.find((e) => e.tool.name === c.name) ?? (await this.mcpLigadoNoMeio(c.name, o.esp));
        return x ? this.rodarExtra(x, c, o, sig) : undefined;
      }
      const modelo = typeof o.modelo === "function" ? o.modelo() : o.modelo;
      const x: CtxFerramenta = { dir: this.h.dir(), ws: o.ws, ...(sig ? { signal: sig } : {}), quem: o.quem, modo: this.h.modoPermissao(), dominios, veImagem: this.h.veImagem?.(modelo) ?? true };
      const out = await f.run(args, x);
      const texto = typeof out === "string" ? out : out.text;
      const comando = String(args.command ?? "");
      const gravou = (c.name === "write_file" || c.name === "edit_file" || f.grava === true) && !/^erro/.test(texto);
      if (c.name === "bash") feito.rodados.push({ comando, saida: texto, ok: rodou(texto) });
      else if (c.name === "grep" && args.modo === "linhas" && !/^(erro:|nada encontrado)/.test(texto)) feito.lidos.push(...linhasDoGrep(texto));
      if (gravou) feito.rodadosAntesDaUltimaGravacao = feito.rodados.length;
      // o que o especialista gravou, quem anota no trabalho é a delegação, quando ele entrega
      if (!o.esp && (gravou || (c.name === "bash" && !/^erro/.test(texto) && !bashSoLe(comando)))) {
        o.ctx.escreveu = true;
        o.ctx.revisado = false;
      }
      return out;
    };
    const exec: ConjuntoDeFerramentas["exec"] = async (c, sig) => {
      const out = await rodar(c, sig);
      if (out === undefined) return undefined;
      // cartão fechado pelo Parar não é um não a este pedido
      if (!o.signal.aborted && !sig?.aborted) anotarNegado(o.ctx, c, typeof out === "string" ? out : out.text);
      return typeof out === "string" ? cortarResultado(this.h.dir(), c.name, out) : { ...out, text: cortarResultado(this.h.dir(), c.name, out.text) };
    };
    return { tools, exec, feito };
  }

  /** processos em segundo plano desta conversa */
  processos(): { id: string; comando: string }[] {
    return this.abertos?.listar() ?? [];
  }

  /** encerra o que ficou aberto (processos, servidores MCP) e espera sair */
  async fechar(): Promise<void> {
    await Promise.allSettled([this.abertos?.pararTodos(), this.h.mcpChat?.fechar()]);
  }

  private daInstalacao(feito: FeitoPeloAgente, falta: () => string | undefined, aoGastar?: (usd: number) => void): FerramentaDaConversa[] {
    const processos = (this.abertos ??= new Processos({ projeto: this.h.projeto, ...(this.h.bancoDeProcessos ? { db: this.h.bancoDeProcessos } : {}) }));
    const bash = doWorkspace(TOOL_BASH);
    const editar = doWorkspace(TOOL_EDIT_FILE);
    return [
      ...ferramentasDeArquivo((l) => feito.lidos.push(l)),
      doWorkspace(TOOL_WRITE_FILE),
      { tool: TOOL_EDIT_FILE, run: (a, x) => editar.run(comQuebraDoArquivo(x.dir, a), x) },
      doWorkspace(TOOL_LIST_DIR),
      { tool: TOOL_BASH, run: (a, x) => (a.segundo_plano === true ? rodarEmSegundoPlano(processos, a, x) : bash.run(a, x)) },
      ferramentaProcesso(processos),
      ...(this.h.desktop ? ferramentasDaTela(this.h.desktop, { aoCapturar: (c) => void feito.capturas.push(c), faltaCombinar: falta }) : []),
      ...(this.h.web ? ferramentasDaWeb(this.h.web, aoGastar) : []),
    ];
  }

  /** `usar_skill`, quando este agente tem algum guia para abrir */
  private ferramentaDeGuias(quem: string): FerramentaDaConversa | undefined {
    const catalogo = this.h.skills(quem);
    const indice = catalogo.indice();
    if (!indice.length) return undefined;
    return {
      tool: TOOL_USAR_SKILL(indice),
      run: async (a) => {
        try {
          return catalogo.carregar(String(a.nome ?? ""), typeof a.arquivo === "string" && a.arquivo.trim() ? a.arquivo : undefined);
        } catch (e) {
          return `erro: ${(e as Error).message}`;
        }
      },
    };
  }

  /** Servidores do catálogo e técnicas MCP de Configurações. Id nos dois lugares: vale o do catálogo. */
  private async deMcp(esp: Especialista | undefined, ctx: MsgCtx): Promise<ExtraTool[]> {
    const doCatalogo = new Set(this.h.mcpChat?.listar().map((s) => s.servidor.id));
    const ids = esp?.mcp.filter((id) => !doCatalogo.has(id));
    let ligadas: ExtraTool[] = [];
    try {
      ligadas = await this.doCatalogo(esp);
    } catch (e) {
      this.h.registro.disparo(ctx.raiz, `MCP: ${e instanceof Error ? e.message : String(e)}`);
    }
    const nomes = new Set(ligadas.map((x) => x.tool.name));
    const tecnicas = !ids ? this.h.mcp() : ids.length ? this.h.mcp(ids) : [];
    return [...ligadas, ...tecnicas.filter((x) => !nomes.has(x.tool.name))];
  }

  /** O usuário ligou um servidor com o agente trabalhando: a ferramenta entrou na lista do laço depois da montagem. */
  private async mcpLigadoNoMeio(nome: string, esp: Especialista | undefined): Promise<ExtraTool | undefined> {
    if (!nome.startsWith("mcp__")) return undefined;
    return (await this.doCatalogo(esp).catch(() => [])).find((x) => x.tool.name === nome);
  }

  /** Dos servidores ligados, os que este agente pode usar: o catálogo diz para quem é (`para`), e o cabeçalho do especialista, o que ele usa. */
  private async doCatalogo(esp: Especialista | undefined): Promise<ExtraTool[]> {
    const todas = (await this.h.mcpChat?.ferramentas(esp?.id ?? "chefe")) ?? [];
    return esp ? todas.filter((x) => esp.mcp.some((id) => x.tool.name === `mcp__${id}` || x.tool.name.startsWith(`mcp__${id}__`))) : todas;
  }

  private async rodarExtra(x: ExtraTool, c: ToolCall, { ctx, ws, quem }: { ctx: MsgCtx; ws: Workspace; quem: string }, sig?: AbortSignal): Promise<string | ToolOutput> {
    try {
      return await x.run((c.arguments ?? {}) as Record<string, unknown>, {
        ...(sig ? { signal: sig } : {}),
        agent: quem,
        permissionMode: this.h.modoPermissao(),
        autorizar: async (a, d) => {
          // a mesma porta do bash: servidor de fora também grava, e o que ele muda pode nem estar na pasta
          const falta = d.reason === MCP_SO_LE ? undefined : faltaCombinar(ctx);
          if (falta) return { ok: false, humano: false, erro: `erro: antes ${falta}, só rodam ferramentas que leem` };
          const r = await ws.autorizar(c.name, a, d, sig);
          return { ok: r.ok, humano: r.by === "human", ...(r.erro ? { erro: r.erro } : {}) };
        },
      });
    } catch (e) {
      return `erro: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
}
