import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { AuditLog } from "../agent/permissions.js";
import type { Ajustes } from "../ajustes/index.js";
import { OPCOES_MCP } from "../conversa/cartoes.js";
import { Conversa, ESFORCOS, pedidoDaPessoa, type EscolhaModelo, type Esforco } from "../conversa/conversa.js";
import { carregarEspecialistas, grupoPadrao } from "../conversa/especialistas.js";
import { lerPagina } from "../conversa/ferramentas/web.js";
import { AprovacoesMcp, carregarCatalogoMcp, McpProjeto, type ServidorDoCatalogo } from "../conversa/mcp.js";
import { lerNivel, NIVEIS_PRONTOS, FALTA_NO_NIVEL, nivelAcima, niveisParaTela, TABELA_NIVEIS } from "../conversa/niveis.js";
import { hostDoProjeto } from "../conversa/projeto.js";
import type { RegistroConversa } from "../conversa/registro.js";
import { ACOES_TRABALHO, NIVEIS, type AcaoTrabalho, type CapacidadesDesktop, type CapacidadesWeb, type CartaoMcp, type EstadoTrabalho, type HostConversa, type Nivel, type RepositorioTrabalhos, type TrabalhoSalvo } from "../conversa/tipos.js";
import { acoesPossiveis } from "../conversa/trabalho.js";
import { limitesDoChat } from "../core/config.js";
import type { ContaDoMes } from "../core/conta-mes.js";
import type { Llm } from "../core/llm.js";
import type { ExtraTool } from "../core/session.js";
import type { ArmesConfig, PermissionMode } from "../core/types.js";
import { buscarNaWeb } from "../providers/busca-openrouter.js";
import { STATUS_CONVERSA, type Medicao } from "../tecnicas/metricas.js";
import { diffSnapshot } from "../workbench/git-snapshot.js";
import { loadProjectContext } from "../workbench/project-context.js";
import { nomeDoChefe } from "./chefe.js";
import { semConteudoDeSegredo } from "../agent/segredos.js";
import type { SnapshotOps } from "./manager.js";
import type { Ask, ProjectMessage, ProjectRow, ProjectStore } from "./store.js";
import { detectarComandos } from "./verificacao-projeto.js";

/** Busca na web do chat. A chave é lida a cada uso: tirada em Configurações, a ferramenta some. */
export interface BuscaDoChat {
  chave(): string | undefined;
  fetch?: typeof fetch;
}

/**
 * O que o ProjectManager faz pelo chat simples (projetos em modo `conversa`, src/conversa): uma `Conversa` por projeto,
 * o envio, a resposta aos cartões, a árvore das delegações e as medições. O gerenciador fica com os métodos públicos, que
 * só repassam para cá, e entrega o que é dele por `PortasConversa` (assim este arquivo não importa a classe dele).
 */
export interface PortasConversa {
  cfg: ArmesConfig;
  projects: ProjectStore;
  /** registro das delegações e histórico do agente principal */
  registro: RegistroConversa;
  /** trabalhos salvos: sobrevivem ao fechamento do app */
  trabalhos: RepositorioTrabalhos;
  /** a conta do mês, uma só no app inteiro */
  mes?: ContaDoMes;
  /** captura e leitura de páginas; ausente fora do app de desktop */
  desktop?: CapacidadesDesktop;
  /** ausente = sem web_buscar */
  busca?: BuscaDoChat;
  snapshot: SnapshotOps;
  bancadasDir: string;
  ajustes?: Ajustes;
  audit?: AuditLog;
  askTimeoutMs?: number;
  agentesDir?: string;
  userAgentesDir?: string;
  /** a fábrica muda quando a chave muda: sempre pela porta, nunca guardada */
  makeLlm(cfg?: ArmesConfig): Llm;
  now(): number;
  erro(msg: string, status?: number, codigo?: string): Error;
  /** o projeto, ou erro 404 */
  projeto(pid: string): ProjectRow;
  pasta(r: ProjectRow): string;
  garantirGitignore(dir: string): void;
  ferramentasMcp(pid: string, dir: string, ids?: string[]): ExtraTool[];
  /** há uma restauração de snapshot em andamento no projeto? */
  restaurando(pid: string): boolean;
  salvarMensagem(pid: string, m: ProjectMessage): void;
  fecharPergunta(pid: string, mid: string, escolha: string, nota?: string, texto?: string): void;
  emitir(pid: string, payload: Record<string, unknown> & { type: string }, persistir?: boolean): void;
  /** recalcula o estado do projeto e avisa a tela se mudou */
  atualizar(pid: string, forcar?: boolean): void;
  /** primeira atividade: o projeto sai do rascunho */
  ativar(r: ProjectRow): void;
  /** recusa (409) se o projeto chegou ao teto dele. Só ele: a conta do mês a conversa confere sozinha, para guardar o trabalho */
  checarTeto(r: ProjectRow): void;
  /** recusa (409) o que começa um gasto novo: o teto do projeto e o limite do mês */
  checarGasto(r: ProjectRow): void;
  /** de onde saiu o custo de um turno, no formato das medições */
  origemDoCusto(total: number, provedor: number, fonte?: string): Partial<Pick<Medicao, "custoProvedor" | "custoTabela" | "fonteCusto">>;
  /** resposta ao cartão de confiança da pasta aberta */
  responderConfianca(pid: string, resposta: string): void;
}

/** Nível e modelo escolhidos para uma mensagem (corpo de POST /messages). */
export interface EscolhasDaMensagem {
  modelo?: unknown;
  esforco?: unknown;
  nivel?: unknown;
  soNesta?: unknown;
  ultracode?: unknown;
}

