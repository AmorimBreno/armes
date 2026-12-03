import type { LayerResult, Tier } from "./types.js";

/**
 * Camada 1: regras e palavras-chave. Custo zero, latência de microssegundos.
 * Escrita ANTES de ver os rótulos do benchmark (ver bench/routing/RESULTADOS.md, "congelamento").
 * Cada regra vota em um nível com um peso; a camada se abstém se ninguém passar de MIN_SCORE.
 */
interface Rule {
  name: string;
  tier: Tier;
  weight: number;
  re: RegExp;
}

const R = (name: string, tier: Tier, weight: number, re: RegExp): Rule => ({ name, tier, weight, re });

export const RULES: Rule[] = [
  // --- leve: mecânico, localizável, sem decisão
  R("formatar", "light", 2, /\b(format(ar|e|a)|reformat|prettier|lint(er)?|indent|ordene? (os )?imports|sort imports|converta?\b.*\b(csv|json|yaml)|jsdoc|docstring|type hints?|renomei?e?a?r?|rename)\b/i),
  R("onde-fica", "light", 2, /\b(onde (é|fica|está|esta|são|ficam)(?!\p{L})|where is|which file|qual (o )?arquivo|quem chama|who calls|find (all )?(usages|references)|liste? (os |as )?(arquivos|funções|ocorrências))/iu),
  R("boilerplate", "light", 1.5, /\b(boilerplate|scaffold|esqueleto|stub|getter|setter|renomeie)\b/i),
  R("curto-simples", "light", 1, /\b(simples|trivial|rapidinho|só (mude|troque|adicione)|just (change|add|rename))\b/i),
  // --- pesado: arquitetura, decisão, concorrência, planejamento aberto
  R("arquitetura", "heavy", 2.5, /\b(arquitet|architecture|projete|design (a|an|the) (system|architecture)|desenhe a (arquitetura|solução)|trade-?offs?|escalabilidade|scalab)/i),
  R("planejar", "heavy", 2, /\b(planeje|plano de (migração|execução)|roadmap|migra(ção|r) (de|para|from|to)|migration plan|estratégia de)\b/i),
  R("concorrencia", "heavy", 2, /\b(race condition|condição de corrida|deadlock|concorr[êe]n|thread-?safe|atomic|intermitente|flaky|sometimes fails)\b|(?<!\p{L})às vezes (falha|quebra)/iu),
  R("raiz", "heavy", 1.5, /\b(causa raiz|root cause|não consigo (achar|descobrir)|can'?t figure|ninguém sabe|heisenbug)\b/i),
  R("multi-modulo", "heavy", 1.5, /\b(em todo o (projeto|código)|across (the )?(codebase|modules)|todos os módulos|vários módulos|end-to-end|de ponta a ponta)\b/i),
  // --- médio: engenharia padrão
  R("bug", "medium", 1.5, /\b(bug|erro|error|exception|falha|fails?|quebr(a|ou)|broken|não funciona|stack ?trace|traceback|TypeError|undefined)\b/i),
  R("feature", "medium", 1.5, /\b(implemente|implement|adicione|add (a|an|support)|crie|create|build|nova (função|feature|rota)|suporte a)\b/i),
  R("testes", "medium", 1.5, /\b(testes? (para|de|unit)|escreva (os )?testes|write (unit )?tests|cobertura|coverage|test suite)\b/i),
  R("explicar", "medium", 1, /\b(explique|explain|por que|why does|o que (faz|acontece)|what does|how does|como funciona)\b/i),
  R("revisar", "medium", 1.5, /\b(revise|review|code review|revisão de código|problemas de segurança|security issues)\b/i),
  R("ideias", "medium", 1.5, /\b(ideias|brainstorm|sugest(ões|oes)|nomes? (para|de)|alternativas)\b/i),
];

export const MIN_SCORE = 1.5;
/** Margem mínima entre o melhor nível e o segundo, para evitar chute em empate. */
export const MIN_MARGIN = 0.5;

export function rulesClassify(task: string): LayerResult | null {
  const score: Record<Tier, number> = { light: 0, medium: 0, heavy: 0 };
  const hits: string[] = [];
  for (const r of RULES) {
    if (r.re.test(task)) {
      score[r.tier] += r.weight;
      hits.push(r.name);
    }
  }
  // sinais estruturais: pedido longo com stack trace e vários caminhos = mais difícil
  const files = new Set(task.match(/[\w./-]+\.(?:mjs|js|ts|tsx|py|css|html|json)\b/g) ?? []);
  if (files.size >= 4) { score.heavy += 1; hits.push("muitos-arquivos"); }
  if (task.length < 90 && files.size <= 1) { score.light += 0.5; hits.push("pedido-curto"); }
  const ranked = (Object.entries(score) as [Tier, number][]).sort((a, b) => b[1] - a[1]);
  const [top, second] = ranked;
  if (top[1] < MIN_SCORE || top[1] - second[1] < MIN_MARGIN) return null;
  const total = ranked.reduce((s, [, v]) => s + v, 0);
  return { tier: top[0], confidence: Math.min(0.95, top[1] / total), note: hits.join(",") };
}
