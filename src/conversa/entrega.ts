import type { Tool } from "@earendil-works/pi-ai";

/**
 * Pedido e resposta de uma delegação, em formato fixo e conferidos pelo código (docs/PLANO-VERSAO-SIMPLES.md, 3.4).
 * O especialista encerra com `entregar`; a evidência que ele cita só vale se bate com um comando que ele de fato rodou.
 */

export const ESTADOS_ENTREGA = ["ok", "parcial", "falhou"] as const;
export type EstadoEntrega = (typeof ESTADOS_ENTREGA)[number];

export interface Evidencia {
  comando: string;
  resultado: string;
}

export interface Entrega {
  estado: EstadoEntrega;
  resumo: string;
  evidencias: Evidencia[];
  pendente: string[];
  perguntas: string[];
}

export interface PedidoDelegacao {
  agente: string;
  tarefa: string;
  contexto?: string;
  arquivos?: string[];
  pronto_quando: string;
}

/** Comando que o especialista rodou de fato (do registro de ferramentas). */
export interface ComandoRodado {
  comando: string;
  saida: string;
  /** a ferramenta devolveu ok (não foi recusada nem interrompida) */
  ok: boolean;
}

export const TOOL_ENTREGAR: Tool = {
  name: "entregar",
  description:
    "Encerra o seu trabalho e devolve o resultado a quem pediu. Chame uma vez, no fim. `evidencias` = os comandos que você rodou para conferir (testes, leitura do resultado), com o resultado que viu; só valem comandos que você rodou de fato nesta execução. `pendente` = o que ficou por fazer e por quê. `perguntas` = o que só o usuário pode decidir.",
  parameters: {
    type: "object",
    properties: {
      estado: { type: "string", enum: [...ESTADOS_ENTREGA], description: "ok = feito e conferido; parcial = parte feita; falhou = não consegui" },
      resumo: { type: "string", description: "o que foi feito ou achado, em poucas linhas" },
      evidencias: {
        type: "array",
        items: { type: "object", properties: { comando: { type: "string" }, resultado: { type: "string" } }, required: ["comando", "resultado"] },
      },
      pendente: { type: "array", items: { type: "string" } },
      perguntas: { type: "array", items: { type: "string" } },
    },
    required: ["estado", "resumo"],
  } as never,
};

export const TOOL_DELEGAR = (especialistas: { id: string; nome: string; quandoUsar: string }[]): Tool => ({
  name: "delegar",
  description:
    "Passa uma parte do trabalho a um especialista, que começa sem ver esta conversa e devolve uma entrega com estado, resumo, evidências, pendências e perguntas. " +
    "Escreva um pedido que se sustente sozinho. Várias chamadas no mesmo turno rodam ao mesmo tempo quando não gravam nas mesmas áreas.\n" +
    `Especialistas:\n${especialistas.map((e) => `- ${e.id} (${e.nome}): ${e.quandoUsar}`).join("\n")}`,
  parameters: {
    type: "object",
    properties: {
      agente: { type: "string", enum: especialistas.map((e) => e.id) },
      tarefa: { type: "string", description: "o objetivo, em uma ou duas frases" },
      contexto: { type: "string", description: "o que já foi decidido e o que o especialista precisa saber" },
      arquivos: { type: "array", items: { type: "string" }, description: "arquivos relevantes, relativos à pasta do projeto" },
      pronto_quando: { type: "string", description: "o que conta como pronto e o formato da resposta" },
    },
    required: ["agente", "tarefa", "pronto_quando"],
  } as never,
});

const txt = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const textos = (v: unknown, max = 20) => (Array.isArray(v) ? v.map(txt).filter(Boolean).slice(0, max) : []);

/** Valida o pedido de `delegar`. Devolve o pedido ou a lista do que faltou. */
export function lerPedido(args: Record<string, unknown>, ids: string[]): PedidoDelegacao | { faltou: string[] } {
  const faltou: string[] = [];
  const agente = txt(args.agente);
  if (!agente) faltou.push("agente");
  else if (!ids.includes(agente)) faltou.push(`agente conhecido (use um de: ${ids.join(", ")})`);
  const tarefa = txt(args.tarefa);
  if (!tarefa) faltou.push("tarefa");
  const pronto = txt(args.pronto_quando);
  if (!pronto) faltou.push("pronto_quando");
  if (faltou.length) return { faltou };
  const contexto = txt(args.contexto);
  const arquivos = textos(args.arquivos, 50);
  return { agente, tarefa, pronto_quando: pronto, ...(contexto ? { contexto } : {}), ...(arquivos.length ? { arquivos } : {}) };
}

