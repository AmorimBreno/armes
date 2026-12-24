import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { AuditLog } from "../agent/permissions.js";
import type { Ajustes } from "../ajustes/index.js";
import { Conversa, ESFORCOS, type EscolhaModelo, type Esforco } from "../conversa/conversa.js";
import { hostDoProjeto } from "../conversa/projeto.js";
import type { RegistroConversa } from "../conversa/registro.js";
import { limitesDoChat } from "../core/config.js";
import type { Llm } from "../core/llm.js";
import type { ExtraTool } from "../core/session.js";
import type { ArmesConfig } from "../core/types.js";
import { STATUS_CONVERSA } from "../tecnicas/metricas.js";
import { diffSnapshot } from "../workbench/git-snapshot.js";
import { loadProjectContext } from "../workbench/project-context.js";
import { nomeDoChefe } from "./chefe.js";
import type { SnapshotOps } from "./manager.js";
import type { Ask, ProjectMessage, ProjectRow, ProjectStore } from "./store.js";
import { detectarComandos } from "./verificacao-projeto.js";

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
  erro(msg: string, status?: number): Error;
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
  /** recusa (409) se o projeto chegou ao teto de gasto */
  checarTeto(r: ProjectRow): void;
  /** resposta ao cartão de confiança da pasta aberta */
  responderConfianca(pid: string, resposta: string): void;
}

export class ConversasDoProjeto {
  private conversas = new Map<string, Conversa>();

  constructor(private p: PortasConversa) {}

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

  /** Fecha o que as conversas abertas deixaram rodando (processos, servidores MCP) e espera. */
  async fechar(): Promise<void> {
    await Promise.allSettled([...this.conversas.values()].map((c) => c.fechar()));
  }

  /** O projeto foi excluído. */
  esquecer(pid: string) {
    this.conversas.delete(pid);
  }

