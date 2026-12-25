import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { emDolares } from "../core/dinheiro.js";
import { DEVOLVER } from "./conversa.js";
import type { NoRegistro } from "./registro.js";

/**
 * Medição do chat simples em dois níveis (docs/PLANO-VERSAO-SIMPLES.md, seção 6):
 * - nível 1, o resultado final: cada tarefa num projeto novo, pelo chat, com o mesmo critério de acerto para qualquer fluxo;
 * - nível 2, cada agente: um conjunto pequeno de casos por agente (o principal pelo chat; os especialistas sozinhos).
 * Tudo sai do registro das delegações. Roda contra um servidor do Armes já de pé (demo ou modelo real).
 */

export type Chamada = (method: string, url: string, body?: unknown) => Promise<{ status: number; body: any }>;

export interface AlvoMedicao {
  call: Chamada;
  /** roda um especialista sozinho (ProjectManager.medirEspecialista) */
  medirEspecialista(pid: string, pedido: Record<string, unknown>): Promise<{ texto: string; raiz: string }>;
  /** pasta de um projeto pelo slug */
  pasta(slug: string): string;
  /** espera máxima por caso (ms) */
  limiteMs?: number;
}

export interface Preparo {
  arquivo: string;
  conteudo: string;
}

export interface CasoTarefa {
  id: string;
  pedido: string;
  preparar?: Preparo[];
  confere: { arquivo?: string; contem?: string; respostaContem?: string[] };
}

export interface CasoAgente {
  id: string;
  agente: string;
  /** pedido ao chat (principal) ou tarefa do especialista */
  pedido: string;
  pronto_quando?: string;
  /** tipo do projeto do caso (padrão: web); os especialistas de hardware só existem em projetos de hardware */
  tipo?: "web" | "mobile" | "hardware";
  preparar?: Preparo[];
  espera: {
    /** principal: devia delegar (true) ou fazer sozinho (false) */
    delegar?: boolean;
    estado?: "ok" | "parcial" | "falhou";
    resumoContem?: string[];
    /** os caminhos citados no resumo existem na pasta (o Explorador não inventa arquivo) */
    caminhosExistem?: boolean;
    /** Revisor: trechos dos defeitos plantados que o resumo precisa citar */
    defeitos?: string[];
    arquivo?: string;
    arquivoContem?: string;
    evidenciaValida?: boolean;
    /** Produto: no máximo tantas perguntas; o plano gravado contém estes trechos */
    maxPerguntas?: number;
    planoContem?: string[];
  };
}

export interface Casos {
  tarefas: CasoTarefa[];
  agentes: CasoAgente[];
}

export interface CustoPorAgente {
  [agente: string]: { custoUsd: number; turnos: number; vezes: number };
}

export interface ResultadoTarefa {
  id: string;
  certa: boolean;
  motivo?: string;
  custoUsd: number;
  porAgente: CustoPorAgente;
  interrupcoes: number;
  contextoPrincipalChars: number;
  delegacoes: { total: number; agentes: string[]; naoOk: number };
  ms: number;
}

export interface ResultadoAgente {
  id: string;
  agente: string;
  passou: boolean;
  falhas: string[];
  custoUsd: number;
  turnos: number;
  perguntas?: number;
  defeitosAchados?: number;
  defeitosPlantados?: number;
  ms: number;
}

export interface Relatorio {
  modo: string;
  quando: string;
  tarefas: ResultadoTarefa[];
  agentes: ResultadoAgente[];
}

const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

function preparar(dir: string, itens: Preparo[] = []) {
  for (const p of itens) {
    const abs = join(dir, p.arquivo);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, p.conteudo);
  }
}

async function novoProjeto(alvo: AlvoMedicao, nome: string, kind = "web") {
  const r = await alvo.call("POST", "/api/projects", { name: nome, kind, modo: "conversa", permissionMode: "autonomous" });
  if (r.status !== 201) throw new Error(`não criei o projeto: ${JSON.stringify(r.body)}`);
  return { id: r.body.id as string, dir: alvo.pasta(r.body.slug as string) };
}

