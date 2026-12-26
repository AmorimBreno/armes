import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ESFORCOS, type ModeloEEsforco, type ModeloFaltando } from "../conversa/tipos.js";
import type { PrecoPorMilhao } from "../core/conta-mes.js";
import type { ArmesConfig, PapelAgente, Tier, TierConfig } from "../core/types.js";
import { profilesOf } from "../providers/index.js";
import { aceitaImagem } from "../providers/pi.js";
import { basePriceTable, mergePriceTable, type PriceTable } from "../providers/pricing.js";
import { MetricStore, type Medicao } from "../tecnicas/metricas.js";
import { createSkillLoader } from "../workbench/loader.js";
import {
  catalogoModelos,
  ehEsforco,
  ESFORCO_PADRAO,
  MAX_USD,
  mensalValido,
  MENSAL_USD_MIN,
  MENSAL_USD_PADRAO,
  parseSettings,
  precoNaTabela,
  SettingsFile,
  TIERS,
  type ModeloCatalogo,
  type ModelosDaConversa,
  type Settings,
} from "./config.js";

export * from "./config.js";

/**
 * Configurações do app (docs/API.md "Configurações"): junta a config do usuário (`config.json`), as skills dele e as
 * medições, e diz ao núcleo que modelo usar. Sem mudança nenhuma salva, o resultado é o comportamento padrão.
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
  /** pasta de dados do usuário: `config.json` e `agentes/skills/` */
  dataDir: string;
  /** guias do Armes e skills da ECC, só para a lista de Configurações (quem abre skill no chat é src/conversa/skills.ts) */
  skillsDoApp?: { dir: string; origem: "armes" | "ecc" }[];
  /** SQLite das medições (o mesmo do núcleo) */
  dbPath: string;
  prices?: PriceTable;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const ID_SKILL = /^[a-z0-9][a-z0-9-]{0,60}$/;
const MAX_SKILL_CHARS = 16_000;

export interface SkillNaTela {
  id: string;
  nome: string;
  descricao: string;
  origem: "usuario" | "armes" | "ecc";
}

export class Ajustes {
  readonly metricas: MetricStore;
  private file: SettingsFile;
  private s: Settings;
  private avisos: string[] = [];
  private catalogo: ModeloCatalogo[];
  private prices: PriceTable;
  private listeners = new Set<() => void>();

  constructor(private o: AjustesOptions) {
    this.prices = o.prices ?? mergePriceTable(basePriceTable(), o.cfg.pricing);
    this.catalogo = catalogoModelos(o.cfg, this.prices);
    this.metricas = new MetricStore(o.dbPath);
    this.file = new SettingsFile(join(o.dataDir, "config.json"));
    const r = this.file.read();
    const p = parseSettings(r.raw, this.ids());
    this.s = p.settings;
    this.avisos = [...(r.erro ? [r.erro] : []), ...p.avisos];
  }

  /** Avisa quando algo muda (a chave ou o modelo valem a partir da próxima mensagem). */
  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private ids() {
    return new Set(this.catalogo.map((m) => m.id));
  }

  /** Catálogo de modelos (a caixa de texto do chat escolhe um deles). */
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

  private preco(id: string) {
    const m = this.catalogo.find((x) => x.id === id);
    return m && m.entrada !== null && m.saida !== null ? { input: m.entrada, output: m.saida } : undefined;
  }

