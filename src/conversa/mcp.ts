import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { parse as parseYaml } from "yaml";
import type { ToolOutput } from "../agent/loop.js";
import type { ExtraTool, ExtraToolCtx } from "../core/session.js";
import type { PermissionMode } from "../core/types.js";
import { ErroFaltaNode, StdioMcpRunner } from "../tecnicas/mcp.js";
import { validarCampos } from "../tecnicas/registry.js";
import { TOOL_PEDIR_MCP } from "./ferramentas/descricoes.js";
import { clip, type CartaoMcp, type EstadoMcp, type FerramentaDaConversa, type FerramentaMcp, type McpDoChat, type ServidorMcp, type SituacaoMcp } from "./tipos.js";

/**
 * Servidores MCP do chat (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, 5.10): o catálogo, a aprovação do usuário e as ferramentas
 * que chegam aos agentes. Nada roda antes do ok, e o ok vale para o que o usuário viu: comando, versão e a lista de
 * ferramentas. Mudou qualquer um, as ferramentas somem até ele olhar de novo.
 */

export interface ServidorDoCatalogo extends ServidorMcp {
  /** ajustes fixos que não são segredo, como desligar telemetria; aparecem no cartão, antes do comando */
  ambiente: Record<string, string>;
  /** o servidor tem e o Armes não oferece: executa código, envia arquivo ou chama qualquer outra ferramenta */
  bloqueadas: string[];
  /** argumentos que fazem uma ferramenta de leitura gravar arquivo (`filename` no Playwright): com eles, pergunta */
  gravaCom: string[];
}

const PLANO = "no modo planejar nenhum servidor MCP roda";
/** Com mais ferramentas que isto ligadas para um agente, cada servidor vira uma ferramenta só. */
const MAX_SOLTAS = 30;
const PRAZOS = { aprovarMs: 120_000, religarMs: 60_000, chamarMs: 120_000 };

const objeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const texto = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "");
const textos = (v: unknown): string[] => (Array.isArray(v) ? v.map(texto).filter(Boolean) : []);
const motivoDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---------------------------------------------------------------- catálogo

function lerServidor(v: unknown): ServidorDoCatalogo | string {
  if (!objeto(v)) return "precisa ser um mapa de campos";
  const id = texto(v.id);
  // sem sublinhado: é o que separa servidor e ferramenta em `mcp__servidor__ferramenta`
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) return `id inválido: ${id || "(vazio)"}`;
  const campos = { nome: texto(v.nome), descricao: texto(v.descricao), autor: texto(v.autor), repo: texto(v.repo), licenca: texto(v.licenca), versao: texto(v.versao) };
  const falta = Object.entries(campos).filter(([, x]) => !x).map(([k]) => k);
  if (falta.length) return `falta ${falta.join(", ")}`;
  if (!/^v?\d[\w.+-]*$/.test(campos.versao)) return `versao precisa ser exata, não "${campos.versao}"`;
  const ferramentas: FerramentaMcp[] = (Array.isArray(v.ferramentas) ? v.ferramentas : []).filter(objeto).map((f) => ({ nome: texto(f.nome), descricao: texto(f.descricao), soLeitura: f.so_leitura === true }));
  // as mesmas regras das técnicas MCP: sem shell e sem segredo no comando nem no ambiente
  const { dados, problemas } = validarCampos("mcp", { comando: v.comando, env: v.ambiente, ferramentas: ferramentas.map((f) => f.nome) });
  if (problemas.length) return problemas.join("; ");
  const comando = dados.comando as string[];
  if (/^npx(\.cmd)?$/i.test(comando[0]) && !comando.some((a) => a.endsWith(`@${campos.versao}`))) return `o comando precisa fixar o pacote em @${campos.versao}`;
  const nomes = new Set(ferramentas.map((f) => f.nome));
  if (nomes.size !== ferramentas.length) return "ferramenta repetida";
  const bloqueadas = textos(v.bloqueadas);
  const estranhas = bloqueadas.filter((b) => !nomes.has(b));
  if (estranhas.length) return `bloqueadas que não estão em ferramentas: ${estranhas.join(", ")}`;
  const variaveis = textos(v.variaveis);
  // só o nome: `CHAVE=valor` poria um segredo no arquivo e no cartão
  if (variaveis.some((n) => !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(n))) return "variaveis leva só os nomes, sem valor";
  return { id, ...campos, para: textos(v.para), comando, variaveis, ferramentas, ambiente: dados.env as Record<string, string>, bloqueadas, gravaCom: textos(v.grava_com) };
}

