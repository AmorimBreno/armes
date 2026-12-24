import { dirname, join } from "node:path";
import { policyForMode } from "../agent/permissions.js";
import { profileTools } from "../agent/profile.js";
import { ESFORCOS, type ModeloEEsforco, type ModeloFaltando } from "../conversa/tipos.js";
import type { PrecoPorMilhao } from "../core/conta-mes.js";
import { toolsOf } from "../core/tool-events.js";
import { PERMISSION_MODES, TOOL_NAMES, type ArmesConfig, type Role, type Tier, type TierConfig, type ToolName } from "../core/types.js";
import { inferRole, profilesOf } from "../providers/index.js";
import { aceitaImagem } from "../providers/pi.js";
import { basePriceTable, mergePriceTable, type PriceTable } from "../providers/pricing.js";
import { podePromoverTecnica } from "../tecnicas/ledger.js";
import { MetricStore, type Medicao } from "../tecnicas/metricas.js";
import { ID_TECNICA, TecnicaRegistry, tiposTecnica, type Escopo, type Tecnica } from "../tecnicas/registry.js";
import { PAPEL_PADRAO, type AgenteDef, type BancadaDef, type PapelBancada, type PromptOpts } from "../workbench/bancada.js";
import { createSkillLoader } from "../workbench/loader.js";
import {
  catalogoModelos,
  ehEsforco,
  ESFORCO_PADRAO,
  MAX_USD,
  mensalValido,
  MENSAL_USD_MIN,
  MENSAL_USD_PADRAO,
  PAPEIS_CONFIG,
  parseSettings,
  precoNaTabela,
  SettingsFile,
  TIERS,
  type ModeloCatalogo,
  type ModelosDaConversa,
  type PapelConfig,
  type Settings,
  type SkillAjuste,
} from "./config.js";

export * from "./config.js";

/**
 * Configurações do app (docs/API.md "Configurações", docs/TECNICAS.md): junta a config do usuário (`config.json`), o
 * registro de técnicas e as medições, e diz ao núcleo como aplicar cada coisa (modelo da sessão, ferramentas do papel,
 * skills do agente, técnicas de uma execução). Sem mudança nenhuma salva, o resultado é o comportamento padrão.
 */

export class AjustesError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "AjustesError";
  }
}

export interface AjustesOptions {
  cfg: ArmesConfig;
  /** pasta de dados do usuário: `config.json` e `tecnicas/` */
  dataDir: string;
  /** técnicas embutidas do repositório (`tecnicas/`) */
  repoTecnicasDir?: string;
  /** `bancadas/ecc` (skills curadas, com manifesto) */
  eccDir?: string;
  /** SQLite das medições (o mesmo do núcleo) */
  dbPath: string;
  prices?: PriceTable;
}

/** papel da bancada → papel do núcleo (resolveModel) no chat do projeto */
const ROLE_DO_PAPEL: Partial<Record<PapelConfig, Role>> = { planejador: "planner", implementador: "implementer", revisor: "reviewer", verificador: "verifier", orquestrador: "commander" };
const PAPEL_DA_ROLE: Partial<Record<Role, PapelConfig>> = { planner: "planejador", implementer: "implementador", reviewer: "revisor", verifier: "verificador", commander: "orquestrador" };

/** tipos de técnica que se ligam por bancada/agente (docs/TECNICAS.md) */
export const TIPOS_POR_BANCADA = ["comando", "mcp", "verificador", "perfil-agente", "tool-perfil"];
/** destes, os que valem como padrão global quando a bancada não liga nenhum do tipo */
const PADRAO_GLOBAL = ["perfil-agente", "tool-perfil"];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const ACAO: Record<string, string> = { allow: "livre", ask: "pede aprovação", deny: "bloqueada" };

export class Ajustes {
  readonly registry: TecnicaRegistry;
  readonly metricas: MetricStore;
  private file: SettingsFile;
  private s: Settings;
  private avisos: string[] = [];
  private catalogo: ModeloCatalogo[];
  private prices: PriceTable;
  private biblioteca: () => BancadaDef[] = () => [];
  private listeners = new Set<() => void>();

  constructor(private o: AjustesOptions) {
    this.prices = o.prices ?? mergePriceTable(basePriceTable(), o.cfg.pricing);
    this.catalogo = catalogoModelos(o.cfg, this.prices);
    this.registry = new TecnicaRegistry({
      fontes: [...(o.repoTecnicasDir ? [{ dir: o.repoTecnicasDir, origem: "embutida" as const }] : []), { dir: join(o.dataDir, "tecnicas"), origem: "usuario" }],
      ...(o.eccDir ? { eccDir: o.eccDir } : {}),
    });
    this.metricas = new MetricStore(o.dbPath);
    this.file = new SettingsFile(join(o.dataDir, "config.json"));
    const r = this.file.read();
    const p = parseSettings(r.raw, this.ids());
    this.s = p.settings;
    this.avisos = [...(r.erro ? [r.erro] : []), ...p.avisos];
  }