/** respostas de cartão que só encerram: valem mesmo sem saldo (a pergunta do chefe pode ter opções com estes nomes) */
const NAO_GASTAM = new Set(["Parar", "Entregar como está"]);
/** botões que não chamam modelo */
export const ACOES_SEM_MODELO: readonly AcaoTrabalho[] = ["entregar", "parar", "simplificar"];
const MAX_TEXTO_DA_ACAO = 20_000;
/** começo do `ask.ref` do cartão aberto pela lista de servidores: quem o responde é o gerente, não a conversa */
const PEDIDO_MCP = "mcp-rota-";
/** o que o usuário leu no cartão e precisa continuar igual na hora do ok; o motivo e a marca de "nova" são só texto */
const oQueRoda = (c: CartaoMcp) => JSON.stringify([c.comando, c.origem, c.ferramentas.map((f) => [f.nome, f.descricao, f.soLeitura])]);

export class ConversasDoProjeto {
  private conversas = new Map<string, Conversa>();
  /** projetos já recuperados nesta abertura do app, e se algum trabalho deles esperava algo */
  private esperavam = new Map<string, boolean>();
  private readonly aprovacoes: AprovacoesMcp;
  /** servidores MCP de cada projeto; existem também sem conversa, porque a lista deles abre antes */
  private mcps = new Map<string, McpProjeto>();
  /** aprovações ainda ligando o servidor, e quantas vezes o projeto foi fechado (a que ficou para trás não avisa) */
  private ligando = new Map<string, Set<Promise<void>>>();
  private fechamentos = new Map<string, number>();
  /** projetos com o `fechar` ainda esperando: um ok dado nessa espera abriria um servidor que ninguém mais fecha */
  private emFechamento = new Map<string, number>();
  private catalogoAvisado = new Set<string>();

  constructor(private p: PortasConversa) {
    this.aprovacoes = new AprovacoesMcp(p.projects.conexao, () => p.now());
  }

  // As consultas abaixo não criam a conversa: projeto que ainda não falou nada responde como parado.

  ocupada(pid: string): boolean {
    return !!this.conversas.get(pid)?.estaOcupada;
  }

  estado(pid: string) {
    return this.conversas.get(pid)?.estado();
  }

  /** Para tudo na conversa do projeto; devolve quantas mensagens da fila foram descartadas. */
  parar(pid: string): number {
    return this.conversas.get(pid)?.parar().discarded ?? 0;
  }

  /** Fecha o que as conversas abertas deixaram rodando (processos, servidores MCP) e espera. Com `pid`, só a dele. */
  async fechar(pid?: string): Promise<void> {
    const quais = pid === undefined ? [...this.conversas.values()] : [this.conversas.get(pid)].filter((c) => c !== undefined);
    const comMcp = [...this.mcps].filter(([id]) => pid === undefined || id === pid);
    for (const [id] of comMcp) this.fechamentos.set(id, (this.fechamentos.get(id) ?? 0) + 1);
    const marcar = (n: number) => pid !== undefined && this.emFechamento.set(pid, (this.emFechamento.get(pid) ?? 0) + n);
    marcar(1);
    try {
      await Promise.allSettled([...quais.map((c) => c.fechar()), ...comMcp.map(([, m]) => m.fechar())]);
      // fechado o servidor, a aprovação em andamento acaba na hora; o banco só fecha depois dela
      await Promise.allSettled(comMcp.flatMap(([id]) => [...(this.ligando.get(id) ?? [])]));
    } finally {
      marcar(-1);
    }
  }

  /** O projeto foi excluído. */
  esquecer(pid: string) {
    this.conversas.delete(pid);
    this.esperavam.delete(pid);
    this.mcps.delete(pid);
    this.ligando.delete(pid);
  }

  /**
   * Uma vez por abertura do app, e antes de qualquer trabalho rodar aqui: depois disso, um trabalho vivo passaria por
   * interrompido. Diz se algum espera resposta ou um clique.
   */
  private esperaAlgo(pid: string): boolean {
    let espera = this.esperavam.get(pid);
    if (espera === undefined) {
      espera = this.p.trabalhos.recuperar(pid).length > 0;
      this.esperavam.set(pid, espera);
    }
    return espera;
  }

  /** O projeto apareceu na tela: os cartões dos trabalhos que esperam voltam. Sem nada esperando, não cria a conversa. */
  abrir(pid: string) {
    if (this.esperaAlgo(pid)) this.conversa(pid);
  }

