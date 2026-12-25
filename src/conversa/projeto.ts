import type { TurnDriver } from "../agent/loop.js";
import type { AuditLog } from "../agent/permissions.js";
import { fauxDriver } from "../core/agent-driver.js";
import type { Llm } from "../core/llm.js";
import type { ExtraTool } from "../core/session.js";
import type { ArmesConfig, PermissionMode, Role } from "../core/types.js";
import { createSkillLoader } from "../workbench/loader.js";
import type { PapelBancada, TipoProjeto } from "../workbench/bancada.js";
import type { CatalogoSkills, HostConversa, NivelConversa, SpecDriver } from "./tipos.js";
import { carregarEspecialistas, type Especialista } from "./especialistas.js";
import type { RegistroConversa } from "./registro.js";

/** O que passa direto para o anfitrião, sem adaptar nada aqui. Tudo opcional: quem não entrega fica com o de hoje. */
const REPASSADOS = ["mes", "preco", "veImagem", "trabalhos", "modeloDoChefe", "segundoRevisor", "desktop", "web", "mcpChat", "textosDoChefe", "compararTestes", "conferenciaLiberada", "liberarConferencia", "bancoDeProcessos", "agora"] as const;
type Repassados = Pick<HostConversa, (typeof REPASSADOS)[number]>;

/**
 * Peças que o ProjectManager entrega para montar o anfitrião da conversa de um projeto (src/conversa/conversa.ts).
 * Ficam aqui para o gerenciador só ligar os fios.
 */
export interface DepsConversa extends Repassados {
  projeto: string;
  dir(): string;
  /** tipo do projeto: filtra os especialistas que só servem para alguns tipos */
  tipo(): TipoProjeto;
  nomeChefe(): string;
  modoPermissao(): PermissionMode;
  nivel(): NivelConversa;
  conselho(): boolean;
  memoria(): string | undefined;
  cfg(alvo?: { papel: PapelBancada; tier: SpecDriver["tier"]; modelo?: string }): ArmesConfig;
  makeLlm(cfg: ArmesConfig): Llm;
  /** pastas dos especialistas: a do Armes e a do usuário (a do usuário sobrepõe a de mesmo id) */
  agentesDirs: { dir: string; origem: "armes" | "usuario" }[];
  /** pastas de skills que os especialistas e o principal podem carregar */
  skillsDirs: string[];
  mcp(ids?: string[]): ExtraTool[];
  snapshot(label: string): Promise<string | undefined>;
  diff(snapshot: string): Promise<string | undefined>;
  comandosDeTeste(): string[];
  /** teto do agente principal por trabalho; ausente = sem teto (vale o limite do mês) */
  limiteUsd?(): number;
  tetoAtingido?: () => string | undefined;
  registro: RegistroConversa;
  audit?: AuditLog;
  askTimeoutMs?: number;
  mensagem: HostConversa["mensagem"];
  fecharCartao: HostConversa["fecharCartao"];
  evento: HostConversa["evento"];
  custo: HostConversa["custo"];
  terminou?: () => void;
  /** erros ao ler os arquivos de especialistas (aparecem uma vez por arquivo) */
  avisarErro?: (erro: string) => void;
}

const ROLE: Partial<Record<PapelBancada | "chefe", Role>> = { planejador: "planner", implementador: "implementer", revisor: "reviewer", verificador: "verifier" };

/** Motorista do modo demo: roteiro determinístico; `demoFalha` simula um modelo que recusa o pedido (não é falha de rede). */
export function driverDemo(spec: SpecDriver, cfg: ArmesConfig): TurnDriver {
  const model = spec.modelo ?? cfg.tiers[spec.tier].model;
  const d = fauxDriver((ctx) => spec.roteiro(ctx), { model, price: cfg.demoPricing[spec.tier] });
  if (!spec.demoFalha) return d;
  return {
    model,
    turn: async () => {
      throw new Error(`400 o modelo ${model} recusou o pedido (falha simulada do modo demo)`);
    },
  };
}

/** os campos ausentes ficam ausentes, e não `undefined` */
const repassar = (d: Repassados): Repassados => Object.fromEntries(REPASSADOS.filter((c) => d[c] !== undefined).map((c) => [c, d[c]]));

export function hostDoProjeto(d: DepsConversa): HostConversa {
  const avisados = new Set<string>();
  return {
    projeto: d.projeto,
    dir: d.dir,
    nomeChefe: d.nomeChefe,
    modoPermissao: d.modoPermissao,
    nivel: d.nivel,
    conselho: d.conselho,
    memoria: d.memoria,
    driver(spec) {
      const papel = spec.papel === "chefe" ? undefined : spec.papel;
      const cfg = d.cfg(papel ? { papel, tier: spec.tier, ...(spec.modelo ? { modelo: spec.modelo } : {}) } : undefined);
      const llm = d.makeLlm(cfg);
      if (llm.mode === "demo") return driverDemo(spec, cfg);
      const role = ROLE[spec.papel];
      return llm.agentDriver({ agent: spec.agente, tier: spec.tier, ...(role ? { role } : {}), tools: spec.ferramentas, ...(spec.afinidade ? { afinidade: spec.afinidade } : {}), ...(spec.papel === "chefe" && spec.modelo ? { modelo: spec.modelo } : {}), ...(spec.papel === "chefe" && spec.esforco ? { reasoning: spec.esforco } : {}) });
    },
    especialistas(): Especialista[] {
      const r = carregarEspecialistas(d.agentesDirs);
      for (const e of r.erros) {
        if (avisados.has(e)) continue;
        avisados.add(e);
        d.avisarErro?.(e);
      }
      return r.lista.filter((e) => !e.tipos || e.tipos.includes(d.tipo()));
    },
    skills(): CatalogoSkills {
      const loaders = d.skillsDirs.flatMap((dir) => {
        try {
          return [createSkillLoader({ dir, maxChars: 200_000 })];
        } catch {
          return [];
        }
      });
      return {
        indice: () => {
          const vistos = new Set<string>();
          return loaders.flatMap((l) => l.index()).filter((s) => (vistos.has(s.name) ? false : (vistos.add(s.name), true))).map((s) => ({ name: s.name, description: s.description }));
        },
        carregar: (nome) => {
          for (const l of loaders) if (l.index().some((s) => s.name === nome)) return l.load(nome).content;
          throw new Error(`skill ${nome} não existe`);
        },
      };
    },
    mcp: d.mcp,
    snapshot: d.snapshot,
    diff: d.diff,
    comandosDeTeste: d.comandosDeTeste,
    ...(d.limiteUsd ? { limiteUsd: d.limiteUsd } : {}),
    ...(d.tetoAtingido ? { tetoAtingido: d.tetoAtingido } : {}),
    registro: d.registro,
    ...(d.audit ? { audit: d.audit } : {}),
    ...(d.askTimeoutMs !== undefined ? { askTimeoutMs: d.askTimeoutMs } : {}),
    mensagem: d.mensagem,
    fecharCartao: d.fecharCartao,
    evento: d.evento,
    custo: d.custo,
    ...(d.terminou ? { terminou: d.terminou } : {}),
    ...repassar(d),
  };
}
