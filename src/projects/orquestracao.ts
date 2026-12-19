/**
 * Chefe do projeto inicia bancadas (docs/API.md, "Chefe do projeto inicia bancadas"). Como os diagramas, é um bloco
 * na resposta e não uma ferramenta: o chefe não tem ferramentas, o formato serve ao modo demo e o perfil de
 * ferramentas do núcleo não muda. O ProjectManager lê o bloco da resposta final e chama `startBench`.
 *
 * ```bancada
 * {"bench":"front-end","pedido":"Comece a descoberta pelas referências de design."}
 * ```
 */

export const BANCADA_LIMITES = { porResposta: 3, pedido: 2000, bytes: 4096 } as const;

export type CaminhoPedido = "direto" | "curto" | "bancada";

export interface SuposicaoDoChefe {
  tema: string;
  suposicao: string;
  motivo?: string;
  custo_se_errado?: "baixo" | "medio" | "alto";
  muda_produto?: boolean;
}

export interface PedidoDeBancada {
  bench: string;
  pedido: string;
  /** a bancada está esperando a aprovação de uma fase e o usuário aprovou (o chefe repassa) */
  aprovar?: boolean;
  /** a bancada está esperando a resposta a uma pergunta: a opção que o usuário escolheu (o chefe repassa) */
  resposta?: string;
  /** CHEF-15a: caminho declarado pelo chefe (direto exige falta vazio) */
  caminho?: CaminhoPedido;
  /** CHEF-15a: o que falta para executar direto; não vazio impede caminho direto */
  falta?: string[];
  /** DESC-04: suposições registradas pelo chefe */
  suposicoes?: SuposicaoDoChefe[];
  /** fala literal do usuário preservada no protocolo */
  fala_do_usuario?: string;
}

const FENCE = "```bancada";
const BLOCK = /```bancada[^\n]*\n([\s\S]*?)```/g;