  /** Chat simples do projeto (modo `conversa`, src/conversa): uma instância por projeto, criada no primeiro uso. */
  conversa(pid: string): Conversa {
    const pronta = this.conversas.get(pid);
    if (pronta) return pronta;
    const espera = this.esperaAlgo(pid);
    const aj = this.p.ajustes;
    const row = () => this.p.projects.getProject(pid) ?? this.p.projeto(pid);
    const dir = () => this.p.pasta(row());
    const conv = new Conversa(
      hostDoProjeto({
        projeto: pid,
        dir,
        tipo: () => row().kind,
        nomeChefe: () => nomeDoChefe(row().name),
        modoPermissao: () => this.modoDe(row()),
        nivel: () => {
          const { nivel, verificacao } = row();
          // os dois dizem o mesmo (rota antiga grava os dois): vai o nome antigo, que é o que as conferências de hoje comparam
          return nivel && nivel !== lerNivel(verificacao) ? nivel : (verificacao ?? nivel ?? "medio");
        },
        conselho: () => row().chefe?.conselho === true,
        memoria: () => {
          const r = row();
          const mem = loadProjectContext(this.p.pasta(r), { maxChars: 4000 }).block;
          const ins = r.chefe?.instrucoes ? `Instruções do usuário para este projeto:\n${r.chefe.instrucoes}` : "";
          return [mem, ins].filter(Boolean).join("\n\n") || undefined;
        },
        cfg: (alvo) => {
          const base = this.p.ajustes?.cfgPara(this.p.cfg, alvo) ?? this.p.cfg;
          return { ...base, stop: limitesDoChat(base.stop, this.p.ajustes?.limites().execucaoUsd) };
        },
        makeLlm: (cfg) => this.p.makeLlm(cfg),
        agentesDirs: this.pastasDosAgentes(),
        skillsDirs: [...(this.p.agentesDir ? [join(this.p.agentesDir, "skills")] : []), join(this.p.bancadasDir, "ecc", "skills"), ...(this.p.userAgentesDir ? [join(this.p.userAgentesDir, "skills")] : [])],
        mcp: (ids) => this.p.ferramentasMcp(pid, dir(), ids),
        snapshot: async (label) => {
          try {
            this.p.garantirGitignore(dir());
            const s = await this.p.snapshot.create(dir(), label);
            return s.ok ? s.id : undefined;
          } catch {
            return undefined;
          }
        },
        diff: async (id) => {
          const d = await (this.p.snapshot.diff ?? diffSnapshot)(dir(), id).catch(() => undefined);
          return d?.ok ? semConteudoDeSegredo(d.patch) : undefined;
        },
        comandosDeTeste: () => {
          const { tipos, testes } = detectarComandos(dir()).comandos;
          return [tipos, testes].map((c) => c?.trim()).filter((c): c is string => !!c);
        },
        tetoAtingido: () => {
          try {
            this.p.checarTeto(row());
            return undefined;
          } catch (e) {
            return (e as Error).message;
          }
        },
        registro: this.p.registro,
        trabalhos: this.p.trabalhos,
        // o mesmo banco dos trabalhos: a próxima abertura do app acha aqui os processos que sobraram de uma queda
        bancoDeProcessos: this.p.projects.conexao,
        compararTestes: true,
        conferenciaLiberada: (impressao) => row().comandosAprovadosHash === impressao,
        liberarConferencia: (impressao) => {
          const r = row();
          r.comandosAprovadosHash = impressao;
          this.p.projects.updateProject(r);
        },
        agora: () => this.p.now(),
        ...(this.p.mes ? { mes: this.p.mes } : {}),
        ...(this.p.desktop ? { desktop: this.p.desktop } : {}),
        web: this.web(pid),
        mcpChat: this.mcp(pid),
        ...(aj ? { segundoRevisor: () => aj.segundoRevisor() } : {}),
        ...(this.p.agentesDir ? { textosDoChefe: join(this.p.agentesDir, "_chefe") } : {}),
        ...(aj ? { modeloDoChefe: () => aj.modeloDoChefe(), preco: (id: string) => aj.precoDe(id), veImagem: (id: string) => aj.veImagem(id) } : {}),
        ...(this.p.audit ? { audit: this.p.audit } : {}),
        ...(this.p.askTimeoutMs !== undefined ? { askTimeoutMs: this.p.askTimeoutMs } : {}),
        mensagem: (m) => {
          // o cartão do Chefe toma o lugar do que a lista abriu para o mesmo servidor
          if (m.ask?.mcp) this.fecharPedidos(pid, m.ask.mcp.servidor);
          const antes = this.p.projects.getMessage(pid, m.id);
          const { limite, plano, mcp, ultracode } = m.ask ?? {};
          const ask: Ask | undefined = m.ask
            ? { q: m.ask.q, opts: m.ask.opts, picked: null, kind: m.ask.kind, ref: m.ask.id, pending: true, ...(m.ask.livre ? { livre: true } : {}), ...(m.ask.recomendada ? { recomendada: m.ask.recomendada } : {}), ...(m.quem ? { quem: m.quem.nome } : {}), ...(limite ? { limite } : {}), ...(plano ? { plano } : {}), ...(mcp ? { mcp } : {}), ...(ultracode ? { ultracode } : {}), ...(m.ask.explica ? { explica: m.ask.explica } : {}), ...(m.ask.prazoMin ? { prazoMin: m.ask.prazoMin } : {}) }
            : antes?.ask;
          this.p.salvarMensagem(pid, {
            id: m.id,
            from: m.from,
            t: m.t,
            ts: antes?.ts ?? this.p.now(),
            ...(m.quem ? { quem: m.quem } : {}),
            ...(m.system ? { system: true } : {}),
            ...(m.queued ? { queued: true } : {}),
            ...(m.discarded ? { discarded: true } : {}),
            ...(m.entendida ? { entendida: m.entendida } : {}),
            ...(m.anexos?.length ? { anexos: m.anexos } : {}),
            ...(m.nivel ? { nivel: m.nivel } : {}),
            ...(m.soNesta ? { soNesta: true } : {}),
            ...(m.trabalho ? { trabalho: m.trabalho } : {}),
            ...(m.recibo ? { recibo: m.recibo } : {}),
            ...(m.contrato ? { contrato: m.contrato } : {}),
            ...(m.acoes?.length ? { acoes: m.acoes } : {}),
            ...(ask ? { ask } : {}),
          });
          if (m.from === "ai") this.p.atualizar(pid);
        },
        fecharCartao: (id, escolha, nota, texto) => this.p.fecharPergunta(pid, id, escolha, nota, texto),
        evento: (e) => this.p.emitir(pid, e, e.type === "tool" || e.type === "narration"),
        custo: (c) => this.medirAgenteConversa(pid, c),
        terminou: () => this.p.atualizar(pid, true),
        avisarErro: (erro) => this.p.salvarMensagem(pid, { id: randomUUID(), from: "ai", system: true, t: `Um arquivo de especialista foi ignorado: ${erro}`, ts: this.p.now() }),
      }),
    );
    this.conversas.set(pid, conv);
    if (espera) conv.retomar();
    return conv;
  }

