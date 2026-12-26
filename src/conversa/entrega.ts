import { posix } from "node:path";
import { dentroDasAreas, saiDaPasta } from "./especialistas.js";
import { clip, type FeitoPeloAgente } from "./tipos.js";

export { TOOL_DELEGAR, TOOL_ENTREGAR } from "./ferramentas/descricoes.js";

/**
 * Pedido e resposta de uma delegação, em formato fixo e conferidos pelo código (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, 2.4).
 * O especialista encerra com `entregar`; a evidência que ele cita só vale se bate com um comando que ele de fato rodou ou
 * com um trecho que ele de fato leu.
 */

export const ESTADOS_ENTREGA = ["ok", "parcial", "falhou"] as const;
export type EstadoEntrega = (typeof ESTADOS_ENTREGA)[number];

export type Evidencia =
  | { comando: string; resultado: string }
  | { arquivo: string; linhas: string; mostra: string };   // linhas: "12-30"

export interface Entrega {
  estado: EstadoEntrega;
  resumo: string;
  evidencias: Evidencia[];
  /** o que ele assumiu ou não testou */
  nao_conferido: string[];
  pendente: string[];
  perguntas: string[];
}

export interface PedidoDelegacao {
  agente: string;
  tarefa: string;
  contexto?: string;
  arquivos?: string[];
  /** caminhos em que ele vai gravar neste pedido, dentro das áreas dele; ausente = as áreas inteiras */
  grava_em?: string[];
  fora_do_escopo?: string;
  pronto_quando: string;
}

/** Comando que o especialista rodou de fato (do registro de ferramentas). */
export interface ComandoRodado {
  comando: string;
  saida: string;
  /** a ferramenta devolveu ok (não foi recusada nem interrompida) */
  ok: boolean;
}

export interface EvidenciasConferidas {
  /** nos comandos, `resultado` é o fim da saída que o app guardou, não o que o especialista escreveu */
  validas: Evidencia[];
  /** comandos que só rodaram antes da última gravação: aconteceram, mas não provam como ficou */
  antigas: Evidencia[];
  /** não batem com nada que ele fez */
  descartadas: Evidencia[];
}

/** quanto da saída de um comando volta ao Chefe em cada evidência */
const FIM_DA_SAIDA = 800;

const txt = (v: unknown) => (typeof v === "string" ? v.trim() : "");
/** Lista de textos; o modelo às vezes manda um texto só no lugar da lista, e ele não pode sumir. */
const textos = (v: unknown, max = 20) => (Array.isArray(v) ? v : [v]).map(txt).filter(Boolean).slice(0, max);

/** Valida o pedido de `delegar`. `escritaDe` = áreas de gravação de um agente. Devolve o pedido ou a lista do que faltou. */
export function lerPedido(args: Record<string, unknown>, ids: string[], escritaDe: (agente: string) => readonly string[] = () => []): PedidoDelegacao | { faltou: string[] } {
  const faltou: string[] = [];
  const agente = txt(args.agente);
  if (!agente) faltou.push("agente");
  else if (!ids.includes(agente)) faltou.push(`agente conhecido (use um de: ${ids.join(", ")})`);
  const tarefa = txt(args.tarefa);
  if (!tarefa) faltou.push("tarefa");
  const pronto = txt(args.pronto_quando);
  if (!pronto) faltou.push("pronto_quando");
  const gravaEm = textos(args.grava_em, 50);
  if (gravaEm.length && ids.includes(agente)) {
    const areas = escritaDe(agente);
    const fora = gravaEm.filter((p) => saiDaPasta(p) || !dentroDasAreas(p, areas));
    if (fora.length) faltou.push(areas.length ? `grava_em dentro das áreas de ${agente}, que são ${areas.join(", ")} (fora delas: ${fora.join(", ")})` : `tirar grava_em: ${agente} só lê`);
  }
  if (faltou.length) return { faltou };
  const contexto = txt(args.contexto);
  const arquivos = textos(args.arquivos, 50);
  const foraDoEscopo = textos(args.fora_do_escopo).join("; ");
  return {
    agente,
    tarefa,
    pronto_quando: pronto,
    ...(contexto ? { contexto } : {}),
    ...(arquivos.length ? { arquivos } : {}),
    ...(gravaEm.length ? { grava_em: gravaEm } : {}),
    ...(foraDoEscopo ? { fora_do_escopo: foraDoEscopo } : {}),
  };
}

