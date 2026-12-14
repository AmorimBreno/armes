import type { ExtraTool } from "../core/session.js";
import type { AgenteDef, BancadaDef, FaseDef } from "../workbench/bancada.js";

/**
 * Descoberta em fases (docs/BANCADAS.md, "Descoberta em fases"). Uma bancada com `fases` não roda o agente principal de
 * uma vez: cada fase tem o seu agente e anda em PASSOS, um por execução.
 *
 * - O agente da fase (autor) trabalha e termina perguntando (`perguntar`) ou entregando para aprovação (`concluir_fase`);
 *   as duas ferramentas encerram a execução na hora (ToolOutput.encerrar). A resposta do usuário começa o passo seguinte.
 * - O plano do projeto (arquivo `plano` da definição, no formato de `modeloPlano`) é a memória entre execuções: o pedido
 *   de cada passo manda o agente relê-lo, e leva as decisões, a fase e os guias da fase.
 * - Fases com `verificar` passam a entrega pelo verificador da bancada antes de chegar ao usuário: "corrigir" devolve ao
 *   autor com o parecer (até MAX_RODADAS correções), "aprovado" (ou rodadas esgotadas) mostra o cartão da fase.
 * - Fases de implementação rodam as tarefas registradas com `definir_tarefas`, uma por execução, cada uma com o seu foco.
 *
 * Aqui fica a parte pura (estado, decisões de fluxo, texto dos pedidos, ferramentas); o ProjectManager cola no núcleo.
 */

export const MAX_RODADAS = 2;
export const OPC_APROVAR = "Aprovar e seguir";
export const OPC_AJUSTE = "Pedir ajuste";
export const OPC_PULAR = "Pular para a implementação";
export const LIMITES_PERGUNTA = { pergunta: 500, opcao: 120, opcoes: 6, resumo: 2000, texto: 2000, tarefas: 12, titulo: 120, foco: 600 } as const;

export interface TarefaFase {
  id: string;
  fase: string;
  titulo: string;
  foco: string;
  arquivos?: string[];
  feita: boolean;
  /** parecer final do verificador (resumo) */
  parecer?: string;
}

/** Um passo = uma execução: o autor da fase (ou da tarefa) ou o verificador conferindo a entrega. */
export interface Passo {
  tipo: "autor" | "verificar";
  fase: string;
  agente: string;
  tarefa?: string;
  /** 0 = primeira entrega; 1..MAX_RODADAS = correções pedidas pelo verificador */
  rodada: number;
  /** parecer do verificador que o autor precisa corrigir */
  parecer?: string;
  /** o autor perguntou ao usuário nesta execução (a bancada espera a resposta) */
  perguntou?: boolean;
  /** o autor entregou a fase (concluir_fase) com este resumo */
  concluiu?: string;
  /** a execução anterior deste passo parou antes de entregar (motivo); a próxima continua de onde ela parou */
  interrompido?: string;
  /** quantas vezes o app já retomou este passo sozinho depois do limite de turnos */
  retomadas?: number;
}

/** Turnos por execução nas bancadas com fases: quem desenha revisa com capturas e precisa de folga; o verificador só lê. */
export const TURNOS_AUTOR = 60;
export const TURNOS_VERIFICADOR = 30;
/** O app retoma sozinho um passo que bateu no limite de turnos no máximo esta quantidade de vezes. */
export const MAX_RETOMADAS = 1;
/** A execução parou no limite de turnos do agente (texto de parada da sessão). */
export const parouPorTurnos = (motivo?: string) => /limite de \d+ turnos/.test(motivo ?? "");

/** Estado da descoberta na instância projeto × bancada (BenchRow.fase). */
export interface EstadoFases {
  /** id da fase atual ("" = todas aprovadas) */
  atual: string;
  aprovadas: string[];
  /** fases de descoberta puladas pelo usuário */
  puladas?: string[];
  tarefas?: TarefaFase[];
  /** passo em andamento (ou o último que rodou) */
  passo?: Passo;
  /** entrega da fase guardada enquanto o verificador confere (vira o cartão da fase) */
  entrega?: string;
  /** último parecer do verificador nesta fase (vai no cartão) */
  parecer?: string;
  /** nome da fase atual (para o front, que não conhece a definição) */
  atualNome?: string;
  /** modelos escolhidos nesta instância por agente (ex.: verificador de outro provedor); não mexe na definição */
  modelos?: Record<string, string>;
}