  private pastasDosAgentes() {
    return [
      ...(this.p.agentesDir ? [{ dir: this.p.agentesDir, origem: "armes" as const }] : []),
      ...(this.p.userAgentesDir ? [{ dir: this.p.userAgentesDir, origem: "usuario" as const }] : []),
    ];
  }

  private modoDe(r: ProjectRow): PermissionMode {
    return r.pastaConfiavel === false ? "plan" : r.permissionMode;
  }

  // ---------------------------------------------------------------- web

  private web(pid: string): CapacidadesWeb {
    // a chave é da OpenRouter: com outro provedor, o modelo leve só serve se o perfil dela disser qual é
    const modelo = () => {
      const cfg = this.p.ajustes?.cfgPara(this.p.cfg) ?? this.p.cfg;
      return cfg.provider === "openrouter" ? cfg.tiers.light.model : cfg.providers?.openrouter?.tiers?.light?.model;
    };
    const pronta = () => {
      const chave = this.p.busca?.chave();
      const id = chave ? modelo() : undefined;
      return chave && id ? { chave, id } : undefined;
    };
    const buscar: NonNullable<CapacidadesWeb["buscar"]> = async (consulta, o) => {
      // lida de novo aqui: a chave pode ter saído depois de a ferramenta ser montada
      const k = pronta();
      if (!k) throw new Error("a busca na web precisa de uma chave da OpenRouter");
      const preco = this.p.ajustes?.precoDe(k.id);
      return buscarNaWeb(k.chave, consulta, { ...o, modelo: k.id, projeto: pid, ...(preco ? { preco } : {}), ...(this.p.mes ? { mes: this.p.mes } : {}), ...(this.p.busca?.fetch ? { fetch: this.p.busca.fetch } : {}) });
    };
    return {
      ler: (url, signal) => lerPagina(url, signal ? { signal } : {}),
      get buscar() {
        return pronta() ? buscar : undefined;
      },
    };
  }

  // ---------------------------------------------------------------- MCP

  private catalogoMcp(pid: string): ServidorDoCatalogo[] {
    const { servidores, erros } = carregarCatalogoMcp(this.pastasDosAgentes().map((a) => join(a.dir, "mcp", "catalogo.yaml")));
    for (const erro of erros) {
      if (this.catalogoAvisado.has(erro)) continue;
      this.catalogoAvisado.add(erro);
      this.aviso(pid, `Um servidor MCP do catálogo foi ignorado: ${erro}`);
    }
    return servidores;
  }

  private mcp(pid: string): McpProjeto {
    const pronto = this.mcps.get(pid);
    if (pronto) return pronto;
    const row = () => this.p.projects.getProject(pid) ?? this.p.projeto(pid);
    const novo: McpProjeto = new McpProjeto({
      projeto: pid,
      dir: () => this.p.pasta(row()),
      aprovacoes: this.aprovacoes,
      catalogo: () => this.catalogoMcp(pid),
      modo: () => this.modoDe(row()),
      mudou: () => this.p.emitir(pid, { type: "mcp", ts: this.p.now(), servidores: novo.listar() }, false),
    });
    this.mcps.set(pid, novo);
    return novo;
  }

  private aviso(pid: string, t: string) {
    this.p.salvarMensagem(pid, { id: randomUUID(), from: "ai", system: true, t, ts: this.p.now() });
  }

  servidoresMcp(pid: string) {
    this.p.projeto(pid);
    return { servidores: this.mcp(pid).listar() };
  }

  /** Botão da lista de servidores. Pedir só abre o cartão: quem liga é o ok dado nele. */
  acaoMcp(pid: string, servidor: string, acao: unknown) {
    const row = this.p.projeto(pid);
    if (acao !== "pedir" && acao !== "desligar") throw this.p.erro("ação desconhecida: use pedir ou desligar");
    const mcp = this.mcp(pid);
    const s = mcp.listar().find((x) => x.servidor.id === servidor);
    if (!s) throw this.p.erro("servidor MCP desconhecido", 404);
    const doChefe = this.pedidosAbertos(pid, servidor).find((m) => !m.ask!.ref!.startsWith(PEDIDO_MCP));
    if (acao === "desligar") {
      // o pedido do Chefe é respondido, e não só fechado: ele está esperando
      if (doChefe) this.conversas.get(pid)?.responder(doChefe.id, [OPCOES_MCP[1]], "");
      this.fecharPedidos(pid, servidor);
      mcp.desligar(servidor);
      this.p.atualizar(pid);
      return { ok: true, servidores: mcp.listar() };
    }
    if (this.modoDe(row) === "plan") throw this.p.erro("no modo planejar nenhum servidor MCP roda", 409);
    if (s.estado === "ligado" || s.estado === "ligando") throw this.p.erro(s.estado === "ligado" ? "este servidor já está ligado" : "este servidor já está ligando", 409);
    // um cartão por servidor: o do Chefe já pergunta o mesmo, e outro tiraria a validade dele
    if (doChefe) return { ok: true, messageId: doChefe.id };
    return { ok: true, messageId: this.abrirPedido(pid, mcp, servidor, "Você pediu na lista de servidores.") };
  }