/** Tira os blocos ```bancada do texto: os pedidos válidos e os motivos dos recusados. */
export function extrairBancadas(text: string): { text: string; pedidos: PedidoDeBancada[]; erros: string[] } {
  const pedidos: PedidoDeBancada[] = [];
  const erros: string[] = [];
  if (!text.includes(FENCE)) return { text, pedidos, erros };
  let n = 0;
  let out = text.replace(BLOCK, (_all, body: string) => {
    n++;
    if (n > BANCADA_LIMITES.porResposta) {
      if (n === BANCADA_LIMITES.porResposta + 1) erros.push(`no máximo ${BANCADA_LIMITES.porResposta} bancadas por resposta`);
      return "";
    }
    if (body.length > BANCADA_LIMITES.bytes) {
      erros.push("bloco bancada grande demais");
      return "";
    }
    let raw: unknown;
    try {
      raw = JSON.parse(body);
    } catch {
      erros.push("o JSON do bloco bancada está quebrado");
      return "";
    }
    const o = raw as {
      bench?: unknown;
      pedido?: unknown;
      aprovar?: unknown;
      resposta?: unknown;
      caminho?: unknown;
      falta?: unknown;
      suposicoes?: unknown;
      fala_do_usuario?: unknown;
    };
    if (!raw || typeof raw !== "object" || typeof o.bench !== "string" || !o.bench.trim()) {
      erros.push("bloco bancada sem o id da bancada (bench)");
      return "";
    }
    const pedido = typeof o.pedido === "string" ? o.pedido.trim() : "";
    if (o.pedido !== undefined && typeof o.pedido !== "string") {
      erros.push("o pedido do bloco bancada precisa ser texto");
      return "";
    }
    if (pedido.length > BANCADA_LIMITES.pedido) {
      erros.push(`pedido longo demais para a bancada (máximo ${BANCADA_LIMITES.pedido} caracteres)`);
      return "";
    }
    if (pedidos.some((p) => p.bench === (o.bench as string).trim())) {
      erros.push(`bloco duplicado para a bancada “${(o.bench as string).trim()}”`);
      return "";
    }
    const resposta = typeof o.resposta === "string" ? o.resposta.trim().slice(0, 300) : "";
    const falta = Array.isArray(o.falta)
      ? o.falta.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim().slice(0, 200))
      : undefined;
    let caminho: CaminhoPedido | undefined;
    if (o.caminho === "direto" || o.caminho === "curto" || o.caminho === "bancada") {
      if (o.caminho === "direto" && falta && falta.length > 0) {
        // CHEF-15a: falta não vazio proíbe caminho direto (catraca só sobe)
        caminho = "curto";
        erros.push(`caminho "direto" recusado porque ainda falta informação (${falta.join(", ")}); elevado para "curto"`);
      } else {
        caminho = o.caminho;
      }
    }
    const suposicoes: SuposicaoDoChefe[] | undefined = Array.isArray(o.suposicoes)
      ? o.suposicoes
          .filter((s): s is Record<string, unknown> => !!s && typeof s === "object" && typeof (s as Record<string, unknown>).suposicao === "string")
          .slice(0, 10)
          .map((s) => ({
            tema: typeof s.tema === "string" && s.tema.trim() ? s.tema.trim() : "geral",
            suposicao: String(s.suposicao).trim().slice(0, 300),
            ...(typeof s.motivo === "string" && s.motivo.trim() ? { motivo: s.motivo.trim().slice(0, 300) } : {}),
            ...(s.custo_se_errado === "baixo" || s.custo_se_errado === "medio" || s.custo_se_errado === "alto" ? { custo_se_errado: s.custo_se_errado } : {}),
            ...(s.muda_produto === true ? { muda_produto: true } : {}),
          }))
      : undefined;
    const fala = typeof o.fala_do_usuario === "string" ? o.fala_do_usuario.trim().slice(0, 1000) : "";
    pedidos.push({
      bench: o.bench.trim(),
      pedido,
      ...(o.aprovar === true ? { aprovar: true } : {}),
      ...(resposta ? { resposta } : {}),
      ...(caminho ? { caminho } : {}),
      ...(falta?.length ? { falta } : {}),
      ...(suposicoes?.length ? { suposicoes } : {}),
      ...(fala ? { fala_do_usuario: fala } : {}),
    });
    return "";
  });
  const open = out.indexOf(FENCE);
  if (open >= 0) {
    out = out.slice(0, open);
    erros.push("bloco bancada sem o fechamento ```");
  }
  return { text: out.replace(/\n{3,}/g, "\n\n").trim(), pedidos, erros };
}

/** Parte visível de um texto que ainda está chegando: sem os blocos ```bancada (completos, aberto ou começo de cerca). */
export function semBancadaAoVivo(acc: string): string {
  let out = acc.includes(FENCE) ? acc.replace(BLOCK, "") : acc;
  const open = out.indexOf(FENCE);
  if (open >= 0) out = out.slice(0, open);
  for (let k = Math.min(FENCE.length - 1, out.length); k > 0; k--) {
    if (FENCE.startsWith(out.slice(-k))) {
      out = out.slice(0, -k);
      break;
    }
  }
  return out;
}

/** Começo das mensagens automáticas ao chefe (uma bancada terminou): no chat aparecem como aviso do sistema. */
export const AVISO_DO_ARMES = "Aviso do Armes:";
/** Teto de segurança para avisos seguidos autônomos (CHEF-13: autonomia guiada por progresso observável, teto 12). */
export const MAX_AVISOS_SEGUIDOS = 12;

export interface DetalheHandoffAviso {
  entregue?: string[];
  pendenciasBloqueantes?: string[];
  artefatos?: string[];
  suposicoesAbertas?: string[];
}