export const temFases = (def: BancadaDef) => !!def.fases?.length;
export const faseDe = (def: BancadaDef, id: string): FaseDef | undefined => def.fases?.find((f) => f.id === id);

export function estadoInicial(def: BancadaDef): EstadoFases {
  return { atual: def.fases?.[0]?.id ?? "", aprovadas: [] };
}

/** Primeira fase que não foi aprovada nem pulada ("" = acabou). */
export function proximaFase(def: BancadaDef, e: EstadoFases): string {
  const feitas = new Set([...e.aprovadas, ...(e.puladas ?? [])]);
  return def.fases?.find((f) => !feitas.has(f.id))?.id ?? "";
}

/** Agente verificador da fase (o da fase, senão o primeiro de papel verificador). */
export function verificadorDe(def: BancadaDef, f: FaseDef): AgenteDef | undefined {
  return (f.verificador && def.agentes.find((a) => a.id === f.verificador)) || def.agentes.find((a) => a.papel === "verificador");
}

/** Passo que começa a fase atual: o autor (descoberta), a próxima tarefa aberta (implementação) ou null (fase sem trabalho). */
export function passoInicial(def: BancadaDef, e: EstadoFases): Passo | null {
  const f = faseDe(def, e.atual);
  if (!f) return null;
  if (f.tipo === "implementacao") {
    const daFase = (e.tarefas ?? []).filter((t) => t.fase === f.id);
    if (daFase.length) {
      const t = daFase.find((x) => !x.feita);
      return t ? { tipo: "autor", fase: f.id, agente: f.agente, tarefa: t.id, rodada: 0 } : null;
    }
  }
  return { tipo: "autor", fase: f.id, agente: f.agente, rodada: 0 };
}

/** Etapas da bancada (b.steps): uma por fase; nas de implementação com tarefas, uma por tarefa. */
export function passosDaBancada(def: BancadaDef, e: EstadoFases): { t: string; done: boolean }[] {
  const ok = new Set([...e.aprovadas, ...(e.puladas ?? [])]);
  const out: { t: string; done: boolean }[] = [];
  for (const f of def.fases ?? []) {
    const ts = (e.tarefas ?? []).filter((t) => t.fase === f.id);
    if (f.tipo === "implementacao" && ts.length) for (const t of ts) out.push({ t: `${f.nome}: ${t.titulo}`, done: t.feita || ok.has(f.id) });
    else out.push({ t: f.nome, done: ok.has(f.id) });
  }
  return out;
}

/** Lê o parecer do verificador: `VEREDITO: aprovado | corrigir` (sem a linha, conta como corrigir se houver itens). */
export function lerParecer(text: string): { aprovado: boolean; resumo: string } {
  const t = (text ?? "").trim();
  const m = /VEREDITO\s*:\s*\**\s*(aprovado|corrigir)/i.exec(t);
  const aprovado = m ? m[1].toLowerCase() === "aprovado" : !/^\s*-\s+\S/m.test(t);
  return { aprovado, resumo: t.slice(0, 4000) };
}

/** O que fazer quando um passo termina (o ProjectManager executa). */
export type DepoisDoPasso =
  | { acao: "esperar" }
  | { acao: "rodar"; passo: Passo }
  | { acao: "cartao"; fase: string; resumo: string; parecer?: string; checkpoint: boolean }
  | { acao: "parar" };

/**
 * Decide o próximo movimento depois de um passo. Muda `e` (tarefa feita, entrega e parecer guardados).
 * `saida` é o texto final do agente (o parecer, no caso do verificador).
 */