/** Lê os argumentos de `entregar`. Campos ausentes viram listas vazias; estado desconhecido vira `parcial`. */
export function lerEntrega(args: Record<string, unknown>): Entrega {
  const estado = (ESTADOS_ENTREGA as readonly string[]).includes(String(args.estado)) ? (args.estado as EstadoEntrega) : "parcial";
  const evidencias = Array.isArray(args.evidencias)
    ? args.evidencias
        .filter((e): e is Record<string, unknown> => !!e && typeof e === "object")
        .map((e) => ({ comando: txt(e.comando), resultado: txt(e.resultado) }))
        .filter((e) => e.comando)
        .slice(0, 20)
    : [];
  return { estado, resumo: txt(args.resumo) || "(sem resumo)", evidencias, pendente: textos(args.pendente), perguntas: textos(args.perguntas, 6) };
}

const norm = (c: string) => c.replace(/\s+/g, " ").trim();

/**
 * Confere as evidências contra os comandos que o especialista rodou. Uma evidência vale se o comando citado é igual
 * a um comando rodado (espaços normalizados) ou está contido nele, e a ferramenta não foi recusada.
 */
export function conferirEvidencias(entrega: Entrega, rodados: ComandoRodado[]): { validas: Evidencia[]; descartadas: Evidencia[] } {
  const validas: Evidencia[] = [];
  const descartadas: Evidencia[] = [];
  for (const ev of entrega.evidencias) {
    const c = norm(ev.comando);
    const bate = rodados.some((r) => r.ok && (norm(r.comando) === c || (c.length >= 4 && norm(r.comando).includes(c))));
    (bate ? validas : descartadas).push(ev);
  }
  return { validas, descartadas };
}

/**
 * A entrega pode ser aceita? Um `ok` de quem gravou arquivos sem nenhuma evidência válida volta ao especialista
 * (uma vez). Devolve o texto da devolução, ou null quando aceita.
 */
export function devolucaoDaEntrega(entrega: Entrega, conf: { validas: Evidencia[]; descartadas: Evidencia[] }, gravou: boolean): string | null {
  if (entrega.estado !== "ok" || !gravou || conf.validas.length) return null;
  const desc = conf.descartadas.length ? ` As evidências citadas (${conf.descartadas.map((e) => `\`${e.comando}\``).join(", ")}) não batem com nenhum comando que você rodou.` : "";
  return `Entrega recusada: você gravou arquivos e marcou "ok" sem nenhuma evidência.${desc} Rode o comando que confere o resultado (os testes, por exemplo), veja a saída e chame entregar de novo citando esse comando. Se não houver como conferir, entregue com estado "parcial" e diga por quê em pendente.`;
}

/** Texto que volta ao principal: a entrega, mais o que o código juntou. */
export function textoDaEntrega(o: {
  agente: string;
  entrega: Entrega;
  validas: Evidencia[];
  descartadas: Evidencia[];
  arquivos: string[];
  custoUsd: number;
  turnos: number;
  parouNoTeto?: string;
  reserva?: string;
}): string {
  const e = o.entrega;
  const linhas = [
    `Entrega de ${o.agente}: ${e.estado}${o.parouNoTeto ? ` (parou no teto: ${o.parouNoTeto})` : ""}.`,
    `Resumo: ${e.resumo}`,
    o.validas.length ? `Evidências conferidas:\n${o.validas.map((v) => `- \`${v.comando}\` → ${v.resultado}`).join("\n")}` : "Evidências conferidas: nenhuma.",
    o.descartadas.length ? `Evidências descartadas (o comando não aparece no que ele rodou): ${o.descartadas.map((v) => `\`${v.comando}\``).join(", ")}.` : "",
    e.pendente.length ? `Pendente:\n${e.pendente.map((p) => `- ${p}`).join("\n")}` : "",
    e.perguntas.length ? `Perguntas para o usuário:\n${e.perguntas.map((p) => `- ${p}`).join("\n")}` : "",
    o.arquivos.length ? `Arquivos mudados: ${o.arquivos.join(", ")}.` : "Arquivos mudados: nenhum.",
    `Custo: US$ ${o.custoUsd.toFixed(4)} em ${o.turnos} turno(s)${o.reserva ? `; usou o modelo de reserva ${o.reserva}` : ""}.`,
    "Confira o resultado antes de dizer ao usuário que terminou.",
  ];
  return linhas.filter(Boolean).join("\n");
}
