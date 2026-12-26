import { randomUUID } from "node:crypto";
import { DEFAULT_ASK_TIMEOUT_MS, type AskRequest } from "../agent/permissions.js";
import type { Workspace } from "../agent/tools.js";
import type { PapelBancada } from "../workbench/bancada.js";
import type { Equipe } from "./equipe.js";
import type { Especialista } from "./especialistas.js";
import type { CaixaDeFerramentas } from "./ferramentas.js";
import { clip, DEVOLVER, type AgenteAtivo, type CartaoConversa, type CartaoMcp, type CartaoUltracode, type HostConversa, type PlanoMaximo } from "./tipos.js";

/** O que as classes da conversa recebem para falar umas com as outras. Fica aqui, e não em `tipos.ts`, para ele não importar classes. */
export interface Nucleo {
  h: HostConversa;
  cartoes: Cartoes;
  equipe: Equipe;
  /** uma foto por vez */
  foto<T>(fn: () => Promise<T>): Promise<T>;
  workspace(signal: AbortSignal, quem: { nome: string; papel?: PapelBancada }, o?: OpcoesWorkspace): Workspace;
  caixa: CaixaDeFerramentas;
}

export interface OpcoesWorkspace {
  /** áreas de gravação; ausente = a pasta inteira */
  writePaths?: readonly string[];
  /** comando de rede ou de instalação no bash; ausente = "negar", que é o que a conferência usa */
  rede?: "negar" | "perguntar";
  /** comandos exatos que o usuário já liberou para a conferência: rodam sem cartão */
  liberados?: readonly string[];
}

/** Opções do cartão que libera os comandos da conferência, na ordem em que aparecem. */
const CONFERENCIA = { sempre: "Sempre neste projeto", vez: "Só desta vez", nao: "Não" } as const;

/** Opções do cartão que liga um servidor MCP: a primeira é a que liga, e a tela conta com isso. */
export const OPCOES_MCP = ["Ligar", "Não ligar"] as const;

/** Opções do cartão de plano, na ordem em que aparecem: a tela trata a primeira como a principal. */
export const OPCOES_PLANO = { aprovar: "Aprovar", mudar: "Pedir mudança", parar: "Parar" } as const;

/** Opções do cartão de muitos itens, na ordem em que aparecem: a primeira é a principal na tela. */
export const OPCOES_ULTRACODE = { continuar: "Continuar", parar: "Parar" } as const;