export function depoisDoPasso(def: BancadaDef, e: EstadoFases, p: Passo, status: string, saida: string): DepoisDoPasso {
  if (status !== "done") return { acao: "parar" };
  const f = faseDe(def, p.fase);
  if (!f) return { acao: "parar" };
  const proxTarefaOuCartao = (): DepoisDoPasso => {
    const prox = passoInicial(def, e);
    if (prox && prox.tarefa) return { acao: "rodar", passo: prox };
    return { acao: "cartao", fase: f.id, resumo: resumoDasTarefas(e, f.id), ...(e.parecer ? { parecer: e.parecer } : {}), checkpoint: true };
  };
  if (p.tipo === "autor") {
    if (p.perguntou) return { acao: "esperar" };
    const ver = f.verificar ? verificadorDe(def, f) : undefined;
    if (f.tipo === "descoberta" || !p.tarefa) {
      const entrega = p.concluiu ?? clip(saida, LIMITES_PERGUNTA.resumo);
      e.entrega = entrega;
      if (ver) return { acao: "rodar", passo: { tipo: "verificar", fase: f.id, agente: ver.id, rodada: p.rodada } };
      return { acao: "cartao", fase: f.id, resumo: entrega, checkpoint: f.tipo === "implementacao" };
    }
    if (ver) return { acao: "rodar", passo: { tipo: "verificar", fase: f.id, agente: ver.id, tarefa: p.tarefa, rodada: p.rodada } };
    marcarFeita(e, p.tarefa);
    return proxTarefaOuCartao();
  }
  // verificador
  const v = lerParecer(saida);
  e.parecer = v.resumo;
  if (!v.aprovado && p.rodada < MAX_RODADAS) {
    return { acao: "rodar", passo: { tipo: "autor", fase: f.id, agente: f.agente, rodada: p.rodada + 1, parecer: v.resumo, ...(p.tarefa ? { tarefa: p.tarefa } : {}) } };
  }
  if (p.tarefa) {
    marcarFeita(e, p.tarefa, v.resumo);
    return proxTarefaOuCartao();
  }
  return { acao: "cartao", fase: f.id, resumo: e.entrega ?? "", parecer: v.resumo, checkpoint: f.tipo === "implementacao" };
}

function marcarFeita(e: EstadoFases, id: string, parecer?: string) {
  e.tarefas = (e.tarefas ?? []).map((t) => (t.id === id ? { ...t, feita: true, ...(parecer ? { parecer: clip(parecer, 600) } : {}) } : t));
}

function resumoDasTarefas(e: EstadoFases, fase: string): string {
  const ts = (e.tarefas ?? []).filter((t) => t.fase === fase);
  return ts.length ? `Tarefas concluídas:\n${ts.map((t) => `- ${t.titulo}`).join("\n")}` : "Fase concluída.";
}

/** Resposta ao cartão da fase. Muda `e` e devolve o passo seguinte (null = a bancada terminou). */
export function decidirFase(def: BancadaDef, e: EstadoFases, fase: string, opcao: string, texto?: string): { passo: Passo | null; fim: boolean } {
  const f = faseDe(def, fase);
  if (!f) return { passo: null, fim: false };
  delete e.entrega;
  delete e.parecer;
  if (opcao === OPC_AJUSTE) {
    // ajuste: o autor da fase refaz com o pedido (nas de implementação, sem tarefa: o ajuste é o foco)
    e.atual = f.id;
    return { passo: { tipo: "autor", fase: f.id, agente: f.agente, rodada: 0 }, fim: false };
  }
  if (opcao === OPC_PULAR) {
    const pular = (def.fases ?? []).filter((x) => x.tipo === "descoberta" && !e.aprovadas.includes(x.id)).map((x) => x.id);
    e.puladas = [...new Set([...(e.puladas ?? []), ...pular])];
  } else {
    if (!e.aprovadas.includes(f.id)) e.aprovadas.push(f.id);
    // aprovar a fase fecha as tarefas dela que sobraram
    e.tarefas = (e.tarefas ?? []).map((t) => (t.fase === f.id ? { ...t, feita: true } : t));
  }
  void texto;
  e.atual = proximaFase(def, e);
  if (!e.atual) return { passo: null, fim: true };
  return { passo: passoInicial(def, e) ?? { tipo: "autor", fase: e.atual, agente: faseDe(def, e.atual)!.agente, rodada: 0 }, fim: false };
}

/** Opções do cartão da fase: aprovar ou pedir ajuste (o ajuste se escreve no chat). OPC_PULAR continua aceito em cartões antigos. */
export const opcoesDoCartao = (_f: FaseDef) => [OPC_APROVAR, OPC_AJUSTE];

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ---------------------------------------------------------------- pedido de cada passo