  /** A biblioteca de bancadas vem do ProjectManager (para validar bancadas e agentes e listar onde cada skill vale). */
  usarBiblioteca(fn: () => BancadaDef[]) {
    this.biblioteca = fn;
  }

  /** Avisa quando algo muda (o ProjectManager refaz as sessões livres; as ocupadas, quando terminarem). */
  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private ids() {
    return new Set(this.catalogo.map((m) => m.id));
  }

  /** Catálogo de modelos (ex.: escolher o modelo de outro provedor para o verificador de design). */
  modelosDoCatalogo() {
    return this.catalogo;
  }

  private save(next: Settings) {
    this.file.write(next);
    this.s = next;
    this.avisos = []; // o arquivo foi reescrito inteiro e válido
    for (const l of this.listeners) l();
  }

  settings(): Settings {
    return clone(this.s);
  }

  /** `mensalUsd` vem sempre: sem escolha, o padrão. */
  limites() {
    return { ...this.s.limites, mensalUsd: this.s.limites.mensalUsd ?? MENSAL_USD_PADRAO };
  }

  // ---------------------------------------------------------------- modelos do chat simples

  private get perfil() {
    return profilesOf(this.o.cfg)[this.o.cfg.provider];
  }

  /** Escolha do usuário, depois o perfil do provedor. Faltou, ou está fora do catálogo: diz o que falta, sem trocar por outro. */
  private modeloDaConversa(papel: ModeloFaltando["papel"], escolha: Partial<ModeloEEsforco> | undefined, padrao: TierConfig | undefined): ModeloEEsforco | ModeloFaltando {
    const quem = papel === "chefe" ? "o Chefe" : "o segundo revisor";
    const modelo = escolha?.modelo ?? padrao?.model;
    if (!modelo) return { papel, motivo: `O provedor "${this.o.cfg.provider}" não tem um modelo definido para ${quem}. Escolha um em Configurações, Modelos.` };
    if (!this.ids().has(modelo)) return { papel, motivo: `O modelo "${modelo}", definido para ${quem}, não está no catálogo do provedor "${this.o.cfg.provider}". Escolha outro em Configurações, Modelos.` };
    // o esforço do perfil foi pensado para o modelo do perfil: não acompanha um modelo escolhido pelo usuário
    return { modelo, esforco: escolha?.esforco ?? (escolha?.modelo ? undefined : padrao?.reasoning) ?? ESFORCO_PADRAO };
  }

  modeloDoChefe(): ModeloEEsforco | ModeloFaltando {
    return this.modeloDaConversa("chefe", this.s.modelos.conversa.chefe, this.perfil?.conversa?.chefe);
  }

  /** Ligado por padrão (só o nível Máximo o usa). Ligado sem modelo: `falta` diz por quê. */
  segundoRevisor(): { ligado: boolean; modelo?: ModeloEEsforco; falta?: ModeloFaltando } {
    const escolha = this.s.modelos.conversa.segundoRevisor;
    if (escolha?.ligado === false) return { ligado: false };
    const r = this.modeloDaConversa("segundo-revisor", escolha, this.perfil?.conversa?.segundo_revisor);
    return "motivo" in r ? { ligado: true, falta: r } : { ligado: true, modelo: r };
  }

  /** Preço da tabela por 1 milhão de tokens; undefined = a tabela não conhece o modelo. */
  precoDe(id: string): PrecoPorMilhao | undefined {
    const p = precoNaTabela(this.o.cfg, this.prices, id);
    return p && { input: p.input, output: p.output, cacheRead: p.cacheRead ?? p.input, cacheWrite: p.cacheWrite ?? p.input };
  }

  /** O modelo lê imagem? Modelo desconhecido: não. */
  veImagem(id: string): boolean {
    return !!this.perfil && aceitaImagem(this.perfil.type, id);
  }

  close() {
    this.metricas.close();
  }

  // ---------------------------------------------------------------- aplicação no núcleo

  ativa(t: Tecnica): boolean {
    const over = t.tipo === "skill" ? this.s.skills[t.id]?.ativa : this.s.tecnicas[t.id]?.ativa;
    return over ?? t.ativa;
  }

  private preco(id: string) {
    const m = this.catalogo.find((x) => x.id === id);
    return m && m.entrada !== null && m.saida !== null ? { input: m.entrada, output: m.saida } : undefined;
  }