  /** Um cartão aberto por servidor: o de antes sai, senão o usuário poderia responder o que já não vale. */
  private abrirPedido(pid: string, mcp: McpProjeto, servidor: string, motivo: string): string {
    const c = mcp.cartao(servidor, motivo);
    if ("erro" in c) throw this.p.erro("servidor MCP desconhecido", 404);
    this.fecharPedidos(pid, servidor);
    const id = `${PEDIDO_MCP}${randomUUID()}`;
    this.p.salvarMensagem(pid, { id, from: "ai", t: `Pedido para ligar o servidor ${c.nome}. Nada roda antes do seu ok.`, ts: this.p.now(), ask: { q: `Ligar o servidor ${c.nome}?`, opts: [...OPCOES_MCP], picked: null, kind: "mcp", ref: id, pending: true, mcp: c } });
    this.p.atualizar(pid);
    return id;
  }

  /** Cartões deste servidor à espera de resposta: o da lista e, se o Chefe estiver esperando agora, o dele. */
  private pedidosAbertos(pid: string, servidor: string): ProjectMessage[] {
    const conv = this.conversas.get(pid);
    return this.p.projects.messages(pid, 300).filter((m) => m.ask && !m.ask.picked && m.ask.mcp?.servidor === servidor && (m.ask.ref?.startsWith(PEDIDO_MCP) || (m.ask.ref && conv?.esperaCartao(m.ask.ref))));
  }

  private fecharPedidos(pid: string, servidor: string) {
    for (const m of this.pedidosAbertos(pid, servidor)) if (m.ask!.ref!.startsWith(PEDIDO_MCP)) this.p.fecharPergunta(pid, m.id, "—");
  }

  private responderPedido(pid: string, m: ProjectMessage, cartao: CartaoMcp, escolha: string, marcados: string[]) {
    if (escolha !== m.ask!.opts[0]) {
      this.p.fecharPergunta(pid, m.id, escolha);
      this.p.atualizar(pid);
      return { ok: true };
    }
    if (this.p.restaurando(pid)) throw this.p.erro("restaurando um snapshot do projeto: tente de novo em instantes", 409);
    if (this.emFechamento.get(pid)) throw this.p.erro("o projeto está sendo fechado: tente de novo em instantes", 409);
    const mcp = this.mcp(pid);
    // o ok vale para o cartão que `mcp` abriu por último; aberto de novo agora, só segue se disser o mesmo que o usuário leu
    const agora = mcp.cartao(cartao.servidor, "");
    if ("erro" in agora || oQueRoda(agora) !== oQueRoda(cartao)) {
      this.p.fecharPergunta(pid, m.id, "—", "o que o servidor roda ou oferece mudou depois que o pedido abriu; nada rodou");
      this.p.atualizar(pid);
      throw this.p.erro("este pedido não vale mais: o servidor mudou. Peça para ligar de novo", 409);
    }
    this.p.fecharPergunta(pid, m.id, escolha);
    const vez = this.fechamentos.get(pid);
    const atual = () => this.fechamentos.get(pid) === vez && this.mcps.get(pid) === mcp;
    // abrir o servidor pode levar minutos (o npx baixa o pacote): a resposta da rota não espera
    const p: Promise<void> = mcp
      .aprovar(cartao.servidor, marcados)
      .then((s) => {
        if (!atual()) return;
        if (s.estado === "mudou") this.abrirPedido(pid, mcp, cartao.servidor, "A lista que o servidor anunciou não é a do cartão anterior.");
        else this.aviso(pid, s.estado === "ligado" ? `Servidor ${cartao.nome} ligado.` : `O servidor ${cartao.nome} não ligou. ${s.detalhe ?? ""}`.trim());
      })
      .catch((e: Error) => {
        if (atual()) this.aviso(pid, `O servidor ${cartao.nome} não ligou. ${e.message}`);
      })
      .finally(() => this.ligando.get(pid)?.delete(p));
    let lista = this.ligando.get(pid);
    if (!lista) this.ligando.set(pid, (lista = new Set()));
    lista.add(p);
    this.p.atualizar(pid);
    return { ok: true };
  }

  // ---------------------------------------------------------------- nível

  /** Nível pedido pela tela, só com o nome novo. `atual`: o do projeto, que continua valendo mesmo ainda bloqueado no seletor. */
  nivelPedido(v: unknown, atual?: Nivel): Nivel {
    const n = NIVEIS.find((x) => x === v);
    if (!n) throw this.p.erro(`nível desconhecido: use ${NIVEIS.join(", ")}`);
    if (n !== atual && !NIVEIS_PRONTOS.includes(n)) throw this.p.erro(`O nível ${TABELA_NIVEIS[n].nome} não pode ser escolhido. ${FALTA_NO_NIVEL[n] ?? "Ainda não está pronto nesta versão."}`, 409, "nivel-bloqueado");
    return n;
  }

  /** O que a tela precisa para o seletor de nível, os botões e o @especialista (GET /api/projects/:id). */
  paraTela(r: ProjectRow) {
    const { lista } = carregarEspecialistas(this.pastasDosAgentes());
    const desligados = new Set(this.estado(r.id)?.desligados ?? []);
    const semBusca = !this.web(r.id).buscar;
    const motivo = (e: (typeof lista)[number]) =>
      desligados.has(e.id)
        ? "Falhou nesta conversa e foi desligado."
        : e.exige.includes("capturar_tela") && !this.p.desktop
          ? "Precisa do aplicativo de desktop para ver a tela."
          : e.exige.includes("web_buscar") && semBusca
            ? "Precisa da chave da OpenRouter para buscar na web."
            : undefined;
    const segundo = this.p.ajustes?.segundoRevisor();
    return {
      nivel: lerNivel(r.nivel ?? r.verificacao),
      niveis: niveisParaTela(segundo ? { segundoRevisor: segundo.ligado && !segundo.falta } : {}),
      especialistas: lista
        .filter((e) => !e.tipos || e.tipos.includes(r.kind))
        .map((e) => {
          const m = motivo(e);
          return { id: e.id, nome: e.nome, papel: e.papel, grupo: grupoPadrao(e), aPartirDe: e.aPartirDe, quandoUsar: e.quandoUsar, disponivel: !m, ...(m ? { motivo: m } : {}) };
        }),
      podeCapturar: !!this.p.desktop,
    };
  }

