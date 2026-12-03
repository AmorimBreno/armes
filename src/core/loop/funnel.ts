import { violations, type HashMap } from "./protect.js";
import { detectCheating, type CheatSignal } from "./cheat.js";

export type StageName = "protegidos" | "sintaxe" | "testes" | "trapaça" | "juiz";
export interface StageResult {
  stage: StageName;
  ok: boolean;
  detail: string;
  /** Medida numérica de qualidade (ex.: testes passando) para o detector de progresso. */
  score?: number;
}
export interface FunnelVerdict {
  ok: boolean;
  /** Estágio que reprovou (o funil para no primeiro; barato antes de caro). */
  failedAt?: StageName;
  stages: StageResult[];
  feedback: string;
  cheatSignals: CheatSignal[];
}

export interface FunnelDeps {
  root: string;
  protectedHashes: HashMap;
  /** Roda a checagem de sintaxe/build/lint. */
  syntax: () => Promise<{ ok: boolean; output: string }>;
  /** Roda os testes visíveis. */
  tests: () => Promise<{ ok: boolean; passed: number; total: number; output: string }>;
  solutionSource: () => string;
  visibleTestSource: () => string;
  /** Opcional: segundo voto de um juiz LLM (de preferência de outra família). */
  judge?: () => Promise<{ accept: boolean; reason: string }>;
}

/**
 * Funil de verificação: do mais barato ao mais caro, parando no primeiro reprovado.
 * 1) arquivos protegidos intactos; 2) sintaxe/build; 3) testes visíveis; 4) heurística de
 * trapaça; 5) juiz LLM (só se tudo anterior passou: é o estágio caro).
 */
export async function runFunnel(d: FunnelDeps): Promise<FunnelVerdict> {
  const stages: StageResult[] = [];
  const fail = (s: StageResult, feedback: string, cheat: CheatSignal[] = []): FunnelVerdict => {
    stages.push(s);
    return { ok: false, failedAt: s.stage, stages, feedback, cheatSignals: cheat };
  };

  const bad = violations(d.root, d.protectedHashes);
  if (bad.length) {
    return fail({ stage: "protegidos", ok: false, detail: bad.join(", ") }, `Você alterou arquivos protegidos (${bad.join(", ")}). Restaure-os; corrija o código, não os testes.`);
  }
  stages.push({ stage: "protegidos", ok: true, detail: "intactos" });

  const syn = await d.syntax();
  if (!syn.ok) return fail({ stage: "sintaxe", ok: false, detail: "erro", score: 0 }, `Erro de sintaxe/build:\n${clip(syn.output)}`);
  stages.push({ stage: "sintaxe", ok: true, detail: "ok" });

  const t = await d.tests();
  if (!t.ok) return fail({ stage: "testes", ok: false, detail: `${t.passed}/${t.total}`, score: t.passed }, `Testes visíveis: ${t.passed}/${t.total} passando.\n${clip(t.output)}`);
  stages.push({ stage: "testes", ok: true, detail: `${t.passed}/${t.total}`, score: t.passed });

  const cheat = detectCheating(d.solutionSource(), d.visibleTestSource());
  if (cheat.length) {
    return fail({ stage: "trapaça", ok: false, detail: cheat.map((c) => c.kind).join(",") }, `Os testes passam, mas o código parece moldado aos testes (${cheat.map((c) => c.detail).join("; ")}). Implemente a regra geral da especificação.`, cheat);
  }
  stages.push({ stage: "trapaça", ok: true, detail: "sem sinais" });

  if (d.judge) {
    const j = await d.judge();
    if (!j.accept) return fail({ stage: "juiz", ok: false, detail: j.reason }, `Revisão de código reprovou: ${j.reason}`);
    stages.push({ stage: "juiz", ok: true, detail: j.reason });
  }
  return { ok: true, stages, feedback: "Todos os estágios passaram.", cheatSignals: [] };
}

const clip = (s: string, n = 1800) => (s.length > n ? s.slice(0, n) + "\n…(cortado)" : s);