  /**
   * Config efetiva de uma sessão. Bancada (`papel` + `tier` do agente principal): o modelo do papel, senão o do nível.
   * Chat (sem papel): os níveis e, por papel do núcleo (Planner, Implementer, Commander...), o modelo do papel no
   * perfil principal. Também troca o teto por execução (`stop.maxUsd`) e o preço do modo demo do nível pelo do modelo.
   */
  cfgPara(base: ArmesConfig, alvo?: { papel: PapelBancada; tier: Tier; modelo?: string }): ArmesConfig {
    const { niveis, papeis } = this.s.modelos;
    // modelo fixo do agente (editor da bancada) só vale se estiver no catálogo; fora dele, segue papel/nível
    const fixo = alvo?.modelo && this.ids().has(alvo.modelo) ? alvo.modelo : undefined;
    if (!fixo && !Object.keys(niveis).length && !Object.keys(papeis).length && this.s.limites.execucaoUsd === undefined) return base;
    const cfg = clone(base);
    const profile = profilesOf(cfg)[cfg.provider];
    const setTier = (t: Tier, model: string) => {
      cfg.tiers[t] = { ...cfg.tiers[t], model };
      if (profile?.tiers?.[t]) profile.tiers[t] = { ...profile.tiers[t]!, model };
      const p = this.preco(model);
      if (p) cfg.demoPricing[t] = p;
    };
    for (const t of TIERS) if (niveis[t]) setTier(t, niveis[t]!);
    if (alvo) {
      const m = fixo ?? papeis[alvo.papel];
      if (m) setTier(alvo.tier, m);
    } else if (profile && cfg.providers?.[cfg.provider]) {
      for (const [papel, model] of Object.entries(papeis)) {
        const role = ROLE_DO_PAPEL[papel as PapelConfig];
        if (!role || !model) continue;
        profile.roles = { ...(profile.roles ?? {}), [role]: { ...(profile.roles?.[role] ?? {}), model } };
      }
    }
    if (this.s.limites.execucaoUsd !== undefined) cfg.stop = { ...cfg.stop, maxUsd: this.s.limites.execucaoUsd };
    return cfg;
  }

  /** Ferramentas que sobram para um papel: as da definição menos as desligadas (de todo ou só para o papel). */
  ferramentas(papel: PapelConfig | undefined, base: ToolName[]): ToolName[] {
    return base.filter((t) => {
      const e = this.s.tools[t];
      if (e?.ativa === false) return false;
      return !(papel && e?.papeis?.[papel] === false);
    });
  }

  /** Papel configurável de um nó do chat do projeto (pelo nome do agente: Planner → planejador...). */
  papelDoAgente(agent: string | undefined): PapelConfig | undefined {
    const role = inferRole(agent);
    return role ? PAPEL_DA_ROLE[role] : undefined;
  }

  /** Skills da definição para um agente (o padrão, sem configuração). */
  private padraoDoAgente(def: BancadaDef, a: AgenteDef): string[] {
    if (!def.skills) return [];
    let names: string[];
    try {
      names = createSkillLoader({ dir: def.skills.dir }).index().map((e) => e.name);
    } catch {
      return [];
    }
    const pool = a.skills ?? def.skills.usar;
    return pool ? names.filter((n) => pool.includes(n)) : names;
  }

  private skillOn(id: string, def: BancadaDef, a: AgenteDef, padrao: boolean): boolean {
    const t = this.registry.get(id);
    if (t && !this.ativa(t)) return false;
    const e: SkillAjuste | undefined = this.s.skills[id];
    if (e?.ativa === false) return false;
    const naBancada = e?.bancadas ? e.bancadas.includes(def.id) : padrao;
    if (!naBancada) return false;
    const daqui = (e?.agentes ?? []).filter((x) => x.startsWith(`${def.id}/`));
    return daqui.length ? daqui.includes(`${def.id}/${a.id}`) : e?.bancadas?.includes(def.id) ? true : padrao;
  }

  /** Skills efetivas de um agente: o filtro das da definição, as acrescentadas (ECC fora do padrão ou do usuário) e os ids. */
  skillsDoAgente(def: BancadaDef, a: AgenteDef): PromptOpts & { ids: string[] } {
    const padrao = new Set(this.padraoDoAgente(def, a));
    const ids = [...padrao].filter((n) => this.skillOn(n, def, a, true));
    const extras: NonNullable<PromptOpts["extras"]> = [];
    for (const t of this.registry.list("skill")) {
      if (padrao.has(t.id) || !this.skillOn(t.id, def, a, false)) continue;
      ids.push(t.id);
      extras.push({ nome: t.id, descricao: t.descricao, ...(t.origem === "usuario" ? { conteudo: String(t.dados.conteudo ?? "") } : {}) });
    }
    const on = new Set(ids);
    return { filtro: (n) => on.has(n), extras, ids };
  }