/** Aviso ao chefe de que uma bancada terminou (CONT-05: mantém a 1ª frase intacta para compatibilidade e inclui o handoff). */
export function avisoDeFim(nome: string, id: string, detalhe = "", handoff?: DetalheHandoffAviso): string {
  const extras: string[] = [];
  if (handoff?.pendenciasBloqueantes?.length) extras.push(`Pendências bloqueantes: ${handoff.pendenciasBloqueantes.join("; ")}.`);
  if (handoff?.entregue?.length) extras.push(`Entregue: ${handoff.entregue.slice(0, 5).join("; ")}.`);
  if (handoff?.artefatos?.length) extras.push(`Artefatos: ${handoff.artefatos.slice(0, 5).join(", ")}.`);
  if (handoff?.suposicoesAbertas?.length) extras.push(`Suposições abertas: ${handoff.suposicoesAbertas.slice(0, 5).join("; ")}.`);
  const extraTxt = extras.length ? ` ${extras.join(" ")}` : "";
  return `${AVISO_DO_ARMES} a bancada ${nome} (id ${id}) terminou.${detalhe ? ` ${detalhe}` : ""}${extraTxt} Decida o próximo passo do projeto: inicie a próxima bancada que o projeto precisa (bloco bancada) ou, se tudo terminou, diga isso ao usuário numa frase.`;
}

/** Instrução do chefe (vai no contexto dele, junto da dos diagramas). */
export const BANCADA_HELP = `Você ORQUESTRA as bancadas do projeto: quem faz o trabalho são elas, não você. Para INICIAR uma bancada, escreva uma frase curta dizendo o que vai acontecer e depois um bloco assim (um por bancada, no máximo ${BANCADA_LIMITES.porResposta}):
\`\`\`bancada
{"bench":"<id da bancada>","pedido":"<o que ela deve fazer, com o contexto que o usuário deu>"}
\`\`\`
- Use o id da lista "Ids das bancadas". Só inicie bancada parada ou concluída; a que está rodando já está trabalhando.
- Bancada esperando a APROVAÇÃO DE UMA FASE (veja "Aprovação aberta" no contexto): o usuário fala com você, não com ela. Entenda a intenção pela conversa:
  - pergunta ou dúvida (sobre o artefato, o modelo, o custo, o plano): responda você mesmo, com o que está no contexto, e NÃO use o bloco;
  - feedback ou pedido de mudança na entrega: repasse como ajuste, com o pedido reescrito de forma clara e completa para o agente: {"bench":"<id>","pedido":"<o ajuste>"};
  - o usuário aprovou ("pode seguir", "aprovado"): {"bench":"<id>","aprovar":true,"pedido":"<comentário dele, se houver>"};
  - na dúvida entre pergunta e ajuste, pergunte ao usuário em uma frase antes de repassar.
- Bancada esperando a RESPOSTA A UMA PERGUNTA dela (veja "Pergunta aberta" no contexto): quando o usuário responder, repasse a resposta à bancada: {"bench":"<id>","resposta":"<a opção escolhida, escrita exatamente como no cartão; omita se ele respondeu outra coisa>","pedido":"<o que ele disse, com os detalhes>"}. Dúvida dele sobre a pergunta: responda você mesmo, sem o bloco. Não tente iniciar a bancada de outro jeito: ela só segue com a resposta.
- Bancada com "descoberta em fases" que ainda não começou: inicie ela primeiro quando o pedido for construir, planejar ou desenhar o app (ela pergunta ao usuário, monta o plano e só depois implementa). Para ver ou desenhar apenas um diagrama de arquitetura, use o bloco diagrama; para construir ou planejar o app de verdade, use a bancada. Não peça para o usuário clicar em Iniciar: você inicia.
- Respeite a ordem natural: o que as outras bancadas precisam (o plano do front, o banco) vem antes.
- Mensagem que começa com "${AVISO_DO_ARMES}" é automática: uma bancada terminou. Siga para a próxima bancada parada que o projeto precisa, na ordem natural; não reinicie a que acabou de terminar e não responda com TAREFA. Se nada mais precisa rodar, diga ao usuário que o projeto chegou ao fim e o que ele pode conferir.
- Responda com "TAREFA:" só quando nenhuma bancada do projeto cobre o pedido (por exemplo, um ajuste pequeno no README).`;
