import type { ExtraTool } from "../core/extra-tool.js";
import { emDolares } from "../core/dinheiro.js";
import { PROJECT_SESSION_PREFIX } from "../core/store.js";
import type { ProjectRow } from "./store.js";

/**
 * O Armes (docs/API.md, "O Armes e os chefes de projeto"): quem fala nas conversas fora de projeto. Cada projeto tem o seu
 * chefe (src/projects/chefe.ts); o Armes conhece todos os projetos e fala com os chefes por estas ferramentas, somadas às
 * de sempre só nas conversas soltas.
 *
 * - Todas leem o estado que o app já tem, sem chamar modelo.
 * - `repassar_ao_chefe` é a única que age: abre um cartão, e só o Permitir da pessoa entrega o recado no chat do projeto.
 */

/** Conversa e gasto do antigo chat global, que os chats soltos substituíram: só em bancos de antes. */
export const GLOBAL_ID = "$global";
export const GLOBAL_SESSION_ID = `${PROJECT_SESSION_PREFIX}${GLOBAL_ID}:chat`;

const MAX_RECADO = 4000;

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

/** O que o Armes precisa do gerente de projetos: leitura, mais o recado permitido pela pessoa. */
export interface PortasDoArmes {
  projetos(): ProjectRow[];
  cartao(): CartaoProjeto[];
  pendencias(): PendenciaGlobal[];
  especialistas(): { nome: string; quandoUsar: string }[];
  /** estado do projeto e fim da conversa com o chefe, em texto */
  estadoDoChefe(pid: string): { nome: string; texto: string };
  usage(): { total: number; projects: { name: string; archived: boolean; total: number }[] };
  repassar(pid: string, texto: string): unknown;
}

const norm = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
/** `texto` contém `palavra` inteira (sem letra ou número colado antes ou depois), já normalizados. */
const temPalavra = (texto: string, palavra: string) =>
  !!palavra && new RegExp(`(^|[^a-z0-9])${palavra.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(texto);

/** Projetos que combinam com a referência: exato (id, pasta, nome) ou por palavra inteira. */
export function candidatos(projetos: readonly ProjectRow[], ref: unknown): ProjectRow[] {
  const cru = typeof ref === "string" ? ref.trim() : "";
  const t = norm(cru);
  if (!t) return [];
  const exato = projetos.filter((r) => r.id === cru || r.slug === t || norm(r.name) === t);
  return exato.length ? exato : projetos.filter((r) => temPalavra(norm(r.name), t) || temPalavra(t, norm(r.name)));
}

const objeto = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required }) as never;
const PROJETO = { type: "string", description: "nome ou id do projeto" };

export function ferramentasDoArmes(p: PortasDoArmes): ExtraTool[] {
  const achar = (ref: unknown): ProjectRow | string => {
    const c = candidatos(p.projetos(), ref);
    if (c.length === 1) return c[0];
    if (c.length > 1) return `erro: mais de um projeto combina com “${String(ref)}”: ${c.map((r) => r.name).join(", ")}. Pergunte ao usuário qual é.`;
    return `erro: projeto não encontrado (${String(ref ?? "")}). Use listar_projetos para ver os nomes.`;
  };
  const ler = (name: string, description: string, run: (a: Record<string, unknown>) => string, parameters = objeto({})): ExtraTool => ({
    tool: { name, description, parameters },
    run: async (a) => run(a),
  });
  return [
    ler("listar_projetos", "Lista os projetos do usuário no Armes, com o estado, o que espera por ele e o custo de cada um.", () => {
      const c = p.cartao().filter((x) => !x.arquivado);
      return c.length ? c.map((x) => `- ${x.nome} (${x.id}): ${x.estado}; ${emDolares(x.custo)}.`).join("\n") : "Nenhum projeto ainda.";
    }),
    ler(
      "consultar_chefe",
      "Vê como está um projeto pelo que o chefe dele já fez: estado, tarefas, pendências, custo e o fim da conversa. Só lê, e o chefe não é interrompido.",
      (a) => {
        const r = achar(a.projeto);
        return typeof r === "string" ? r : p.estadoDoChefe(r.id).texto;
      },
      objeto({ projeto: PROJETO }, ["projeto"]),
    ),
    ler("consultar_custos", "Quanto cada projeto e cada conversa custou até agora, e o total.", () => {
      const u = p.usage();
      return [`Custo total: ${emDolares(u.total)}.`, ...u.projects.filter((x) => !x.archived || x.total > 0).map((x) => `- ${x.name}: ${emDolares(x.total)}`)].join("\n");
    }),
    ler("o_que_espera_por_mim", "Tudo o que espera uma resposta do usuário, em todos os projetos e conversas.", () => {
      const itens = p.pendencias();
      if (!itens.length) return "Nada espera pelo usuário agora.";
      const porProjeto = new Map<string, PendenciaGlobal[]>();
      for (const it of itens) porProjeto.set(it.projetoNome, [...(porProjeto.get(it.projetoNome) ?? []), it]);
      return [...porProjeto].map(([nome, l]) => [`${nome}:`, ...l.map((it) => `- ${it.titulo}${it.detalhe ? ` (${clip(it.detalhe, 180)})` : ""}`)].join("\n")).join("\n");
    }),
    ler("listar_especialistas", "Os especialistas que qualquer chefe pode chamar, com o que cada um faz.", () => p.especialistas().map((e) => `- ${e.nome}: ${e.quandoUsar}`).join("\n") || "Nenhum especialista instalado."),
    {
      tool: {
        name: "repassar_ao_chefe",
        description: "Manda um recado ao chefe de um projeto, que começa a trabalhar nele no chat do projeto. O usuário vê o recado e precisa permitir. Escreva o recado completo: o chefe não vê esta conversa.",
        parameters: objeto({ projeto: PROJETO, texto: { type: "string", description: "o recado inteiro, com o contexto que o chefe precisa" } }, ["projeto", "texto"]),
      },
      run: async (a, ctx) => {
        const r = achar(a.projeto);
        if (typeof r === "string") return r;
        if (r.archived) return `erro: o projeto ${r.name} está arquivado; o usuário precisa restaurá-lo antes.`;
        const texto = typeof a.texto === "string" ? a.texto.trim() : "";
        if (!texto) return "erro: escreva o recado (texto).";
        if (texto.length > MAX_RECADO) return `erro: recado longo demais (máximo ${MAX_RECADO} caracteres).`;
        const { nome } = p.estadoDoChefe(r.id);
        // `command` é o que o cartão mostra: a pessoa lê o recado antes de permitir
        const ok = await ctx.autorizar({ projeto: r.id, command: `${nome}: “${texto}”` }, { action: "ask", reason: "o chefe do projeto começa a trabalhar nisso no chat dele", semCombinar: true });
        if (!ok.ok) return ok.erro ?? "erro: recusado";
        p.repassar(r.id, `Recado do Armes: ${texto}`);
        return `ok: recado entregue ao ${nome}. A resposta dele aparece no chat do projeto.`;
      },
    },
  ];
}