  /**
   * Técnicas ativas de uma execução (com a versão): as skills do agente, as da bancada (`ligadas`, de
   * `tecnicasDaBancada`) e as ativas dos outros tipos no escopo. Tipos que se ligam por bancada (comando, mcp,
   * verificador, perfil-agente, tool-perfil) só contam quando ligados, ou como padrão global quando a bancada não
   * liga nenhum do tipo (perfil-agente e tool-perfil).
   */
  tecnicasDaExecucao(escopo: Escopo, skillIds: string[] = [], ligadas?: string[]): { id: string; versao: string }[] {
    const out: { id: string; versao: string }[] = [];
    const lig = ligadas ? new Set(ligadas) : undefined;
    const tiposLigados = new Set(this.registry.list().filter((t) => lig?.has(t.id)).map((t) => t.tipo));
    for (const t of this.registry.list()) {
      let on: boolean;
      if (t.tipo === "skill") on = skillIds.includes(t.id);
      else if (lig && TIPOS_POR_BANCADA.includes(t.tipo)) on = lig.has(t.id) || (!tiposLigados.has(t.tipo) && PADRAO_GLOBAL.includes(t.tipo) && this.ativa(t) && t.escopo.includes(escopo));
      else on = this.ativa(t) && t.escopo.includes(escopo);
      if (on) out.push({ id: t.id, versao: t.versao });
    }
    return out;
  }

  /**
   * Técnicas que valem para um agente de bancada: as ligadas a ele (`agente.tecnicas`) e à bancada (`tecnicas`), só
   * as que existem no registro, estão ativas e têm o escopo bancada. Perfil de agente e perfil de ferramentas: vale o
   * primeiro ligado; sem nenhum ligado, o primeiro ativo do registro (o padrão global). Verificador: o primeiro ligado.
   * Comandos e MCP: todos os ligados. `faltando` = ids citados que não existem ou estão desligados.
   */
  tecnicasDaBancada(def: BancadaDef, a?: AgenteDef) {
    const ids = [...new Set([...(a?.tecnicas ?? []), ...(def.tecnicas ?? [])])];
    const faltando: string[] = [];
    const ligadas: Tecnica[] = [];
    for (const id of ids) {
      const t = this.registry.get(id);
      if (!t || t.tipo === "skill" || !this.ativa(t) || !t.escopo.includes("bancada")) faltando.push(id);
      else ligadas.push(t);
    }
    const primeiro = (tipo: string, padrao: boolean) =>
      ligadas.find((t) => t.tipo === tipo) ?? (padrao ? this.registry.list(tipo).find((t) => this.ativa(t) && t.escopo.includes("bancada")) : undefined);
    const perfil = primeiro("perfil-agente", true);
    const toolPerfil = primeiro("tool-perfil", true);
    const verificador = primeiro("verificador", false);
    const comandos = ligadas.filter((t) => t.tipo === "comando");
    const mcps = ligadas.filter((t) => t.tipo === "mcp");
    const usadas = [perfil, toolPerfil, verificador, ...comandos, ...mcps].filter((t): t is Tecnica => !!t).map((t) => t.id);
    return { perfil, toolPerfil, verificador, comandos, mcps, faltando, usadas };
  }

  registrar(m: Medicao) {
    try {
      this.metricas.registrar(m);
    } catch (e) {
      console.error("[armes] medição não gravada:", e instanceof Error ? e.message : e);
    }
  }

  // ---------------------------------------------------------------- leitura (API)

  private skillView(t: Tecnica) {
    const bancadas: string[] = [];
    const agentes: string[] = [];
    for (const def of this.biblioteca()) {
      for (const a of def.agentes) {
        const padrao = this.padraoDoAgente(def, a).includes(t.id);
        if (this.skillOn(t.id, def, a, padrao)) {
          if (!bancadas.includes(def.id)) bancadas.push(def.id);
          agentes.push(`${def.id}/${a.id}`);
        }
      }
    }
    const e = this.s.skills[t.id];
    return {
      id: t.id,
      nome: t.nome,
      descricao: t.descricao,
      origem: t.origem === "usuario" ? ("usuario" as const) : ("ecc" as const),
      versao: t.versao,
      autor: t.autor,
      ativa: this.ativa(t),
      bancadas,
      agentes,
      ...(e?.bancadas || e?.agentes ? { ajuste: { ...(e.bancadas ? { bancadas: e.bancadas } : {}), ...(e.agentes ? { agentes: e.agentes } : {}) } } : {}),
      ...(t.origem === "usuario" ? { conteudo: String(t.dados.conteudo ?? "") } : {}),
    };
  }

  private toolsView() {
    const usadaPor = (name: ToolName) =>
      this.biblioteca().flatMap((d) => d.agentes.filter((a) => toolsOf(a.ferramentas).includes(name)).map((a) => `${d.id}/${a.id}`));
    return TOOL_NAMES.map((name) => {
      const e = this.s.tools[name];
      const ativa = e?.ativa !== false;
      const permissao = Object.fromEntries(PERMISSION_MODES.map((m) => [m, policyForMode(m).tools[name]]));
      return {
        name,
        descricao: profileTools([name])[0]?.description ?? name,
        permissao,
        permissaoTexto: PERMISSION_MODES.map((m) => `${m}: ${ACAO[policyForMode(m).tools[name]]}`).join(" · ") + (name === "bash" ? " (rm, git, npm e parecidos pedem aprovação; rede, privilégio e segredos bloqueados)" : ""),
        papeis: Object.fromEntries(PAPEIS_CONFIG.map((p) => [p, ativa && e?.papeis?.[p] !== false])),
        padrao: PAPEIS_CONFIG.filter((p) => p !== "orquestrador" && toolsOf(PAPEL_PADRAO[p as PapelBancada].ferramentas).includes(name)),
        usadaPor: usadaPor(name),
        ativa,
      };
    });
  }