/** Responde os cartões abertos pela opção recomendada (o usuário "padrão" da medição); conta as interrupções. */
async function responderCartoes(alvo: AlvoMedicao, pid: string, vistos: Set<string>, o: { devolverDepois?: number } = {}) {
  const v = (await alvo.call("GET", `/api/projects/${pid}`)).body;
  for (const m of v.messages as { id: string; ask?: { picked: string | null; opts: string[]; recomendada?: string } }[]) {
    if (!m.ask || m.ask.picked || vistos.has(m.id)) continue;
    vistos.add(m.id);
    const devolver = o.devolverDepois !== undefined && vistos.size > o.devolverDepois && m.ask.opts.includes(DEVOLVER);
    const opcao = devolver ? DEVOLVER : m.ask.recomendada && m.ask.recomendada !== DEVOLVER ? m.ask.recomendada : (m.ask.opts.find((x) => x !== DEVOLVER) ?? m.ask.opts[0]);
    await alvo.call("POST", `/api/projects/${pid}/decision`, { messageId: m.id, answer: opcao });
  }
  return v;
}

async function esperarLivre(alvo: AlvoMedicao, pid: string, vistos: Set<string>, o: { devolverDepois?: number; aposMensagens: number }) {
  const limite = alvo.limiteMs ?? 600_000;
  const t0 = Date.now();
  for (;;) {
    const v = await responderCartoes(alvo, pid, vistos, o);
    const abertos = (v.messages as { ask?: { picked: string | null } }[]).some((m) => m.ask && !m.ask.picked);
    if (!v.conversa?.ocupada && !abertos && v.messages.length > o.aposMensagens + 1) return v;
    if (Date.now() - t0 > limite) {
      await alvo.call("POST", `/api/projects/${pid}/stop`, {});
      throw new Error(`passou de ${Math.round(limite / 1000)} s`);
    }
    await espera(60);
  }
}

function somarPorAgente(nos: NoRegistro[]): CustoPorAgente {
  const out: CustoPorAgente = {};
  for (const n of nos) {
    const c = (out[n.agente] ??= { custoUsd: 0, turnos: 0, vezes: 0 });
    c.custoUsd += n.custoUsd;
    c.turnos += n.turnos;
    c.vezes++;
  }
  return out;
}

type NoArvore = NoRegistro & { filhos: NoArvore[] };
const planificar = (a: NoArvore[]): NoRegistro[] => a.flatMap((n) => [n, ...planificar(n.filhos)]);

/** Nível 1: cada tarefa num projeto novo, pelo chat. */
export async function medirTarefas(alvo: AlvoMedicao, tarefas: CasoTarefa[]): Promise<ResultadoTarefa[]> {
  const out: ResultadoTarefa[] = [];
  for (const t of tarefas) {
    const t0 = Date.now();
    const { id, dir } = await novoProjeto(alvo, `Medição ${t.id}`);
    preparar(dir, t.preparar);
    const vistos = new Set<string>();
    const antes = (await alvo.call("GET", `/api/projects/${id}`)).body.messages.length as number;
    let motivo: string | undefined;
    let resposta = "";
    try {
      await alvo.call("POST", `/api/projects/${id}/messages`, { text: t.pedido });
      const v = await esperarLivre(alvo, id, vistos, { aposMensagens: antes });
      resposta = (v.messages as { from: string; t: string; system?: boolean }[]).filter((m) => m.from === "ai" && !m.system).map((m) => m.t).join("\n");
    } catch (e) {
      motivo = (e as Error).message;
    }
    if (!motivo && t.confere.arquivo) {
      const abs = join(dir, t.confere.arquivo);
      if (!existsSync(abs)) motivo = `faltou ${t.confere.arquivo}`;
      else if (t.confere.contem && !readFileSync(abs, "utf8").includes(t.confere.contem)) motivo = `${t.confere.arquivo} sem “${t.confere.contem}”`;
    }
    if (!motivo) for (const c of t.confere.respostaContem ?? []) if (!resposta.includes(c)) motivo = `resposta sem “${c}”`;
    const arvore = (await alvo.call("GET", `/api/projects/${id}/delegacoes`)).body.arvore as NoArvore[];
    const nos = planificar(arvore);
    const filhos = nos.filter((n) => n.pai);
    const hist = (await alvo.call("GET", `/api/projects/${id}/delegacoes`)).body.historicoChars as number | undefined;
    out.push({
      id: t.id,
      certa: !motivo,
      ...(motivo ? { motivo } : {}),
      custoUsd: nos.reduce((s, n) => s + n.custoUsd, 0),
      porAgente: somarPorAgente(nos),
      interrupcoes: vistos.size,
      contextoPrincipalChars: hist ?? 0,
      delegacoes: { total: filhos.length, agentes: filhos.map((f) => f.agente), naoOk: filhos.filter((f) => f.estado !== "ok").length },
      ms: Date.now() - t0,
    });
  }
  return out;
}

