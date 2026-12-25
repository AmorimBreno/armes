import type { AssistantMessage, Context, ImageContent, Message, Tool, ToolCall } from "@earendil-works/pi-ai";
import { abortableSleep, backoffMs } from "../providers/chain.js";
import { classifyFailure, isConnectivityFailure } from "../providers/failure.js";
import { ProviderError } from "../providers/types.js";
import { est } from "./tokens.js";

/**
 * Loop de agente com ferramentas (gather-act-verify), assíncrono e com ganchos. É o mesmo loop do bench
 * (`runLive` em live.ts é um invólucro fino sobre ele) e o que o app usa nos nós `task` com `tools` (L1).
 *
 * O loop não conhece provedor nem permissões: o modelo vem de um `TurnDriver` (pi-ai real, provedor falso
 * do modo demo ou roteiro de teste) e cada ferramenta é executada pelo gancho `exec` (no app: Workspace com
 * política, pedido de aprovação e auditoria).
 */

/** Tokens e custo de um turno. `input` = só o que não veio do cache (convenção do pi-ai). */
export interface TurnUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  costUsd: number;
  /** tokens ou custo estimados (ex.: turno interrompido sem contagem do provedor) */
  estimated?: boolean;
  /** de onde veio `costUsd` */
  costSource?: "provider" | "table" | "catalog" | "estimated";
}

export interface TurnResult {
  message: AssistantMessage;
  usage: TurnUsage;
}

/** Um pedido ao modelo com o contexto inteiro (system, ferramentas, histórico). */
export interface TurnDriver {
  /** id do modelo, para exibir */
  readonly model: string;
  turn(ctx: Context, o: { signal?: AbortSignal; onDelta?: (text: string) => void; onActivity?: () => void }): Promise<TurnResult>;
}

export interface AgentLoopOptions {
  system: string;
  /** primeira mensagem do usuário */
  prompt: string;
  tools: Tool[];
  maxTurns: number;
  maxUsd: number;
  /** para quando as últimas N falhas do bash são iguais; 0 = desliga */
  repeatWindow: number;
  /** trunca saídas de bash maiores que isto (caracteres) antes de devolver ao modelo; 0 = desliga */
  truncateChars: number;
  /** poda resultados de ferramentas mais velhos que N turnos quando o contexto passa de pruneAboveTokens; 0 = desliga */
  pruneKeep: number;
  pruneAboveTokens: number;
  /** bloco dinâmico no fim do histórico (estável para cache) em vez de no início do sistema */
  stablePrefix: boolean;
  /** bloco dinâmico por turno (o bench usa um sintético); ausente = sem bloco, e `undefined` = nada a dizer neste turno */
  dynamic?: (turn: number) => string | undefined;
  /** regra de parada: ao tentar encerrar com arquivo alterado e não testado, último bash falho ou sem nenhuma ferramenta usada, devolve o turno ao agente (máx. N vezes); 0/ausente = desliga */
  verifyBeforeStop?: number;
  /** false = verifyBeforeStop não exige ter gravado arquivo (nós do app que podem só responder); padrão true, como no bench */
  requireWrite?: boolean;
  /** muda o critério de verifyBeforeStop: só vale como verificado o último comando de teste, rodado depois da última edição, que passou (recusa e tempo esgotado são falha) */
  verifyResult?: boolean;
  /** ao tentar encerrar sem ter escrito nenhuma verificação própria (script fora de src/ e test/, ou bash com script embutido), devolve o turno ao agente (máx. N vezes); 0/ausente = desliga */
  requireOwnCheck?: number;
  /** injeta a cada turno uma mensagem curta com o orçamento (US$ e turnos) restante, como o Claude Code */
  showBudget?: boolean;
  signal?: AbortSignal;
  /** repetições de um turno que falhou por infraestrutura (padrão 3; 0 = desliga) */
  maxRetries?: number;
  /** primeira espera entre repetições (padrão 5 s, dobra até 60 s, com variação) */
  retryBaseMs?: number;
  /** sem nenhum evento do stream por tanto tempo (ms), o turno é abortado e tratado como falha de infraestrutura (repete); padrão 180000, 0 = desliga */
  idleTimeoutMs?: number;
  /** retoma de um checkpoint: histórico completo até o fim do último turno e o índice do próximo turno */
  resume?: { messages: Message[]; turn: number };
  /**
   * ferramentas que podem rodar ao mesmo tempo quando o modelo pede várias no mesmo turno (ex.: `delegar`): as chamadas
   * com esses nomes começam juntas e os resultados entram no histórico na ordem pedida. As demais seguem em fila.
   */
  parallelTools?: string[];
  /** fila offline: se as tentativas acabam por falha de conectividade, o laço PAUSA (não falha) e consulta esta sonda até a rede voltar; ausente = desliga */
  onlineProbe?: () => Promise<boolean>;
  /** quanto esperar a rede voltar antes de desistir (padrão 30 min) */
  offlineMaxMs?: number;
  /** intervalo entre sondagens (padrão 5 s, dobra até 30 s) */
  offlinePollMs?: number;
}