const lidos = new Map<string, { marca: string; servidores: ServidorDoCatalogo[]; erros: string[] }>();

/** Lê os catálogos em ordem (o do Armes e o do usuário): id repetido num arquivo posterior substitui o anterior. */
export function carregarCatalogoMcp(arquivos: string[]): { servidores: ServidorDoCatalogo[]; erros: string[] } {
  const porId = new Map<string, ServidorDoCatalogo>();
  const erros: string[] = [];
  for (const arq of arquivos) {
    const st = statSync(arq, { throwIfNoEntry: false });
    if (!st) continue;
    const marca = `${st.mtimeMs}:${st.size}`;
    let lido = lidos.get(arq);
    if (lido?.marca !== marca) {
      lido = { marca, servidores: [], erros: [] };
      try {
        const y: unknown = parseYaml(readFileSync(arq, "utf8"));
        const lista = objeto(y) ? y.servidores : undefined;
        if (!Array.isArray(lista)) throw new Error("falta a lista `servidores`");
        for (const [i, v] of lista.entries()) {
          const s = lerServidor(v);
          if (typeof s === "string") lido.erros.push(`${arq}: ${(objeto(v) && texto(v.id)) || `item ${i + 1}`}: ${s}`);
          else lido.servidores.push(s);
        }
      } catch (e) {
        lido.erros.push(`${arq}: ${motivoDe(e)}`);
      }
      lidos.set(arq, lido);
    }
    for (const s of lido.servidores) porId.set(s.id, s);
    erros.push(...lido.erros);
  }
  return { servidores: [...porId.values()], erros };
}

// ---------------------------------------------------------------- impressões

/** O mesmo valor com as chaves em ordem: a ordem em que o servidor escreve o esquema não conta como mudança. */
const canonico = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canonico) : objeto(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonico(v[k])])) : v;
const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(canonico(v))).digest("hex");
const daFerramenta = (f: FerramentaMcp) => sha([f.nome, texto(f.descricao), f.esquema ?? null]);
const doComando = (s: ServidorDoCatalogo) => sha([s.comando, s.versao, [...s.variaveis].sort(), s.ambiente]);

/** O que o usuário aprovou: comando, versão, nomes de variáveis e a lista real de ferramentas, com descrição e esquema. */
export const impressaoMcp = (s: ServidorDoCatalogo, reais: FerramentaMcp[]) => sha([doComando(s), reais.map(daFerramenta).sort()]);

// ---------------------------------------------------------------- aprovações

interface Aprovacao {
  impressao: string;
  comando: string;
  liberadas: string[];
  /** ferramenta → impressão dela, para o cartão dizer o que é novo ou mudou */
  vistas: Record<string, string>;
}

/** O que o usuário aprovou em cada projeto. Usa a conexão já aberta de `ProjectStore`. */
export class AprovacoesMcp {
  constructor(private db: DatabaseSync, private agora: () => number = Date.now) {
    this.db.exec("CREATE TABLE IF NOT EXISTS conversa_mcp (projeto TEXT, servidor TEXT, impressao TEXT, liberadas TEXT, aprovado_em INTEGER, PRIMARY KEY (projeto, servidor))");
  }

  ler(projeto: string, servidor: string): Aprovacao | undefined {
    const r = this.db.prepare("SELECT impressao, liberadas FROM conversa_mcp WHERE projeto = ? AND servidor = ?").get(projeto, servidor) as { impressao: string; liberadas: string } | undefined;
    if (!r) return undefined;
    try {
      const d = JSON.parse(r.liberadas) as Omit<Aprovacao, "impressao">;
      return { impressao: r.impressao, comando: d.comando, liberadas: textos(d.liberadas), vistas: d.vistas ?? {} };
    } catch {
      return undefined; // linha estragada: pergunta de novo
    }
  }