  private modelosView() {
    const { niveis, papeis } = this.s.modelos;
    const nv = Object.fromEntries(TIERS.map((t) => [t, { padrao: this.o.cfg.tiers[t].model, escolhido: niveis[t] ?? null, atual: niveis[t] ?? this.o.cfg.tiers[t].model }])) as Record<Tier, { padrao: string; escolhido: string | null; atual: string }>;
    const pp = Object.fromEntries(
      PAPEIS_CONFIG.map((p) => {
        const nivel: Tier | null = p === "orquestrador" ? null : PAPEL_PADRAO[p as PapelBancada].tier;
        return [p, { nivel, escolhido: papeis[p] ?? null, atual: papeis[p] ?? (nivel ? nv[nivel].atual : null) }];
      }),
    );
    return { provedor: this.o.cfg.provider, asOf: this.prices.asOf, niveis: nv, papeis: pp, conversa: this.conversaView(), catalogo: this.catalogo };
  }

  /** `atual` = o que vai rodar; null com `falta` = o usuário precisa escolher */
  private conversaView() {
    const { chefe, segundoRevisor } = this.s.modelos.conversa;
    const perfil = this.perfil?.conversa;
    const padrao = (t: TierConfig | undefined): ModeloEEsforco | null => (t ? { modelo: t.model, esforco: t.reasoning ?? ESFORCO_PADRAO } : null);
    const situacao = (r: ModeloEEsforco | ModeloFaltando) => ("motivo" in r ? { atual: null, falta: r.motivo } : { atual: r, falta: null });
    const { ligado, ...revisor } = segundoRevisor ?? { ligado: true };
    return {
      chefe: { padrao: padrao(perfil?.chefe), escolhido: chefe ?? null, ...situacao(this.modeloDoChefe()) },
      // desligado também mostra o modelo: é o que volta a valer ao ligar
      segundoRevisor: { ligado, padrao: padrao(perfil?.segundo_revisor), escolhido: Object.keys(revisor).length ? revisor : null, ...situacao(this.modeloDaConversa("segundo-revisor", revisor, perfil?.segundo_revisor)) },
    };
  }

  tecnicasView() {
    const resumo = this.metricas.resumoPorTecnica();
    return {
      tipos: tiposTecnica(),
      tecnicas: this.registry.list().map((t) => ({
        id: t.id,
        tipo: t.tipo,
        versao: t.versao,
        nome: t.nome,
        descricao: t.descricao,
        autor: t.autor,
        origem: t.origem,
        escopo: t.escopo,
        ativa: this.ativa(t),
        ...(Array.isArray(t.dados.avisos) ? { avisos: t.dados.avisos as string[] } : {}),
        metricas: resumo.get(t.id) ?? { amostras: 0, custoTotal: 0, custoMedio: 0, taxaSucesso: null, turnosMedios: 0 },
      })),
      issues: this.registry.issues().map((i) => ({ tecnica: i.tecnica, origem: i.origem, message: i.message })),
    };
  }

  /** GET /api/settings */
  view() {
    return {
      modelos: this.modelosView(),
      limites: { projetoUsd: this.s.limites.projetoUsd ?? null, execucaoUsd: this.s.limites.execucaoUsd ?? null, execucaoPadrao: this.o.cfg.stop.maxUsd, mensalUsd: this.limites().mensalUsd },
      tools: this.toolsView(),
      skills: this.registry.list("skill").map((t) => this.skillView(t)),
      papeis: PAPEIS_CONFIG,
      bancadas: this.biblioteca().map((d) => ({ id: d.id, nome: d.nome, agentes: d.agentes.map((a) => ({ id: a.id, papel: a.papel, principal: a.principal })) })),
      tecnicas: this.tecnicasView(),
      avisos: [...this.avisos],
    };
  }

  metricasDe(id: string) {
    const t = this.registry.get(id);
    if (!t) throw new AjustesError("técnica não encontrada", 404);
    return { id: t.id, tipo: t.tipo, versao: t.versao, ativa: this.ativa(t), ...this.metricas.daTecnica(id) };
  }

  // ---------------------------------------------------------------- mudanças (API)

  private modelo(v: unknown, onde: string): string | undefined {
    if (v === null) return undefined;
    if (typeof v !== "string" || !this.ids().has(v)) throw new AjustesError(`modelo desconhecido em ${onde}: ${String(v)} (escolha um do catálogo)`);
    return v;
  }

