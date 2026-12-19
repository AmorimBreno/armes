import { numeroIdDecisao, type RegistroDecisao } from "./decisoes.js";
import type { HandoffRegistro } from "./handoff.js";

/**
 * Montador único e congelado de `<estado_projeto>` (CONT-02).
 *
 * - Ordem estritamente determinística da menor para a maior volatilidade (maximiza prompt cache):
 *   1. Produto e plataformas
 *   2. Decisões ativas por ID (decisões do usuário NUNCA são descartadas)
 *   3. Glossário (`tipo === "termo"`)
 *   4. Zona de exclusão e restrições (`tipo === "exclusao" | "restricao"`)
 *   5. Suposições ativas por ID
 *   6. Artefatos de passagem com versão/hash
 *   7. Últimos handoffs relevantes com data ISO absoluta e pendências
 * - Orçamento de caracteres com descarte de itens INTEIROS da seção mais volátil para a menos volátil,
 *   listando exatamente o que foi omitido no fim.
 * - Zero dependência de `Date.now()` ou ordenação dependente de locale -> bytes 100% idênticos para a mesma entrada.
 */

export const ORCAMENTO_ESTADO_PADRAO = 16_000;

export interface ArtefatoPassagemEstado {
  id: string;
  caminho: string;
  versao: number;
  hash: string;
  produzidoPor?: string;
  desatualizado?: boolean;
}

export interface EstadoProjetoInput {
  projeto: {
    nome: string;
    resumo?: string;
    tipo?: string;
    plataformas?: string[];
    designSystemCompartilhado?: string;
  };
  registros?: RegistroDecisao[];
  artefatosPassagem?: ArtefatoPassagemEstado[];
  handoffs?: HandoffRegistro[];
  bancadaAtual?: string;
  bancadasConsumidas?: string[];
  orcamentoChars?: number;
}

export interface EstadoProjetoResultado {
  texto: string;
  omitidos: string[];
  chars: number;
}

interface ItemRenderizado {
  chave: string;
  rotuloOmitido: string;
  texto: string;
  protegido: boolean;
  /** Quanto maior, antes é descartado quando estoura o orçamento */
  prioridadeDescarte: number;
  /** Desempate determinístico (menor = descartado antes) */
  ordemDescarte: number;
}