  // ---------------------------------------------------------------- trabalhos

  private trabalhoSalvo(pid: string, tid: string): TrabalhoSalvo {
    if (this.p.projeto(pid).modo === "conversa") this.esperaAlgo(pid);
    const t = this.p.trabalhos.ler(pid, tid);
    if (!t) throw this.p.erro("trabalho não encontrado", 404);
    return t;
  }

  /** Um trabalho, sem o contexto do laço (interno, e pode ser grande). */
  trabalho(pid: string, tid: string): Omit<TrabalhoSalvo, "ctx"> {
    const { ctx: _, ...resto } = this.trabalhoSalvo(pid, tid);
    return resto;
  }

  /** Botão de um trabalho. O saldo é conferido no clique: a tela pode estar velha. */
  acaoTrabalho(pid: string, tid: string, body: { acao?: unknown; texto?: unknown }) {
    const acao = ACOES_TRABALHO.find((a) => a === body.acao);
    if (!acao) throw this.p.erro(`ação desconhecida: use ${ACOES_TRABALHO.join(", ")}`);
    if (body.texto !== undefined && typeof body.texto !== "string") throw this.p.erro("texto precisa ser texto");
    const texto = body.texto?.trim();
    if (texto && texto.length > MAX_TEXTO_DA_ACAO) throw this.p.erro(`texto longo demais (máximo ${MAX_TEXTO_DA_ACAO} caracteres)`, 413);
    const t = this.trabalhoSalvo(pid, tid);
    if (!ACOES_SEM_MODELO.includes(acao) && this.p.restaurando(pid)) throw this.p.erro("restaurando um snapshot do projeto: tente de novo em instantes", 409);
    if (acoesPossiveis(t, { nivelAcima: nivelAcima(t.nivel), areaSensivel: true }).some((b) => b.acao === acao && b.precisaDeSaldo)) this.p.checarGasto(this.p.projeto(pid));
    const comBotoes = this.p.projects.messages(pid).filter((m) => m.trabalho === tid && m.acoes?.length);
    const r = this.conversa(pid).agir(tid, acao, texto ? { texto } : {});
    if (!r.ok) throw this.p.erro(r.motivo, 409);
    // aceita: os botões de antes saem, senão a tela os religa. Os que a própria ação trocou ficam
    for (const m of comBotoes) {
      const { acoes, ...semBotoes } = this.p.projects.getMessage(pid, m.id) ?? m;
      if (JSON.stringify(acoes) === JSON.stringify(m.acoes)) this.p.salvarMensagem(pid, semBotoes);
    }
    this.p.atualizar(pid);
    return { ok: true };
  }

  /** Resposta a um cartão do chat simples (pergunta do principal, de um especialista em conversa direta, ou permissão). */
  decidirConversa(pid: string, messageId: unknown, escolhas: string[], texto: string, marcados?: unknown, exigeModelo?: () => void) {
    if (marcados !== undefined && (!Array.isArray(marcados) || marcados.some((x) => typeof x !== "string"))) throw this.p.erro("marcados precisa ser uma lista de ids");
    const conv = this.conversa(pid);
    const abertas = this.p.projects.messages(pid, 300).filter((m) => m.ask && !m.ask.picked);
    const m = typeof messageId === "string" ? this.p.projects.getMessage(pid, messageId) : abertas[abertas.length - 1];
    if (!m?.ask) throw this.p.erro("não há pergunta aberta", 404);
    if (m.ask.picked) throw this.p.erro("essa pergunta já foi respondida", 409);
    if (!escolhas.length && !(texto && m.ask.livre)) throw this.p.erro(m.ask.livre ? "escolha uma opção ou escreva a resposta" : "escolha uma opção");
    const fora = escolhas.filter((x) => !m.ask!.opts.includes(x));
    if (fora.length) throw this.p.erro(`resposta fora das opções: ${m.ask.opts.join(", ")}`);
    if (m.ask.kind === "plano" && m.ask.plano) this.conferirPlano(pid, conv, m, (marcados ?? []) as string[]);
    if (m.ask.kind === "mcp") {
      // nada ligado sem o usuário ter dito o quê
      if (escolhas[0] === m.ask.opts[0] && !(marcados as string[] | undefined)?.length) throw this.p.erro("marque ao menos uma ferramenta para ligar o servidor");
      if (m.ask.ref?.startsWith(PEDIDO_MCP) && m.ask.mcp) return this.responderPedido(pid, m, m.ask.mcp, escolhas[0], (marcados ?? []) as string[]);
    }
    if (m.ask.ref === "confiar-pasta") {
      // cartão de confiança da pasta aberta: não é da conversa, vale o mesmo que no fluxo de bancadas
      this.p.fecharPergunta(pid, m.id, escolhas[0] ?? "");
      this.p.responderConfianca(pid, escolhas[0] ?? "");
      this.p.atualizar(pid);
      return { ok: true };
    }
    // a resposta começa uma execução nova: as mesmas travas de uma mensagem digitada, com o cartão ainda aberto
    // o plano e o ok do ultracode contam pelo tipo: o trabalho que eles soltam é pago, seja como o cartão estiver aberto
    const doMaximo = m.ask.kind === "plano" || m.ask.kind === "ultracode";
    if ((doMaximo || conv.abreExecucao(m.ask.ref ?? m.id, m.ask.kind)) && (m.ask.kind === "question" || !NAO_GASTAM.has(escolhas[0]))) {
      exigeModelo?.();
      if (this.p.restaurando(pid)) throw this.p.erro("restaurando um snapshot do projeto: tente de novo em instantes", 409);
      this.p.checarGasto(this.p.projeto(pid));
    }
    if (!conv.responder(m.ask.ref ?? m.id, escolhas, texto, marcados ? { marcados: marcados as string[] } : undefined)) {
      // o ok de um plano ou de um lote nunca some calado: sem quem o espere, o cartão fica como está
      if (doMaximo) throw this.p.erro("este cartão não está esperando resposta agora", 409);
      // cartão de uma execução que já acabou (app reaberto): fecha e, se for pergunta, manda a resposta como mensagem
      this.p.fecharPergunta(pid, m.id, escolhas[0] ?? "Outra resposta", undefined, texto || undefined);
      if (m.ask.kind === "mcp" && escolhas[0] === m.ask.opts[0]) {
        this.p.atualizar(pid);
        throw this.p.erro("este pedido não vale mais: peça para ligar de novo", 409);
      }
      if (m.ask.kind === "question") conv.enviar(`Resposta à pergunta “${m.ask.q}”: ${[escolhas[0], texto].filter(Boolean).join(". ")}`);
    }
    this.p.atualizar(pid);
    return { ok: true };
  }

