import { randomUUID } from "node:crypto";
import { emDolares } from "../core/dinheiro.js";
import type { Llm } from "../core/llm.js";
import { mensagemDeFalha } from "../core/falhas.js";
import { LlmAbortError } from "../core/llm.js";
import { PROJECT_SESSION_PREFIX, type Store } from "../core/store.js";
import type { ProjectMessage, ProjectStore } from "./store.js";

/**
 * Chat global (docs/API.md, "Chefe do projeto e chat global"): uma conversa FORA de qualquer projeto, com id fixo,
 * sempre disponível no app. Não é o orquestrador de nenhum projeto: cada projeto tem o seu chefe (src/projects/chefe.ts),
 * e o global conversa com os chefes para saber o estado dos projetos e responder dúvidas.
 *
 * - Ferramentas somente leitura: `listar_projetos`, `listar_especialistas`, `consultar_chefe(projeto, pergunta)`,
 *   `consultar_custos` e `o_que_espera_por_mim`.
 * - `repassar_ao_chefe(projeto, texto)` não age: mostra uma pergunta Confirmar/Cancelar; só a confirmação do usuário
 *   (POST /api/global/decision) entrega o texto ao chefe do projeto, como mensagem no chat dele.
 * - Nunca escreve em pasta de projeto: não tem ferramentas de arquivo.
 *
 * Mensagens e eventos ficam nas tabelas dos projetos com o id `$global` (sem linha em `projects`: não aparece na lista).
 * O custo real (modo live) vai para a sessão `projeto:$global:chat` do núcleo e aparece em GET /api/usage como `global`. No modo demo nada chama modelo: a resposta sai do resumo de estado.
 */

export const GLOBAL_ID = "$global";
export const GLOBAL_SESSION_ID = `${PROJECT_SESSION_PREFIX}${GLOBAL_ID}:chat`;
const MAX_TEXT = 20_000;
const MAX_ROUNDS = 4;

/** Um cartão aberto num projeto ativo, esperando a pessoa. */
export interface PendenciaGlobal {
  projetoId: string;
  projetoNome: string;
  titulo: string;
  detalhe: string;
  /** id da mensagem com o cartão */
  ref: string;
  ts: number;
}

export interface EspecialistaGlobal {
  id: string;
  nome: string;
  quandoUsar: string;
}

/** O que o chat global precisa do gerente de projetos (só leitura, mais o repasse confirmado). */
export interface GlobalPorts {
  store: Store;
  projects: ProjectStore;
  now: () => number;
  /** com o modelo do Chefe; lança se o usuário precisa escolher um */
  llm: () => Llm;
  /** projetos (inclui arquivados) com o resumo curto do cartão */
  cartao: () => CartaoProjeto[];
  /** CHEF-20: consulta determinística de tudo que espera pelo usuário em todos os projetos (0 chamadas LLM) */
  pendencias: () => PendenciaGlobal[];
  especialistas: () => EspecialistaGlobal[];
  /** resumo de estado do projeto (texto e campos), sem custo de modelo */
  resumo: (pid: string) => { texto: string; chefe: { nome: string }; projeto: { nome: string; arquivado: boolean } };
  /** nome do chefe, resumo e conversa recente, para perguntar por um modelo (modo live) */
  contextoDoChefe: (pid: string) => { nome: string; contexto: string };
  usage: () => { total: number; global: number; projects: { id: string; name: string; archived: boolean; total: number; parts: [string, number][] }[] };
  /** entrega o texto ao chefe do projeto (mensagem no chat dele); só chamado depois da confirmação */
  repassar: (pid: string, texto: string) => unknown;
  /** recusa (409) quando o limite do mês não deixa começar nada novo */
  checarMes?: () => void;
  erro: (msg: string, status?: number) => Error;
  /**
   * Artefatos HTML do chat global (src/projects/artefatos.ts; guardados em `<dados>/artefatos-globais`, nunca em pasta
   * de projeto): `demo` responde a um pedido de painel no modo demo; `anexar` tira os blocos ```artefato da resposta.
   */
  artefatos?: { demo: (text: string) => ProjectMessage | undefined; anexar: (m: ProjectMessage) => ProjectMessage; ajuda: string };
}