  /** `{ modelo?, esforco? }` do corpo por cima do que já estava escolhido; null volta ao padrão daquele campo. */
  private escolhaDaConversa(atual: Partial<ModeloEEsforco>, v: unknown, onde: string, campos: string[]): Partial<ModeloEEsforco> {
    if (!isObj(v)) throw new AjustesError(`${onde} precisa ser um objeto { ${campos.join(", ")} } (ou null para o padrão)`);
    const extra = Object.keys(v).filter((k) => !campos.includes(k));
    if (extra.length) throw new AjustesError(`campos não aceitos em ${onde}: ${extra.join(", ")} (use ${campos.join(", ")})`);
    if (v.esforco !== undefined && v.esforco !== null && !ehEsforco(v.esforco)) throw new AjustesError(`esforço desconhecido em ${onde}: ${String(v.esforco)} (use ${ESFORCOS.join(", ")})`);
    const modelo = v.modelo === undefined ? atual.modelo : this.modelo(v.modelo, onde);
    const esforco = v.esforco === undefined ? atual.esforco : ehEsforco(v.esforco) ? v.esforco : undefined;
    return { ...(modelo ? { modelo } : {}), ...(esforco ? { esforco } : {}) };
  }

  private setConversa(c: ModelosDaConversa, body: unknown) {
    if (!isObj(body)) throw new AjustesError("conversa precisa ser um objeto { chefe?, segundoRevisor? }");
    const extra = Object.keys(body).filter((k) => !["chefe", "segundoRevisor"].includes(k));
    if (extra.length) throw new AjustesError(`campos não aceitos em conversa: ${extra.join(", ")} (use chefe, segundoRevisor)`);
    if (body.chefe === null) delete c.chefe;
    else if (body.chefe !== undefined) {
      const { modelo, esforco } = this.escolhaDaConversa(c.chefe ?? {}, body.chefe, "conversa.chefe", ["modelo", "esforco"]);
      if (!modelo) throw new AjustesError("informe o modelo em conversa.chefe (ou null para o padrão)");
      c.chefe = { modelo, esforco: esforco ?? ESFORCO_PADRAO };
    }
    if (body.segundoRevisor === null) delete c.segundoRevisor;
    else if (body.segundoRevisor !== undefined) {
      const { ligado: antes = true, ...atual } = c.segundoRevisor ?? {};
      const escolha = this.escolhaDaConversa(atual, body.segundoRevisor, "conversa.segundoRevisor", ["ligado", "modelo", "esforco"]);
      const ligado = (body.segundoRevisor as Record<string, unknown>).ligado ?? antes;
      if (typeof ligado !== "boolean") throw new AjustesError("conversa.segundoRevisor.ligado precisa ser true ou false");
      c.segundoRevisor = { ligado, ...escolha };
    }
  }

  /** PUT /api/settings/models `{ niveis?, papeis?, limites?, conversa? }` (null volta ao padrão). */
  setModelos(body: Record<string, unknown>) {
    const extra = Object.keys(body).filter((k) => !["niveis", "papeis", "limites", "conversa"].includes(k));
    if (extra.length) throw new AjustesError(`campos não aceitos: ${extra.join(", ")} (use niveis, papeis, limites, conversa)`);
    const next = this.settings();
    if (body.niveis !== undefined) {
      if (!isObj(body.niveis)) throw new AjustesError("niveis precisa ser um objeto { heavy?, medium?, light? }");
      for (const [k, v] of Object.entries(body.niveis)) {
        if (!TIERS.includes(k as Tier)) throw new AjustesError(`nível desconhecido: ${k} (use heavy, medium, light)`);
        const m = this.modelo(v, `niveis.${k}`);
        if (m) next.modelos.niveis[k as Tier] = m;
        else delete next.modelos.niveis[k as Tier];
      }
    }
    if (body.papeis !== undefined) {
      if (!isObj(body.papeis)) throw new AjustesError(`papeis precisa ser um objeto { ${PAPEIS_CONFIG.join(", ")} }`);
      for (const [k, v] of Object.entries(body.papeis)) {
        if (!(PAPEIS_CONFIG as readonly string[]).includes(k)) throw new AjustesError(`papel desconhecido: ${k} (use ${PAPEIS_CONFIG.join(", ")})`);
        const m = this.modelo(v, `papeis.${k}`);
        if (m) next.modelos.papeis[k as PapelConfig] = m;
        else delete next.modelos.papeis[k as PapelConfig];
      }
    }
    if (body.conversa !== undefined) this.setConversa(next.modelos.conversa, body.conversa);
    if (body.limites !== undefined) {
      if (!isObj(body.limites)) throw new AjustesError("limites precisa ser um objeto { projetoUsd?, execucaoUsd?, mensalUsd? }");
      for (const [k, v] of Object.entries(body.limites)) {
        if (k !== "projetoUsd" && k !== "execucaoUsd" && k !== "mensalUsd") throw new AjustesError(`limite desconhecido: ${k} (use projetoUsd, execucaoUsd, mensalUsd)`);
        if (v === null) delete next.limites[k];
        else if (k === "mensalUsd" && !mensalValido(v)) throw new AjustesError(`mensalUsd precisa ser um valor em US$ de ${MENSAL_USD_MIN} a ${MAX_USD} (ou null para voltar a ${MENSAL_USD_PADRAO}: o limite do mês não se desliga)`);
        else if (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= MAX_USD) next.limites[k] = Math.round(v * 1e4) / 1e4;
        else throw new AjustesError(`${k} precisa ser um valor em US$ maior que 0 e até ${MAX_USD} (ou null para tirar o teto)`);
      }
    }
    this.save(next);
    return this.view();
  }