function compararTexto(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compararRegistroPorId(a: RegistroDecisao, b: RegistroDecisao): number {
  const diff = numeroIdDecisao(a.id) - numeroIdDecisao(b.id);
  return diff !== 0 ? diff : compararTexto(a.id, b.id);
}

function formatarDecisao(r: RegistroDecisao): string {
  const extras: string[] = [];
  if (r.status === "precisa_confirmar") extras.push("precisa confirmar");
  if (r.porque) extras.push(`por quê: ${r.porque}`);
  if (r.ondeVale) extras.push(`onde vale: ${r.ondeVale}`);
  const sufixo = extras.length ? ` — ${extras.join("; ")}` : "";
  return `- [${r.id}] (${r.tema}) ${r.texto}${sufixo}`;
}

function formatarTermo(r: RegistroDecisao): string {
  return `- [${r.id}] ${r.texto}${r.porque ? ` (${r.porque})` : ""}`;
}

function formatarExclusaoOuRestricao(r: RegistroDecisao): string {
  const etiqueta = r.tipo === "exclusao" ? "EXCLUSÃO" : "RESTRIÇÃO";
  const extras = [
    r.ondeVale ? `onde vale: ${r.ondeVale}` : "",
    r.porque ? `motivo: ${r.porque}` : "",
  ]
    .filter(Boolean)
    .join("; ");
  return `- [${r.id}] [${etiqueta}] (${r.tema}) ${r.texto}${extras ? ` — ${extras}` : ""}`;
}

function formatarSuposicao(r: RegistroDecisao): string {
  const metas: string[] = [r.tema];
  if (r.custoSeErrado) metas.push(`custo se errado: ${r.custoSeErrado}`);
  if (r.mudaProduto) metas.push("muda o produto");
  if (r.status === "precisa_confirmar") metas.push("precisa confirmar");
  const extras = [
    r.ondeVale ? `onde vale: ${r.ondeVale}` : "",
    r.porque ? `motivo: ${r.porque}` : "",
  ]
    .filter(Boolean)
    .join("; ");
  return `- [${r.id}] (${metas.join(" · ")}) ${r.texto}${extras ? ` — ${extras}` : ""}`;
}

function formatarArtefato(a: ArtefatoPassagemEstado): string {
  const metas = [`v${a.versao}`, `hash ${a.hash}`];
  if (a.produzidoPor) metas.push(`por ${a.produzidoPor}`);
  if (a.desatualizado) metas.push("DESATUALIZADO");
  return `- ${a.id}: \`${a.caminho}\` (${metas.join(", ")})`;
}

function formatarHandoff(h: HandoffRegistro): string {
  const dataIso = new Date(h.at).toISOString();
  const linhas: string[] = [
    `- [${h.id}] ${h.bancada}${h.fase ? ` (${h.fase})` : ""} em ${dataIso}: ${h.resumo}`,
  ];
  if (h.entregue.length) {
    linhas.push(`  - Entregue: ${h.entregue.map((e) => e.item).join("; ")}`);
  }
  if (h.pendente.length) {
    const pend = h.pendente
      .map((p) => `${p.bloqueante ? "[bloqueante] " : ""}${p.item}${p.motivo ? ` (${p.motivo})` : ""}`)
      .join("; ");
    linhas.push(`  - Pendências: ${pend}`);
  }
  if (h.naoFuncionou.length) {
    const falhas = h.naoFuncionou.map((t) => `${t.abordagem}: ${t.motivo}`).join("; ");
    linhas.push(`  - Não funcionou: ${falhas}`);
  }
  if (h.aprendido.length) {
    linhas.push(`  - Aprendizado: ${h.aprendido.join("; ")}`);
  }
  return linhas.join("\n");
}

function montarSecaoProduto(p: EstadoProjetoInput["projeto"]): string {
  const linhas: string[] = ["## 1. Produto e plataformas", `- Nome: ${p.nome}`];
  if (p.tipo) linhas.push(`- Tipo: ${p.tipo}`);
  if (p.plataformas?.length) linhas.push(`- Plataformas: ${p.plataformas.join(", ")}`);
  if (p.resumo?.trim()) linhas.push(`- Resumo: ${p.resumo.trim()}`);
  if (p.designSystemCompartilhado?.trim()) {
    linhas.push(`- Design System compartilhado: ${p.designSystemCompartilhado.trim()}`);
  }
  return linhas.join("\n");
}

/**
 * Monta o bloco congelado `<estado_projeto>...</estado_projeto>` em ordem determinística,
 * respeitando `orcamentoChars` (padrão 16_000) com descarte de itens inteiros da seção mais
 * volátil para a menos volátil, preservando sempre decisões do usuário.
 */
export function montarEstadoProjeto(input: EstadoProjetoInput): EstadoProjetoResultado {
  const orcamento = input.orcamentoChars ?? ORCAMENTO_ESTADO_PADRAO;
  const registros = input.registros ?? [];

  // 1. Produto e plataformas (nunca descartado)
  const secaoProduto = montarSecaoProduto(input.projeto);

  // 2. Decisões ativas por ID
  const decisoesRaw = registros
    .filter((r) => r.tipo === "decisao" && (r.status === "ativa" || r.status === "precisa_confirmar"))
    .sort(compararRegistroPorId);
  const decisoes: ItemRenderizado[] = decisoesRaw.map((r, i) => ({
    chave: `decisao:${r.id}`,
    rotuloOmitido: `decisão ${r.id} (${r.tema})`,
    texto: formatarDecisao(r),
    protegido: r.origem === "usuario",
    prioridadeDescarte: 10,
    ordemDescarte: decisoesRaw.length - i,
  }));

  // 3. Glossário (tipo === "termo")
  const glossarioRaw = registros
    .filter((r) => r.tipo === "termo" && r.status === "ativa")
    .sort(compararRegistroPorId);
  const glossario: ItemRenderizado[] = glossarioRaw.map((r, i) => ({
    chave: `termo:${r.id}`,
    rotuloOmitido: `glossário ${r.id}`,
    texto: formatarTermo(r),
    protegido: false,
    prioridadeDescarte: 40,
    ordemDescarte: glossarioRaw.length - i,
  }));

  // 4. Zona de exclusão e restrições
  const restricoesRaw = registros
    .filter((r) => (r.tipo === "exclusao" || r.tipo === "restricao") && r.status === "ativa")
    .sort((a, b) => {
      if (a.tipo !== b.tipo) return a.tipo === "exclusao" ? -1 : 1;
      return compararRegistroPorId(a, b);
    });
  const restricoes: ItemRenderizado[] = restricoesRaw.map((r, i) => ({
    chave: `restricao:${r.id}`,
    rotuloOmitido: `${r.tipo === "exclusao" ? "exclusão" : "restrição"} ${r.id} (${r.tema})`,
    texto: formatarExclusaoOuRestricao(r),
    protegido: r.origem === "usuario",
    prioridadeDescarte: 15,
    ordemDescarte: restricoesRaw.length - i,
  }));

  // 5. Suposições ativas por ID
  const suposicoesRaw = registros
    .filter((r) => r.tipo === "suposicao" && (r.status === "ativa" || r.status === "precisa_confirmar"))
    .sort(compararRegistroPorId);
  const suposicoes: ItemRenderizado[] = suposicoesRaw.map((r, i) => {
    // Ordem de descarte: custo baixo (70) -> custo médio (60) -> custo alto / mudaProduto (20)
    const prio =
      r.mudaProduto || r.custoSeErrado === "alto"
        ? 20
        : r.custoSeErrado === "medio"
          ? 60
          : 70;
    return {
      chave: `suposicao:${r.id}`,
      rotuloOmitido: `suposição ${r.id} (${r.tema})`,
      texto: formatarSuposicao(r),
      protegido: false,
      prioridadeDescarte: prio,
      ordemDescarte: suposicoesRaw.length - i,
    };
  });

  // 6. Artefatos de passagem com versão/hash
  const artefatosRaw = [...(input.artefatosPassagem ?? [])].sort((a, b) => compararTexto(a.id, b.id));
  const artefatos: ItemRenderizado[] = artefatosRaw.map((a, i) => ({
    chave: `artefato:${a.id}`,
    rotuloOmitido: `artefato ${a.id} (v${a.versao})`,
    texto: formatarArtefato(a),
    protegido: false,
    prioridadeDescarte: 30,
    ordemDescarte: artefatosRaw.length - i,
  }));

  // 7. Últimos handoffs relevantes (desta bancada e das consumidas), ordenados deterministicamente por data/id
  const relevantesSet =
    input.bancadaAtual || input.bancadasConsumidas?.length
      ? new Set([
          ...(input.bancadaAtual ? [input.bancadaAtual] : []),
          ...(input.bancadasConsumidas ?? []),
        ])
      : null;

  const handoffsRaw = (input.handoffs ?? [])
    .filter((h) => h.status === "ativo" && (!relevantesSet || relevantesSet.has(h.bancada)))
    .sort((a, b) => {
      if (a.at !== b.at) return a.at - b.at;
      return compararTexto(a.id, b.id);
    });

  const handoffs: ItemRenderizado[] = handoffsRaw.map((h, i) => ({
    chave: `handoff:${h.id}`,
    rotuloOmitido: `handoff ${h.id} (${h.bancada})`,
    texto: formatarHandoff(h),
    protegido: false,
    // Mais volátil: descartado primeiro (handoffs mais antigos primeiro -> menor ordemDescarte)
    prioridadeDescarte: 100,
    ordemDescarte: i,
  }));

  const removidos = new Set<string>();
  const omitidos: string[] = [];

  const renderizar = (): string => {
    const blocos: string[] = [secaoProduto];

    const addSecao = (titulo: string, itens: ItemRenderizado[]) => {
      const ativos = itens.filter((it) => !removidos.has(it.chave));
      if (!ativos.length) return;
      blocos.push(`${titulo}\n${ativos.map((it) => it.texto).join("\n")}`);
    };

    addSecao("## 2. Decisões ativas", decisoes);
    addSecao("## 3. Glossário", glossario);
    addSecao("## 4. Zona de exclusão e restrições", restricoes);
    addSecao("## 5. Suposições ativas", suposicoes);
    addSecao("## 6. Artefatos de passagem", artefatos);
    addSecao("## 7. Handoffs relevantes", handoffs);

    if (omitidos.length) {
      blocos.push(`## Omitidos por orçamento\n${omitidos.map((o) => `- ${o}`).join("\n")}`);
    }

    return `<estado_projeto>\n${blocos.join("\n\n")}\n</estado_projeto>`;
  };

  // Fila determinística de descarte: prioridadeDescarte DESC, ordemDescarte ASC
  const candidatosDescarte = [
    ...handoffs,
    ...suposicoes,
    ...glossario,
    ...artefatos,
    ...restricoes,
    ...decisoes,
  ]
    .filter((it) => !it.protegido)
    .sort((a, b) => {
      if (b.prioridadeDescarte !== a.prioridadeDescarte) {
        return b.prioridadeDescarte - a.prioridadeDescarte;
      }
      if (a.ordemDescarte !== b.ordemDescarte) {
        return a.ordemDescarte - b.ordemDescarte;
      }
      return compararTexto(a.chave, b.chave);
    });

  let texto = renderizar();
  for (const cand of candidatosDescarte) {
    if (texto.length <= orcamento) break;
    removidos.add(cand.chave);
    omitidos.push(cand.rotuloOmitido);
    texto = renderizar();
  }

  return {
    texto,
    omitidos,
    chars: texto.length,
  };
}