  /** Chat simples do projeto (modo `conversa`, src/conversa): uma instância por projeto, criada no primeiro uso. */
  conversa(pid: string): Conversa {
    const pronta = this.conversas.get(pid);
    if (pronta) return pronta;
    const row = () => this.p.projects.getProject(pid) ?? this.p.projeto(pid);
    const dir = () => this.p.pasta(row());
    const conv = new Conversa(
      hostDoProjeto({
        projeto: pid,
        dir,
        tipo: () => row().kind,
        nomeChefe: () => nomeDoChefe(row().name),
        modoPermissao: () => (row().pastaConfiavel === false ? "plan" : row().permissionMode),
        nivel: () => row().verificacao ?? "equilibrada",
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
        agentesDirs: [
          ...(this.p.agentesDir ? [{ dir: this.p.agentesDir, origem: "armes" as const }] : []),
          ...(this.p.userAgentesDir ? [{ dir: this.p.userAgentesDir, origem: "usuario" as const }] : []),
        ],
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
          return d?.ok ? d.patch : undefined;
        },
        comandosDeTeste: () => {
          const { tipos, testes } = detectarComandos(dir()).comandos;
          return [tipos, testes].map((c) => c?.trim()).filter((c): c is string => !!c);
        },
        limiteUsd: () => {
          const c = this.p.ajustes?.cfgPara(this.p.cfg) ?? this.p.cfg;
          return limitesDoChat(c.stop, this.p.ajustes?.limites().execucaoUsd).maxUsd ?? 2;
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
        ...(this.p.audit ? { audit: this.p.audit } : {}),
        ...(this.p.askTimeoutMs !== undefined ? { askTimeoutMs: this.p.askTimeoutMs } : {}),
        mensagem: (m) => {
          const antes = this.p.projects.getMessage(pid, m.id);
          const ask: Ask | undefined = m.ask
            ? { q: m.ask.q, opts: m.ask.opts, picked: null, kind: m.ask.kind, ref: m.ask.id, pending: true, ...(m.ask.livre ? { livre: true } : {}), ...(m.ask.recomendada ? { recomendada: m.ask.recomendada } : {}), ...(m.quem ? { quem: m.quem.nome } : {}) }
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
            ...(m.anexos?.length ? { anexos: m.anexos } : {}),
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
    return conv;
  }

  /** Resposta a um cartão do chat simples (pergunta do principal, de um especialista em conversa direta, ou permissão). */
  decidirConversa(pid: string, messageId: unknown, escolhas: string[], texto: string) {
    const conv = this.conversa(pid);
    const abertas = this.p.projects.messages(pid, 300).filter((m) => m.ask && !m.ask.picked);
    const m = typeof messageId === "string" ? this.p.projects.getMessage(pid, messageId) : abertas[abertas.length - 1];
    if (!m?.ask) throw this.p.erro("não há pergunta aberta", 404);
    if (m.ask.picked) throw this.p.erro("essa pergunta já foi respondida", 409);
    if (!escolhas.length && !(texto && m.ask.livre)) throw this.p.erro(m.ask.livre ? "escolha uma opção ou escreva a resposta" : "escolha uma opção");
    const fora = escolhas.filter((x) => !m.ask!.opts.includes(x));
    if (fora.length) throw this.p.erro(`resposta fora das opções: ${m.ask.opts.join(", ")}`);
    if (m.ask.ref === "confiar-pasta") {
      // cartão de confiança da pasta aberta: não é da conversa, vale o mesmo que no fluxo de bancadas
      this.p.fecharPergunta(pid, m.id, escolhas[0] ?? "");
      this.p.responderConfianca(pid, escolhas[0] ?? "");
      this.p.atualizar(pid);
      return { ok: true };
    }
    // a resposta começa uma execução nova: as mesmas travas de uma mensagem digitada, com o cartão ainda aberto
    if (conv.abreExecucao(m.ask.ref ?? m.id, m.ask.kind)) {
      if (this.p.restaurando(pid)) throw this.p.erro("restaurando um snapshot do projeto: tente de novo em instantes", 409);
      this.p.checarTeto(this.p.projeto(pid));
    }
    if (!conv.responder(m.ask.ref ?? m.id, escolhas, texto)) {
      // cartão de uma execução que já acabou (app reaberto): fecha e, se for pergunta, manda a resposta como mensagem
      this.p.fecharPergunta(pid, m.id, escolhas[0] ?? "Outra resposta", undefined, texto || undefined);
      if (m.ask.kind === "question") conv.enviar(`Resposta à pergunta “${m.ask.q}”: ${[escolhas[0], texto].filter(Boolean).join(". ")}`);
    }
    this.p.atualizar(pid);
    return { ok: true };
  }

  /** Árvore das delegações do chat simples (uma raiz por mensagem do usuário, os especialistas embaixo). */
  delegacoes(pid: string, limite?: unknown) {
    const r = this.p.projeto(pid);
    // abrir a conversa fecha os nós que ficaram "rodando" quando o app fechou no meio
    const conv = r.modo === "conversa" ? this.conversa(pid) : undefined;
    const n = typeof limite === "string" ? Number(limite) : typeof limite === "number" ? limite : 200;
    return {
      modo: r.modo ?? "bancadas",
      arvore: this.p.registro.arvore(pid, Number.isFinite(n) && n > 0 ? Math.min(1000, n) : 200),
      // tamanho do histórico do principal (o que vai em toda mensagem nova): a medição vê se delegar alivia o contexto
      historicoChars: JSON.stringify(this.p.registro.historico(pid)).length,
      // nome e papel de cada especialista, para a tela (o registro guarda só o id)
      agentes: conv?.nomesDosEspecialistas() ?? {},
      ...(conv ? { estado: conv.estado() } : {}),
    };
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
  private medirAgenteConversa(pid: string, c: { agente: string; papel: string; modelo: string; input: number; output: number; custoUsd: number; turnos: number }) {
    const aj = this.p.ajustes;
    if (c.custoUsd > 0 || c.input + c.output > 0) this.p.atualizar(pid);
    if (!aj || !(c.custoUsd > 0 || c.input + c.output > 0)) return;
    const run = `conversa-${randomUUID()}`;
    const ts = this.p.now();
    const tokens = { tokensInput: c.input, tokensOutput: c.output, cacheRead: 0, cacheWrite: 0 };
    aj.registrar({ run, origem: "chat", projeto: pid, modelo: c.modelo, custo: c.custoUsd, custoTabela: c.custoUsd, sucesso: true, turnos: c.turnos, status: STATUS_CONVERSA, gatilho: "chefe", tecnicas: [], ts, ...tokens });
    aj.metricas.registrarAgente({ runId: run, projeto: pid, agente: c.agente, papel: c.papel, modelo: c.modelo, gatilho: "chefe", custo: c.custoUsd, custoTabela: c.custoUsd, turnos: c.turnos, ts, ...tokens });
  }

  /** Mensagem do usuário num projeto em modo `conversa`. Quem chama (ProjectManager.send) já conferiu texto, teto e restauração. */
  enviar(pid: string, text: string, modelo: unknown, esforco: unknown, ax?: { caminhos: string[]; images: { data: string; mimeType: string }[] }) {
    const escolha = this.escolhaDoChat(modelo, esforco);
    this.p.ativar(this.p.projeto(pid));
    const r = this.conversa(pid).enviar(text, {
      ...(escolha ? { escolha } : {}), ...(ax?.images.length ? { imagens: ax.images.map((i) => ({ type: "image" as const, data: i.data, mimeType: i.mimeType })) } : {}), ...(ax?.caminhos.length ? { anexos: ax.caminhos } : {}) });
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