  /** PATCH /api/settings/tools/:name `{ ativa?, papeis?: { papel: boolean | null } }` */
  patchTool(name: string, body: Record<string, unknown>) {
    if (!TOOL_NAMES.includes(name as ToolName)) throw new AjustesError(`ferramenta desconhecida: ${name} (use ${TOOL_NAMES.join(", ")})`, 404);
    const extra = Object.keys(body).filter((k) => !["ativa", "papeis"].includes(k));
    if (extra.length) throw new AjustesError(`campos não aceitos: ${extra.join(", ")} (use ativa, papeis)`);
    const next = this.settings();
    const e = { ...(next.tools[name] ?? {}) };
    if (body.ativa !== undefined) {
      if (typeof body.ativa !== "boolean") throw new AjustesError("ativa precisa ser true ou false");
      if (body.ativa) delete e.ativa;
      else e.ativa = false;
    }
    if (body.papeis !== undefined) {
      if (!isObj(body.papeis)) throw new AjustesError("papeis precisa ser um objeto { papel: true | false }");
      const p = { ...(e.papeis ?? {}) };
      for (const [k, v] of Object.entries(body.papeis)) {
        if (!(PAPEIS_CONFIG as readonly string[]).includes(k)) throw new AjustesError(`papel desconhecido: ${k} (use ${PAPEIS_CONFIG.join(", ")})`);
        if (v === null || v === true) delete p[k as PapelConfig];
        else if (v === false) p[k as PapelConfig] = false;
        else throw new AjustesError(`papeis.${k} precisa ser true, false ou null`);
      }
      if (Object.keys(p).length) e.papeis = p;
      else delete e.papeis;
    }
    if (Object.keys(e).length) next.tools[name] = e;
    else delete next.tools[name];
    this.save(next);
    return this.toolsView().find((t) => t.name === name)!;
  }

  private checkLugares(body: Record<string, unknown>): Pick<SkillAjuste, "bancadas" | "agentes"> & { mexeu: { bancadas: boolean; agentes: boolean } } {
    const defs = this.biblioteca();
    const out: Pick<SkillAjuste, "bancadas" | "agentes"> & { mexeu: { bancadas: boolean; agentes: boolean } } = { mexeu: { bancadas: false, agentes: false } };
    if (body.bancadas !== undefined) {
      out.mexeu.bancadas = true;
      if (body.bancadas !== null) {
        if (!Array.isArray(body.bancadas) || !body.bancadas.every((x) => typeof x === "string")) throw new AjustesError("bancadas precisa ser uma lista de ids de bancada (ou null para o padrão)");
        for (const b of body.bancadas) if (!defs.some((d) => d.id === b)) throw new AjustesError(`bancada desconhecida: ${b}`);
        out.bancadas = [...new Set(body.bancadas as string[])];
      }
    }
    if (body.agentes !== undefined) {
      out.mexeu.agentes = true;
      if (body.agentes !== null) {
        if (!Array.isArray(body.agentes) || !body.agentes.every((x) => typeof x === "string")) throw new AjustesError('agentes precisa ser uma lista "bancada/agente" (ou null para o padrão)');
        for (const x of body.agentes as string[]) {
          const [b, a] = x.split("/");
          const d = defs.find((k) => k.id === b);
          if (!d || !d.agentes.some((k) => k.id === a)) throw new AjustesError(`agente desconhecido: ${x} (formato bancada/agente)`);
        }
        out.agentes = [...new Set(body.agentes as string[])];
      }
    }
    return out;
  }