/** Caminhos com cara de arquivo citados num texto (a/b.ts, src/x.js:12). */
export function caminhosCitados(texto: string): string[] {
  return [...new Set([...texto.matchAll(/(?:^|[\s`(“"'])((?:[\w.-]+\/)+[\w.-]+\.[a-z0-9]{1,5})(?::\d+)?/gi)].map((m) => m[1]))];
}

/** Nível 2: cada agente com o seu conjunto de casos. */
export async function medirAgentes(alvo: AlvoMedicao, casos: CasoAgente[]): Promise<ResultadoAgente[]> {
  const out: ResultadoAgente[] = [];
  for (const c of casos) {
    const t0 = Date.now();
    const { id, dir } = await novoProjeto(alvo, `Medição ${c.id}`, c.tipo);
    preparar(dir, c.preparar);
    const falhas: string[] = [];
    const vistos = new Set<string>();
    let no: NoArvore | undefined;
    try {
      if (c.agente === "principal") {
        const antes = (await alvo.call("GET", `/api/projects/${id}`)).body.messages.length as number;
        await alvo.call("POST", `/api/projects/${id}/messages`, { text: c.pedido });
        await esperarLivre(alvo, id, vistos, { aposMensagens: antes });
        no = ((await alvo.call("GET", `/api/projects/${id}/delegacoes`)).body.arvore as NoArvore[])[0];
        if (c.espera.delegar !== undefined && (no?.filhos.length ?? 0) > 0 !== c.espera.delegar) falhas.push(c.espera.delegar ? "devia delegar e fez sozinho" : "devia fazer sozinho e delegou");
      } else {
        // o especialista roda sozinho; os cartões dele (conversa direta) são respondidos enquanto isso
        let fim = false;
        const respondendo = (async () => {
          while (!fim) {
            await responderCartoes(alvo, id, vistos, { ...(c.espera.maxPerguntas !== undefined ? { devolverDepois: c.espera.maxPerguntas + 2 } : {}) });
            await espera(60);
          }
        })();
        const limite = new Promise<never>((_, falha) => setTimeout(() => falha(new Error("passou do tempo")), alvo.limiteMs ?? 600_000));
        const r = await Promise.race([alvo.medirEspecialista(id, { agente: c.agente, tarefa: c.pedido, pronto_quando: c.pronto_quando ?? "entrega com o resultado e como conferiu" }), limite]).finally(() => (fim = true));
        await respondendo;
        const raiz = ((await alvo.call("GET", `/api/projects/${id}/delegacoes`)).body.arvore as NoArvore[]).find((n) => n.id === r.raiz);
        no = raiz?.filhos[0];
      }
    } catch (e) {
      falhas.push((e as Error).message);
    }
    const entrega = (no?.entrega ?? {}) as { estado?: string; resumo?: string; arquivos?: string[]; evidenciasValidas?: unknown[]; resposta?: string };
    const resumo = String(entrega.resumo ?? entrega.resposta ?? "");
    const e = c.espera;
    if (c.agente !== "principal" && !no) falhas.push("o especialista não rodou");
    if (e.estado && no?.estado !== e.estado) falhas.push(`estado ${no?.estado ?? "—"} (esperado ${e.estado})`);
    for (const x of e.resumoContem ?? []) if (!resumo.includes(x)) falhas.push(`resumo sem “${x}”`);
    if (e.caminhosExistem) for (const p of caminhosCitados(resumo)) if (!existsSync(join(dir, p))) falhas.push(`citou um arquivo que não existe: ${p}`);
    let achados: number | undefined;
    if (e.defeitos) {
      achados = e.defeitos.filter((d) => resumo.includes(d)).length;
      if (achados < e.defeitos.length) falhas.push(`achou ${achados} de ${e.defeitos.length} defeitos plantados`);
    }
    if (e.arquivo) {
      const abs = join(dir, e.arquivo);
      if (!existsSync(abs)) falhas.push(`faltou ${e.arquivo}`);
      else if (e.arquivoContem && !readFileSync(abs, "utf8").includes(e.arquivoContem)) falhas.push(`${e.arquivo} sem “${e.arquivoContem}”`);
    }
    if (e.evidenciaValida && !(entrega.evidenciasValidas?.length ?? 0)) falhas.push("entrega sem evidência que confere");
    if (e.maxPerguntas !== undefined && vistos.size > e.maxPerguntas) falhas.push(`${vistos.size} perguntas (máximo ${e.maxPerguntas})`);
    for (const x of e.planoContem ?? []) {
      const planos = ["plano/produto.md", ...(entrega.arquivos ?? [])].map((p) => join(dir, p)).filter((p) => existsSync(p));
      if (!planos.some((p) => readFileSync(p, "utf8").includes(x))) falhas.push(`plano sem “${x}”`);
    }
    out.push({
      id: c.id,
      agente: c.agente,
      passou: !falhas.length,
      falhas,
      custoUsd: no ? planificar([no]).reduce((s, n) => s + n.custoUsd, 0) : 0,
      turnos: no?.turnos ?? 0,
      ...(e.maxPerguntas !== undefined || vistos.size ? { perguntas: vistos.size } : {}),
      ...(achados !== undefined ? { defeitosAchados: achados, defeitosPlantados: e.defeitos!.length } : {}),
      ms: Date.now() - t0,
    });
  }
  return out;
}

/** Relatório em markdown (o mesmo formato para demo e modelo real). */
export function relatorioMarkdown(r: Relatorio): string {
  const certas = r.tarefas.filter((t) => t.certa).length;
  const custo = r.tarefas.reduce((s, t) => s + t.custoUsd, 0);
  const linhasT = r.tarefas.map(
    (t) =>
      `| ${t.id} | ${t.certa ? "sim" : `não (${t.motivo})`} | ${emDolares(t.custoUsd)} | ${Object.entries(t.porAgente)
        .map(([a, c]) => `${a} ${emDolares(c.custoUsd)}`)
        .join(", ")} | ${t.interrupcoes} | ${t.contextoPrincipalChars} | ${t.delegacoes.total}${t.delegacoes.total ? ` (${t.delegacoes.agentes.join(", ")}; ${t.delegacoes.naoOk} sem ok)` : ""} |`,
  );
  const porAgente = new Map<string, ResultadoAgente[]>();
  for (const a of r.agentes) porAgente.set(a.agente, [...(porAgente.get(a.agente) ?? []), a]);
  const linhasA = r.agentes.map((a) => `| ${a.agente} | ${a.id} | ${a.passou ? "passou" : "não"} | ${a.falhas.join("; ") || "—"} | ${emDolares(a.custoUsd)} | ${a.turnos}${a.perguntas !== undefined ? ` | ${a.perguntas}` : " | —"} |`);
  return [
    `# Medição do chat simples (${r.modo})`,
    "",
    `Rodada em ${r.quando}. Critérios: docs/PLANO-VERSAO-SIMPLES.md, seção 6.${r.modo === "demo" ? " **Modo demo:** os agentes seguem roteiros fixos, então os números medem a régua, não a qualidade dos modelos." : ""}`,
    "",
    "## Nível 1: resultado final",
    "",
    `Tarefas certas: **${certas} de ${r.tarefas.length}**. Custo total: **${emDolares(custo)}**.`,
    "",
    "| Tarefa | Certa | Custo | Por agente | Interrupções | Contexto do principal (caracteres) | Delegações |",
    "|---|---|---|---|---|---|---|",
    ...linhasT,
    "",
    "## Nível 2: cada agente",
    "",
    ...[...porAgente.entries()].map(([ag, l]) => `- ${ag}: ${l.filter((x) => x.passou).length} de ${l.length} casos`),
    "",
    "| Agente | Caso | Resultado | Falhas | Custo | Turnos | Perguntas |",
    "|---|---|---|---|---|---|---|",
    ...linhasA,
    "",
  ].join("\n");
}