  gravar(projeto: string, servidor: string, { impressao, ...resto }: Aprovacao) {
    this.db
      .prepare(
        `INSERT INTO conversa_mcp (projeto, servidor, impressao, liberadas, aprovado_em) VALUES (?,?,?,?,?)
         ON CONFLICT(projeto, servidor) DO UPDATE SET impressao = excluded.impressao, liberadas = excluded.liberadas, aprovado_em = excluded.aprovado_em`,
      )
      .run(projeto, servidor, impressao, JSON.stringify(resto), this.agora());
  }

  apagar(projeto: string, servidor: string) {
    this.db.prepare("DELETE FROM conversa_mcp WHERE projeto = ? AND servidor = ?").run(projeto, servidor);
  }

  removerProjeto(projeto: string) {
    this.db.prepare("DELETE FROM conversa_mcp WHERE projeto = ?").run(projeto);
  }
}

// ---------------------------------------------------------------- nomes das ferramentas

/** `mcp__servidor__ferramenta` com o que os modelos aceitam: letras, números, `_` e `-`, até 64. Sempre o mesmo para a mesma ferramenta. */
export function nomeDaFerramenta(servidor: string, ferramenta: string, usados: ReadonlySet<string> = new Set()): string {
  const limpo = `mcp__${servidor}__${ferramenta}`.replace(/[^A-Za-z0-9_-]/g, "_");
  // só o nome que precisou mudar ganha o final: `a.b` e `a_b` não podem virar o mesmo
  let nome = limpo === `mcp__${servidor}__${ferramenta}` && limpo.length <= 64 ? limpo : "";
  for (let n = 0; !nome || usados.has(nome); n++) nome = `${limpo.slice(0, 55)}_${sha([servidor, ferramenta, n]).slice(0, 8)}`;
  return nome;
}

// ---------------------------------------------------------------- servidores de um projeto

export interface DepsMcp {
  projeto: string;
  dir(): string;
  aprovacoes: AprovacoesMcp;
  /** lido a cada uso: é assim que se percebe que o catálogo mudou */
  catalogo(): ServidorDoCatalogo[];
  modo(): PermissionMode;
  /** de onde vêm os valores das variáveis; ausente = o ambiente do Armes */
  env?(): NodeJS.ProcessEnv;
  /** a situação de algum servidor mudou (evento `mcp` da tela) */
  mudou?(): void;
  prazos?: Partial<typeof PRAZOS>;
}

interface Vivo {
  estado: EstadoMcp;
  detalhe?: string;
  runner?: StdioMcpRunner;
  /** a última lista que o servidor anunciou */
  reais?: FerramentaMcp[];
  /** vezes seguidas que ele caiu ou não abriu */
  quedas: number;
  /** muda quando alguém desliga ou fecha: quem estava ligando desiste */
  vez: number;
  ligando?: Promise<void>;
}

/** O que estava no cartão que o usuário respondeu. */
interface Visto {
  comando: string;
  ferramentas: FerramentaMcp[];
  /** a lista veio do servidor, não do catálogo: agora o esquema também conta */
  real: boolean;
}

export class McpProjeto implements McpDoChat {
  private vivos = new Map<string, Vivo>();
  private vistos = new Map<string, Visto>();
  private fechando = new Set<Promise<void>>();

  constructor(private d: DepsMcp) {}

  listar(): SituacaoMcp[] {
    return this.d.catalogo().map((s) => this.situacao(s));
  }

  private vivo(id: string): Vivo {
    let v = this.vivos.get(id);
    if (!v) this.vivos.set(id, (v = { estado: "desligado", quedas: 0, vez: 0 }));
    return v;
  }