/** Uma evidência crua. Trecho sem as linhas entra assim mesmo: a conferência o descarta, e o Chefe fica sabendo. */
function lerEvidencia(e: Record<string, unknown>): Evidencia | undefined {
  const comando = txt(e.comando);
  if (comando) return { comando, resultado: txt(e.resultado) };
  const arquivo = txt(e.arquivo);
  return arquivo ? { arquivo, linhas: typeof e.linhas === "number" ? String(e.linhas) : txt(e.linhas), mostra: txt(e.mostra) } : undefined;
}

/** Lê os argumentos de `entregar`. Campos ausentes viram listas vazias; estado desconhecido vira `parcial`. */
export function lerEntrega(args: Record<string, unknown>): Entrega {
  const estado = (ESTADOS_ENTREGA as readonly string[]).includes(String(args.estado)) ? (args.estado as EstadoEntrega) : "parcial";
  const evidencias = Array.isArray(args.evidencias)
    ? args.evidencias
        .filter((e): e is Record<string, unknown> => !!e && typeof e === "object")
        .map(lerEvidencia)
        .filter((e): e is Evidencia => !!e)
        .slice(0, 20)
    : [];
  return { estado, resumo: txt(args.resumo) || "(sem resumo)", evidencias, nao_conferido: textos(args.nao_conferido), pendente: textos(args.pendente), perguntas: textos(args.perguntas, 6) };
}

const norm = (c: string) => c.replace(/\s+/g, " ").trim();

/** O mais recente dos comandos que bate com o citado: igual (espaços normalizados) ou, na falta, um que o contém. */
function acharComando(citado: string, rodados: readonly ComandoRodado[]): ComandoRodado | undefined {
  const c = norm(citado);
  const valem = rodados.filter((r) => r.ok);
  return valem.findLast((r) => norm(r.comando) === c) ?? (c.length >= 4 ? valem.findLast((r) => norm(r.comando).includes(c)) : undefined);
}

function fimDaSaida(saida: string): string {
  const s = saida.trim();
  if (!s) return "(sem saída)";
  // o corte pode cair no meio de um emoji: metade solta estraga o JSON do próximo pedido
  return s.length > FIM_DA_SAIDA ? `…${s.slice(-FIM_DA_SAIDA).replace(/^[\udc00-\udfff]/, "")}` : s;
}

const caminho = (p: string) => posix.normalize(p.replace(/\\/g, "/"));

/** Todas as linhas citadas ("12", "12-30", "3-5, 9") estão no que ele leu deste arquivo? Leituras seguidas se somam. */
function leuAsLinhas(ev: { arquivo: string; linhas: string }, lidos: FeitoPeloAgente["lidos"]): boolean {
  const trechos = [...ev.linhas.matchAll(/(\d+)(?:\s*(?:[-–—]|a|até)\s*L?(\d+))?/gi)].map((m) => ({ de: Number(m[1]), ate: Number(m[2] ?? m[1]) }));
  const leituras = lidos.filter((l) => caminho(l.path) === caminho(ev.arquivo)).sort((a, b) => a.de - b.de);
  return trechos.length > 0 && trechos.every(({ de, ate }) => {
    if (de < 1 || ate < de) return false;
    let falta = de;
    for (const l of leituras) if (l.de <= falta) falta = Math.max(falta, l.ate + 1);
    return falta > ate;
  });
}

/**
 * Confere as evidências contra o que o app viu o especialista fazer. O comando citado precisa ter rodado, sem ser
 * recusado; se houve gravação, depois da última. O trecho citado precisa estar nas linhas que ele leu.
 */
export function conferirEvidencias(entrega: Entrega, oQueFez: FeitoPeloAgente | ComandoRodado[]): EvidenciasConferidas {
  const feito = Array.isArray(oQueFez) ? { rodados: oQueFez, lidos: [], rodadosAntesDaUltimaGravacao: 0 } : oQueFez;
  const conf: EvidenciasConferidas = { validas: [], antigas: [], descartadas: [] };
  for (const ev of entrega.evidencias) {
    if (!("comando" in ev)) {
      (leuAsLinhas(ev, feito.lidos) ? conf.validas : conf.descartadas).push(ev);
      continue;
    }
    const n = feito.rodadosAntesDaUltimaGravacao;
    const depois = acharComando(ev.comando, feito.rodados.slice(n));
    const antes = depois ? undefined : acharComando(ev.comando, feito.rodados.slice(0, n));
    if (depois) conf.validas.push({ comando: ev.comando, resultado: fimDaSaida(depois.saida) });
    else if (antes) conf.antigas.push({ comando: ev.comando, resultado: fimDaSaida(antes.saida) });
    else conf.descartadas.push(ev);
  }
  return conf;
}