/** Sem os vazios compridos, que não mudam o comando e empurrariam o fim dele para fora da parte visível do cartão. */
const semVazio = (s: string) => s.replace(/[^\S\n]{40,}/g, " ").replace(/[^\S\n]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");

/** O que a pessoa respondeu ao plano. `marcados` ausente = ela não mexeu na lista. */
export interface RespostaAoPlano {
  escolha: string;
  texto: string;
  marcados?: string[];
}

interface CartaoAberto {
  /** `limite`: o cartão de um trabalho que parou num limite; a escolha é uma das ações dele */
  tipo: "permissao" | "especialista" | "principal" | "limite" | "plano" | "ultracode" | "mcp";
  q: string;
  /** `marcados`: as linhas que a pessoa deixou ligadas no cartão, quando ele tem uma lista */
  resolver(r: { escolha: string; texto: string; marcados?: string[] }): void;
  /** trabalho que espera por este cartão com a execução já encerrada */
  trabalho?: string;
  /** só no de plano: para mostrar nele quem entrou, depois do ok */
  cartao?: CartaoConversa;
}

/** Cartões abertos no chat (pergunta, permissão ou limite) e quem espera pela resposta deles. */
export class Cartoes {
  readonly abertos = new Map<string, CartaoAberto>();
  /**
   * Avisado enquanto um cartão segura a execução (permissão, conversa direta): o relógio do trabalho para, e o que ele fez é
   * salvo antes da espera. Posto por quem roda o trabalho.
   */
  espera?: { comecou(): void; acabou(): void };

  constructor(
    private h: HostConversa,
    private equipe: Equipe,
    /**
     * A resposta à pergunta do principal vira a próxima mensagem, que continua o trabalho do cartão. `escrito`: só o que a pessoa
     * digitou; a pergunta e as opções são do modelo e não valem como palavra dela.
     */
    private enviar: (texto: string, extra: { continua: string; trabalho: string; escrito: string }) => void,
    /** a escolha num cartão de limite; devolve o motivo quando não dá para fazer agora, e o cartão continua aberto */
    private noLimite: (trabalho: string, escolha: string) => string | undefined = () => "esta conversa não tem trabalho para continuar",
    /** a resposta ao plano; `erro` deixa o cartão aberto, e `plano` é o aprovado */
    private noPlano: (trabalho: string, r: RespostaAoPlano) => { erro: string } | { plano?: PlanoMaximo } = () => ({ erro: "esta conversa não tem plano para responder" }),
    /** o ok, ou não, para seguir com a lista; devolve o motivo quando não dá, e o cartão continua aberto */
    private naLista: (trabalho: string, escolha: string) => string | undefined = () => "esta conversa não tem lista para continuar",
  ) {}

  /** Depois disto, quem não respondeu disse "não": a tela avisa. */
  private get prazoMin() {
    return Math.max(1, Math.round((this.h.askTimeoutMs ?? DEFAULT_ASK_TIMEOUT_MS) / 60_000));
  }

  /** Marca o começo de uma espera e devolve o fim dela, que vale uma vez só (também depois de a execução ter mudado). */
  private esperar(): () => void {
    const e = this.espera;
    if (!e) return () => {};
    e.comecou();
    let acabou = false;
    return () => {
      if (acabou) return;
      acabou = true;
      e.acabou();
    };
  }

  /** Fecha sem responder: a ação veio de outro lugar (botão da mensagem, Parar). */
  fechar(id: string, escolha: string, texto?: string) {
    if (this.abertos.delete(id)) this.h.fecharCartao(id, escolha, undefined, texto);
  }

  /** Resposta a um cartão aberto pela conversa. Devolve false se o cartão não é desta conversa. */
  responder(id: string, escolhas: string[], texto: string, marcados?: string[]): boolean {
    const c = this.abertos.get(id);
    if (!c) return false;
    const naoDeu = (motivo: string) => this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: `Não deu para fazer isso agora: ${motivo.replace(/\.$/, "")}.` });
    if (c.tipo === "limite" || c.tipo === "ultracode") {
      // quem fecha é a ação, se couber: sem saldo, por exemplo, o cartão continua aberto para depois
      const motivo = (c.tipo === "limite" ? this.noLimite : this.naLista)(c.trabalho ?? "", escolhas[0] ?? "");
      if (motivo) naoDeu(motivo);
      return true;
    }
    if (c.tipo === "plano") {
      // só texto escrito é um pedido de mudança: ninguém aprova sem clicar em Aprovar
      const escolha = escolhas[0] || (texto.trim() ? OPCOES_PLANO.mudar : "");
      const r = this.noPlano(c.trabalho ?? "", { escolha, texto, ...(marcados ? { marcados } : {}) });
      if ("erro" in r) naoDeu(r.erro);
      else if (this.abertos.delete(id)) {
        if (r.plano && c.cartao) this.h.mensagem({ id, from: "ai", t: c.cartao.texto, ...(c.trabalho ? { trabalho: c.trabalho } : {}), ask: { ...c.cartao, plano: r.plano } });
        this.h.fecharCartao(id, escolha, undefined, texto || undefined);
      }
      return true;
    }
    this.abertos.delete(id);
    const escolha = escolhas[0] ?? "";
    // só texto escrito: fecha como "Outra resposta" e guarda o que a pessoa escreveu (a tela mostra entre aspas)
    this.h.fecharCartao(id, escolha || (texto ? "Outra resposta" : "—"), undefined, texto || undefined);
    c.resolver({ escolha, texto, ...(marcados ? { marcados } : {}) });
    return true;
  }

  /** Responder este cartão começa uma execução nova, paga? (pergunta do chefe, limite, plano, lista, ou cartão de uma execução que já acabou) */
  abreExecucao(id: string, tipo: string | undefined): boolean {
    const c = this.abertos.get(id);
    return c ? c.tipo === "principal" || c.tipo === "limite" || c.tipo === "plano" || c.tipo === "ultracode" : tipo === "question";
  }

  /** Pergunta do principal, ainda fechada. `texto` é a mensagem inteira do cartão, para ela voltar igual depois de reabrir o app. */
  perguntaDoPrincipal(q: string, opts: string[], recomendada: string, porque: string): CartaoConversa {
    return { id: `cq-${randomUUID()}`, q, opts, recomendada, kind: "question", livre: true, texto: porque ? `${q}\n\n_Recomendo “${recomendada}”: ${porque}_` : q };
  }

  /** O plano para o usuário aprovar, ainda fechado. `avisos`: o que ele precisa saber antes de responder. */
  cartaoDoPlano(plano: PlanoMaximo, avisos: string[]): CartaoConversa {
    return {
      id: `cp-${randomUUID()}`,
      q: "Posso começar?",
      opts: Object.values(OPCOES_PLANO),
      recomendada: OPCOES_PLANO.aprovar,
      kind: "plano",
      livre: true,
      texto: ["Este é o plano. Nada foi construído ainda: começo quando você aprovar.", ...avisos].join("\n\n"),
      plano,
    };
  }

  /** O que os itens já rodados custaram, para o usuário decidir se seguem os outros; ainda fechado. */
  cartaoDaLista(ultracode: CartaoUltracode): CartaoConversa {
    const { feitos, falharam, total } = ultracode;
    return {
      id: `cu-${randomUUID()}`,
      q: "Sigo com os outros itens?",
      opts: Object.values(OPCOES_ULTRACODE),
      recomendada: feitos > falharam ? OPCOES_ULTRACODE.continuar : OPCOES_ULTRACODE.parar,
      kind: "ultracode",
      texto: `Rodei ${feitos + falharam} de ${total} itens da lista, só lendo. Sigo quando você disser.`,
      ultracode,
    };
  }

  /** Abre, ou reabre com o mesmo id, um cartão que espera com a execução já encerrada: pergunta do principal, limite, plano ou lista. */
  abrirDoTrabalho(c: CartaoConversa, trabalho: string) {
    this.abertos.set(c.id, {
      tipo: c.kind === "limite" || c.kind === "plano" || c.kind === "ultracode" ? c.kind : "principal",
      q: c.q,
      trabalho,
      cartao: c,
      resolver: ({ escolha, texto }) => {
        const resp = [escolha, texto].filter(Boolean).join(". ");
        this.enviar(`Resposta à pergunta “${c.q}”: ${resp || "(sem resposta)"}`, { continua: c.id, trabalho, escrito: texto });
      },
    });
    this.h.mensagem({ id: c.id, from: "ai", t: c.texto, trabalho, ask: c });
  }

  pedirPermissao(r: AskRequest, sig: AbortSignal, quem: { nome: string; papel?: PapelBancada }, execSignal: AbortSignal): Promise<"allow" | "deny"> {
    const id = `perm-${r.id}`;
    const a = r.args as { path?: unknown; command?: unknown; url?: unknown };
    // o que a ferramenta usa vai inteiro, e um argumento a mais não o esconde: `path` num comando, ou `command` numa gravação
    const alvo = r.tool === "write_file" || r.tool === "edit_file" ? undefined : (a.command ?? a.url);
    const what = alvo ? `${r.tool}: ${semVazio(String(alvo))}` : a.path ? `${r.tool} em ${String(a.path)}` : r.tool;
    const acabou = this.esperar();
    return new Promise((resolver) => {
      const ok = (v: "allow" | "deny") => {
        acabou();
        resolver(v);
      };
      const fim = (v: "allow" | "deny", nota?: string) => {
        if (!this.abertos.delete(id)) return;
        this.h.fecharCartao(id, v === "allow" ? "Permitir" : "Negar", nota);
        ok(v);
      };
      this.abertos.set(id, { tipo: "permissao", q: what, resolver: ({ escolha }) => ok(escolha === "Permitir" ? "allow" : "deny") });
      this.h.mensagem({ id, from: "ai", t: `${quem.nome} pede permissão (${r.reason}).`, ...(quem.papel ? { quem: { nome: quem.nome, papel: quem.papel } } : {}), ask: { id, q: `Permitir ${what}?`, opts: ["Permitir", "Negar"], kind: "permission", texto: what, prazoMin: this.prazoMin } });
      sig.addEventListener("abort", () => fim("deny", "sem resposta a tempo: negado"), { once: true });
      execSignal.addEventListener("abort", () => fim("deny", "parado"), { once: true });
      // parado antes de o cartão abrir: o evento já passou, e ninguém responderia
      if (sig.aborted || execSignal.aborted) fim("deny", "parado");
    });
  }

  /**
   * Um cartão só para todos os comandos que conferem o trabalho. `scripts`: o que cada um roda no package.json. `mudou`: o usuário já
   * tinha liberado neste trabalho, e o que eles fazem não é mais o mesmo. `provas`: são os do contrato, e não os do projeto. Sem resposta a tempo é "não"; `parado` não é resposta.
   */
  pedirConferencia(comandos: readonly string[], scripts: readonly [string, string][], o: { mudou: boolean; sempre: boolean; provas?: boolean }, signal: AbortSignal): Promise<keyof typeof CONFERENCIA | "parado"> {
    const id = `conf-${randomUUID()}`;
    const pergunta = o.provas ? "Para conferir o que foi combinado, posso rodar os comandos do contrato?" : "Para conferir o trabalho, posso rodar estes comandos do projeto?";
    // os comandos vão também em `q`, porque a tela mostra só ela enquanto o cartão está aberto
    const q = `${pergunta} ${comandos.join(" · ")}`;
    const porque = o.mudou ? "o que estes comandos fazem mudou durante o trabalho, por isso pergunto de novo" : o.provas ? "são as provas que o Chefe escreveu para cada item" : "rodo antes e depois da mudança, para saber o que já falhava";
    const texto = [q, comandos.map((c) => `- \`${c}\``).join("\n"), scripts.length ? `No package.json:\n${scripts.map(([nome, faz]) => `- ${nome}: \`${clip(faz, 200)}\``).join("\n")}` : "", `(${porque})`].filter(Boolean).join("\n\n");
    const acabou = this.esperar();
    return new Promise((resolver) => {
      const ok = (r: keyof typeof CONFERENCIA | "parado") => {
        clearTimeout(prazo);
        signal.removeEventListener("abort", parou);
        acabou();
        resolver(r);
      };
      const fim = (r: "nao" | "parado", escolha: string, nota?: string) => {
        if (!this.abertos.delete(id)) return;
        this.h.fecharCartao(id, escolha, nota);
        ok(r);
      };
      const parou = () => fim("parado", "parado");
      const prazo = setTimeout(() => fim("nao", CONFERENCIA.nao, "sem resposta a tempo: não rodei"), this.h.askTimeoutMs ?? DEFAULT_ASK_TIMEOUT_MS);
      this.abertos.set(id, { tipo: "permissao", q, resolver: ({ escolha }) => ok(escolha === CONFERENCIA.sempre && o.sempre ? "sempre" : escolha === CONFERENCIA.vez ? "vez" : "nao") });
      this.h.mensagem({ id, from: "ai", t: texto, ask: { id, q, opts: [...(o.sempre ? [CONFERENCIA.sempre] : []), CONFERENCIA.vez, CONFERENCIA.nao], kind: "permission", texto, prazoMin: this.prazoMin } });
      signal.addEventListener("abort", parou, { once: true });
      // parado antes de o cartão abrir: o evento já passou, e ninguém responderia
      if (signal.aborted) parou();
    });
  }

  /** O Chefe pediu um servidor MCP: as ferramentas que a pessoa deixou marcadas, ou `undefined` quando ela não quis, parou ou não respondeu. */
  pedirMcp(c: CartaoMcp, signal?: AbortSignal): Promise<string[] | undefined> {
    const id = `mcp-${randomUUID()}`;
    const q = `Ligar o servidor ${c.nome}?`;
    const acabou = this.esperar();
    return new Promise((resolver) => {
      const ok = (r: string[] | undefined) => {
        clearTimeout(prazo);
        signal?.removeEventListener("abort", parou);
        acabou();
        resolver(r);
      };
      const fim = (escolha: string, nota?: string) => {
        if (!this.abertos.delete(id)) return;
        this.h.fecharCartao(id, escolha, nota);
        ok(undefined);
      };
      const parou = () => fim("parado");
      const prazo = setTimeout(() => fim(OPCOES_MCP[1], "sem resposta a tempo: não liguei"), this.h.askTimeoutMs ?? DEFAULT_ASK_TIMEOUT_MS);
      this.abertos.set(id, { tipo: "mcp", q, resolver: ({ escolha, marcados }) => ok(escolha === OPCOES_MCP[0] && marcados?.length ? marcados : undefined) });
      const texto = `Preciso do servidor ${c.nome} para continuar. Nada roda antes do seu ok.`;
      this.h.mensagem({ id, from: "ai", t: texto, ask: { id, q, opts: [...OPCOES_MCP], kind: "mcp", texto, mcp: c, prazoMin: this.prazoMin } });
      signal?.addEventListener("abort", parou, { once: true });
      // parado antes de o cartão abrir: o evento já passou, e ninguém responderia
      if (signal?.aborted) parou();
    });
  }

  /** Pergunta de um especialista em conversa direta: abre o cartão e espera a resposta (ou o "Devolver ao chefe"). */
  perguntaDireta(esp: Especialista, ativo: AgenteAtivo, a: Record<string, unknown>, sig?: AbortSignal): Promise<string> {
    const opts = Array.isArray(a.opcoes) ? a.opcoes.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 4) : [];
    if (typeof a.pergunta !== "string" || !a.pergunta.trim() || opts.length < 2) return Promise.resolve("erro: perguntar precisa de pergunta e de 2 a 4 opções");
    const q = a.pergunta.trim();
    const rec = typeof a.recomendada === "string" && opts.includes(a.recomendada) ? a.recomendada : opts[0];
    const id = `ce-${randomUUID()}`;
    ativo.estado = "waiting";
    this.equipe.emitirEquipe();
    const porque = typeof a.porque === "string" && a.porque.trim() ? `\n\n_Recomendo “${rec}”: ${a.porque.trim()}_` : "";
    const acabou = this.esperar();
    return new Promise<string>((resolver) => {
      const ok = (t: string) => {
        acabou();
        resolver(t);
      };
      const fim = (r: { escolha: string; texto: string }) => {
        ativo.estado = "working";
        this.equipe.emitirEquipe();
        if (r.escolha === DEVOLVER) ok("O usuário devolveu a conversa ao chefe. Chame entregar agora, com estado \"parcial\" e o que você tem.");
        else ok(`Resposta do usuário: ${[r.escolha, r.texto].filter(Boolean).join(". ") || "(vazia)"}`);
      };
      this.abertos.set(id, { tipo: "especialista", q, resolver: fim });
      this.h.mensagem({ id, from: "ai", t: `**${esp.nome}** está conversando com você.\n\n${q}${porque}`, quem: { nome: esp.nome, papel: esp.papel }, ask: { id, q, opts: [...opts, DEVOLVER], recomendada: rec, kind: "question", livre: true, texto: q } });
      const parou = () => {
        if (!this.abertos.delete(id)) return;
        this.h.fecharCartao(id, "parado");
        ok("Parado pelo usuário.");
      };
      sig?.addEventListener("abort", parou, { once: true });
      if (sig?.aborted) parou();
    });
  }
}
