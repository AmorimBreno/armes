import { cpSync, existsSync, lstatSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { AuditLog } from "../agent/permissions.js";
import { AGENT_PROFILE_V17 } from "../agent/profile.js";
import type { Ajustes } from "../ajustes/index.js";
import type { Llm } from "../core/llm.js";
import { Session, type ExtraTool, type SessionOptions } from "../core/session.js";
import type { Store } from "../core/store.js";
import { toolsOf } from "../core/tool-events.js";
import { FINAL_RUN, TOOL_NAMES, type ArmesConfig, type RunInfo, type ToolName, type WorkflowDef } from "../core/types.js";
import { decisaoComando, rodarComando, textoDoResultado, type ComandoDados } from "../tecnicas/comandos.js";
import { StdioMcpRunner } from "../tecnicas/mcp.js";
import { ID_TECNICA, sanitizarSkill, validarCampos, type Tecnica } from "../tecnicas/registry.js";
import { bancadaEmBranco, EditorBancadas, EditorError, lerBancada, versaoArquivada } from "../workbench/biblioteca.js";
import { ID_BANCADA, PAPEIS_BANCADA, type AgenteDef, type BancadaDef, type PromptOpts } from "../workbench/bancada.js";
import { createSnapshot } from "../workbench/git-snapshot.js";
import { AUTORIA_AGENTE, ESCOPOS_PROPOSTA, PropostaStore, TIPOS_PROPOSTA, type EscopoProposta, type Proposta, type TipoProposta } from "./propostas.js";
import type { BenchRow, ProjectMessage, ProjectRow, ProjectStore } from "./store.js";

/**
 * Configuração por bancada (docs/API.md, "Configurar a bancada", e docs/BANCADAS.md): o que a aba Configurar de cada
 * bancada lê e muda, o editor de bancadas (criar, duplicar, editar com versões), os comandos rodados pelo Armes, as
 * propostas dos agentes (o agente propõe, o usuário aprova) e o "Testar esta bancada" numa cópia temporária da pasta.
 *
 * Mora fora do ProjectManager para não inchar o gerente: recebe dele uma `PortaManager` (só o que precisa).
 */

/** Ajuste efetivo de um agente de bancada (configuração do usuário + técnicas ligadas). */
export interface AjusteBancada {
  ferramentas?: ToolName[];
  prompt?: PromptOpts;
  perfil?: Record<string, number | boolean>;
  descricoes?: Partial<Record<ToolName, string>>;
  check?: { command: string; maxAttempts?: number };
  regra?: string;
  skills?: string[];
  usadas?: string[];
}

export interface PortaManager {
  cfg: ArmesConfig;
  store: Store;
  projects: ProjectStore;
  ajustes?: Ajustes;
  audit?: AuditLog;
  makeLlm(cfg?: ArmesConfig): Llm;
  now(): number;
  embutidas: string;
  usuario?: string;
  biblioteca(): BancadaDef[];
  recarregar(): void;
  erro(msg: string, status?: number): Error;
  projeto(pid: string, ativo?: boolean): ProjectRow;
  bancada(pid: string, bid: string): BenchRow;
  defDe(b: BenchRow): BancadaDef | undefined;
  pasta(r: ProjectRow): string;
  salvarMensagem(pid: string, m: ProjectMessage): void;
  salvarBancada(pid: string, b: BenchRow): void;
  workflow(def: BancadaDef, ajuste?: AjusteBancada): WorkflowDef;
  tarefa(r: ProjectRow, def: BancadaDef, b: BenchRow, extra: string): string;
  /** grava o projeto (extras de escopo `projeto`) */
  salvarProjeto(r: ProjectRow): void;
  /** recusa (409) se o projeto chegou ao teto de gasto */
  checarTeto(r: ProjectRow): void;
  toolDriver?: SessionOptions["toolDriver"];
}

/** Opção do cartão de MCP: uma confirmação explícita, diferente do "Aprovar" dos outros tipos. */
export const CONFIRMAR_MCP = "Confirmar instalação do MCP";

const PERFIL_KEYS = ["truncateChars", "verifyBeforeStop", "defaultMaxTurns", "verifyResult", "stablePrefix", "richTools", "parity"] as const;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const nomeTool = (id: string) => `mcp_${id.replace(/-/g, "_")}`.slice(0, 64);

export class ConfigBancadas {
  readonly editor?: EditorBancadas;
  readonly propostas?: PropostaStore;
  private testes = new Set<string>();
  private ultimos = new Map<string, unknown>();

  constructor(
    private p: PortaManager,
    o: { propostasFile?: string } = {},
  ) {
    if (p.usuario) this.editor = new EditorBancadas(p.embutidas, p.usuario);
    if (o.propostasFile) this.propostas = new PropostaStore(o.propostasFile);
  }

  // ---------------------------------------------------------------- ajuste efetivo (o que vale na execução)

  /** Ferramentas, skills e técnicas (perfil, perfil de ferramentas, verificador) que valem para um agente da bancada. */
  ajusteDe(def: BancadaDef, a: AgenteDef, pid?: string): AjusteBancada | undefined {
    const aj = this.p.ajustes;
    if (!aj) return undefined;
    const skills = aj.skillsDoAgente(def, a);
    // skills aprovadas com escopo `projeto`: só neste projeto (ficam no projeto, não na definição compartilhada)
    for (const sid of pid ? this.extrasDe(pid).skills ?? [] : []) {
      const t = aj.registry.get(sid);
      if (!t || t.tipo !== "skill" || !aj.ativa(t) || skills.ids.includes(sid)) continue;
      skills.ids.push(sid);
      (skills.extras ??= []).push({ nome: t.id, descricao: t.descricao, conteudo: String(t.dados.conteudo ?? "") });
    }
    let ferramentas = aj.ferramentas(a.papel, toolsOf(a.ferramentas));
    const tb = aj.tecnicasDaBancada(def, a);
    const tp = tb.toolPerfil?.dados as { ferramentas?: ToolName[]; descricoes?: Partial<Record<ToolName, string>> } | undefined;
    if (tp?.ferramentas) ferramentas = ferramentas.filter((t) => tp.ferramentas!.includes(t));
    // perfil: só o que difere do v17 (o padrão do núcleo) vai para o nó
    const params = (tb.perfil?.dados.parametros ?? {}) as Record<string, number | boolean>;
    const perfil: Record<string, number | boolean> = {};
    for (const k of PERFIL_KEYS) if (params[k] !== undefined && params[k] !== (AGENT_PROFILE_V17 as unknown as Record<string, unknown>)[k]) perfil[k] = params[k];
    const ver = tb.verificador?.dados as { regra?: string; comando?: string; maxTentativas?: number } | undefined;
    return {
      ferramentas,
      prompt: skills,
      ...(Object.keys(perfil).length ? { perfil } : {}),
      ...(tp?.descricoes && Object.keys(tp.descricoes).length ? { descricoes: tp.descricoes } : {}),
      ...(ver?.comando ? { check: { command: ver.comando, ...(ver.maxTentativas ? { maxAttempts: ver.maxTentativas } : {}) } } : {}),
      ...(ver?.regra ? { regra: ver.regra } : {}),
      skills: skills.ids,
      usadas: tb.usadas,
    };
  }

  /** Comandos e MCP ligados à bancada, como ferramentas do agente principal (e as de proposta, se `propor`). */
  ferramentasDaBancada(pid: string, bid: string, def: BancadaDef, projeto: string, o: { propor?: boolean } = {}): ExtraTool[] {
    const aj = this.p.ajustes;
    const out: ExtraTool[] = [];
    if (aj) {
      const a = def.agentes.find((x) => x.principal);
      const tb = aj.tecnicasDaBancada(def, a);
      const proj = this.tecnicasDoProjeto(pid);
      const comandos = [...tb.comandos, ...proj.filter((t) => t.tipo === "comando" && !tb.comandos.some((x) => x.id === t.id))];
      const mcps = [...tb.mcps, ...proj.filter((t) => t.tipo === "mcp" && !tb.mcps.some((x) => x.id === t.id))];
      if (comandos.length) out.push(this.toolComando(comandos, projeto));
      for (const m of mcps) out.push(this.toolMcp(m, projeto));
    }
    if (o.propor !== false && this.propostas) out.push(...this.toolsProposta(pid, bid));
    return out;
  }

  /**
   * Ferramentas de técnica para o chat simples (src/conversa): sem `ids`, as técnicas aprovadas para o projeto
   * (comandos e MCP); com `ids`, só os servidores MCP ativos com esses ids (os do arquivo do especialista).
   * Aqui o MCP pede autorização a cada uso (`toolMcpDoChat`); nas bancadas, não.
   */
  ferramentasDaConversa(pid: string, projeto: string, ids?: string[]): ExtraTool[] {
    const aj = this.p.ajustes;
    if (!aj) return [];
    if (ids) {
      return ids
        .map((id) => aj.registry.get(id))
        .filter((t): t is Tecnica => !!t && t.tipo === "mcp" && aj.ativa(t))
        .map((t) => this.toolMcpDoChat(t, projeto));
    }
    const proj = this.tecnicasDoProjeto(pid);
    const comandos = proj.filter((t) => t.tipo === "comando");
    return [...(comandos.length ? [this.toolComando(comandos, projeto)] : []), ...proj.filter((t) => t.tipo === "mcp").map((t) => this.toolMcpDoChat(t, projeto))];
  }

  /** Extras de escopo `projeto` (técnicas e skills aprovadas só para este projeto). */
  private extrasDe(pid: string): NonNullable<ProjectRow["extras"]> {
    try {
      return this.p.projeto(pid).extras ?? {};
    } catch {
      return {};
    }
  }

  /** Comandos e MCP de escopo `projeto` que existem, estão ativos e servem a bancadas. */
  private tecnicasDoProjeto(pid: string): Tecnica[] {
    const aj = this.p.ajustes;
    if (!aj) return [];
    return (this.extrasDe(pid).tecnicas ?? [])
      .map((id) => aj.registry.get(id))
      .filter((t): t is Tecnica => !!t && (t.tipo === "comando" || t.tipo === "mcp") && aj.ativa(t) && t.escopo.includes("bancada"));
  }

  private toolComando(comandos: Tecnica[], projeto: string): ExtraTool {
    return {
      tool: {
        name: "rodar_comando",
        description: `Pede ao Armes para rodar um comando da bancada (o Armes executa, sem shell, e devolve a saída). Comandos: ${comandos.map((c) => `${c.id} (${c.descricao})`).join("; ")}.`,
        parameters: { type: "object", properties: { id: { type: "string", enum: comandos.map((c) => c.id), description: "id do comando" } }, required: ["id"] } as never,
      },
      run: async (args, ctx) => {
        const t = comandos.find((c) => c.id === args.id);
        if (!t) return `erro: comando desconhecido (${String(args.id)}); use um de: ${comandos.map((c) => c.id).join(", ")}`;
        const d = t.dados as unknown as ComandoDados;
        const a = await ctx.autorizar({ id: t.id, command: d.comando.join(" ") }, decisaoComando(d, ctx.permissionMode));
        if (!a.ok) return a.erro ?? "erro: comando recusado";
        return textoDoResultado(await rodarComando(t, projeto, { signal: ctx.signal, audit: this.p.audit, decidedBy: a.humano ? "human" : "policy", quem: ctx.agent }));
      },
    };
  }

  private toolMcp(t: Tecnica, projeto: string): ExtraTool {
    const d = t.dados as { comando: string[]; env: Record<string, string>; ferramentas: string[]; timeoutMs: number };
    return {
      tool: {
        name: nomeTool(t.id),
        description: `Servidor MCP aprovado "${t.nome}": ${t.descricao} Ferramentas liberadas: ${d.ferramentas.join(", ")}.`,
        parameters: {
          type: "object",
          properties: { ferramenta: { type: "string", enum: d.ferramentas }, argumentos: { type: "object", description: "argumentos da ferramenta do servidor" } },
          required: ["ferramenta"],
        } as never,
      },
      run: async (args, ctx) => {
        if (ctx.permissionMode === "plan") return "erro: modo planejar: servidores MCP não rodam";
        const r = new StdioMcpRunner(d, projeto);
        try {
          return await r.chamar(String(args.ferramenta ?? ""), isObj(args.argumentos) ? args.argumentos : {});
        } catch (e) {
          return `erro: ${(e as Error).message}`;
        } finally {
          r.fechar();
        }
      },
    };
  }

  /**
   * O mesmo servidor no chat simples. Não há lista conferida do que só lê (o que o servidor diz de si não vale), então
   * toda ferramenta conta como a que altera: o motivo nunca é `MCP_SO_LE`, e as portas do combinado valem. O nome começa
   * por `mcp__`, que é o que tira a ferramenta de quem só lê; com sublinhado, não se confunde com um servidor do catálogo.
   */
  private toolMcpDoChat(t: Tecnica, projeto: string): ExtraTool {
    const base = this.toolMcp(t, projeto);
    return {
      tool: { ...base.tool, name: `mcp__cfg_${t.id}`.slice(0, 64) },
      run: async (args, ctx) => {
        if (ctx.permissionMode !== "plan") {
          // `command` é o que o cartão de permissão mostra
          const command = `${t.nome}, ${String(args.ferramenta ?? "")} ${JSON.stringify(isObj(args.argumentos) ? args.argumentos : {})}`;
          const a = await ctx.autorizar({ servidor: t.id, ferramenta: args.ferramenta, command }, ctx.permissionMode === "autonomous" ? { action: "allow", reason: "modo autônomo" } : { action: "ask", reason: `ferramenta de fora (${t.nome}) que pode alterar algo` });
          if (!a.ok) return a.erro ?? "erro: recusado";
        }
        return base.run(args, ctx);
      },
    };
  }

  // ---------------------------------------------------------------- propostas (o agente propõe, o usuário aprova)

  /** Ferramentas `propor_*` do chat do projeto (sem `bid`) ou do agente principal de uma bancada. */
  toolsProposta(pid: string, bid?: string, o: { global?: boolean } = {}): ExtraTool[] {
    // chat global (src/projects/global.ts): só escopo global, sem agente (agente é sempre de uma bancada)
    const escopo = o.global
      ? { type: "string", enum: ["global"], description: "sempre global (o chat global não propõe nada para um projeto ou bancada)" }
      : { type: "string", enum: [...ESCOPOS_PROPOSTA], description: `onde vale: bancada, projeto ou global (padrão: ${bid ? "bancada" : "projeto"})` };
    const motivo = { type: "string", description: "por que isso ajuda (uma ou duas frases)" };
    const mk = (tipo: TipoProposta, description: string, props: Record<string, unknown>, required: string[]): ExtraTool => ({
      tool: { name: `propor_${tipo}`, description, parameters: { type: "object", properties: { ...props, escopo, motivo, ...(bid || o.global ? {} : { bancada: { type: "string", description: "id da bancada (escopo bancada)" } }) }, required: [...required, "motivo"] } as never },
      run: async (args, ctx) => {
        try {
          const pr = this.propor(pid, { tipo, args, agente: ctx.agent, bancada: bid, ...(o.global ? { global: true } : {}) });
          return `ok: proposta ${pr.id} registrada como pendente (${pr.tipo}, escopo ${pr.escopo}). Ela só vale depois que o usuário aprovar no chat ou na aba Configurar; não conte com ela nesta execução.`;
        } catch (e) {
          return `erro: proposta recusada: ${(e as Error).message}`;
        }
      },
    });
    const todas = [
      mk("skill", "Propõe uma skill nova (texto em markdown para os agentes). Fica pendente até o usuário aprovar.", { nome: { type: "string" }, descricao: { type: "string" }, conteudo: { type: "string", description: "markdown, até 110 linhas" } }, ["nome", "descricao", "conteudo"]),
      mk(
        "agente",
        "Propõe um agente especialista para a bancada (nunca principal, nunca chefe). Fica pendente até o usuário aprovar.",
        { id: { type: "string" }, papel: { type: "string", enum: [...PAPEIS_BANCADA] }, prompt: { type: "string" }, tier: { type: "string", enum: ["heavy", "medium", "light"] }, gravarEm: { type: "array", items: { type: "string" } } },
        ["id", "papel", "prompt"],
      ),
      mk(
        "comando",
        "Propõe um comando que o Armes roda na pasta do projeto (programa e argumentos em lista, sem shell). Fica pendente até o usuário aprovar.",
        { id: { type: "string" }, nome: { type: "string" }, descricao: { type: "string" }, comando: { type: "array", items: { type: "string" } }, cwd: { type: "string" }, timeoutMs: { type: "number" }, permissao: { type: "string", enum: ["livre", "perguntar"] } },
        ["id", "nome", "descricao", "comando"],
      ),
      mk(
        "mcp",
        "Propõe um servidor MCP local (stdio). Aprovação sempre manual; sem segredos (o cofre ainda não guarda chaves de MCP).",
        { id: { type: "string" }, nome: { type: "string" }, descricao: { type: "string" }, comando: { type: "array", items: { type: "string" } }, env: { type: "object" }, ferramentas: { type: "array", items: { type: "string" } } },
        ["id", "nome", "descricao", "comando", "ferramentas"],
      ),
    ];
    const bancadaNova = mk(
      "bancada",
      "Propõe uma bancada NOVA para a biblioteca (definição reutilizável, fora de qualquer projeto). Use só depois de entender com o usuário o que a bancada faz. Fica pendente até o usuário aprovar. agentes: lista com um principal (papel planejador, implementador, verificador, pesquisador ou revisor); gravarEm = caminhos relativos onde o principal pode gravar.",
      {
        id: { type: "string", description: "minúsculas, números e hífen" },
        nome: { type: "string" },
        descricao: { type: "string", description: "o que a bancada faz, em uma ou duas frases" },
        icone: { type: "string", description: "nome de um ícone do Armes (ex.: bench, code, database, chat, folder)" },
        etapas: { type: "array", items: { type: "string" }, description: "de 2 a 6 etapas curtas" },
        agentes: { type: "array", items: { type: "object" }, description: "[{ id, papel, principal, prompt, gravarEm? }]" },
      },
      ["id", "nome", "descricao", "agentes"],
    );
    return o.global ? [...todas.filter((t) => t.tool.name !== "propor_agente"), bancadaNova] : todas;
  }

  /** Pré-valida e grava uma proposta pendente; o chat ganha um cartão Aprovar/Editar/Recusar. */
  propor(pid: string, input: { tipo: TipoProposta; args: Record<string, unknown>; agente: string; bancada?: string; global?: boolean }): Proposta {
    if (!this.propostas) throw new Error("propostas indisponíveis neste núcleo");
    const { tipo, args } = input;
    if (input.global && (tipo === "agente" || (str(args.escopo) && str(args.escopo) !== "global") || str(args.bancada))) throw new Error("o chat global só propõe com escopo global (skill, comando ou MCP)");
    const escopo = (input.global ? "global" : str(args.escopo) || (input.bancada ? "bancada" : "projeto")) as EscopoProposta;
    if (!ESCOPOS_PROPOSTA.includes(escopo)) throw new Error(`escopo inválido: use ${ESCOPOS_PROPOSTA.join(", ")}`);
    const bancada = input.bancada ?? (str(args.bancada) || undefined);
    if (bancada) this.p.bancada(pid, bancada);
    if ((escopo === "bancada" || tipo === "agente") && !bancada) throw new Error(tipo === "agente" ? "agente precisa de uma bancada (campo bancada)" : "escopo bancada precisa do campo bancada");
    const motivo = clip(str(args.motivo), 500);
    if (!motivo) throw new Error("informe o motivo");
    const dados = this.validarDados(tipo, args, pid, bancada);
    const pr = this.propostas.add({ tipo, agente: input.agente, escopo: tipo === "agente" ? "bancada" : escopo, projeto: pid, ...(bancada ? { bancada } : {}), motivo, dados }, this.p.now());
    const mid = `prop-${pr.id}`;
    // MCP: confirmação explícita e distinta (o cartão mostra programa, argumentos e ambiente); skill: o conteúdo inteiro
    const sim = tipo === "mcp" ? CONFIRMAR_MCP : "Aprovar";
    const conteudo = tipo === "skill" ? `\n\nConteúdo da skill (leia antes de aprovar):\n\n${String(dados.conteudo ?? "")}` : "";
    this.p.salvarMensagem(pid, {
      id: mid,
      from: "ai",
      t: `${input.agente} propõe ${this.descrever(pr)}${conteudo}\n\nMotivo: ${motivo}\n\nNada muda até você ${tipo === "mcp" ? "confirmar a instalação" : "aprovar"}.`,
      ts: this.p.now(),
      ...(bancada ? { bench: bancada } : {}),
      ask: { q: `${tipo === "mcp" ? "Instalar" : "Aprovar"} ${TIPO_TXT[tipo]} “${String(dados.nome ?? dados.id)}”?`, opts: input.global ? [sim, "Recusar"] : [sim, "Editar", "Recusar"], picked: null, kind: "proposal", ref: pr.id, ...(bancada ? { bench: bancada } : {}) },
    } as ProjectMessage);
    pr.mensagem = mid;
    this.propostas.update(pr);
    return pr;
  }

  /** Texto do cartão: o que muda (no MCP, tudo o que roda: comando, argumentos, ambiente e ferramentas liberadas). */
  private descrever(pr: Proposta): string {
    const d = pr.dados;
    const onde = pr.escopo === "bancada" ? `na bancada ${pr.bancada}${this.usoDaDefinicao(pr)}` : pr.escopo === "projeto" ? "só neste projeto" : "em todos os projetos (global)";
    if (pr.tipo === "bancada") {
      const raw = (d.raw ?? {}) as { etapas?: string[]; agentes?: { id?: string; papel?: string; principal?: boolean }[] };
      return `a bancada nova “${d.nome}” na biblioteca (reutilizável por qualquer projeto): ${d.descricao}. Etapas: ${(raw.etapas ?? []).join(" → ")}. Agentes: ${(raw.agentes ?? []).map((x) => `${x.id} (${x.papel}${x.principal ? ", principal" : ""})`).join(", ")}.`;
    }
    if (pr.tipo === "skill") return `a skill “${d.nome}” (${onde}): ${d.descricao}`;
    if (pr.tipo === "agente") return `o agente ${d.id} (${d.papel}) ${onde}${Array.isArray(d.gravarEm) ? `, gravando só em ${(d.gravarEm as string[]).join(", ")}` : ""}.`;
    if (pr.tipo === "comando") return `o comando “${d.nome}” (${onde}): \`${(d.comando as string[]).join(" ")}\` em ${d.cwd}, até ${Math.round(Number(d.timeoutMs) / 1000)} s, permissão ${d.permissao}.`;
    const env = Object.entries((d.env as Record<string, string>) ?? {});
    return `o servidor MCP “${d.nome}” (${onde}). Programa: \`${(d.comando as string[])[0]}\`; argumentos: ${(d.comando as string[]).slice(1).map((x) => `\`${x}\``).join(" ") || "nenhum"}; ambiente: ${env.length ? env.map(([k, v]) => `${k}=${v}`).join(", ") : "nenhum"}; ferramentas liberadas: ${(d.ferramentas as string[]).join(", ")}. Roda na pasta do projeto. Aprovado, fica gravado DESLIGADO: ligue depois na aba Configurar.`;
  }

  /** Escopo bancada edita a definição COMPARTILHADA: o cartão diz quantos projetos a usam e que a versão sobe. */
  private usoDaDefinicao(pr: Proposta): string {
    try {
      const def = this.p.defDe(this.p.bancada(pr.projeto, pr.bancada!));
      if (!def) return "";
      const n = this.afetados(def.id).length;
      const versao = pr.tipo === "skill" ? "" : `; aprovar grava a versão ${def.versao + 1} da definição`;
      return ` (definição ${def.id}, usada por ${n} projeto${n === 1 ? "" : "s"}${versao})`;
    } catch {
      return "";
    }
  }

  /** Valida os campos de cada tipo com o mesmo filtro da aprovação (sanitizador, validador de bancada, tipos do registro). */
  private validarDados(tipo: TipoProposta, args: Record<string, unknown>, pid: string, bancada?: string): Record<string, unknown> {
    const nome = clip(str(args.nome), 120);
    const descricao = clip(str(args.descricao), 300);
    if (tipo === "skill") {
      if (!nome || !descricao) throw new Error("skill precisa de nome e descricao");
      if (typeof args.conteudo !== "string") throw new Error("skill precisa de conteudo (markdown)");
      const s = sanitizarSkill("SKILL.md", args.conteudo);
      return { nome, descricao, conteudo: s.clean };
    }
    if (tipo === "bancada") {
      const id = str(args.id);
      if (!ID_BANCADA.test(id)) throw new Error('id inválido (minúsculas, números e hífen, até 41; ex.: "documentacao")');
      if (!nome) throw new Error("informe o nome da bancada");
      if (this.p.biblioteca().some((b) => b.id === id) || this.ed().temCopia(id)) throw new Error(`já existe uma bancada com o id ${id}`);
      const base = bancadaEmBranco(id, nome);
      const ags = Array.isArray(args.agentes) && args.agentes.length ? args.agentes : base.agentes;
      const raw: Record<string, unknown> = { ...base, descricao, agentes: ags };
      if (str(args.icone)) raw.icone = str(args.icone);
      if (Array.isArray(args.etapas) && args.etapas.length) raw.etapas = args.etapas;
      const v = this.ed().validar(raw);
      if (!v.bancada) throw new Error(v.issues.map((i) => i.message).join("; "));
      return { id, nome, descricao, raw: v.raw };
    }
    if (tipo === "agente") {
      const b = this.p.bancada(pid, bancada!);
      const def = this.p.defDe(b);
      if (!def) throw new Error("a bancada não tem definição");
      const ag: Record<string, unknown> = { id: str(args.id), papel: str(args.papel), prompt: str(args.prompt), principal: false };
      if (ag.papel === "chefe") throw new Error("o orquestrador (chefe) é do projeto, não de uma bancada");
      if (str(args.tier)) ag.tier = str(args.tier);
      if (Array.isArray(args.gravarEm)) ag.gravarEm = args.gravarEm;
      if (args.ferramentas !== undefined) ag.ferramentas = args.ferramentas;
      this.checarGravarEm(def, ag.gravarEm);
      if (def.agentes.some((x) => x.id === ag.id)) throw new Error(`já existe o agente ${String(ag.id)} nesta bancada`);
      this.validarComAgente(def, ag);
      return ag;
    }
    const id = str(args.id);
    if (!ID_TECNICA.test(id)) throw new Error('id inválido (minúsculas, números e hífen, ex.: "rodar-testes")');
    if (this.p.ajustes?.registry.get(id)) throw new Error(`já existe uma técnica com o id ${id}`);
    if (!nome || !descricao) throw new Error(`${tipo} precisa de nome e descricao`);
    const raw = tipo === "comando" ? { comando: args.comando, cwd: args.cwd, timeoutMs: args.timeoutMs, permissao: args.permissao } : { comando: args.comando, env: args.env, ferramentas: args.ferramentas, segredos: args.segredos };
    const r = validarCampos(tipo, Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined && v !== null)));
    if (r.problemas.length) throw new Error(r.problemas.join("; "));
    return { id, nome, descricao, ...r.dados };
  }

  /** gravarEm de um agente proposto: só dentro do que o principal já pode gravar (ou `.scratch/**`). */
  private checarGravarEm(def: BancadaDef, g: unknown) {
    if (g === undefined) return;
    if (!Array.isArray(g) || !g.every((x) => typeof x === "string")) throw new Error("gravarEm precisa ser uma lista de caminhos");
    const pr = def.agentes.find((x) => x.principal)?.gravarEm ?? [];
    const dentro = (p: string) => p.startsWith(".scratch/") || pr.some((q) => q === p || (q.endsWith("/**") && p.startsWith(q.slice(0, -2))));
    const fora = (g as string[]).filter((p) => !dentro(p));
    if (fora.length) throw new Error(`gravarEm fora do que a bancada já grava: ${fora.join(", ")} (permitido: ${[...pr, ".scratch/**"].join(", ")})`);
  }

  private validarComAgente(def: BancadaDef, ag: Record<string, unknown>) {
    if (!this.editor) throw new Error("editor de bancadas indisponível");
    const { raw } = lerBancada(def);
    const r = this.editor.validar({ ...raw, agentes: [...((raw.agentes as unknown[]) ?? []), ag] });
    if (!r.bancada) throw new Error(r.issues.map((i) => i.message).join("; "));
    return r.raw;
  }

  listarPropostas(pid: string, bid?: string) {
    this.p.projeto(pid);
    const all = this.propostas?.doProjeto(pid) ?? [];
    return all.filter((x) => !bid || x.bancada === bid || x.escopo !== "bancada").sort((a, b) => (a.status === "pendente" ? 0 : 1) - (b.status === "pendente" ? 0 : 1) || b.criadaEm - a.criadaEm);
  }

  private pendente(pid: string, prid: string): Proposta {
    const pr = this.propostas?.get(prid);
    if (!pr || pr.projeto !== pid) throw this.p.erro("proposta não encontrada", 404);
    if (pr.status !== "pendente") throw this.p.erro(`essa proposta já foi ${pr.status}`, 409);
    return pr;
  }

  /** Editar uma pendente (antes de aprovar): os campos passam pela mesma validação. */
  editarProposta(pid: string, prid: string, body: Record<string, unknown>) {
    const pr = this.pendente(pid, prid);
    if (!isObj(body.dados)) throw this.p.erro("envie { dados: { ... } } com os campos da proposta");
    try {
      pr.dados = this.validarDados(pr.tipo, { ...pr.dados, ...body.dados }, pid, pr.bancada);
    } catch (e) {
      throw this.p.erro((e as Error).message);
    }
    this.propostas!.update(pr);
    return pr;
  }

  /**
   * Aprova: só aqui a técnica é gravada (ou o agente entra na bancada). MCP exige `confirmar: true` e fica gravado
   * DESLIGADO (ligar é outro passo, PATCH /api/tecnicas/:id). Skill passa pelo sanitizador; agente pelo validador da bancada.
   */
  aprovarProposta(pid: string, prid: string, body: Record<string, unknown> = {}) {
    const pr = this.pendente(pid, prid);
    if (isObj(body.dados)) this.editarProposta(pid, prid, { dados: body.dados });
    if (pr.tipo === "mcp" && body.confirmar !== true) throw this.p.erro("MCP: confira comando, argumentos, ambiente e ferramentas e confirme ({ confirmar: true })");
    const aj = this.p.ajustes;
    if (!aj) throw this.p.erro("configurações indisponíveis neste núcleo", 409);
    const d = pr.dados;
    const autor = `${AUTORIA_AGENTE} (${pr.agente}), aprovado por você`;
    // escopo projeto: NÃO toca na definição compartilhada; fica no registro do projeto (extras)
    const doProjeto = pr.escopo === "projeto" && pr.tipo !== "agente";
    const defs = doProjeto ? [] : this.defsDoEscopo(pr);
    const guardarNoProjeto = (campo: "skills" | "tecnicas", id: string) => {
      const r = this.p.projeto(pid);
      const ex = { ...(r.extras ?? {}) };
      ex[campo] = [...new Set([...(ex[campo] ?? []), id])];
      r.extras = ex;
      this.p.salvarProjeto(r);
    };
    try {
      if (pr.tipo === "skill") {
        const s = aj.criarSkill({ nome: d.nome, descricao: d.descricao, conteudo: d.conteudo, ...(defs?.length ? { bancadas: defs } : {}) }, autor);
        pr.resultado = s.id;
        if (doProjeto) guardarNoProjeto("skills", s.id);
        else if (!defs) aj.patchSkill(s.id, { bancadas: this.p.biblioteca().map((b) => b.id) });
      } else if (pr.tipo === "bancada") {
        const v = this.validar(d.raw);
        this.ed().gravar(v);
        this.p.recarregar();
        pr.resultado = String(d.id);
      } else if (pr.tipo === "agente") {
        // agente edita a definição da bancada (compartilhada): como o editor, sobe a versão se outros projetos a usam
        const b = this.p.bancada(pid, pr.bancada!);
        const def = this.p.defDe(b)!;
        const raw = this.validarComAgente(def, d);
        this.gravarDefinicao(def.id, raw);
        pr.resultado = `${def.id}/${String(d.id)}`;
      } else {
        const { id, nome, descricao, ...campos } = d;
        aj.registry.criarTecnica({ id, tipo: pr.tipo, versao: 1, nome, descricao, autor, ativa: pr.tipo !== "mcp", escopo: ["bancada"], ...campos }, {}, `${pr.tipo === "mcp" ? "MCP" : "Comando"} proposto pelo agente e aprovado no Armes (docs/TECNICAS.md).`);
        if (doProjeto) guardarNoProjeto("tecnicas", String(id));
        else for (const defId of defs ?? []) this.ligarTecnica(defId, String(id), true, { novaVersao: true });
        aj.reload();
        pr.resultado = String(id);
      }
    } catch (e) {
      if ((e as { status?: number }).status) throw e;
      throw this.p.erro((e as Error).message, /já existe/.test((e as Error).message) ? 409 : 400);
    }
    pr.status = "aprovada";
    pr.decididaEm = this.p.now();
    this.propostas!.update(pr);
    this.fecharCartao(pr, "Aprovar");
    this.p.salvarMensagem(pid, { id: `prop-ok-${pr.id}`, from: "ai", t: pr.tipo === "mcp" ? `MCP ${pr.resultado} gravado e desligado. Ligue na aba Configurar da bancada quando quiser usar.` : `Aprovado: ${TIPO_TXT[pr.tipo]} ${pr.resultado} já vale na próxima execução.`, ts: this.p.now(), ...(pr.bancada ? { bench: pr.bancada } : {}) } as ProjectMessage);
    return pr;
  }

  recusarProposta(pid: string, prid: string, body: Record<string, unknown> = {}) {
    const pr = this.pendente(pid, prid);
    pr.status = "recusada";
    pr.decididaEm = this.p.now();
    if (str(body.motivo)) pr.nota = clip(str(body.motivo), 300);
    this.propostas!.update(pr);
    this.fecharCartao(pr, "Recusar");
    return pr;
  }

  /** Resposta pelo cartão do chat (POST /decision): Aprovar, Recusar ou Editar (Editar não fecha o cartão). */
  decidirCartao(pid: string, prid: string, answer: string, o: { explicita?: boolean } = { explicita: true }) {
    if (answer === "Editar") return { ok: true, editar: prid, bench: this.propostas?.get(prid)?.bancada ?? null };
    if (answer === "Recusar") return { ok: true, proposta: this.recusarProposta(pid, prid) };
    const tipo = this.propostas?.get(prid)?.tipo;
    if (tipo === "mcp") {
      // MCP nunca é aprovado por "última pergunta aberta" nem pelo "Aprovar" genérico: só pela confirmação explícita do cartão
      if (!o.explicita) throw this.p.erro("MCP: responda pelo cartão da proposta (messageId) com “Confirmar instalação do MCP”", 409);
      if (answer !== CONFIRMAR_MCP) throw this.p.erro(`MCP: confira programa, argumentos e ambiente e escolha “${CONFIRMAR_MCP}”`, 409);
    }
    return { ok: true, proposta: this.aprovarProposta(pid, prid, { confirmar: tipo === "mcp" }) };
  }

  private fecharCartao(pr: Proposta, picked: string) {
    if (!pr.mensagem) return;
    const m = this.p.projects.getMessage(pr.projeto, pr.mensagem);
    if (!m?.ask || m.ask.picked) return;
    m.ask = { ...m.ask, picked, pending: false };
    this.p.salvarMensagem(pr.projeto, m);
  }

  /** Definições onde a proposta vale: bancada → a dela; projeto → as do projeto; global → undefined (todas, ou nenhuma ligada). */
  private defsDoEscopo(pr: Proposta): string[] | undefined {
    if (pr.escopo === "global") return undefined;
    const benches = pr.escopo === "bancada" ? [this.p.bancada(pr.projeto, pr.bancada!)] : this.p.projects.benches(pr.projeto);
    return [...new Set(benches.map((b) => this.p.defDe(b)?.id).filter((x): x is string => !!x))];
  }

  // ---------------------------------------------------------------- editor de bancadas

  private def(id: string): BancadaDef {
    const d = this.p.biblioteca().find((b) => b.id === id);
    if (!d) throw this.p.erro("bancada não encontrada na biblioteca", 404);
    return d;
  }

  private ed(): EditorBancadas {
    if (!this.editor) throw this.p.erro("editor de bancadas indisponível (sem pasta de dados do usuário)", 409);
    return this.editor;
  }

  /** Projetos (não arquivados) com uma instância que usa esta definição. */
  afetados(defId: string) {
    const out: { id: string; name: string; benches: string[] }[] = [];
    for (const r of this.p.projects.listProjects()) {
      if (r.archived) continue;
      const bs = this.p.projects.benches(r.id).filter((b) => (b.def ?? b.id) === defId);
      if (bs.length) out.push({ id: r.id, name: r.name, benches: bs.map((b) => b.id) });
    }
    return out;
  }

  /** GET /api/bancadas/:id: o YAML estruturado (formulário) e o texto (visão somente leitura). */
  getBancada(id: string) {
    const d = this.def(id);
    const { raw, yaml } = lerBancada(d);
    const af = this.afetados(id);
    return { id, origem: d.origem ?? "embutida", sobrepoe: !!d.sobrepoe, versao: d.versao, bancada: raw, yaml, projetosAfetados: af.length, projetos: af.map(({ id: pid, name }) => ({ id: pid, name })) };
  }

  /** POST /api/bancadas `{ id, nome, de? }`: nova em branco ou cópia de outra (duplicar). */
  criarBancada(body: Record<string, unknown>) {
    const ed = this.ed();
    const id = str(body.id);
    const nome = clip(str(body.nome), 80);
    if (!ID_BANCADA.test(id)) throw this.p.erro('id inválido (minúsculas, números e hífen, até 41; ex.: "documentacao")');
    if (!nome) throw this.p.erro("informe o nome da bancada");
    if (this.p.biblioteca().some((b) => b.id === id) || ed.temCopia(id)) throw this.p.erro(`já existe uma bancada com o id ${id}`, 409);
    const extra = Object.keys(body).filter((k) => !["id", "nome", "de"].includes(k));
    if (extra.length) throw this.p.erro(`campos não aceitos: ${extra.join(", ")} (use id, nome, de)`);
    let raw: Record<string, unknown>;
    if (body.de !== undefined) {
      const src = this.def(str(body.de));
      raw = { ...lerBancada(src).raw, id, nome, nomeCurto: nome, versao: 1 };
    } else raw = bancadaEmBranco(id, nome);
    const v = this.validar(raw);
    ed.gravar(v);
    this.p.recarregar();
    return this.getBancada(id);
  }

  private validar(raw: unknown): Record<string, unknown> {
    let r;
    try {
      r = this.ed().validar(raw);
    } catch (e) {
      if (e instanceof EditorError) throw this.p.erro(e.message, e.status);
      throw e;
    }
    if (!r.bancada) {
      const err = this.p.erro(`bancada inválida: ${r.issues.map((i) => i.message).join("; ")}`) as Error & { extra?: unknown };
      err.extra = { issues: r.issues.map((i) => i.message) };
      throw err;
    }
    return r.raw;
  }

  /**
   * PUT /api/bancadas/:id `{ bancada, aplicar? }`. Embutida: grava a cópia do usuário que a sobrepõe. Usada por
   * projetos: sem `aplicar` responde 409 com `projetosAfetados`; `aplicar: "todos"` vale para todos já;
   * `aplicar: "nova-versao"` sobe `versao`, arquiva a atual e prende nela os projetos que já usavam a bancada.
   */
  salvarBancada(id: string, body: Record<string, unknown>) {
    const ed = this.ed();
    const cur = this.def(id);
    const extra = Object.keys(body).filter((k) => !["bancada", "aplicar"].includes(k));
    if (extra.length) throw this.p.erro(`campos não aceitos: ${extra.join(", ")} (use bancada, aplicar)`);
    if (!isObj(body.bancada)) throw this.p.erro("envie { bancada: { ... } } (o YAML estruturado de GET /api/bancadas/:id)");
    if (body.aplicar !== undefined && body.aplicar !== "todos" && body.aplicar !== "nova-versao") throw this.p.erro('aplicar precisa ser "todos" ou "nova-versao"');
    if (body.bancada.id !== undefined && body.bancada.id !== id) throw this.p.erro("o id da bancada não muda (para outro id, duplique)");
    const af = this.afetados(id);
    if (af.length && !body.aplicar) {
      const e = this.p.erro(`essa bancada é usada por ${af.length} projeto${af.length > 1 ? "s" : ""}: escolha aplicar a todos ou criar uma nova versão`, 409) as Error & { extra?: unknown };
      e.extra = { projetosAfetados: af.length, projetos: af.map(({ id: pid, name }) => ({ id: pid, name })) };
      throw e;
    }
    const nova = body.aplicar === "nova-versao";
    const raw = { ...body.bancada, id, versao: nova ? cur.versao + 1 : Math.max(cur.versao, Number(body.bancada.versao) || cur.versao) };
    const v = this.validar(raw);
    ed.gravar(v, nova ? { arquivar: { versao: cur.versao, yaml: lerBancada(cur).yaml } } : {});
    if (nova)
      for (const x of af)
        for (const bid of x.benches) {
          const b = this.p.bancada(x.id, bid);
          if (b.versaoFixa === undefined && b.state !== "idle") {
            b.versaoFixa = b.versao ?? cur.versao;
            this.p.salvarBancada(x.id, b);
          }
        }
    this.p.recarregar();
    return { ...this.getBancada(id), aplicado: body.aplicar ?? "nenhum projeto usava" };
  }

  /** Liga/desliga uma técnica numa bancada (edita `tecnicas` da definição; embutida vira cópia do usuário). */
  ligarTecnica(defId: string, tid: string, on: boolean, o: { novaVersao?: boolean } = {}) {
    const d = this.def(defId);
    const { raw } = lerBancada(d);
    const cur = new Set((raw.tecnicas as string[] | undefined) ?? []);
    if (on) cur.add(tid);
    else cur.delete(tid);
    if (o.novaVersao) return this.gravarDefinicao(defId, { ...raw, tecnicas: [...cur] });
    const v = this.validar({ ...raw, tecnicas: [...cur] });
    this.ed().gravar(v);
    this.p.recarregar();
  }

  /**
   * Grava a definição como o editor faz ao aprovar uma proposta de escopo bancada: usada por projetos, sobe a versão
   * (arquiva a atual e prende nela as bancadas em andamento); sem projetos, grava direto.
   */
  private gravarDefinicao(defId: string, raw: Record<string, unknown>) {
    const usada = this.afetados(defId).length > 0;
    const { id: _id, ...resto } = raw;
    this.salvarBancada(defId, { bancada: resto, ...(usada ? { aplicar: "nova-versao" } : {}) });
  }

  /** Definição presa a uma versão arquivada (projeto que escolheu não seguir a nova versão). */
  versaoFixa(b: BenchRow, atual: BancadaDef | undefined): BancadaDef | undefined {
    if (!atual || b.versaoFixa === undefined || b.versaoFixa === atual.versao) return atual;
    return versaoArquivada(this.p.embutidas, this.p.usuario, atual.id, b.versaoFixa) ?? atual;
  }

  // ---------------------------------------------------------------- aba Configurar

  /** GET /api/projects/:id/benches/:bid/config */
  view(pid: string, bid: string) {
    const b = this.p.bancada(pid, bid);
    const def = this.p.defDe(b);
    if (!def) throw this.p.erro("esta bancada ainda não tem definição na biblioteca", 409);
    const aj = this.p.ajustes;
    const st = aj?.view();
    const principal = def.agentes.find((a) => a.principal)!;
    const tb = aj?.tecnicasDaBancada(def, principal);
    const liga = new Set(def.tecnicas ?? []);
    const doProjeto = new Set(this.extrasDe(pid).tecnicas ?? []);
    const tecnicas = (aj?.registry.list() ?? [])
      .filter((t) => ["comando", "mcp", "verificador", "perfil-agente", "tool-perfil"].includes(t.tipo))
      .map((t) => ({
        id: t.id, tipo: t.tipo, nome: t.nome, descricao: t.descricao, autor: t.autor, origem: t.origem, versao: t.versao,
        ativa: aj!.ativa(t), ligada: liga.has(t.id), ...(doProjeto.has(t.id) ? { soNesteProjeto: true } : {}), agentes: def.agentes.filter((a) => a.tecnicas?.includes(t.id)).map((a) => a.id),
        vale: !!tb?.usadas.includes(t.id),
        ...(t.tipo === "comando" || t.tipo === "mcp" || t.tipo === "verificador" ? { dados: t.dados } : {}),
      }));
    const agentesExecutaveis = new Set<string>(
      def.fases?.length
        ? [...def.fases.map((f) => f.agente), ...def.fases.filter((f) => f.verificar).map((f) => f.verificador ?? def.agentes.find((x) => x.papel === "verificador")?.id).filter((x): x is string => !!x)]
        : [principal.id],
    );
    const agentesNaoExecutados = def.agentes.filter((a) => !agentesExecutaveis.has(a.id)).map((a) => a.id);
    return {
      bench: { id: b.id, name: b.name, state: b.state, ...(b.versaoFixa !== undefined ? { versaoFixa: b.versaoFixa } : {}) },
      definicao: this.editor ? this.getBancada(def.id) : { id: def.id, origem: def.origem, versao: def.versao, bancada: lerBancada(def).raw },
      ...(agentesNaoExecutados.length ? { agentesNaoExecutados } : {}),
      catalogo: st?.modelos.catalogo ?? [],
      papeis: PAPEIS_BANCADA,
      ferramentas: TOOL_NAMES,
      skills: (st?.skills ?? []).map((s) => ({ id: s.id, nome: s.nome, descricao: s.descricao, origem: s.origem, ativa: s.ativa, agentes: s.agentes.filter((x) => x.startsWith(`${def.id}/`)).map((x) => x.split("/")[1]), todosAgentes: s.agentes, bancadas: s.bancadas })),
      tecnicas,
      faltando: tb?.faltando ?? [],
      propostas: this.listarPropostas(pid, bid),
      ultimoTeste: this.ultimos.get(`${pid}/${bid}`) ?? null,
    };
  }

  /** Botão "Rodar" da aba Configurar: o clique do usuário é a aprovação (registrado como humano na auditoria). */
  async rodarComando(pid: string, bid: string, cid: string) {
    const r = this.p.projeto(pid, true);
    const b = this.p.bancada(pid, bid);
    const def = this.p.defDe(b);
    if (!def) throw this.p.erro("esta bancada ainda não tem definição", 409);
    const t = this.p.ajustes?.registry.get(cid);
    if (!t || t.tipo !== "comando") throw this.p.erro("comando não encontrado", 404);
    const ligados = [...this.p.ajustes!.tecnicasDaBancada(def, def.agentes.find((a) => a.principal)).comandos, ...this.tecnicasDoProjeto(pid)];
    if (!ligados.some((x) => x.id === cid)) throw this.p.erro("esse comando não está ligado (ou está desligado) nesta bancada", 409);
    return rodarComando(t, this.p.pasta(r), { audit: this.p.audit, decidedBy: "human", quem: "usuário (aba Configurar)" });
  }

  /**
   * "Testar esta bancada": copia a pasta do projeto para uma pasta temporária, tira snapshot dela, roda o agente
   * principal lá (pedidos de permissão são negados na hora: ninguém responde num teste) e devolve custo, tempo, arquivos
   * gravados e resultado. A pasta do projeto não muda; a cópia é apagada no fim. O custo entra no projeto como "Teste".
   */
  async testar(pid: string, bid: string, task: unknown, o: { limiteMs?: number } = {}) {
    const r = this.p.projeto(pid, true);
    const b = this.p.bancada(pid, bid);
    const def = this.p.defDe(b);
    if (!def) throw this.p.erro("esta bancada ainda não tem definição", 409);
    if (task !== undefined && (typeof task !== "string" || task.length > 4000)) throw this.p.erro("task precisa ser um texto de até 4000 caracteres");
    this.p.checarTeto(r); // o teste gasta de verdade: respeita o teto do projeto
    const origem = this.p.pasta(r);
    if (!existsSync(origem)) throw this.p.erro("pasta do projeto ausente: ela foi apagada ou movida", 409);
    const key = `${pid}/${bid}`;
    if (this.testes.has(key)) throw this.p.erro("já existe um teste desta bancada rodando", 409);
    this.testes.add(key);
    const t0 = Date.now();
    const tmp = mkdtempSync(join(tmpdir(), "armes-teste-"));
    const pasta = join(tmp, "projeto");
    try {
      try {
        // sem seguir links/junções (nem copiá-los): a cópia só tem o que é de fato da pasta do projeto
        cpSync(origem, pasta, {
          recursive: true,
          filter: (src) => {
            if (["node_modules", ".armes", ".git"].includes(basename(src).toLowerCase())) return false;
            try {
              return !lstatSync(src).isSymbolicLink();
            } catch {
              return false;
            }
          },
        });
      } catch {
        throw this.p.erro("não consegui copiar a pasta do projeto para o teste", 409);
      }
      const snap = await createSnapshot(pasta, `antes do teste: ${bid}`);
      const a = def.agentes.find((x) => x.principal)!;
      const aj = this.p.ajustes;
      const cfg = aj?.cfgPara(this.p.cfg, { papel: a.papel, tier: a.tier, ...(a.modelo ? { modelo: a.modelo } : {}) }) ?? this.p.cfg;
      const s = new Session(cfg, this.p.workflow(def, this.ajusteDe(def, a, pid)), this.p.makeLlm(cfg), this.p.store, {
        project: pasta,
        sessionId: testeSessionId(pid, bid),
        permissionMode: r.permissionMode,
        askTimeoutMs: 1,
        ...(this.p.audit ? { audit: this.p.audit } : {}),
        ...(this.p.toolDriver ? { toolDriver: this.p.toolDriver } : {}),
        extraTools: () => this.ferramentasDaBancada(pid, bid, def, pasta, { propor: false }),
      });
      const arquivos = new Set<string>();
      let saida = "";
      const fim = new Promise<RunInfo>((ok) => {
        const off = s.subscribe((e: any) => {
          if (e.type === "tool" && e.status === "ok" && (e.name === "write_file" || e.name === "edit_file") && typeof e.path === "string") arquivos.add(e.path);
          if (e.type === "agent" && e.agent?.id !== "commander" && e.agent?.output) saida = e.agent.output;
          if (e.type === "run" && FINAL_RUN.includes(e.run.status)) {
            off();
            ok(e.run);
          }
        });
      });
      const pedido = typeof task === "string" && task.trim() ? task.trim() : "Teste curto da bancada: faça só o primeiro passo e encerre.";
      const texto = this.p.tarefa(r, def, b, pedido);
      if (!s.startTask(texto)) throw this.p.erro("não consegui iniciar o teste", 409);
      const limite = o.limiteMs ?? 10 * 60_000;
      let timer: NodeJS.Timeout | undefined;
      const run = await Promise.race([fim, new Promise<undefined>((ok) => (timer = setTimeout(() => ok(undefined), limite)))]);
      clearTimeout(timer);
      if (!run) s.stop();
      const res = {
        ok: run?.status === "done",
        status: run?.status ?? "tempo esgotado",
        custo: run?.totalUsd ?? 0,
        ms: Date.now() - t0,
        arquivos: [...arquivos],
        resultado: clip(saida.trim(), 4000),
        snapshot: snap.ok,
        tarefa: pedido,
        at: this.p.now(),
      };
      this.ultimos.set(key, res);
      return res;
    } finally {
      this.testes.delete(key);
      apagarDepois(tmp);
    }
  }
}

/** Apaga a cópia do teste. No Windows um processo filho que acabou de sair (git do snapshot, bash) pode segurar a pasta por
 * alguns instantes (EPERM/EBUSY): tenta de novo em segundo plano, sem derrubar o resultado do teste. */
function apagarDepois(dir: string, tentativas = 10) {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  } catch {
    if (tentativas > 0) setTimeout(() => apagarDepois(dir, tentativas - 1), 1000).unref();
  }
}

export const testeSessionId = (pid: string, bid: string) => `projeto:${pid}:teste:${bid}`;

const TIPO_TXT: Record<TipoProposta, string> = { skill: "a skill", agente: "o agente", comando: "o comando", mcp: "o MCP", bancada: "a bancada" };
export { TIPOS_PROPOSTA };