  private situacao(s: ServidorDoCatalogo): SituacaoMcp {
    const v = this.vivo(s.id);
    const ap = this.d.aprovacoes.ler(this.d.projeto, s.id);
    const servidor = v.reais ? { ...s, ferramentas: this.classificar(s, v.reais) } : s;
    // aprovado e ainda sem processo (o app acabou de abrir): para o usuário está ligado, e é onde ele pode desligar
    if (v.estado === "desligado" && ap && !v.detalhe) return { servidor, estado: "ligado", detalhe: "Já aprovado: o programa abre na próxima mensagem.", liberadas: ap.liberadas };
    return { servidor, estado: v.estado, ...(v.detalhe ? { detalhe: v.detalhe } : {}), liberadas: ap?.liberadas ?? [] };
  }

  private marcar(s: ServidorDoCatalogo, estado: EstadoMcp, detalhe?: string) {
    const v = this.vivo(s.id);
    v.estado = estado;
    v.detalhe = detalhe === undefined ? undefined : clip(this.semSegredo(s, detalhe), 500);
    this.d.mudou?.();
  }

  private env() {
    return this.d.env?.() ?? process.env;
  }

  /** Um servidor pode repetir a chave que recebeu numa mensagem de erro: ela não vai para a tela nem para o modelo. */
  private semSegredo(s: ServidorDoCatalogo, t: string): string {
    for (const n of s.variaveis) {
      const v = this.env()[n];
      if (v && v.length >= 6) t = t.replaceAll(v, `[${n}]`);
    }
    return t;
  }

  /**
   * "Só lê" é o que nós conferimos no catálogo, e só enquanto a descrição for a mesma e o servidor não disser o contrário.
   * Ferramenta que o catálogo não conhece pergunta a cada uso, mesmo que ela se diga só de leitura.
   */
  private classificar(s: ServidorDoCatalogo, reais: FerramentaMcp[]): FerramentaMcp[] {
    return reais.map((f) => {
      const c = s.ferramentas.find((x) => x.nome === f.nome);
      return { ...f, soLeitura: !!c?.soLeitura && texto(c.descricao) === texto(f.descricao) && f.soLeitura };
    });
  }

