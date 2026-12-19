import type { ExtraTool } from "../core/session.js";
import type { CustoSeErrado } from "./decisoes.js";
import { validarPergunta, type PerguntaArgs, type SuposicaoArgs } from "./fases.js";
import type { HandoffRegistro } from "./handoff.js";
import { AVISO_DO_ARMES, BANCADA_LIMITES } from "./orquestracao.js";

/**
 * Ferramentas de esquema fixo do Chefe do projeto (CHEF-02, [MEDIR]).
 *
 * Em vez de regras extensas em prosa no prompt geral (`BANCADA_HELP`), as regras operacionais
 * moram nas descrições das cinco ferramentas tipadas:
 * - `acionar_bancada`
 * - `perguntar_usuario` (mesmas regras de DESC-03 via `validarPergunta`)
 * - `registrar_suposicao`
 * - `abrir_tarefa`
 * - `ler_entrega` (somente leitura do último handoff estruturado, sem acessar arquivos de código)
 */

export const MAX_TURNOS_CHEFE_TOOLS = 3;

export const TIPOS_TAREFA_CHEFE = ["feature", "ajuste", "defeito", "refatoracao"] as const;
export type TipoTarefaChefe = (typeof TIPOS_TAREFA_CHEFE)[number];

export interface AcionarBancadaArgs {
  bench: string;
  pedido?: string;
  aprovar?: boolean;
  resposta?: string;
}

export interface AbrirTarefaArgs {
  titulo: string;
  resumo: string;
  tipo: TipoTarefaChefe;
  bench?: string;
}

export interface ChefeToolsCallbacks {
  /** Lista opcional de ids de bancadas válidas do projeto para validação estrita. */
  bancadasValidas?: () => string[];
  acionarBancada(args: AcionarBancadaArgs): Promise<string | null> | string | null;
  perguntarUsuario(args: PerguntaArgs): Promise<string | null> | string | null;
  registrarSuposicao(args: SuposicaoArgs): Promise<string | null> | string | null;
  abrirTarefa(args: AbrirTarefaArgs): Promise<string | null> | string | null;
  /** Somente leitura: devolve o último handoff estruturado da bancada, sem ler arquivos de código. */
  lerEntrega(bench: string): Promise<HandoffRegistro | null | undefined> | HandoffRegistro | null | undefined;
}

const ID_BANCADA_RE = /^[a-z0-9][a-z0-9-]{0,60}$/;
const CUSTOS_SET = new Set<CustoSeErrado>(["baixo", "medio", "alto"]);
const TIPOS_TAREFA_SET = new Set<string>(TIPOS_TAREFA_CHEFE);

const asStr = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

function validarIdBancada(raw: unknown, validas?: () => string[]): { ok: true; bench: string } | { ok: false; erro: string } {
  const bench = asStr(raw);
  if (!bench || !ID_BANCADA_RE.test(bench)) {
    return {
      ok: false,
      erro: `bench inválido ("${bench}"): informe apenas o id da bancada (minúsculas, números e hífen, nunca caminho de arquivo)`,
    };
  }
  const permitidas = validas?.();
  if (permitidas && permitidas.length > 0 && !permitidas.includes(bench)) {
    return {
      ok: false,
      erro: `bancada desconhecida ("${bench}"); use uma de: ${permitidas.join(", ")}`,
    };
  }
  return { ok: true, bench };
}

function resumirHandoffSomenteLeitura(h: HandoffRegistro) {
  return {
    id: h.id,
    bancada: h.bancada,
    ...(h.fase ? { fase: h.fase } : {}),
    status: h.status,
    resumo: h.resumo,
    entregue: h.entregue,
    pendente: h.pendente,
    verificacoes: h.verificacoes,
    suposicoes: h.suposicoes,
    artefatos: h.artefatos,
    arquivos: h.arquivos,
    naoFuncionou: h.naoFuncionou,
    aprendido: h.aprendido,
    at: h.at,
  };
}

/**
 * Monta as 5 ferramentas de esquema fixo do Chefe do projeto (CHEF-02).
 */