export interface PedidoFase {
  projeto: string;
  tipoTxt: string;
  /** tipo do projeto: diz a plataforma (web = tela de computador, mobile = tela de celular) */
  tipo?: string;
  resumo?: string;
  def: BancadaDef;
  e: EstadoFases;
  passo: Passo;
  decisoes: string[];
  /** a resposta do usuário ou o pedido livre que começou este passo */
  extra: string;
  planoExiste: boolean;
  /** texto do modelo do plano (só vai quando o plano ainda não existe ou na fase de resumo) */
  modelo?: string;
  /** guias da fase: [caminho, texto] */
  guias: [string, string][];
  /** só no verificador: artefatos e arquivos da bancada para conferir */
  artefatos?: string[];
  arquivos?: string[];
  gravarEm?: string[];
  /** o verificador consegue capturar telas (ponte do desktop) */
  captura?: boolean;
}

export function planoDe(def: BancadaDef) {
  return def.plano ?? `PLANO-${def.id}.md`;
}

/** A plataforma do projeto, dita com todas as letras: o artefato e as capturas ficam só nela. */
export function plataformaDoProjeto(tipo?: string): string {
  if (tipo === "web")
    return "Plataforma: WEB, para a tela de computador. Desenhe os artefatos (direções, design system, animações) e capture as telas só em desktop. Não faça versão, amostra nem captura de celular, a não ser que o usuário peça.";
  if (tipo === "mobile")
    return "Plataforma: APP DE CELULAR. Desenhe os artefatos (direções, design system, animações) como telas de celular e capture só em celular. Não faça versão de computador, a não ser que o usuário peça.";
  return "";
}