/**
 * Resultado rico de uma ferramenta: texto, imagens (vão ao modelo junto do texto, ex.: ver_imagem) e `encerrar`, que
 * termina a execução logo depois deste turno de ferramentas (ex.: perguntar ao usuário: a resposta começa outra execução).
 */
export interface ToolOutput {
  text: string;
  images?: ImageContent[];
  encerrar?: boolean;
  /** se true junto com `encerrar`, aplica verifyBeforeStop/review quando houver arquivos alterados não verificados (INC-20) */
  verificarAntesDeEncerrar?: boolean;
  /** quem chama roda a conferência por conta própria (`review`): o pedido de "rode os testes" vale uma vez só na execução */
  cutucarUmaVez?: boolean;
}

export interface AgentLoopHooks {
  /** executa uma ferramenta e devolve o texto que volta ao modelo (ou um ToolOutput com imagens ou encerrar) */
  exec(call: ToolCall, signal?: AbortSignal): Promise<string | ToolOutput>;
  /** checagem externa antes de cada turno (regras globais, orçamento do ramo): motivo para parar ou null */
  check?(): string | null;
  /** depois de cada turno pago; pode devolver um motivo para parar (ex.: saídas repetidas) */
  onTurn?(t: { turn: number; message: AssistantMessage; usage: TurnUsage }): string | null | void;
  onDelta?(text: string): void;
  /** grava a saída completa de um bash truncado e devolve o caminho */
  spill?(output: string): string;
  /** chamado quando o agente vai encerrar; um texto devolve o turno ao agente */
  review?(): Promise<string | null>;
  /** antes de esperar para repetir um turno que falhou */
  onRetry?(info: { attempt: number; waitMs: number; error: string }): void;
  /** o laço pausou por falta de rede (`waiting: true`) ou voltou (`waiting: false`) */
  onOffline?(info: { waiting: boolean; error?: string; waitedMs?: number }): void;
  onToolStart?(call: ToolCall): void;
  onToolEnd?(call: ToolCall, output: string, ms: number): void;
  /** fim de cada turno completo (modelo e ferramentas já no histórico); `turn` é o índice do próximo turno. Serve para gravar o checkpoint. */
  onCheckpoint?(s: { turn: number; messages: Message[] }): void;
}

export type AgentLoopStatus = "done" | "stopped" | "aborted";

export interface AgentLoopResult {
  status: AgentLoopStatus;
  /** "concluiu", "maxTurns", "orçamento", "sem progresso (mesma falha repetida)", "interrompido" ou o motivo de `check`/`onTurn` */
  stopReason: string;
  /** texto da última resposta do modelo */
  text: string;
  turns: number;
  toolCalls: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  costUsd: number;
  estimated: boolean;
  wallMs: number;
  prunedResults: number;
  truncatedResults: number;
  /** turnos repetidos por falha de infraestrutura */
  apiRetries: number;
  /** custo das tentativas que falharam; fica fora de `costUsd` */
  apiErrorCostUsd: number;
  /** histórico completo no fim (para continuar a conversa numa próxima execução) */
  messages?: Message[];
}