  /**
   * O ok vale para o plano que o usuário leu: cartão de uma versão antiga sai sem resposta, e id que não está no plano é erro
   * antes de o cartão fechar. Quem entra ou não, e se está disponível, é a conversa que aplica (`aplicarAprovacao`).
   */
  private conferirPlano(pid: string, conv: Conversa, m: ProjectMessage, marcados: string[]) {
    const lido = m.ask!.plano!;
    const t = m.trabalho ? conv.trabalho(m.trabalho) : undefined;
    if (!t?.plano || t.plano.versao !== lido.versao || t.estado === "concluido" || t.estado === "nao_concluido") {
      this.p.fecharPergunta(pid, m.id, "—", "este plano não vale mais; nada foi aprovado");
      this.p.atualizar(pid);
      throw this.p.erro("este plano não vale mais: responda o mais novo da conversa", 409);
    }
    if (t.estado !== "esperando_plano") throw this.p.erro("este plano não está esperando resposta", 409);
    const estranhos = marcados.filter((id) => !lido.equipe.some((e) => e.id === id));
    if (estranhos.length) throw this.p.erro(`não estão neste plano: ${estranhos.map((x) => x.slice(0, 40)).join(", ")}`);
  }

  /** Árvore das delegações do chat simples (uma raiz por mensagem do usuário, os especialistas embaixo). */
  delegacoes(pid: string, limite?: unknown) {
    const r = this.p.projeto(pid);
    // abrir a conversa fecha os nós que ficaram "rodando" quando o app fechou no meio
    const conv = r.modo === "conversa" ? this.conversa(pid) : undefined;
    const n = typeof limite === "string" ? Number(limite) : typeof limite === "number" ? limite : 200;
    return {
      modo: r.modo ?? "bancadas",
      arvore: this.comTrabalho(pid, this.p.registro.arvore(pid, Number.isFinite(n) && n > 0 ? Math.min(1000, n) : 200)),
      // tamanho do histórico do principal (o que vai em toda mensagem nova): a medição vê se delegar alivia o contexto
      historicoChars: JSON.stringify(this.p.registro.historico(pid)).length,
      // nome e papel de cada especialista, para a tela (o registro guarda só o id)
      agentes: conv?.nomesDosEspecialistas() ?? {},
      ...(conv ? { estado: conv.estado() } : {}),
    };
  }

  /**
   * Em cada raiz, o pedido da pessoa e em que pé está o trabalho dele: a volta por um botão começa com um texto do app. Só a última
   * execução de cada trabalho diz o estado; as de antes dizem que ele continuou. Medição não tem trabalho.
   */
  private comTrabalho<T extends { mensagem: string }>(pid: string, raizes: T[]): (T & { titulo?: string; trabalho?: EstadoTrabalho; emParte?: true; continuou?: true })[] {
    const de = new Map(this.p.trabalhos.listar(pid, 200).flatMap((t) => t.mensagens.map((m) => [m, t] as const)));
    return raizes.map((r) => {
      const t = de.get(r.mensagem);
      return t ? { ...r, titulo: pedidoDaPessoa(t), ...(t.mensagens.at(-1) === r.mensagem ? { trabalho: t.estado, ...(t.recibo?.emParte ? { emParte: true as const } : {}) } : { continuou: true as const }) } : r;
    });
  }

  /** Medição de um especialista sozinho (bench/conversa): só em projetos no modo conversa. */
  medirEspecialista(pid: string, pedido: Record<string, unknown>) {
    if (this.p.projeto(pid).modo !== "conversa") throw this.p.erro("a medição de especialistas roda em projetos no modo conversa", 409);
    return this.conversa(pid).medirEspecialista(pedido);
  }

  /** Para um especialista do chat simples (o principal e os outros seguem). */
  pararAgente(pid: string, id: unknown) {
    this.p.projeto(pid);
    if (typeof id !== "string" || !id) throw this.p.erro("informe o id do agente");
    if (!this.conversas.get(pid)?.pararAgente(id)) throw this.p.erro("esse agente não está rodando", 404);
    return { ok: true };
  }