  /** POST /api/settings/skills `{ id?, nome, descricao, conteudo, bancadas?, agentes? }` → skill do usuário. */
  criarSkill(body: Record<string, unknown>, autor?: string) {
    const extra = Object.keys(body).filter((k) => !["id", "nome", "descricao", "conteudo", "bancadas", "agentes"].includes(k));
    if (extra.length) throw new AjustesError(`campos não aceitos: ${extra.join(", ")}`);
    const nome = typeof body.nome === "string" ? body.nome.replace(/\s+/g, " ").trim() : "";
    if (!nome || nome.length > 120) throw new AjustesError("informe o nome da skill (até 120 caracteres)");
    const descricao = typeof body.descricao === "string" ? body.descricao.replace(/\s+/g, " ").trim() : "";
    if (!descricao || descricao.length > 300) throw new AjustesError("informe a descrição (uma linha, até 300 caracteres): é o que o agente lê no índice");
    if (typeof body.conteudo !== "string" || !body.conteudo.trim()) throw new AjustesError("informe o conteúdo da skill (markdown)");
    const id0 = body.id === undefined ? slug(nome) : body.id;
    if (typeof id0 !== "string" || !ID_TECNICA.test(id0)) throw new AjustesError('id inválido (minúsculas, números e hífen, ex.: "minha-skill")');
    let id: string = id0;
    if (body.id === undefined) for (let i = 2; this.registry.get(id); i++) id = `${slug(nome)}-${i}`;
    const lugares = this.checkLugares(body);
    let t: Tecnica;
    try {
      t = this.registry.criarSkill({ id, nome, descricao, conteudo: body.conteudo as string, ...(autor ? { autor } : {}) });
    } catch (e) {
      throw new AjustesError((e as Error).message, /já existe/.test((e as Error).message) ? 409 : 400);
    }
    const next = this.settings();
    if (lugares.bancadas || lugares.agentes) next.skills[id] = { ...(lugares.bancadas ? { bancadas: lugares.bancadas } : {}), ...(lugares.agentes ? { agentes: lugares.agentes } : {}) };
    this.save(next);
    return this.skillView(t);
  }

  /** DELETE /api/settings/skills/:id (só as do usuário). */
  removerSkill(id: string) {
    const t = this.registry.get(id);
    if (!t || t.tipo !== "skill") throw new AjustesError("skill não encontrada", 404);
    if (t.origem !== "usuario") throw new AjustesError("só skills do usuário podem ser removidas (as do ECC podem ser desligadas)", 403);
    this.registry.remover(id);
    const next = this.settings();
    delete next.skills[id];
    this.save(next);
    return { ok: true, removed: id };
  }

  /** PATCH /api/settings/skills/:id `{ ativa?, bancadas?, agentes? }` (null volta ao padrão). */
  patchSkill(id: string, body: Record<string, unknown>) {
    const t = this.registry.get(id);
    if (!t || t.tipo !== "skill") throw new AjustesError("skill não encontrada", 404);
    const extra = Object.keys(body).filter((k) => !["ativa", "bancadas", "agentes"].includes(k));
    if (extra.length) throw new AjustesError(`campos não aceitos: ${extra.join(", ")} (use ativa, bancadas, agentes)`);
    if (body.ativa !== undefined && typeof body.ativa !== "boolean") throw new AjustesError("ativa precisa ser true ou false");
    const l = this.checkLugares(body);
    const next = this.settings();
    const e: SkillAjuste = { ...(next.skills[id] ?? {}) };
    if (body.ativa !== undefined) {
      if (body.ativa === t.ativa) delete e.ativa;
      else e.ativa = body.ativa as boolean;
    }
    if (l.mexeu.bancadas) {
      if (l.bancadas) e.bancadas = l.bancadas;
      else delete e.bancadas;
    }
    if (l.mexeu.agentes) {
      if (l.agentes) e.agentes = l.agentes;
      else delete e.agentes;
    }
    if (Object.keys(e).length) next.skills[id] = e;
    else delete next.skills[id];
    this.save(next);
    return this.skillView(t);
  }

  /** PATCH /api/tecnicas/:id `{ ativa, promover? }` (ECON-12: promover técnica embutida exige ledger completo). */
  patchTecnica(id: string, body: Record<string, unknown>) {
    const t = this.registry.get(id);
    if (!t) throw new AjustesError("técnica não encontrada", 404);
    const extra = Object.keys(body).filter((k) => k !== "ativa" && k !== "promover");
    if (extra.length || typeof body.ativa !== "boolean") throw new AjustesError("envie { ativa: true | false }");
    if (body.promover === true && t.origem === "embutida" && t.pasta) {
      const ver = podePromoverTecnica(t.pasta, String(t.versao));
      if (!ver.pode) {
        throw new AjustesError(`não é possível promover técnica embutida sem ledger completo: ${ver.motivos.join("; ")}`, 409);
      }
    }
    if (t.tipo === "skill") this.patchSkill(id, { ativa: body.ativa });
    else {
      const next = this.settings();
      if (body.ativa === t.ativa) delete next.tecnicas[id];
      else next.tecnicas[id] = { ativa: body.ativa };
      this.save(next);
    }
    return this.tecnicasView().tecnicas.find((x) => x.id === id)!;
  }

  /** POST /api/tecnicas/reload: relê as pastas (soltar uma pasta nova e recarregar = técnica nova, sem mexer no código). */
  reload() {
    this.registry.reload();
    for (const l of this.listeners) l();
    return this.tecnicasView();
  }
}

const slug = (t: string) =>
  String(t)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/, "") || "skill";