/** O laço desistiu por erro do provedor. `partial` guarda o que já tinha sido gasto. */
export class AgentLoopError extends Error {
  constructor(message: string, readonly partial: AgentLoopResult, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = "AgentLoopError";
  }
}

/** quantas vezes seguidas o laço pede para continuar uma resposta cortada no limite de saída */
export const MAX_CONTINUACOES = 3;
const CHAMADA_CORTADA =
  "erro: a sua resposta foi cortada no limite de saída e esta chamada ficou incompleta; nada foi executado. Refaça em partes menores (por exemplo, grave o arquivo em pedaços).";
/** quantos turnos antes do limite o agente recebe o aviso para fechar o trabalho */
export const AVISO_TURNOS = 5;
const SCRATCH = /(^|\/)\.scratch\//;
const TEST_CMD = /(^|[\s;&|(])(node(?!\s+(-v\b|--version))(\.exe)?\s|tsx\s|npm\s+(test|t|run)\b|npx\s+(jest|vitest|tsx)|pytest\b|python3?\s|go\s+test|cargo\s+test)/;
const EDIT_CMD = /(>\s*|\btee\s+(-a\s+)?|\bsed\s+-i\b[^|;&]*\s)["']?(\.\/)?(src|test)\//;
/** Tira o corpo dos here-docs, que não é comando. */
const noHeredoc = (c: string) => c.replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, "$3");

/** Resultado de um bash de teste: recusa, tempo esgotado, saída diferente de 0 ou falha impressa contam como falha. */
export const testPassed = (out: string) =>
  !/^erro:/.test(out) && !/\[tempo esgotado\]|\[interrompido\]|\[exit (?!0\])/.test(out) &&
  !/\b(\d*[1-9]\d* failed|FAILED|FAIL\b|Traceback|AssertionError|panic:)|(#|ℹ) fail [1-9]/.test(out);

const textOf = (m: AssistantMessage) => m.content.map((c) => (c.type === "text" ? c.text : "")).join("");

/**
 * Um turno do modelo, repetido quando a falha é de infraestrutura. A tentativa que falhou não entra no
 * histórico. Devolve null se o usuário interromper durante a espera. Se parte do texto já foi para a tela,
 * não repete (duplicaria a saída), como em providers/chain.ts.
 */
async function callModel(driver: TurnDriver, ctx: Context, o: AgentLoopOptions, h: AgentLoopHooks, r: AgentLoopResult): Promise<TurnResult | null> {
  const max = o.maxRetries ?? 3;
  const baseMs = o.retryBaseMs ?? 5000;
  for (let attempt = 1; ; attempt++) {
    let streamed = false;
    const onDelta = h.onDelta && ((d: string) => { streamed = true; h.onDelta!(d); });
    let error: string, infra: boolean, retryAfterMs: number | undefined, cause: unknown;
    const idleMs = o.idleTimeoutMs ?? 180_000;
    const inner = new AbortController();
    const onOuterAbort = () => inner.abort();
    o.signal?.addEventListener("abort", onOuterAbort, { once: true });
    let idled = false, timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      if (!idleMs) return;
      clearTimeout(timer);
      timer = setTimeout(() => { idled = true; inner.abort(); }, idleMs);
    };
    arm();
    try {
      const res = await driver.turn(ctx, { signal: inner.signal, onDelta, onActivity: arm });
      if (idled && !o.signal?.aborted) {
        r.apiErrorCostUsd += res.usage.costUsd;
        throw new Error(`timeout: sem resposta do modelo em ${Math.round(idleMs / 1000)} s`);
      }
      if (res.message.stopReason !== "error" || o.signal?.aborted) return res;
      r.apiErrorCostUsd += res.usage.costUsd;
      error = res.message.errorMessage ?? "erro do provedor";
      infra = classifyFailure(error) === "infra";
    } catch (err) {
      if (o.signal?.aborted) throw err;
      cause = err;
      if (idled && !(err instanceof Error && /^timeout:/.test(err.message))) err = new Error(`timeout: sem resposta do modelo em ${Math.round(idleMs / 1000)} s`);
      error = err instanceof Error ? err.message : String(err);
      if (err instanceof ProviderError) {
        r.apiErrorCostUsd += err.usage?.costUsd ?? 0;
        retryAfterMs = err.retryAfterMs;
        infra = err.retryable || classifyFailure(error, err.status) === "infra";
      } else infra = classifyFailure(error) === "infra";
    } finally {
      clearTimeout(timer);
      o.signal?.removeEventListener("abort", onOuterAbort);
    }
    if (infra && !streamed && attempt > max && o.onlineProbe && isConnectivityFailure(error)) {
      const back = await waitOnline(o, h, error);
      if (back === "aborted") return null;
      if (back === "online") { attempt = 0; continue; }
    }
    if (!infra || streamed || attempt > max) throw new AgentLoopError(error, r, cause);
    const waitMs = backoffMs(attempt, { attempts: max, baseMs, maxMs: 60_000 }, retryAfterMs);
    r.apiRetries++;
    h.onRetry?.({ attempt, waitMs, error });
    try { await abortableSleep(waitMs, o.signal); } catch { return null; }
  }
}

/** Fila offline: espera a sonda dizer que a rede voltou. Devolve "online", "aborted" ou "timeout". */
async function waitOnline(o: AgentLoopOptions, h: AgentLoopHooks, error: string): Promise<"online" | "aborted" | "timeout"> {
  const maxMs = o.offlineMaxMs ?? 30 * 60_000;
  let poll = o.offlinePollMs ?? 5000;
  const t0 = Date.now();
  h.onOffline?.({ waiting: true, error });
  while (Date.now() - t0 < maxMs) {
    try { await abortableSleep(poll, o.signal); } catch { return "aborted"; }
    if (o.signal?.aborted) return "aborted";
    if (await o.onlineProbe!().catch(() => false)) { h.onOffline?.({ waiting: false, waitedMs: Date.now() - t0 }); return "online"; }
    poll = Math.min(poll * 2, 30_000);
  }
  return "timeout";
}

export async function runAgentLoop(driver: TurnDriver, o: AgentLoopOptions, h: AgentLoopHooks): Promise<AgentLoopResult> {
  const msgs: Message[] = o.resume ? [...o.resume.messages] : [{ role: "user", content: o.prompt, timestamp: Date.now() }];
  const r: AgentLoopResult = {
    status: "done", stopReason: "", text: "", turns: 0, toolCalls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0,
    estimated: false, wallMs: 0, prunedResults: 0, truncatedResults: 0, apiRetries: 0, apiErrorCostUsd: 0,
  };
  const recent: string[] = [];
  const t0 = Date.now();
  const age = new Map<number, number>();
  let dirty = false, lastBashFailed = false, nudges = 0, cutucou = false, wrote = false, ownCheck = false, ownNudges = 0;
  let lastTest: boolean | null = null;
  // texto das respostas cortadas em sequência: a continuação é emendada nele
  let parcial = "", cortes = 0;
  const stop = (status: AgentLoopStatus, why: string) => { r.status = status; r.stopReason = why; };
  for (let turn = o.resume?.turn ?? 0; ; turn++) {
    if (o.signal?.aborted) { stop("aborted", "interrompido"); break; }
    if (turn >= o.maxTurns) { stop("stopped", "maxTurns"); break; }
    if (r.costUsd >= o.maxUsd) { stop("stopped", "orçamento"); break; }
    const why = h.check?.();
    if (why) { stop("stopped", why); break; }
    // montagem do pedido: prefixo estável (sistema + ferramentas + histórico), bloco dinâmico no fim
    // perto do limite: avisa uma vez para o agente fechar e entregar, em vez de parar no meio de um refinamento
    if (o.maxTurns >= 12 && turn === o.maxTurns - AVISO_TURNOS)
      msgs.push({ role: "user", content: `[turnos] Restam ${AVISO_TURNOS} turnos de ${o.maxTurns}. Feche o trabalho agora: grave o que falta e entregue (apresente e conclua, se for o caso). Não comece refinamentos novos.`, timestamp: Date.now() });
    if (o.showBudget) msgs.push({ role: "user", content: `[orçamento] gasto US$ ${r.costUsd.toFixed(3)} de US$ ${o.maxUsd.toFixed(2)} (restam US$ ${Math.max(0, o.maxUsd - r.costUsd).toFixed(3)}); turno ${turn + 1} de ${o.maxTurns}. Use o que sobrar para verificar bem antes de entregar.`, timestamp: Date.now() });
    const dyn = o.dynamic?.(turn);
    // Causa raiz do cacheRead=0 (9 execuções reais: cacheWrite alto, cacheRead 0 em todas): o pi-ai põe o
    // breakpoint de cache na ÚLTIMA mensagem. Com o bloco dinâmico como mensagem avulsa só neste pedido, o
    // breakpoint caía num trecho que nunca se repete (só custava escrita). Agora o bloco entra no histórico de
    // forma permanente: o pedido N+1 começa com os mesmos bytes do pedido N e o breakpoint é reaproveitado.
    if (dyn !== undefined && o.stablePrefix) msgs.push({ role: "user", content: dyn, timestamp: Date.now() });
    const ctx: Context = dyn !== undefined && !o.stablePrefix
      ? { systemPrompt: `${dyn}\n${o.system}`, tools: o.tools, messages: msgs }
      : { systemPrompt: o.system, tools: o.tools, messages: msgs };
    const res = await callModel(driver, ctx, o, h, r);
    if (!res) { stop("aborted", "interrompido"); break; }
    const { message: a, usage: u } = res;
    const aborted = a.stopReason === "aborted" || !!o.signal?.aborted;
    r.turns++; r.input += u.input; r.output += u.output; r.cacheRead += u.cacheRead; r.cacheWrite += u.cacheWrite; r.costUsd += u.costUsd;
    if (u.estimated) r.estimated = true;
    const calls = a.content.filter((c): c is ToolCall => c.type === "toolCall");
    const cortada = a.stopReason === "length";
    const text = textOf(a);
    if (text.trim()) r.text = parcial + text;
    parcial = cortada && !calls.length ? parcial + text : "";
    if (!parcial && !cortada) cortes = 0;
    const after = h.onTurn?.({ turn, message: a, usage: u });
    if (aborted) { stop("aborted", "interrompido"); break; }
    msgs.push(a);
    if (cortada && !calls.length) {
      if (cortes >= MAX_CONTINUACOES) { stop("stopped", "resposta cortada no limite de saída"); break; }
      cortes++;
      // só raciocínio, sem texto: não há o que continuar e uma fala vazia no histórico pode ser recusada
      if (!text.trim()) msgs.pop();
      msgs.push({ role: "user", content: "[Armes] A sua resposta foi cortada no limite de saída. Continue exatamente de onde parou, sem repetir o que já escreveu. Se ia chamar uma ferramenta, chame agora, em partes menores.", timestamp: Date.now() });
      continue;
    }
    // a chamada em que o texto foi cortado é sempre o último bloco: os argumentos dela podem estar pela metade
    const ultimo = a.content[a.content.length - 1];
    const incompleta = cortada && ultimo?.type === "toolCall" ? ultimo : undefined;
    if (!calls.length) {
      const pending = o.verifyResult ? lastTest === null : dirty;
      if (o.verifyBeforeStop && nudges < o.verifyBeforeStop && (pending || (o.verifyResult ? lastTest === false : lastBashFailed) || (o.requireWrite !== false && !wrote))) {
        nudges++;
        msgs.push({ role: "user", content: !wrote
          ? "Você ainda não gravou nenhum arquivo, então nada foi implementado no diretório. Use as ferramentas para gravar a solução (write_file ou edit_file) e rodar os testes."
          : pending ? "Você alterou arquivos depois do último comando. Antes de encerrar, rode os testes (ou o comando de verificação do projeto) e confirme o resultado; se falhar, corrija e rode de novo."
          : "O último comando terminou com erro. Não encerre ainda: leia a saída, corrija a causa e rode de novo até passar.", timestamp: Date.now() });
        continue;
      }
      if (o.requireOwnCheck && ownNudges < o.requireOwnCheck && !ownCheck) {
        ownNudges++;
        msgs.push({ role: "user", content: "Antes de encerrar, verifique por conta própria: o teste visível não cobre tudo. Escreva um script de verificação seu (fora de src/ e de test/, por exemplo em /tmp), com um oráculo local quando existir (o comportamento nativo do Node/JS, node:sqlite, uma versão por força bruta) e comparações em muitos casos, inclusive de borda e aleatórios, rode e corrija as divergências. Só então encerre.", timestamp: Date.now() });
        continue;
      }
      const feedback = await h.review?.().catch((e) => {
        // o verificador desistiu por erro do provedor: o gasto do agente não pode se perder
        if (!(e instanceof AgentLoopError)) throw e;
        r.apiErrorCostUsd += e.partial.costUsd + e.partial.apiErrorCostUsd;
        throw new AgentLoopError(e.message, r, e);
      });
      if (feedback) {
        lastTest = null; dirty = true; nudges = 0;
        msgs.push({ role: "user", content: feedback, timestamp: Date.now() });
        continue;
      }
      stop("done", "concluiu"); break;
    }
    if (after) { stop("stopped", after); break; }
    let failedSig = "";
    let encerrar = false;
    let encerrarVerificar = false;
    let umaVez = false;
    // chamadas paralelas: começam todas agora; o laço abaixo só espera o resultado de cada uma, na ordem
    const par = new Set(o.parallelTools ?? []);
    const adiantadas = new Map<ToolCall, { ts: number; p: Promise<string | ToolOutput> }>();
    if (par.size && calls.filter((c) => par.has(c.name)).length > 1 && !o.signal?.aborted) {
      for (const c of calls) {
        if (!par.has(c.name) || c === incompleta) continue;
        h.onToolStart?.(c);
        adiantadas.set(c, { ts: Date.now(), p: h.exec(c, o.signal).catch((e) => `erro: ${e instanceof Error ? e.message : String(e)}`) });
      }
    }
    for (const c of calls) {
      if (o.signal?.aborted && !adiantadas.has(c)) break;
      r.toolCalls++;
      if (c === incompleta) {
        h.onToolStart?.(c);
        h.onToolEnd?.(c, CHAMADA_CORTADA, 0);
        msgs.push({ role: "toolResult", toolCallId: c.id, toolName: c.name, content: [{ type: "text", text: CHAMADA_CORTADA }], isError: false, timestamp: Date.now() });
        age.set(msgs.length - 1, turn);
        continue;
      }
      const ad = adiantadas.get(c);
      if (!ad) h.onToolStart?.(c);
      const ts = ad?.ts ?? Date.now();
      const got = ad ? await ad.p : await h.exec(c, o.signal);
      const rich = typeof got === "string" ? undefined : got;
      let out = typeof got === "string" ? got : got.text;
      if (rich?.encerrar) {
        encerrar = true;
        if (rich.verificarAntesDeEncerrar) encerrarVerificar = true;
        if (rich.cutucarUmaVez) umaVez = true;
      }
      h.onToolEnd?.(c, out, Date.now() - ts);
      if (o.verifyResult) {
        const { path = "", command = "" } = c.arguments as { path?: string; command?: string };
        if ((c.name === "write_file" || c.name === "edit_file") && out.startsWith("ok:") && !SCRATCH.test(String(path).split("\\").join("/"))) { lastTest = null; wrote = true; }
        if (c.name === "bash") {
          const cmd = noHeredoc(String(command));
          if (EDIT_CMD.test(cmd)) { lastTest = null; wrote = true; }
          if (TEST_CMD.test(cmd)) lastTest = testPassed(out);
        }
      }
      if (c.name === "write_file" || c.name === "edit_file") { dirty = true; if (!o.verifyResult) wrote = true; if (!/^(\.\/)?(src|test)\//.test(String((c.arguments as { path?: string }).path ?? "").split("\\").join("/"))) ownCheck = true; }
      if (c.name === "bash" && /<<|node\s+-e|python3?\s+-c|\/tmp\//.test(String((c.arguments as { command?: string }).command ?? ""))) ownCheck = true;
      if (c.name === "bash") { dirty = false; lastBashFailed = /\[exit [1-9]/.test(out) || /\b(\d+ failed|FAILED|FAIL\b|# fail [1-9]|Tests:\s+\d+ failed|error(\[E\d+\])?:|Traceback|AssertionError|panic:)/.test(out); }
      if (c.name === "bash") failedSig = /\[exit [1-9]/.test(out) ? out.slice(-300).replace(/\d+\.\d+/g, "N") : "";
      if (o.truncateChars && c.name === "bash" && out.length > o.truncateChars) {
        const k = Math.floor(o.truncateChars * 0.45);
        const file = h.spill?.(out);
        out = `${out.slice(0, k)}\n... [${out.length - 2 * k} caracteres omitidos${file ? `; saída completa em ${file}` : ""}] ...\n${out.slice(-k)}`;
        r.truncatedResults++;
      }
      msgs.push({ role: "toolResult", toolCallId: c.id, toolName: c.name, content: [{ type: "text", text: out }, ...(rich?.images ?? [])], isError: false, timestamp: Date.now() });
      age.set(msgs.length - 1, turn);
    }
    if (o.signal?.aborted) { stop("aborted", "interrompido"); break; }
    // a ferramenta pediu para encerrar (ex.: perguntou ao usuário ou concluiu a fase)
    if (encerrar) {
      if (encerrarVerificar) {
        const pending = o.verifyResult ? lastTest === null : dirty;
        const failed = o.verifyResult ? lastTest === false : lastBashFailed;
        if (o.verifyBeforeStop && (umaVez ? !cutucou : nudges < o.verifyBeforeStop) && (pending || failed)) {
          nudges++;
          cutucou = true;
          msgs.push({
            role: "user",
            content: pending
              ? "Você alterou arquivos depois do último comando. Antes de encerrar, rode os testes (ou o comando de verificação do projeto) e confirme o resultado; se falhar, corrija e rode de novo."
              : "O último comando terminou com erro. Não encerre ainda: leia a saída, corrija a causa e rode de novo até passar.",
            timestamp: Date.now(),
          });
          h.onCheckpoint?.({ turn: turn + 1, messages: msgs });
          continue;
        }
        const feedback = await h.review?.().catch((e) => {
          if (!(e instanceof AgentLoopError)) throw e;
          r.apiErrorCostUsd += e.partial.costUsd + e.partial.apiErrorCostUsd;
          throw new AgentLoopError(e.message, r, e);
        });
        if (feedback) {
          lastTest = null; dirty = true; nudges = 0;
          msgs.push({ role: "user", content: feedback, timestamp: Date.now() });
          h.onCheckpoint?.({ turn: turn + 1, messages: msgs });
          continue;
        }
      }
      stop("done", "encerrado pela ferramenta");
      h.onCheckpoint?.({ turn: turn + 1, messages: msgs });
      break;
    }
    if (o.pruneKeep) {
      const tokens = msgs.reduce((s, m) => s + est(JSON.stringify(m)), 0);
      if (tokens > o.pruneAboveTokens) {
        msgs.forEach((m, i) => {
          if (m.role === "toolResult" && turn - (age.get(i) ?? turn) >= o.pruneKeep && !/^\[resultado/.test((m.content[0] as { text: string }).text)) {
            m.content = [{ type: "text", text: `[resultado de ${m.toolName} omitido; reexecute se precisar]` }];
            r.prunedResults++;
          }
        });
      }
    }
    if (failedSig) {
      recent.push(failedSig);
      const w = recent.slice(-o.repeatWindow);
      if (w.length === o.repeatWindow && new Set(w).size === 1) { stop("stopped", "sem progresso (mesma falha repetida)"); break; }
    } else if (calls.some((c) => c.name === "bash")) recent.length = 0;
    h.onCheckpoint?.({ turn: turn + 1, messages: msgs });
  }
  r.wallMs = Date.now() - t0;
  r.messages = msgs;
  return r;
}