  /** Medição de um turno de um agente do chat simples (tela de Medições e custo do projeto). */
  private medirAgenteConversa(pid: string, c: Parameters<HostConversa["custo"]>[0]) {
    const aj = this.p.ajustes;
    if (c.custoUsd > 0 || c.input + c.output > 0) this.p.atualizar(pid);
    if (!aj || !(c.custoUsd > 0 || c.input + c.output > 0)) return;
    const run = `conversa-${randomUUID()}`;
    const ts = this.p.now();
    const cacheRead = c.cacheRead ?? 0;
    const cacheWrite = c.cacheWrite ?? 0;
    // o turno conta o cache à parte; nas medições a entrada inclui o que veio dele
    const tokens = { tokensInput: c.input + cacheRead + cacheWrite, tokensOutput: c.output, cacheRead, cacheWrite };
    const origem = this.p.origemDoCusto(c.custoUsd, c.fonte === "provider" ? c.custoUsd : 0, c.fonte);
    aj.registrar({ run, origem: "chat", projeto: pid, modelo: c.modelo, custo: c.custoUsd, ...origem, sucesso: true, turnos: c.turnos, status: STATUS_CONVERSA, gatilho: "chefe", tecnicas: [], ts, ...tokens });
    aj.metricas.registrarAgente({ runId: run, projeto: pid, agente: c.agente, papel: c.papel, modelo: c.modelo, gatilho: "chefe", custo: c.custoUsd, custoTabela: origem.custoTabela ?? 0, turnos: c.turnos, ts, ...tokens });
  }

  /** Mensagem do usuário num projeto em modo `conversa`. Quem chama (ProjectManager.send) já conferiu texto, teto e restauração. */
  enviar(pid: string, text: string, e: EscolhasDaMensagem, ax?: { caminhos: string[]; images: { data: string; mimeType: string }[] }) {
    // tudo conferido antes de gravar o nível: recusada, a mensagem não deixa rastro
    const row = this.p.projeto(pid);
    const escolha = this.escolhaDoChat(e.modelo, e.esforco);
    for (const k of ["soNesta", "ultracode"] as const) if (e[k] !== undefined && typeof e[k] !== "boolean") throw this.p.erro(`${k} precisa ser true ou false`);
    const nivel = e.nivel === undefined || e.nivel === null ? undefined : this.nivelPedido(e.nivel, lerNivel(row.nivel ?? row.verificacao));
    const chefe = escolha?.modelo ? undefined : this.p.ajustes?.modeloDoChefe();
    if (chefe && "motivo" in chefe) throw this.p.erro(chefe.motivo, 409, "sem-modelo");
    if (nivel && !e.soNesta) {
      row.nivel = nivel;
      this.p.projects.updateProject(row);
    }
    this.p.ativar(row);
    const r = this.conversa(pid).enviar(text, {
      ...(escolha ? { escolha } : {}), ...(nivel ? { nivel } : {}), ...(nivel && e.soNesta ? { soNesta: true } : {}), ...(e.ultracode ? { ultracode: true } : {}), ...(ax?.images.length ? { imagens: ax.images.map((i) => ({ type: "image" as const, data: i.data, mimeType: i.mimeType })) } : {}), ...(ax?.caminhos.length ? { anexos: ax.caminhos } : {}) });
    // a tela não oferece a caixa nesses níveis; se o pedido chega assim mesmo, o usuário não pode achar que a lista rodou
    if (e.ultracode && !r.resposta && !TABELA_NIVEIS[nivel ?? lerNivel(row.nivel ?? row.verificacao)].ultracode) this.aviso(pid, "“Muitos itens iguais” funciona a partir do Alto. Este pedido segue sem a lista.");
    this.p.atualizar(pid);
    return { ok: true, ...(r.queued ? { queued: true, position: r.position } : {}), ...(r.resposta ? { resposta: true } : {}) };
  }

  /** Modelo e esforço escolhidos na caixa de texto do chat simples. O modelo precisa estar no catálogo (GET /api/settings). */
  private escolhaDoChat(modelo: unknown, esforco: unknown): EscolhaModelo | undefined {
    if ((modelo === undefined || modelo === null) && (esforco === undefined || esforco === null)) return undefined;
    if (modelo !== undefined && modelo !== null) {
      if (typeof modelo !== "string" || !modelo.trim()) throw this.p.erro("modelo precisa ser o id de um modelo do catálogo");
      const cat = this.p.ajustes?.modelosDoCatalogo();
      if (cat && !cat.some((m) => m.id === modelo)) throw this.p.erro(`modelo fora do catálogo: ${modelo}`);
    }
    if (esforco !== undefined && esforco !== null && !(ESFORCOS as readonly unknown[]).includes(esforco)) throw this.p.erro(`esforço precisa ser um destes: ${ESFORCOS.join(", ")}`);
    return { ...(typeof modelo === "string" ? { modelo } : {}), ...(typeof esforco === "string" ? { esforco: esforco as Esforco } : {}) };
  }

  /** Estado do chat simples em números (ocupado, tarefas, especialistas trabalhando), para o chat global e o resumo. */
  resumoDaConversa(pid: string) {
    const e = this.conversas.get(pid)?.estado();
    return {
      ocupada: !!e?.ocupada,
      tarefas: e?.tarefas.length ?? 0,
      feitas: e?.tarefas.filter((t) => t.estado === "feito").length ?? 0,
      especialistas: e?.agentes.filter((a) => a.estado === "working").length ?? 0,
    };
  }
}
