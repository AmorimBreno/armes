import { join } from "node:path";
import type { TurnDriver } from "../agent/loop.js";
import { isInside, type AuditLog } from "../agent/permissions.js";
import { fauxDriver } from "../core/agent-driver.js";
import type { Llm } from "../core/llm.js";
import type { ArmesConfig, PapelAgente, PermissionMode, Role } from "../core/types.js";
import type { TipoProjeto } from "../workbench/plataformas.js";
import type { CatalogoSkills, HostConversa, Nivel, SpecDriver } from "./tipos.js";
import { carregarEspecialistas, type Especialista } from "./especialistas.js";
import type { RegistroConversa } from "./registro.js";
import { catalogoDeSkills, type OpcoesCatalogo } from "./skills.js";

/** O que passa direto para o anfitrião, sem adaptar nada aqui. Tudo opcional: quem não entrega fica com o de hoje. */
const REPASSADOS = ["mes", "preco", "veImagem", "trabalhos", "modeloDoChefe", "segundoRevisor", "desktop", "web", "mcpChat", "extras", "textosDoChefe", "compararTestes", "conferenciaLiberada", "liberarConferencia", "bancoDeProcessos", "agora"] as const;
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
  nivel(): Nivel;
  conselho(): boolean;
  memoria(): string | undefined;
  cfg(alvo?: { papel: PapelAgente; tier: SpecDriver["tier"]; modelo?: string }): ArmesConfig;
  makeLlm(cfg: ArmesConfig): Llm;
  /** pastas dos especialistas: a do Armes e a do usuário (a do usuário sobrepõe a de mesmo id) */
  agentesDirs: { dir: string; origem: "armes" | "usuario" }[];
  /** pastas de guias; as que ficam dentro de `agentesDirs` têm a origem delas, e as outras são da ECC */
  skillsDirs: string[];
  snapshot(label: string): Promise<string | undefined>;
  diff(snapshot: string): Promise<string | undefined>;
  antesDoComando?(comando: string): void;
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

const ROLE: Partial<Record<PapelAgente | "chefe", Role>> = { planejador: "planner", implementador: "implementer", revisor: "reviewer", verificador: "verifier" };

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

/** De quem é cada pasta de guias. Só a do app escapa do filtro de conteúdo importado: na dúvida, é de fora. */
function origemDaPasta(dir: string, agentesDirs: DepsConversa["agentesDirs"]): OpcoesCatalogo["pastas"][number]["origem"] {
  const donos = agentesDirs.filter((a) => isInside(a.dir, dir)).sort((a, b) => b.dir.length - a.dir.length);
  return donos[0]?.origem ?? "ecc";
}

export function hostDoProjeto(d: DepsConversa): HostConversa {
  const avisados = new Set<string>();
  const especialistas = (): Especialista[] => {
    const r = carregarEspecialistas(d.agentesDirs);
    for (const e of r.erros) {
      if (avisados.has(e)) continue;
      avisados.add(e);
      d.avisarErro?.(e);
    }
    return r.lista.filter((e) => !e.tipos || e.tipos.includes(d.tipo()));
  };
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
      const reserva = spec.reservaMes ? { reservaMes: spec.reservaMes } : {};
      // o roteiro do demo não passa por `agentDriver`, que já conta o gasto dele: sem isto, ficaria fora da conta do mês
      if (llm.mode === "demo") return llm.contarNoMes(driverDemo(spec, cfg), { agente: spec.agente, projeto: d.projeto, ...reserva });
      const role = ROLE[spec.papel];
      return llm.agentDriver({ agent: spec.agente, tier: spec.tier, projeto: d.projeto, ...reserva, ...(role ? { role } : {}), tools: spec.ferramentas, ...(spec.afinidade ? { afinidade: spec.afinidade } : {}), ...(spec.modelo ? { modelo: spec.modelo } : {}), ...(spec.esforco ? { reasoning: spec.esforco } : {}) });
    },
    especialistas,
    skills(para?: string): CatalogoSkills {
      const doApp = d.agentesDirs.find((a) => a.origem === "armes")?.dir;
      const quem = para && para !== "chefe" ? { id: para, guias: especialistas().find((e) => e.id === para)?.guias ?? [] } : (para as "chefe" | undefined);
      return catalogoDeSkills({
        pastas: d.skillsDirs.map((dir) => ({ dir, origem: origemDaPasta(dir, d.agentesDirs) })),
        ...(doApp ? { externas: join(doApp, "skills-externas") } : {}),
        ...(quem ? { para: quem } : {}),
      });
    },
    snapshot: d.snapshot,
    diff: d.diff,
    ...(d.antesDoComando ? { antesDoComando: d.antesDoComando } : {}),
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