  cartao(id: string, motivo: string): CartaoMcp | { erro: string } {
    const catalogo = this.d.catalogo();
    const s = catalogo.find((x) => x.id === id);
    if (!s) return { erro: `servidor desconhecido: ${id}. Os do catálogo: ${catalogo.map((x) => x.id).join(", ") || "nenhum"}` };
    const v = this.vivo(id);
    const reais = v.estado === "mudou" ? v.reais : undefined;
    const lista = reais ? this.classificar(s, reais) : s.ferramentas;
    this.vistos.set(id, { comando: doComando(s), ferramentas: lista, real: !!reais });
    const dif = reais ? this.diferencas(s, reais) : undefined;
    const aviso = dif && `O servidor anunciou uma lista diferente da que você viu.${dif.novas.size ? ` Novas ou mudadas: ${[...dif.novas].join(", ")}.` : ""}${dif.sumiram.length ? ` Sumiram: ${dif.sumiram.join(", ")}.` : ""}`;
    const args = s.comando.map((a) => (/[\s"]/.test(a) ? JSON.stringify(a) : a));
    return {
      servidor: s.id,
      nome: s.nome,
      motivo: [texto(motivo), s.descricao, aviso].filter(Boolean).join(" "),
      comando: [...Object.entries(s.ambiente).map(([k, x]) => `${k}=${x}`), ...args].join(" "),
      origem: [
        `${s.autor}, ${s.repo}, licença ${s.licenca}`,
        ...(s.variaveis.length ? [`recebe do seu computador o valor de ${s.variaveis.join(", ")}`] : []),
        ...(s.bloqueadas.length ? [`o Armes não oferece ${s.bloqueadas.join(", ")}`] : []),
      ].join("; "),
      ferramentas: lista.filter((f) => !s.bloqueadas.includes(f.nome)).map((f) => ({ nome: f.nome, descricao: f.descricao, soLeitura: f.soLeitura, ...(dif?.novas.has(f.nome) ? { nova: true } : {}) })),
    };
  }

  /** O que a lista real tem de diferente do que o usuário já aprovou; sem aprovação, do que o catálogo mostrou. */
  private diferencas(s: ServidorDoCatalogo, reais: FerramentaMcp[]): { novas: Set<string>; sumiram: string[] } {
    const ap = this.d.aprovacoes.ler(this.d.projeto, s.id);
    const vista = (f: FerramentaMcp) => (ap ? ap.vistas[f.nome] === daFerramenta(f) : s.ferramentas.some((c) => c.nome === f.nome && texto(c.descricao) === texto(f.descricao)));
    return {
      novas: new Set(reais.filter((f) => !vista(f)).map((f) => f.nome)),
      sumiram: (ap ? Object.keys(ap.vistas) : s.ferramentas.map((c) => c.nome)).filter((n) => !reais.some((f) => f.nome === n)),
    };
  }

  async aprovar(id: string, liberadas: string[]): Promise<SituacaoMcp> {
    const s = this.d.catalogo().find((x) => x.id === id);
    if (!s) throw new Error(`servidor desconhecido: ${id}`);
    const visto = this.vistos.get(id);
    // cada cartão vale uma resposta
    this.vistos.delete(id);
    const parado = (estado: EstadoMcp, detalhe: string) => (this.marcar(s, estado, detalhe), this.situacao(s));
    if (this.d.modo() === "plan") return parado("desligado", `Não liguei: ${PLANO}.`);
    if (!visto) return parado("desligado", "Este pedido não vale mais. Peça para ligar de novo.");
    if (visto.comando !== doComando(s)) {
      this.vivo(id).reais = undefined;
      return parado("mudou", "O comando deste servidor mudou no catálogo depois que o cartão abriu. Nada rodou.");
    }
    // só o que estava no cartão pode ser liberado
    const escolhidas = visto.ferramentas.map((f) => f.nome).filter((n) => liberadas.includes(n) && !s.bloqueadas.includes(n));
    if (!escolhidas.length) {
      this.desligar(id);
      return parado("desligado", "Nenhuma ferramenta foi liberada.");
    }
    // o que ele desmarcou sai já: se o servidor não abrir agora, a aprovação antiga não pode trazer de volta
    const antes = this.d.aprovacoes.ler(this.d.projeto, id);
    const ficam = antes?.liberadas.filter((n) => escolhidas.includes(n)) ?? [];
    if (antes && ficam.length) this.d.aprovacoes.gravar(this.d.projeto, id, { ...antes, liberadas: ficam });
    else this.d.aprovacoes.apagar(this.d.projeto, id);
    const v = this.vivo(id);
    this.largar(v);
    v.quedas = 0;
    await this.ligar(s, v, escolhidas, this.d.prazos?.aprovarMs ?? PRAZOS.aprovarMs, (reais) => {
      const igual = (f: FerramentaMcp) => visto.ferramentas.some((x) => x.nome === f.nome && (visto.real ? daFerramenta(x) === daFerramenta(f) : texto(x.descricao) === texto(f.descricao)));
      if (reais.length !== visto.ferramentas.length || !reais.every(igual)) return false;
      this.d.aprovacoes.gravar(this.d.projeto, id, { impressao: impressaoMcp(s, reais), comando: doComando(s), liberadas: escolhidas, vistas: Object.fromEntries(reais.map((f) => [f.nome, daFerramenta(f)])) });
      return true;
    });
    return this.situacao(s);
  }

  /** Abre o servidor, lê a lista real e pergunta a `confere` se é a que o usuário aprovou. O resultado fica em `v.estado`. */
  private ligar(s: ServidorDoCatalogo, v: Vivo, liberadas: string[], abrirMs: number, confere: (reais: FerramentaMcp[]) => boolean): Promise<void> {
    const faltam = s.variaveis.filter((n) => !this.env()[n]);
    if (faltam.length) {
      this.marcar(s, "falta-variavel", `Defina ${faltam.join(", ")} neste computador e abra o Armes de novo.`);
      return Promise.resolve();
    }
    const vez = v.vez;
    const valores = Object.fromEntries(s.variaveis.map((n) => [n, this.env()[n]!]));
    const runner = new StdioMcpRunner(
      { comando: s.comando, env: { ...s.ambiente, ...valores }, ferramentas: liberadas, timeoutMs: this.d.prazos?.chamarMs ?? PRAZOS.chamarMs, timeoutAbrirMs: abrirMs },
      this.d.dir(),
    );
    v.runner = runner;
    this.marcar(s, "ligando");
    const p = (async () => {
      try {
        const reais: FerramentaMcp[] = (await runner.listarTodas()).map((f) => ({ nome: f.name, descricao: f.description ?? "", soLeitura: f.soLeitura !== false, ...(f.inputSchema !== undefined ? { esquema: f.inputSchema } : {}) }));
        if (v.vez !== vez) return;
        if (!reais.length) throw new Error("o servidor não anunciou nenhuma ferramenta");
        if (new Set(reais.map((f) => f.nome)).size !== reais.length) throw new Error("o servidor anunciou duas ferramentas com o mesmo nome");
        v.reais = reais;
        if (confere(reais)) return this.marcar(s, "ligado");
        this.largar(v);
        this.marcar(s, "mudou", "O servidor anunciou ferramentas diferentes das que você viu. Nenhuma foi liberada.");
      } catch (e) {
        if (v.vez !== vez) return;
        this.largar(v);
        v.quedas++;
        this.marcar(s, e instanceof ErroFaltaNode ? "falta-node" : "erro", motivoDe(e));
      }
    })().finally(() => {
      if (v.ligando === p) v.ligando = undefined;
    });
    v.ligando = p;
    return p;
  }

  /** Solta o processo sem esperar aqui: `fechar` espera por todos. */
  private largar(v: Vivo) {
    v.vez++;
    const r = v.runner;
    v.runner = undefined;
    v.ligando = undefined;
    if (!r) return;
    const p = r.fecharEEsperar().finally(() => this.fechando.delete(p));
    this.fechando.add(p);
  }

  /** Garante o servidor aprovado no ar, sem perguntar. Falso quando não dá; o motivo fica na situação dele. */
  private async garantir(s: ServidorDoCatalogo): Promise<boolean> {
    const v = this.vivo(s.id);
    while (v.ligando) await v.ligando;
    if (v.estado === "ligado" && v.runner?.vivo) return true;
    const ap = this.d.aprovacoes.ler(this.d.projeto, s.id);
    // caiu, ligou de novo e caiu outra vez: insistir só repetiria a espera
    if (!ap || v.estado === "mudou" || v.quedas > 1) return false;
    if (ap.comando !== doComando(s)) {
      this.largar(v);
      v.reais = undefined;
      this.marcar(s, "mudou", "O comando ou a versão deste servidor mudou no catálogo. Nada rodou.");
      return false;
    }
    this.largar(v);
    await this.ligar(s, v, ap.liberadas, this.d.prazos?.religarMs ?? PRAZOS.religarMs, (reais) => impressaoMcp(s, reais) === ap.impressao);
    return this.vivo(s.id).estado === "ligado";
  }

  desligar(id: string): void {
    const v = this.vivo(id);
    this.largar(v);
    v.reais = undefined;
    v.quedas = 0;
    this.vistos.delete(id);
    this.d.aprovacoes.apagar(this.d.projeto, id);
    v.estado = "desligado";
    v.detalhe = undefined;
    this.d.mudou?.();
  }

  async fechar(): Promise<void> {
    for (const v of this.vivos.values()) {
      this.largar(v);
      v.quedas = 0;
      // o que espera o usuário (mudou, falta variável) continua esperando
      if (v.estado === "ligado" || v.estado === "ligando" || v.estado === "erro") {
        v.estado = "desligado";
        v.detalhe = undefined;
      }
    }
    await Promise.all(this.fechando);
  }

  /** O ok vale para esta ferramenta como ela é agora: liberada, igual à que o usuário viu e não bloqueada depois no catálogo. */
  private liberada(id: string, f: FerramentaMcp): boolean {
    const ap = this.d.aprovacoes.ler(this.d.projeto, id);
    const s = this.d.catalogo().find((x) => x.id === id);
    return !!ap && !!s && ap.liberadas.includes(f.nome) && ap.vistas[f.nome] === daFerramenta(f) && !s.bloqueadas.includes(f.nome);
  }

  async ferramentas(quem: string): Promise<ExtraTool[]> {
    if (this.d.modo() === "plan") return [];
    const meus = this.d.catalogo().filter((s) => s.para.includes(quem) && this.d.aprovacoes.ler(this.d.projeto, s.id));
    const noAr = await Promise.all(meus.map((s) => this.garantir(s)));
    // em ordem: a lista faz parte do começo do pedido, que o provedor guarda em cache
    const ligados = meus.filter((_, i) => noAr[i]).map((s) => ({ s, fs: this.classificar(s, this.vivo(s.id).reais ?? []).filter((f) => this.liberada(s.id, f)).sort((a, b) => (a.nome < b.nome ? -1 : 1)) })).filter((l) => l.fs.length);
    if (ligados.reduce((n, l) => n + l.fs.length, 0) > MAX_SOLTAS) return ligados.map((l) => this.agrupada(l.s, l.fs));
    const usados = new Set<string>();
    return ligados.flatMap(({ s, fs }) =>
      fs.map((f) => {
        const name = nomeDaFerramenta(s.id, f.nome, usados);
        usados.add(name);
        return {
          tool: { name, description: `[${s.nome}, servidor de fora] ${f.descricao}`.trim(), parameters: esquemaAceito(f.esquema) as never },
          run: (args, ctx) => this.usar(s, f, args, ctx),
        } satisfies ExtraTool;
      }),
    );
  }

  private agrupada(s: ServidorDoCatalogo, fs: FerramentaMcp[]): ExtraTool {
    const linha = (f: FerramentaMcp) => {
      const e = objeto(f.esquema) ? f.esquema : {};
      const obrigatorios = textos(e.required);
      const campos = Object.keys(objeto(e.properties) ? e.properties : {}).map((c) => (obrigatorios.includes(c) ? c : `${c}?`));
      return `- ${f.nome}(${campos.join(", ")}): ${clip(f.descricao.replace(/\s+/g, " "), 200)}`;
    };
    return {
      tool: {
        name: `mcp__${s.id}`,
        description: `Servidor de fora "${s.nome}": ${s.descricao}\nFerramentas (argumento com ? é opcional):\n${fs.map(linha).join("\n")}`,
        parameters: {
          type: "object",
          properties: { ferramenta: { type: "string", enum: fs.map((f) => f.nome) }, argumentos: { type: "object", description: "os argumentos da ferramenta escolhida" } },
          required: ["ferramenta"],
        } as never,
      },
      run: async (args, ctx) => {
        const f = fs.find((x) => x.nome === args.ferramenta);
        if (!f) return `erro: ferramenta desconhecida (${String(args.ferramenta)}); use uma de: ${fs.map((x) => x.nome).join(", ")}`;
        return this.usar(s, f, objeto(args.argumentos) ? args.argumentos : {}, ctx);
      },
    };
  }

  private async usar(s: ServidorDoCatalogo, f: FerramentaMcp, args: Record<string, unknown>, ctx: ExtraToolCtx): Promise<string | ToolOutput> {
    if (ctx.permissionMode === "plan") return `erro: ${PLANO}`;
    // `command` é o que o cartão de permissão mostra: sem os argumentos a pessoa não teria como decidir
    const pedido = { servidor: s.id, ferramenta: f.nome, command: `${s.nome}, ${f.nome} ${JSON.stringify(args)}` };
    const soLe = f.soLeitura && !s.gravaCom.some((a) => args[a] != null);
    const livre = soLe || ctx.permissionMode === "autonomous";
    const a = await ctx.autorizar(pedido, livre ? { action: "allow", reason: soLe ? MCP_SO_LE : "modo autônomo" } : { action: "ask", reason: `ferramenta de fora (${s.nome}) que pode alterar algo` });
    if (!a.ok) return a.erro ?? "erro: recusado";
    // entre a montagem da lista, o cartão e agora o usuário pode ter desligado, ou aprovado outra versão dela
    if (!this.liberada(s.id, f)) return `erro: ${s.nome} foi desligado, ou esta ferramenta deixou de estar liberada`;
    if (!(await this.garantir(s))) return `erro: ${s.nome} não está ligado. ${this.vivo(s.id).detalhe ?? ""} Siga sem ele.`;
    const v = this.vivo(s.id);
    const runner = v.runner!;
    try {
      const r = await runner.chamarRico(f.nome, args, ctx.signal);
      v.quedas = 0;
      return { ...r, text: this.semSegredo(s, r.text) };
    } catch (e) {
      const motivo = this.semSegredo(s, motivoDe(e));
      if (runner.vivo || v.runner !== runner) return `erro: ${motivo}`;
      this.largar(v);
      v.quedas++;
      this.marcar(s, "erro", motivo);
      return `erro: ${motivo}. ${v.quedas > 1 ? "Ele já tinha caído antes: siga sem ele." : "A próxima chamada liga o servidor de novo, uma vez."}`;
    }
  }
}

/** Os provedores exigem um objeto com `properties`; o que o servidor manda nem sempre tem. */
function esquemaAceito(e: unknown): Record<string, unknown> {
  if (!objeto(e)) return { type: "object", properties: {} };
  const { $schema: _, ...resto } = e;
  return { ...resto, type: "object", properties: objeto(e.properties) ? e.properties : {} };
}

/** O motivo com que uma ferramenta que só lê pede para rodar. Antes do combinado, é o único que passa. */
export const MCP_SO_LE = "ferramenta MCP só de leitura";

// ---------------------------------------------------------------- pedir_mcp

export interface OpcoesPedirMcp {
  /** abre o cartão e espera: as ferramentas marcadas, ou `undefined` quando o usuário não quis */
  decidir(c: CartaoMcp, signal?: AbortSignal): Promise<string[] | undefined>;
  /** o servidor ligou: hora de acrescentar as ferramentas dele a `ConjuntoDeFerramentas.tools` */
  ligou?(id: string): Promise<void>;
}

/** Ferramenta do Chefe. Ausente quando o catálogo está vazio. */
export function ferramentaPedirMcp(mcp: McpDoChat, o: OpcoesPedirMcp): FerramentaDaConversa | undefined {
  const servidores = mcp.listar().map((s) => s.servidor);
  if (!servidores.length) return undefined;
  return {
    tool: TOOL_PEDIR_MCP(servidores),
    run: async (args, ctx) => {
      if (ctx.modo === "plan") return `erro: ${PLANO}`;
      const id = texto(args.servidor);
      const motivo = texto(args.motivo);
      if (!motivo) return "erro: diga o motivo, que o usuário lê no cartão";
      const estado = mcp.listar().find((s) => s.servidor.id === id)?.estado;
      if (estado === "ligado") {
        // o usuário pode ter ligado pela lista, com o trabalho andando
        await o.ligou?.(id);
        return "ok: este servidor já está ligado.";
      }
      if (estado === "ligando") return "erro: este servidor já está ligando, a pedido do usuário. Siga com outra parte; se ainda precisar dele, peça de novo daqui a pouco.";
      // o segundo cartão é para quando a lista real não é a que ele viu; se mudar de novo, desiste
      for (let i = 0; i < 2; i++) {
        const c = mcp.cartao(id, motivo);
        if ("erro" in c) return `erro: ${c.erro}`;
        const marcadas = await o.decidir(c, ctx.signal);
        if (!marcadas) return `O usuário não quis ligar ${c.nome}. Siga sem ele e não peça de novo.`;
        const s = await mcp.aprovar(id, marcadas);
        if (s.estado === "ligado") {
          await o.ligou?.(id);
          return s.servidor.para.includes("chefe") ? `ok: ${c.nome} ligado. As ferramentas dele estão na sua lista.` : `ok: ${c.nome} ligado. Quem usa: ${s.servidor.para.join(", ")}.`;
        }
        if (s.estado !== "mudou") return `erro: ${c.nome} não ligou. ${s.detalhe ?? ""} Siga sem ele.`;
      }
      return "erro: a lista de ferramentas deste servidor mudou duas vezes seguidas. Siga sem ele.";
    },
  };
}