  /**
   * Config efetiva. Sem alvo: os modelos dos níveis. Com alvo (um especialista): o modelo fixo dele, se estiver no
   * catálogo, no lugar do modelo do nível. Também troca o preço do modo demo do nível pelo do modelo.
   */
  cfgPara(base: ArmesConfig, alvo?: { papel: PapelAgente; tier: Tier; modelo?: string }): ArmesConfig {
    const { niveis } = this.s.modelos;
    const fixo = alvo?.modelo && this.ids().has(alvo.modelo) ? alvo.modelo : undefined;
    if (!fixo && !Object.keys(niveis).length) return base;
    const cfg = clone(base);
    const profile = profilesOf(cfg)[cfg.provider];
    const setTier = (t: Tier, model: string) => {
      cfg.tiers[t] = { ...cfg.tiers[t], model };
      if (profile?.tiers?.[t]) profile.tiers[t] = { ...profile.tiers[t]!, model };
      const p = this.preco(model);
      if (p) cfg.demoPricing[t] = p;
    };
    for (const t of TIERS) if (niveis[t]) setTier(t, niveis[t]!);
    if (alvo && fixo) setTier(alvo.tier, fixo);
    return cfg;
  }

  registrar(m: Medicao) {
    try {
      this.metricas.registrar(m);
    } catch (e) {
      console.error("[armes] medição não gravada:", e instanceof Error ? e.message : e);
    }
  }

  // ---------------------------------------------------------------- leitura (API)