export interface CartaoProjeto {
  id: string;
  nome: string;
  status: string;
  arquivado: boolean;
  chefe: string;
  pendencias: number;
  custo: number;
  ocupado: boolean;
  tarefas: { total: number; feitas: number };
  /** especialistas trabalhando agora */
  especialistas: number;
  /** o estado em uma linha, pronto para mostrar */
  estado: string;
}

type GlobalEvent = Record<string, unknown> & { type: string; seq?: number };

interface Ferramenta {
  nome: string;
  descricao: string;
  run(args: Record<string, unknown>): Promise<string>;
}

const norm = (t: string) =>
  String(t)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
/** `texto` contém `palavra` inteira (sem letra ou número colado antes ou depois), já normalizados. */
const temPalavra = (texto: string, palavra: string) =>
  !!palavra && new RegExp(`(^|[^a-z0-9])${palavra.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(texto);
export class GlobalChat {
  private listeners = new Set<(e: GlobalEvent) => void>();
  private busy = false;
  private abort?: AbortController;

  constructor(private p: GlobalPorts) {
    if (!p.store.getSession(GLOBAL_SESSION_ID)) p.store.createSession(GLOBAL_SESSION_ID, p.now());
    // pergunta de repasse que ficou aberta quando o app fechou continua valendo (nada foi repassado ainda)
  }

  get isBusy() {
    return this.busy;
  }

  // ---------------------------------------------------------------- leitura e eventos

  messages(): ProjectMessage[] {
    return this.p.projects.messages(GLOBAL_ID);
  }

  view() {
    return {
      id: GLOBAL_ID,
      busy: this.busy,
      messages: this.messages(),
      projetos: this.p.cartao(),
      pendencias: this.pendencias(),
      custo: this.custo(),
    };
  }

  /** CHEF-20: consulta determinística do que espera pelo usuário em todos os projetos (US$ 0, sem LLM). */
  pendencias(): PendenciaGlobal[] {
    return this.p.pendencias();
  }

  private textoDasPendencias(): string {
    const itens = this.pendencias();
    if (!itens.length) return "Nada esperando por você nos projetos ativos no momento.";
    const porProjeto = new Map<string, PendenciaGlobal[]>();
    for (const it of itens) {
      porProjeto.set(it.projetoNome, [...(porProjeto.get(it.projetoNome) ?? []), it]);
    }
    const blocos: string[] = [`O que espera por você (${itens.length} ${itens.length === 1 ? "item" : "itens"}):`];
    for (const [nome, lista] of porProjeto) {
      blocos.push(`\n**${nome}**:`);
      for (const it of lista) {
        blocos.push(`- ${it.titulo}${it.detalhe ? ` — ${clip(it.detalhe, 180)}` : ""}`);
      }
    }
    return blocos.join("\n");
  }

  custo() {
    const s = this.p.store.getSession(GLOBAL_SESSION_ID);
    return Math.round((s?.chatUsd ?? 0) * 1e6) / 1e6;
  }

  subscribe(fn: (e: GlobalEvent) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  history(after = 0): GlobalEvent[] {
    return this.p.projects.events(GLOBAL_ID, after) as GlobalEvent[];
  }

  /** Evento no SSE do chat global (ex.: `artefato`, vindo de src/projects/artefatos.ts). `persistir: false` = só para quem ouve agora. */
  avisar(payload: Record<string, unknown> & { type: string }, persistir = true) {
    this.emit(payload, persistir);
  }

  private emit(payload: Record<string, unknown> & { type: string }, persist = true) {
    const out: GlobalEvent = persist ? { ...payload, ...this.p.projects.appendEvent(GLOBAL_ID, payload), scope: "global" } : { ...payload, scope: "global" };
    for (const l of this.listeners) l(out);
  }

  /** Grava (ou atualiza) uma mensagem do chat global e avisa no SSE. */
  salvar(m: ProjectMessage) {
    this.p.projects.saveMessage(GLOBAL_ID, m);
    this.emit({ type: "message", message: m });
  }

  private setBusy(v: boolean) {
    this.busy = v;
    this.emit({ type: "state", busy: v }, false);
  }

  // ---------------------------------------------------------------- ferramentas

  /** Projeto por id, pasta (slug) ou nome (sem acento, sem caixa). */
  acharProjeto(ref: unknown) {
    const c = this.candidatos(ref);
    return c.length === 1 ? c[0] : undefined;
  }

  /** Só projetos: as conversas soltas e as outras conversas de um projeto não respondem por nome. */
  private projetos() {
    return this.p.projects.listProjects().filter((r) => !r.tipo);
  }

  /** Projetos que combinam com a referência: exato (id, pasta, nome) ou por PALAVRA INTEIRA (nunca dentro de outra palavra). */
  candidatos(ref: unknown) {
    const t = norm(typeof ref === "string" ? ref.trim() : "");
    if (!t) return [];
    const all = this.projetos();
    const exato = all.filter((r) => r.id === ref || r.slug === t || norm(r.name) === t);
    if (exato.length) return exato;
    return all.filter((r) => temPalavra(norm(r.name), t) || temPalavra(t, norm(r.name)));
  }

  /** Erro de referência: "projeto não encontrado" ou "mais de um projeto combina" (pede para escolher). */
  private erroDeProjeto(ref: unknown): string {
    const c = this.candidatos(ref);
    if (c.length > 1) return `erro: mais de um projeto combina com “${String(ref ?? "")}”: ${c.map((r) => r.name).join(", ")}. Diga qual (nome completo ou id).`;
    return `erro: projeto não encontrado (${String(ref ?? "")}). Use listar_projetos para ver os nomes.`;
  }

  /** Projetos citados num texto livre (nome ou pasta, por palavra inteira), o de nome mais longo primeiro. */
  private citados(text: string) {
    const t = norm(text);
    const achados = this.projetos()
      .sort((a, b) => b.name.length - a.name.length)
      .filter((r) => temPalavra(t, norm(r.name)) || temPalavra(t.replace(/-/g, " "), r.slug.replace(/-/g, " ")));
    // nome curto contido no nome de outro projeto citado ("App" dentro de "App Loja"): fica o mais longo
    return achados.filter((r) => !achados.some((o) => o !== r && o.name.length > r.name.length && temPalavra(norm(o.name), norm(r.name))));
  }

  ferramentas(): Ferramenta[] {
    return [
      {
        nome: "listar_projetos",
        descricao: "Lista os projetos com estado, pendências e custo (somente leitura). Argumentos: {}.",
        run: async () => this.textoDaLista(),
      },
      {
        nome: "listar_especialistas",
        descricao: "Lista os especialistas que o chefe de qualquer projeto pode chamar, com o que cada um faz (somente leitura). Argumentos: {}.",
        run: async () => this.textoDosEspecialistas(),
      },
      {
        nome: "consultar_chefe",
        descricao: 'Consulta o chefe de um projeto: devolve o resumo de estado e, se houver pergunta, a resposta do chefe (somente leitura). Argumentos: {"projeto": "nome ou id", "pergunta": "..."}.',
        run: async (a) => this.consultarChefe(a.projeto, typeof a.pergunta === "string" ? a.pergunta : ""),
      },
      {
        nome: "consultar_custos",
        descricao: "Custo real por projeto, do chat global e total (somente leitura). Argumentos: {}.",
        run: async () => this.textoDosCustos(),
      },
      {
        nome: "repassar_ao_chefe",
        descricao: 'Pede ao usuário confirmação para repassar um texto ao chefe de um projeto. Nada é enviado sem o usuário confirmar. Argumentos: {"projeto": "nome ou id", "texto": "..."}.',
        run: async (a) => this.pedirRepasse(a.projeto, a.texto),
      },
      {
        nome: "o_que_espera_por_mim",
        descricao: "Lista tudo o que espera por decisão ou revisão do usuário em todos os projetos ativos (cartões abertos; somente leitura, sem custo). Argumentos: {}.",
        run: async () => this.textoDasPendencias(),
      },
    ];
  }

  /** `comId`: o modelo precisa do id para chamar as ferramentas; a resposta do modo demo vai direto para a pessoa. */
  private textoDaLista(comId = true): string {
    const c = this.p.cartao().filter((x) => !x.arquivado);
    if (!c.length) return "Nenhum projeto ainda.";
    return c.map((x) => `- ${comId ? `${x.nome} (${x.id})` : x.nome}: ${x.estado}; ${emDolares(x.custo)}.`).join("\n");
  }

  private textoDosEspecialistas(): string {
    const e = this.p.especialistas();
    if (!e.length) return "Nenhum especialista instalado.";
    return `${e.length} especialistas, os mesmos em todos os projetos. O chefe chama quem a tarefa pede, e a pessoa pode chamar um pelo @ no chat do projeto:\n${e.map((x) => `- ${x.nome}: ${x.quandoUsar}`).join("\n")}`;
  }

  private textoDosCustos(): string {
    const u = this.p.usage();
    const linhas = u.projects.filter((x) => !x.archived || x.total > 0).map((x) => `- ${x.name}: ${emDolares(x.total)}`);
    return [`Custo real total: ${emDolares(u.total)}.`, ...linhas, `- Chat global: ${emDolares(u.global)}`].join("\n");
  }

  private async consultarChefe(ref: unknown, pergunta: string): Promise<string> {
    const r = this.acharProjeto(ref);
    if (!r) return this.erroDeProjeto(ref);
    const res = this.p.resumo(r.id);
    const base = `${res.chefe.nome} responde com o resumo de estado:\n${res.texto}`;
    const q = pergunta.trim();
    const llm = this.p.llm();
    // demo, ou pergunta que o resumo já cobre: sem modelo
    if (!q || llm.mode === "demo" || /^(como (est[aá]|vai|anda)|qual (o )?(estado|status|andamento)|status|andamento|resumo|o que falta|pend[eê]ncia)/i.test(norm(q))) return base;
    const ctx = this.p.contextoDoChefe(r.id);
    try {
      const out = await llm.run({
        agent: `${ctx.nome} (consulta do chat global)`,
        role: "commander",
        tier: "medium",
        system: `Você é ${ctx.nome}, respondendo a uma consulta somente leitura do chat global do Armes. Responda em português, de forma curta e direta, usando apenas o estado abaixo. Não prometa trabalho novo: aqui você só informa.`,
        prompt: `${ctx.contexto}\n\nPergunta do chat global: ${q}`,
        signal: this.abort?.signal,
      });
      this.pagar(out.usage.costUsd);
      return `${base}\n\nResposta do chefe: ${out.text.trim() || "(sem detalhes adicionais)"}`;
    } catch (e) {
      if (e instanceof LlmAbortError) {
        this.pagar(e.partial.usage.costUsd);
        throw e;
      }
      return `${base}\n\n(O chefe não respondeu: ${e instanceof Error ? e.message : String(e)})`;
    }
  }

  /** Cria a pergunta Confirmar/Cancelar. Não repassa nada. */
  private async pedirRepasse(ref: unknown, texto: unknown): Promise<string> {
    const r = this.acharProjeto(ref);
    if (!r) return this.erroDeProjeto(ref);
    if (r.archived) return `erro: o projeto ${r.name} está arquivado; restaure antes de repassar.`;
    const t = typeof texto === "string" ? texto.trim() : "";
    if (!t) return "erro: informe o texto a repassar.";
    if (t.length > 4000) return "erro: texto longo demais (máximo 4000 caracteres).";
    const chefe = this.p.resumo(r.id).chefe.nome;
    this.salvar({
      id: `relay-${randomUUID().slice(0, 8)}`,
      from: "ai",
      t: `Posso repassar ao ${chefe}: “${clip(t, 600)}”. Nada é enviado sem a sua confirmação.`,
      ts: this.p.now(),
      ask: { q: `Repassar ao ${chefe}?`, opts: ["Confirmar", "Cancelar"], picked: null, kind: "relay", relay: { projeto: r.id, texto: t } },
    });
    return `ok: pedido de confirmação mostrado ao usuário (repassar ao ${chefe}). Nada foi enviado ainda; diga isso ao usuário.`;
  }

  private pagar(costUsd: number) {
    if (!costUsd) return;
    this.p.store.addSessionChatUsd(GLOBAL_SESSION_ID, costUsd);
    this.emit({ type: "usage", custo: this.custo() }, false);
  }

  // ---------------------------------------------------------------- ações

  send(text: unknown) {
    if (typeof text !== "string" || !text.trim()) throw this.p.erro("informe o texto da mensagem (text)");
    if (text.length > MAX_TEXT) throw this.p.erro(`mensagem longa demais (máximo ${MAX_TEXT} caracteres)`, 413);
    if (this.busy) throw this.p.erro("O Armes ainda está respondendo. Espere ou clique em Parar.", 409);
    this.p.checarMes?.();
    const t = text.trim();
    this.salvar({ id: randomUUID(), from: "me", t, ts: this.p.now() });
    this.setBusy(true);
    this.abort = new AbortController();
    void this.responder(t)
      .catch((e) => {
        if (e instanceof LlmAbortError) this.salvar({ id: randomUUID(), from: "ai", system: true, t: "_(interrompido)_", ts: this.p.now() });
        else this.salvar({ id: randomUUID(), from: "ai", system: true, ...mensagemDeFalha("responder", e instanceof Error ? e.message : String(e)), ts: this.p.now() });
      })
      .finally(() => {
        this.abort = undefined;
        this.setBusy(false);
      });
    return { ok: true };
  }

  stop() {
    const was = this.busy;
    this.abort?.abort();
    return { ok: true, stopped: was };
  }

  /** O app vai fechar: interrompe a resposta e espera ela ser salva, ou o prazo. Em seguida quem chama fecha o banco. */
  async suspender(prazoMs: number): Promise<void> {
    this.abort?.abort();
    for (const fim = Date.now() + prazoMs; this.busy && Date.now() < fim; ) await new Promise((ok) => setTimeout(ok, 20));
  }

  /** Resposta a uma pergunta do chat global: repasse (Confirmar/Cancelar). */
  decide(body: { messageId?: unknown; answer?: unknown }) {
    const answer = typeof body.answer === "string" ? body.answer.trim() : "";
    if (!answer) throw this.p.erro("informe a resposta escolhida (answer)");
    if (body.messageId !== undefined && typeof body.messageId !== "string") throw this.p.erro("messageId precisa ser texto");
    const open = this.messages().filter((m) => m.ask && !m.ask.picked);
    const m = body.messageId ? this.p.projects.getMessage(GLOBAL_ID, body.messageId as string) : open[open.length - 1];
    if (!m?.ask) throw this.p.erro(body.messageId ? "pergunta não encontrada" : "não há pergunta aberta no chat global", body.messageId ? 404 : 409);
    if (m.ask.picked) throw this.p.erro("essa pergunta já foi respondida", 409);
    if (!m.ask.opts.includes(answer)) throw this.p.erro(`resposta fora das opções: ${m.ask.opts.join(", ")}`);
    if (m.ask.kind !== "relay" || !m.ask.relay) throw this.p.erro("pergunta desconhecida", 409);
    const { projeto, texto } = m.ask.relay;
    if (answer === "Confirmar") {
      // o chefe recebe o texto como mensagem no chat do projeto; erro (arquivado, teto) volta como erro e a pergunta fica aberta
      this.p.repassar(projeto, `Do chat global: ${texto}`);
    }
    m.ask = { ...m.ask, picked: answer, pending: false };
    this.salvar(m);
    const r = this.p.projects.getProject(projeto);
    const chefe = r ? this.p.resumo(r.id).chefe.nome : "chefe do projeto";
    this.salvar({
      id: randomUUID(),
      from: "ai",
      t: answer === "Confirmar" ? `Repassei ao ${chefe}. A resposta dele aparece no chat do projeto${r ? ` ${r.name}` : ""}.` : "Cancelado: nada foi repassado.",
      ts: this.p.now(),
    });
    return { ok: true, relayed: answer === "Confirmar", project: projeto };
  }

  // ---------------------------------------------------------------- resposta

  private async responder(text: string) {
    // CHEF-20: "o que espera por mim" / "pendências" responde deterministicamente sem gastar tokens em live ou demo
    const tn = norm(text);
    if (/(o que espera por mim|o que esta esperando|pendencias gerais|o que precisa de mim|aguardando minha resposta)/.test(tn)) {
      this.salvar({ id: randomUUID(), from: "ai", t: this.textoDasPendencias(), ts: this.p.now() });
      return;
    }
    const llm = this.p.llm();
    if (llm.mode === "demo") return this.responderDemo(text);
    return this.responderLive(text, llm);
  }

  /** Modo demo: escolhe a ferramenta por palavras-chave e responde com o resultado (nenhum modelo, custo zero). */
  private async responderDemo(text: string) {
    const art = this.p.artefatos?.demo(text);
    if (art) return this.salvar(art);
    const t = norm(text);
    const tools = new Map(this.ferramentas().map((f) => [f.nome, f]));
    let cit = this.citados(text);
    // "projeto X": X por palavra inteira; se não existe, diz isso em vez de responder sobre outro projeto
    const pedido0 = !cit.length ? t.match(/\bprojeto\s+["“']?([a-z0-9][\w-]*)/)?.[1] : undefined;
    const pedido = pedido0 && !["global", "novo", "atual", "dele", "dela", "de", "do", "da", "e", "que"].includes(pedido0) ? pedido0 : undefined;
    if (pedido) cit = this.candidatos(pedido);
    const r = cit.length === 1 ? cit[0] : undefined;
    const naoExiste = pedido && !cit.length ? pedido : undefined;
    let out: string;
    if (cit.length > 1) {
      out = `Mais de um projeto combina com a mensagem: ${cit.map((x) => x.name).join(", ")}. Diga qual (nome completo).`;
    } else if (naoExiste) {
      out = `Projeto não encontrado: “${naoExiste}”. ${(await tools.get("listar_projetos")!.run({})).startsWith("Nenhum") ? "Ainda não há projetos." : "Use o nome de um dos projetos da lista (listar projetos)."}`;
    } else if (r && /\b(repass\w*|diga ao|diz ao|avis\w* o|pe[cç]a ao|pede ao|mand\w* (ao|pro|para o)|manda)\b/.test(t)) {
      const texto = text.replace(/^.*?(?:[:]\s*|\bque\s+)/i, "").trim() || text;
      out = await tools.get("repassar_ao_chefe")!.run({ projeto: r.id, texto });
      out = out.startsWith("ok:") ? "Preparei o repasse. Confirme na pergunta acima para eu entregar ao chefe do projeto." : out.replace(/^erro: /, "Não deu: ");
    } else if (/especialista|bancada/.test(t)) {
      const e = this.p.especialistas(); // só os nomes: o que cada um faz é longo demais para uma resposta pronta
      out = `${/bancada/.test(t) ? "O Armes não tem mais bancadas: cada projeto tem um chefe, que faz o trabalho e chama especialistas. " : ""}São ${e.length} especialistas, os mesmos em todos os projetos: ${e.map((x) => x.nome).join(", ")}.`;
    } else if (/custo|gasto|quanto|pre[cç]o|dinheiro/.test(t)) {
      out = await tools.get("consultar_custos")!.run({});
    } else if (/espera por mim|pendencia|aguardando|precisa de mim/.test(t)) {
      out = await tools.get("o_que_espera_por_mim")!.run({});
    } else if (r) {
      out = await tools.get("consultar_chefe")!.run({ projeto: r.id, pergunta: text });
    } else {
      const lista = this.textoDaLista(false);
      out = `Sou o chat global: fico fora dos projetos e consulto os chefes de cada um. ${lista === "Nenhum projeto ainda." ? "Ainda não há projetos." : `Projetos agora:\n${lista}\n\nPergunte por um projeto pelo nome para eu consultar o chefe dele.`}`;
    }
    this.salvar({ id: randomUUID(), from: "ai", t: out, ts: this.p.now() });
  }

  private systemLive(tools: Ferramenta[]) {
    return [
      "Você é o chat global do Armes. Fica fora dos projetos: não é o chefe de nenhum deles e nunca mexe em arquivos.",
      `Como o Armes funciona: cada projeto tem um chefe, que conversa no chat do projeto, faz o trabalho e chama especialistas quando a tarefa pede. Há ${this.p.especialistas().length} especialistas, os mesmos em todos os projetos. Não existem mais bancadas: se perguntarem por elas, diga isso e explique o chefe e os especialistas.`,
      "Você consulta os chefes para saber o estado dos projetos e responder dúvidas. Trabalho em um projeto se pede ao chefe dele: ofereça repassar. Responda em português, curto e direto.",
      "Ferramentas:",
      ...tools.map((f) => `- ${f.nome}: ${f.descricao}`),
      'Para usar uma ferramenta, responda SOMENTE com uma linha: FERRAMENTA: <nome> {"arg": "valor"}. Você recebe o resultado e continua. Repassar ao chefe exige a confirmação do usuário: depois de pedir, diga que está esperando a confirmação.',
      ...(this.p.artefatos ? [this.p.artefatos.ajuda] : []),
    ].join("\n");
  }

  /** Modo live: laço curto de ferramentas por texto (FERRAMENTA: nome {json}), no máximo MAX_ROUNDS chamadas. */
  private async responderLive(text: string, llm: Llm) {
    const tools = this.ferramentas();
    const byName = new Map(tools.map((f) => [f.nome, f]));
    const recent = this.messages()
      .filter((m) => !m.system && !m.ask)
      .slice(-9, -1)
      .map((m) => `${m.from === "me" ? "Usuário" : "Chat global"}: ${clip(m.t, 600)}`)
      .join("\n");
    let prompt = `Projetos agora:\n${this.textoDaLista()}\n\n${recent ? `Conversa recente:\n${recent}\n\n` : ""}Mensagem do usuário: ${text}`;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      let res;
      try {
        res = await llm.run({ agent: "Chat global", role: "commander", tier: "medium", system: this.systemLive(tools), prompt, signal: this.abort?.signal });
      } catch (e) {
        if (e instanceof LlmAbortError) this.pagar(e.partial.usage.costUsd);
        throw e;
      }
      this.pagar(res.usage.costUsd);
      const m = res.text.trim().match(/^FERRAMENTA:\s*([a-z_]+)\s*(\{[\s\S]*\})?\s*$/i);
      if (!m || round === MAX_ROUNDS - 1) {
        const fim: ProjectMessage = { id: randomUUID(), from: "ai", t: m ? "Não consegui concluir a consulta com poucas chamadas. Pergunte de novo, de forma mais direta." : res.text.trim(), ts: this.p.now() };
        this.salvar(this.p.artefatos ? this.p.artefatos.anexar(fim) : fim);
        return;
      }
      const f = byName.get(m[1]);
      let args: Record<string, unknown> = {};
      try {
        args = m[2] ? JSON.parse(m[2]) : {};
      } catch {
        /* argumentos ruins: a ferramenta recusa */
      }
      const out = f ? await f.run(args && typeof args === "object" ? args : {}) : `erro: ferramenta desconhecida (${m[1]}); use: ${tools.map((x) => x.nome).join(", ")}`;
      prompt += `\n\n${res.text.trim()}\nResultado de ${m[1]}:\n${clip(out, 6000)}`;
    }
  }
}