/** Texto do pedido de um passo (autor ou verificador). */
export function pedidoDoPasso(o: PedidoFase): string {
  const { def, e, passo } = o;
  const f = faseDe(def, passo.fase)!;
  const plano = planoDe(def);
  const ok = new Set([...e.aprovadas, ...(e.puladas ?? [])]);
  const lista = (def.fases ?? []).map((x, i) => `${i + 1}. ${x.nome}${ok.has(x.id) ? ` (${(e.puladas ?? []).includes(x.id) ? "pulada" : "aprovada"})` : x.id === f.id ? " ← atual" : ""}`).join("\n");
  const tarefa = passo.tarefa ? e.tarefas?.find((t) => t.id === passo.tarefa) : undefined;
  const guias = o.guias.map(([p, t]) => `### ${p}\n${t.trim()}`).join("\n\n");
  const cab = [
    `Bancada ${def.nome} do projeto “${o.projeto}” (${o.tipoTxt}). Descoberta em fases.`,
    plataformaDoProjeto(o.tipo),
    o.resumo ? `Resumo do projeto: ${o.resumo}` : "",
    `Fases:\n${lista}`,
  ];
  if (passo.tipo === "verificar") {
    return [
      ...cab,
      `Confira a entrega da fase “${f.nome}”${tarefa ? `, tarefa “${tarefa.titulo}” (foco: ${tarefa.foco})` : ""}${passo.rodada ? ` (depois de ${passo.rodada} ${passo.rodada === 1 ? "correção" : "correções"})` : ""}.`,
      `Plano: \`${plano}\` (leia: design system aprovado, nível de animação, fluxo).`,
      e.entrega ? `Resumo do autor:\n${e.entrega}` : "",
      o.artefatos?.length ? `Artefatos da bancada (artefatos/<id>/index.html):\n${o.artefatos.map((a) => `- ${a}`).join("\n")}` : "",
      o.arquivos?.length ? `Arquivos da bancada:\n${o.arquivos.slice(-40).map((a) => `- ${a}`).join("\n")}` : "",
      o.captura ? `Capture a entrega INTEIRA com capturar_tela${o.tipo === "mobile" ? ", em celular" : o.tipo === "web" ? ", em desktop" : ""} (a ferramenta devolve todas as partes da página), e olhe todas as partes antes de dar a nota.` : "Não há captura de tela nesta execução: avalie pelo código (HTML/CSS) e diga isso no parecer.",
      o.decisoes.length ? `Decisões do usuário:\n${o.decisoes.join("\n")}` : "",
      guias ? `Guias:\n\n${guias}` : "",
      "Responda SOMENTE com o parecer, no formato do seu papel (VEREDITO, NOTAS, CORRIGIR, SLOP). Não grave arquivos.",
    ]
      .filter(Boolean)
      .join("\n\n");
  }
  const fim =
    f.tipo === "descoberta"
      ? `Como terminar esta execução: (a) para perguntar ao usuário, deixe a pergunta por último: primeiro avance tudo o que não depende da resposta e conte em 1 ou 2 frases o que fez e o que achou; aí chame perguntar (uma pergunta, 2 a 4 opções, a recomendada marcada); ou (b) quando a entrega da fase estiver pronta, atualize o plano e chame concluir_fase com um resumo curto. Se a entrega tem artefato, apresente-o por último, depois de revisar e atualizar o plano: apresentar_artefato é a penúltima chamada e concluir_fase (ou perguntar) vem logo em seguida, para o artefato ficar junto do cartão de aprovação, no fim da conversa. As duas encerram a execução: não escreva nada depois.${f.id === "resumo" ? " Antes de concluir esta fase, registre as tarefas de cada fase de implementação com definir_tarefas (uma chamada por fase)." : ""}`
      : `Faça só ${tarefa ? "esta tarefa" : "o trabalho desta fase"}, no foco dela, e marque no plano quando terminar. Se precisar de uma decisão do usuário, faça antes tudo o que não depende dela e deixe a pergunta por último: conte em 1 ou 2 frases o que fez e chame perguntar (encerra a execução).`;
  return [
    ...cab,
    `Plano: \`${plano}\`. ${o.planoExiste ? "Leia o plano antes de tudo: ele é a memória entre as execuções." : "O plano ainda não existe: crie-o agora a partir do modelo abaixo, preenchendo a Visão com o resumo do projeto."}`,
    `Fase atual: ${f.nome}.\nObjetivo: ${f.objetivo}${f.entrega ? `\nEntrega: ${f.entrega}` : ""}`,
    tarefa ? `Tarefa: ${tarefa.titulo}\nFoco: ${tarefa.foco}${tarefa.arquivos?.length ? `\nArquivos: ${tarefa.arquivos.join(", ")}` : ""}` : "",
    passo.interrompido && passo.tipo === "autor"
      ? `Continuação: a execução anterior deste passo parou antes de entregar (${passo.interrompido}). O que ela gravou continua na pasta: comece vendo o que já existe (o plano e os arquivos da entrega, como artefatos/), termine o que falta e entregue. Não recomece do zero e não refaça o que já está pronto.`
      : "",
    passo.parecer ? `Rodada de correção ${passo.rodada} de ${MAX_RODADAS}: o verificador de design pediu as correções abaixo. Corrija só estes pontos, sem mudar o resto:\n${passo.parecer}` : "",
    o.decisoes.length ? `Decisões já tomadas:\n${o.decisoes.join("\n")}` : "",
    o.extra ? o.extra : f.tipo === "descoberta" ? "Comece a fase." : "",
    fim,
    guias ? `Guias da fase:\n\n${guias}` : "",
    o.modelo && (!o.planoExiste || f.id === "resumo") ? `Modelo do plano:\n\n${o.modelo.trim()}` : "",
    o.gravarEm?.length ? `Grave só nos caminhos permitidos: ${o.gravarEm.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---------------------------------------------------------------- ferramentas da fase

export interface PerguntaArgs {
  pergunta: string;
  opcoes: string[];
  recomendada?: string;
  multipla?: boolean;
  livre: boolean;
  anexos?: boolean;
}

export interface FerramentasFaseCb {
  perguntar(a: PerguntaArgs): string | null;
  concluir(resumo: string): string | null;
  definirTarefas(fase: string, tarefas: Omit<TarefaFase, "fase" | "feita">[]): string | null;
}

const asStr = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

/** Valida os argumentos de `perguntar` (devolve o erro em português ou os argumentos limpos). */
export function validarPergunta(args: Record<string, unknown>): PerguntaArgs | string {
  const L = LIMITES_PERGUNTA;
  const pergunta = asStr(args.pergunta);
  if (!pergunta || pergunta.length > L.pergunta) return `pergunta precisa ter de 1 a ${L.pergunta} caracteres`;
  const opcoes = Array.isArray(args.opcoes) ? args.opcoes.map(asStr).filter(Boolean) : [];
  if (opcoes.length < 1 || opcoes.length > L.opcoes) return `opcoes precisa ser uma lista de 1 a ${L.opcoes} textos`;
  if (opcoes.some((x) => x.length > L.opcao)) return `cada opção tem no máximo ${L.opcao} caracteres`;
  if (new Set(opcoes).size !== opcoes.length) return "opções repetidas";
  const recomendada = asStr(args.recomendada) || undefined;
  if (recomendada && !opcoes.includes(recomendada)) return "recomendada precisa ser uma das opções";
  return { pergunta, opcoes, ...(recomendada ? { recomendada } : {}), ...(args.multipla === true ? { multipla: true } : {}), livre: args.textoLivre !== false, ...(args.anexos === true ? { anexos: true } : {}) };
}

/**
 * `perguntar`, `concluir_fase` e `definir_tarefas` do agente da fase. As duas primeiras encerram a execução quando dão
 * certo (a resposta do usuário começa a próxima); em erro, o agente recebe a mensagem e pode corrigir.
 */
export function ferramentasDaFase(cb: FerramentasFaseCb, o: { tarefas: boolean }): ExtraTool[] {
  const encerrar = (text: string) => ({ text, encerrar: true });
  const tools: ExtraTool[] = [
    {
      tool: {
        name: "perguntar",
        description:
          "Faz UMA pergunta ao usuário num cartão com opções (a recomendada destacada) e, por padrão, um campo de resposta livre. É a ÚLTIMA coisa da execução: antes, avance tudo o que não depende da resposta, grave no plano o que já foi decidido e escreva em 1 ou 2 frases o que fez e o que achou (o usuário rola a conversa para conferir antes de responder). Encerra esta execução: a resposta do usuário começa a próxima, que segue o raciocínio de onde parou.",
        parameters: {
          type: "object",
          properties: {
            pergunta: { type: "string", description: "a pergunta, curta e direta (até 500 caracteres); pode trazer o contexto em 1 ou 2 frases" },
            opcoes: { type: "array", items: { type: "string" }, description: "1 a 6 opções curtas (até 120 caracteres cada)" },
            recomendada: { type: "string", description: "a opção que você recomenda (uma das opções)" },
            multipla: { type: "boolean", description: "o usuário pode escolher várias opções" },
            textoLivre: { type: "boolean", description: "mostra o campo de resposta livre (padrão: true)" },
            anexos: { type: "boolean", description: "deixa o usuário anexar imagens (vão para referencias/)" },
          },
          required: ["pergunta", "opcoes"],
        } as never,
      },
      run: async (args) => {
        const v = validarPergunta(args);
        if (typeof v === "string") return `erro: ${v}`;
        const err = cb.perguntar(v);
        return err ? `erro: ${err}` : encerrar("ok: pergunta registrada. A execução termina aqui; a resposta do usuário começa a próxima.");
      },
    },
    {
      tool: {
        name: "concluir_fase",
        description:
          "Entrega a fase atual para o usuário aprovar (cartão Aprovar e seguir / Pedir ajuste). Use quando a entrega estiver pronta e registrada no plano. Encerra esta execução.",
        parameters: {
          type: "object",
          properties: { resumo: { type: "string", description: "o que foi entregue e decidido nesta fase, em poucas linhas (até 2000 caracteres)" } },
          required: ["resumo"],
        } as never,
      },
      run: async (args) => {
        const resumo = typeof args.resumo === "string" ? args.resumo.trim() : "";
        if (!resumo || resumo.length > LIMITES_PERGUNTA.resumo) return `erro: resumo precisa ter de 1 a ${LIMITES_PERGUNTA.resumo} caracteres`;
        const err = cb.concluir(resumo);
        return err ? `erro: ${err}` : encerrar("ok: fase entregue para aprovação. A execução termina aqui.");
      },
    },
  ];
  if (o.tarefas)
    tools.push({
      tool: {
        name: "definir_tarefas",
        description:
          "Registra as tarefas de UMA fase de implementação (layout, elementos, animacoes-ui, detalhes): cada tarefa roda numa execução própria, com um foco só. Chamar de novo para a mesma fase substitui a lista.",
        parameters: {
          type: "object",
          properties: {
            fase: { type: "string", description: "id da fase de implementação" },
            tarefas: {
              type: "array",
              description: "1 a 12 tarefas na ordem de execução",
              items: {
                type: "object",
                properties: {
                  id: { type: "string", description: "id curto (minúsculas, números e hífen)" },
                  titulo: { type: "string" },
                  foco: { type: "string", description: "o que fazer e o que NÃO fazer nesta tarefa" },
                  arquivos: { type: "array", items: { type: "string" } },
                },
                required: ["titulo", "foco"],
              },
            },
          },
          required: ["fase", "tarefas"],
        } as never,
      },
      run: async (args) => {
        const fase = asStr(args.fase);
        const L = LIMITES_PERGUNTA;
        if (!Array.isArray(args.tarefas) || !args.tarefas.length || args.tarefas.length > L.tarefas) return `erro: tarefas precisa ser uma lista de 1 a ${L.tarefas}`;
        const vistos = new Set<string>();
        const out: Omit<TarefaFase, "fase" | "feita">[] = [];
        for (const [i, t0] of (args.tarefas as unknown[]).entries()) {
          const t = (t0 ?? {}) as Record<string, unknown>;
          const titulo = asStr(t.titulo);
          const foco = asStr(t.foco);
          if (!titulo || titulo.length > L.titulo) return `erro: tarefas[${i}].titulo precisa ter de 1 a ${L.titulo} caracteres`;
          if (!foco || foco.length > L.foco) return `erro: tarefas[${i}].foco precisa ter de 1 a ${L.foco} caracteres`;
          let id = asStr(t.id).toLowerCase();
          if (!ID.test(id)) id = `${fase}-${i + 1}`;
          if (vistos.has(id)) id = `${id}-${i + 1}`;
          vistos.add(id);
          const arquivos = Array.isArray(t.arquivos) ? t.arquivos.map(asStr).filter((x) => x && !x.includes("..")).slice(0, 10) : [];
          out.push({ id, titulo, foco, ...(arquivos.length ? { arquivos } : {}) });
        }
        const err = cb.definirTarefas(fase, out);
        return err ? `erro: ${err}` : `ok: ${out.length} ${out.length === 1 ? "tarefa registrada" : "tarefas registradas"} na fase ${fase}.`;
      },
    });
  return tools;
}

// ---------------------------------------------------------------- outro provedor

const FABRICANTES: [RegExp, string][] = [
  [/claude|anthropic|opus|sonnet|haiku/i, "anthropic"],
  [/^(gpt|o\d|chatgpt|openai|codex)/i, "openai"],
  [/gemini|gemma|google/i, "google"],
  [/deepseek/i, "deepseek"],
  [/llama|meta/i, "meta-llama"],
  [/mistral|codestral|devstral|magistral|pixtral/i, "mistralai"],
  [/qwen|qwq/i, "qwen"],
  [/grok|x-ai|xai/i, "x-ai"],
  [/kimi|moonshot/i, "moonshotai"],
  [/glm|zhipu|z-ai/i, "z-ai"],
];

/** Fabricante (provedor de modelo) de um id: "anthropic/claude-x" → anthropic; "claude-opus-5-5" → anthropic; "gpt-5" → openai. */
export function fabricanteDe(modelo: string): string {
  const m = (modelo ?? "").trim().toLowerCase().replace(/^~/, "");
  if (!m) return "";
  if (m.includes("/")) {
    const pre = m.split("/")[0];
    // roteadores (openrouter/…) não dizem o fabricante: olha o resto do id
    if (!/^(openrouter|router|auto)$/.test(pre)) return pre;
    return fabricanteDe(m.split("/").slice(1).join("/"));
  }
  return FABRICANTES.find(([re]) => re.test(m))?.[1] ?? m.split(/[-_:.]/)[0];
}