const citada = (e: Evidencia) => ("comando" in e ? `\`${clip(norm(e.comando), 200)}\`` : `${e.arquivo}:${e.linhas || "(sem linhas)"}`);
const citadas = (l: Evidencia[]) => l.map(citada).join(", ");

/**
 * A entrega pode ser aceita? Um `ok` de quem gravou arquivos precisa de um comando rodado depois da última gravação;
 * sem ele, volta ao especialista (uma vez). Devolve o texto da devolução, ou null quando aceita.
 */
export function devolucaoDaEntrega(entrega: Entrega, conf: EvidenciasConferidas, gravou: boolean): string | null {
  if (entrega.estado !== "ok" || !gravou || conf.validas.some((e) => "comando" in e)) return null;
  const antigas = conf.antigas.length ? ` ${citadas(conf.antigas)}: rodou antes da última gravação, então não prova como ficou.` : "";
  const desc = conf.descartadas.length ? ` ${citadas(conf.descartadas)}: não bate com nada que você rodou ou leu.` : "";
  const lidas = conf.validas.length ? " Trecho lido não basta para quem gravou." : "";
  return `Entrega recusada: você gravou arquivos e marcou "ok" sem citar um comando rodado depois da última gravação.${antigas}${desc}${lidas} Rode o comando que confere o resultado (os testes, por exemplo), veja a saída e chame entregar de novo citando esse comando. Se não houver como conferir, entregue com estado "parcial" e diga por quê em nao_conferido.`;
}

/** Texto que volta ao principal: a entrega, mais o que o código juntou. */
export function textoDaEntrega(o: {
  agente: string;
  entrega: Entrega;
  conferidas: EvidenciasConferidas;
  arquivos: string[];
  /** o que um comando dele mudou onde ele não podia gravar */
  fora?: string;
  custoUsd: number;
  turnos: number;
  parouNoTeto?: string;
  reserva?: string;
}): string {
  const e = o.entrega;
  const { validas, antigas, descartadas } = o.conferidas;
  // a barra separa a saída do comando, que pode ter qualquer coisa escrita, do que o app diz
  const evidencia = (v: Evidencia) => ("comando" in v ? `- ${citada(v)} mostrou:\n${v.resultado.replace(/^/gm, "  | ")}` : `- ${citada(v)}, lido por ele: ${v.mostra || "(não disse o que mostra)"}`);
  const itens = (titulo: string, l: string[]) => (l.length ? `${titulo}:\n${l.map((p) => `- ${p}`).join("\n")}` : "");
  const linhas = [
    `Entrega de ${o.agente}: ${e.estado}${o.parouNoTeto ? ` (parou no teto: ${o.parouNoTeto})` : ""}.`,
    `Resumo: ${e.resumo}`,
    validas.length ? `Evidências conferidas:\n${validas.map(evidencia).join("\n")}` : "Evidências conferidas: nenhuma.",
    antigas.length ? `Rodados só antes da última gravação, não provam como ficou: ${citadas(antigas)}.` : "",
    descartadas.length ? `Evidências descartadas (não batem com o que ele rodou ou leu): ${citadas(descartadas)}.` : "",
    itens("Não conferido", e.nao_conferido),
    itens("Pendente", e.pendente),
    itens("Perguntas para o usuário", e.perguntas),
    o.arquivos.length ? `Arquivos mudados: ${o.arquivos.join(", ")}.` : "Arquivos mudados: nenhum.",
    o.fora ? `Mudou também, fora das áreas dele: ${o.fora}. Confira se isso devia ficar.` : "",
    `Custo: US$ ${o.custoUsd.toFixed(4).replace(".", ",")} em ${o.turnos} turno(s)${o.reserva ? `; usou o modelo de reserva ${o.reserva}` : ""}.`,
    "Confira o resultado antes de dizer ao usuário que terminou.",
  ];
  return linhas.filter(Boolean).join("\n");
}