  private modelosView() {
    const { niveis } = this.s.modelos;
    const nv = Object.fromEntries(TIERS.map((t) => [t, { padrao: this.o.cfg.tiers[t].model, escolhido: niveis[t] ?? null, atual: niveis[t] ?? this.o.cfg.tiers[t].model }])) as Record<Tier, { padrao: string; escolhido: string | null; atual: string }>;
    return { provedor: this.o.cfg.provider, asOf: this.prices.asOf, niveis: nv, conversa: this.conversaView(), catalogo: this.catalogo };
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

  /** GET /api/settings */
  view() {
    return {
      modelos: this.modelosView(),
      limites: { projetoUsd: this.s.limites.projetoUsd ?? null, mensalUsd: this.limites().mensalUsd },
      skills: this.skills(),
      avisos: [...this.avisos],
    };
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

  /** PUT /api/settings/models `{ niveis?, limites?, conversa? }` (null volta ao padrão). */
  setModelos(body: Record<string, unknown>) {
    const extra = Object.keys(body).filter((k) => !["niveis", "limites", "conversa"].includes(k));
    if (extra.length) throw new AjustesError(`campos não aceitos: ${extra.join(", ")} (use niveis, limites, conversa)`);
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
    if (body.conversa !== undefined) this.setConversa(next.modelos.conversa, body.conversa);
    if (body.limites !== undefined) {
      if (!isObj(body.limites)) throw new AjustesError("limites precisa ser um objeto { projetoUsd?, mensalUsd? }");
      for (const [k, v] of Object.entries(body.limites)) {
        if (k !== "projetoUsd" && k !== "mensalUsd") throw new AjustesError(`limite desconhecido: ${k} (use projetoUsd, mensalUsd)`);
        if (v === null) delete next.limites[k];
        else if (k === "mensalUsd" && !mensalValido(v)) throw new AjustesError(`mensalUsd precisa ser um valor em US$ de ${MENSAL_USD_MIN} a ${MAX_USD} (ou null para voltar a ${MENSAL_USD_PADRAO}: o limite do mês não se desliga)`);
        else if (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= MAX_USD) next.limites[k] = Math.round(v * 1e4) / 1e4;
        else throw new AjustesError(`${k} precisa ser um valor em US$ maior que 0 e até ${MAX_USD} (ou null para tirar o teto)`);
      }
    }
    this.save(next);
    return this.view();
  }

  // ---------------------------------------------------------------- skills

  private get pastaDasSkills() {
    return join(this.o.dataDir, "agentes", "skills");
  }

  /** Skills do usuário, guias do Armes e as da ECC. Nome repetido: vale o primeiro, como no chat. */
  skills(): SkillNaTela[] {
    const vistas = new Set<string>();
    return [{ dir: this.pastaDasSkills, origem: "usuario" as const }, ...(this.o.skillsDoApp ?? [])].flatMap(({ dir, origem }) => {
      if (!existsSync(dir)) return [];
      return createSkillLoader({ dir, maxDescriptionChars: 300 })
        .index()
        .filter((e) => !vistas.has(e.name) && vistas.add(e.name))
        .map((e) => ({ id: e.name, nome: e.name, descricao: e.description, origem }));
    });
  }

  /** POST /api/settings/skills `{ id?, nome, descricao, conteudo }` → `<dados>/agentes/skills/<id>.md`, que o chat já lê. */
  criarSkill(body: Record<string, unknown>): SkillNaTela {
    const extra = Object.keys(body).filter((k) => !["id", "nome", "descricao", "conteudo"].includes(k));
    if (extra.length) throw new AjustesError(`campos não aceitos: ${extra.join(", ")}`);
    const nome = typeof body.nome === "string" ? body.nome.replace(/\s+/g, " ").trim() : "";
    if (!nome || nome.length > 120) throw new AjustesError("informe o nome da skill (até 120 caracteres)");
    const descricao = typeof body.descricao === "string" ? body.descricao.replace(/\s+/g, " ").trim() : "";
    if (!descricao || descricao.length > 300) throw new AjustesError("informe a descrição (uma linha, até 300 caracteres): é o que o agente lê no índice");
    const conteudo = typeof body.conteudo === "string" ? body.conteudo.replace(/\r\n/g, "\n").trim() : "";
    if (!conteudo) throw new AjustesError("informe o conteúdo da skill (markdown)");
    if (conteudo.length > MAX_SKILL_CHARS) throw new AjustesError(`conteúdo longo demais (máximo ${MAX_SKILL_CHARS} caracteres)`, 413);
    const usados = new Set(this.skills().map((s) => s.id));
    const base = slug(nome) || "skill";
    let id = base;
    if (body.id !== undefined) {
      if (typeof body.id !== "string" || !ID_SKILL.test(body.id)) throw new AjustesError('id inválido (minúsculas, números e hífen, ex.: "minha-skill")');
      if (usados.has(body.id)) throw new AjustesError(`já existe uma skill com o id ${body.id}`, 409);
      id = body.id;
    } else for (let i = 2; usados.has(id); i++) id = `${base}-${i}`;
    const arquivo = join(this.pastaDasSkills, `${id}.md`);
    if (existsSync(arquivo)) throw new AjustesError(`já existe um arquivo ${id}.md na pasta de skills`, 409);
    mkdirSync(this.pastaDasSkills, { recursive: true });
    writeFileSync(arquivo, `---\nname: ${id}\ndescription: ${descricao}\n---\n\n${/^#\s/.test(conteudo) ? "" : `# ${nome}\n\n`}${conteudo}\n`);
    try {
      // o mesmo carregador e os mesmos limites do chat: o que não abriria lá não fica gravado
      createSkillLoader({ dir: this.pastaDasSkills, maxLines: 400, maxChars: Number.MAX_SAFE_INTEGER }).load(id);
    } catch (e) {
      rmSync(arquivo, { force: true });
      throw new AjustesError(`esta skill não pode ser usada: ${(e as Error).message}`);
    }
    return { id, nome: id, descricao, origem: "usuario" };
  }

  /** DELETE /api/settings/skills/:id (só as do usuário criadas pela tela: um arquivo só). */
  removerSkill(id: string) {
    const s = this.skills().find((k) => k.id === id);
    if (!s) throw new AjustesError("skill não encontrada", 404);
    if (s.origem !== "usuario") throw new AjustesError("só as suas skills podem ser removidas", 403);
    const arquivo = join(this.pastaDasSkills, `${id}.md`);
    if (!ID_SKILL.test(id) || !existsSync(arquivo)) throw new AjustesError("esta skill não foi criada pela tela: apague a pasta dela em agentes/skills", 409);
    rmSync(arquivo);
    return { ok: true, removed: id };
  }
}

function slug(t: string) {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/, "");
}