export function ferramentasDoChefe(cb: ChefeToolsCallbacks): ExtraTool[] {
  return [
    {
      tool: {
        name: "acionar_bancada",
        description:
          `Inicia uma bancada parada ou concluída, aprova uma entrega pendente (aprovar: true), repassa um ajuste claro em pedido ou encaminha a resposta do usuário a uma pergunta aberta (resposta exatamente como no cartão + pedido com detalhes). Use apenas ids da lista de bancadas do projeto e respeite a ordem natural (o que outras bancadas consomem vem antes). Não use para responder dúvidas sobre o estado do projeto (responda você mesmo). Na dúvida entre pergunta e ajuste, pergunte antes ao usuário. Em mensagens que começam com "${AVISO_DO_ARMES}", siga para a próxima bancada necessária sem reiniciar a que acabou de terminar.`,
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["bench"],
          properties: {
            bench: {
              type: "string",
              description: "id da bancada parada, concluída ou aguardando resposta/aprovação (ex.: front-end, api, banco)",
            },
            pedido: {
              type: "string",
              description: `instrução clara e completa com o contexto do usuário (até ${BANCADA_LIMITES.pedido} caracteres)`,
            },
            aprovar: {
              type: "boolean",
              description: "true quando o usuário aprovou a fase/entrega aberta desta bancada",
            },
            resposta: {
              type: "string",
              description: "opção exata escolhida pelo usuário quando a bancada aguarda resposta a uma pergunta aberta (omita em resposta livre)",
            },
          },
        } as never,
      },
      async run(args) {
        const vb = validarIdBancada(args.bench, cb.bancadasValidas);
        if (!vb.ok) return `erro: ${vb.erro}`;

        if (args.pedido !== undefined && typeof args.pedido !== "string") {
          return "erro: pedido precisa ser texto";
        }
        const pedido = typeof args.pedido === "string" ? args.pedido.trim() : undefined;
        if (pedido && pedido.length > BANCADA_LIMITES.pedido) {
          return `erro: pedido longo demais (máximo ${BANCADA_LIMITES.pedido} caracteres)`;
        }

        if (args.aprovar !== undefined && typeof args.aprovar !== "boolean") {
          return "erro: aprovar precisa ser true ou false";
        }

        if (args.resposta !== undefined && typeof args.resposta !== "string") {
          return "erro: resposta precisa ser texto";
        }
        const resposta = typeof args.resposta === "string" ? args.resposta.trim() : undefined;
        if (resposta && resposta.length > 300) {
          return "erro: resposta longa demais (máximo 300 caracteres)";
        }

        const err = await cb.acionarBancada({
          bench: vb.bench,
          ...(pedido ? { pedido } : {}),
          ...(args.aprovar === true ? { aprovar: true } : {}),
          ...(resposta ? { resposta } : {}),
        });
        return err ? `erro: ${err}` : `ok: bancada "${vb.bench}" acionada.`;
      },
    },
    {
      tool: {
        name: "perguntar_usuario",
        description:
          "Faz UMA pergunta estruturada ao usuário seguindo DESC-03: 2 a 4 opções curtas e distintas, opção recomendada obrigatória (exatamente igual a uma das opções) e campo de resposta livre. Pergunte somente o que muda o produto para o usuário; para decisão técnica que não muda o produto, use registrar_suposicao. Encerra o turno aguardando a resposta.",
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["pergunta", "opcoes", "recomendada"],
          properties: {
            pergunta: { type: "string", description: "pergunta curta e direta (até 500 caracteres)" },
            opcoes: {
              type: "array",
              items: { type: "string" },
              description: "2 a 4 opções distintas (até 120 caracteres cada)",
            },
            recomendada: {
              type: "string",
              description: "opção recomendada (obrigatória; precisa coincidir exatamente com uma das opções)",
            },
            tipo: { type: "string", enum: ["escolha", "intencao", "conteudo"] },
            muda: { type: "string", description: "o que muda no produto conforme a resposta" },
            tema: { type: "string", description: "tema da decisão (ex.: escopo-v1, autenticacao, design-system)" },
            por_que_recomendo: { type: "string", description: "motivo curto da recomendação" },
            multipla: { type: "boolean" },
            textoLivre: { type: "boolean" },
            anexos: { type: "boolean" },
          },
        } as never,
      },
      async run(args) {
        const val = validarPergunta(args);
        if (typeof val === "string") return `erro: ${val}`;
        const err = await cb.perguntarUsuario(val);
        return err ? `erro: ${err}` : { text: "ok: pergunta enviada ao usuário.", encerrar: true };
      },
    },
    {
      tool: {
        name: "registrar_suposicao",
        description:
          "Registra uma suposição ou decisão técnica no registro do projeto sem interromper o usuário. Use para decisões técnicas que permitem seguir sem travar, informando custo_se_errado (baixo | medio | alto) e se muda_produto (true | false).",
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["tema", "suposicao", "motivo", "custo_se_errado", "muda_produto"],
          properties: {
            tema: { type: "string", description: "tema do catálogo (ex.: autenticacao, api-contrato, banco-dados, geral)" },
            suposicao: { type: "string", description: "o que foi assumido, em uma frase clara (até 400 caracteres)" },
            motivo: { type: "string", description: "por que esta escolha faz sentido (até 400 caracteres)" },
            custo_se_errado: { type: "string", enum: ["baixo", "medio", "alto"] },
            muda_produto: { type: "boolean", description: "true se muda algo visível ao usuário no produto" },
            alternativas: { type: "array", items: { type: "string" } },
            onde_vale: { type: "string" },
          },
        } as never,
      },
      async run(args) {
        const tema = asStr(args.tema).toLowerCase();
        const suposicao = asStr(args.suposicao);
        const motivo = asStr(args.motivo);
        const custo = args.custo_se_errado as CustoSeErrado;
        if (!tema || tema.length > 60) return "erro: tema precisa ter de 1 a 60 caracteres";
        if (!suposicao || suposicao.length > 400) return "erro: suposicao precisa ter de 1 a 400 caracteres";
        if (!motivo || motivo.length > 400) return "erro: motivo precisa ter de 1 a 400 caracteres";
        if (!CUSTOS_SET.has(custo)) return "erro: custo_se_errado precisa ser baixo, medio ou alto";
        if (typeof args.muda_produto !== "boolean") return "erro: muda_produto precisa ser true ou false";

        const alternativas = Array.isArray(args.alternativas)
          ? args.alternativas.map(asStr).filter(Boolean).slice(0, 6)
          : undefined;
        const ondeVale = asStr(args.onde_vale).slice(0, 120) || undefined;

        const err = await cb.registrarSuposicao({
          tema,
          suposicao,
          motivo,
          custoSeErrado: custo,
          mudaProduto: args.muda_produto,
          ...(alternativas?.length ? { alternativas } : {}),
          ...(ondeVale ? { ondeVale } : {}),
        });
        return err ? `erro: ${err}` : `ok: suposição registrada no tema "${tema}".`;
      },
    },
    {
      tool: {
        name: "abrir_tarefa",
        description:
          `Abre uma tarefa pontual (feature, ajuste, defeito ou refatoracao) SOMENTE quando nenhuma bancada do projeto cobre o pedido (ex.: ajuste pequeno no README) ou para enfileirar trabalho explícito numa bancada. Nunca abra tarefa em resposta a "${AVISO_DO_ARMES}".`,
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["titulo", "resumo", "tipo"],
          properties: {
            titulo: { type: "string", description: "título curto da tarefa (até 120 caracteres)" },
            resumo: { type: "string", description: "descrição objetiva do que fazer (até 2000 caracteres)" },
            tipo: { type: "string", enum: [...TIPOS_TAREFA_CHEFE] },
            bench: { type: "string", description: "id opcional da bancada associada" },
          },
        } as never,
      },
      async run(args) {
        const titulo = asStr(args.titulo);
        const resumo = typeof args.resumo === "string" ? args.resumo.trim() : "";
        const tipo = asStr(args.tipo);
        if (!titulo || titulo.length > 120) return "erro: titulo precisa ter de 1 a 120 caracteres";
        if (!resumo || resumo.length > 2000) return "erro: resumo precisa ter de 1 a 2000 caracteres";
        if (!TIPOS_TAREFA_SET.has(tipo)) {
          return `erro: tipo inválido (use ${TIPOS_TAREFA_CHEFE.join(", ")})`;
        }

        let bench: string | undefined;
        if (args.bench !== undefined && args.bench !== null && asStr(args.bench) !== "") {
          const vb = validarIdBancada(args.bench, cb.bancadasValidas);
          if (!vb.ok) return `erro: ${vb.erro}`;
          bench = vb.bench;
        }

        const err = await cb.abrirTarefa({
          titulo,
          resumo,
          tipo: tipo as TipoTarefaChefe,
          ...(bench ? { bench } : {}),
        });
        return err ? `erro: ${err}` : `ok: tarefa "${titulo}" (${tipo}) aberta.`;
      },
    },
    {
      tool: {
        name: "ler_entrega",
        description:
          "Somente leitura: devolve o último handoff estruturado de uma bancada (resumo, itens entregues, pendências, verificações, artefatos e suposições). Não lê arquivos de código nem caminhos arbitrários do disco.",
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["bench"],
          properties: {
            bench: {
              type: "string",
              description: "id da bancada cujo último handoff será lido (nunca um caminho de arquivo)",
            },
          },
        } as never,
      },
      async run(args) {
        const vb = validarIdBancada(args.bench, cb.bancadasValidas);
        if (!vb.ok) return `erro: ${vb.erro}`;
        const handoff = await cb.lerEntrega(vb.bench);
        if (!handoff) return `Sem entrega registrada para a bancada "${vb.bench}".`;
        return JSON.stringify(resumirHandoffSomenteLeitura(handoff));
      },
    },
  ];
}
