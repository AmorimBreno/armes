import type { LayerResult, Tier } from "./types.js";

/**
 * Camada 2: similaridade com tarefas já rotuladas (kNN sobre TF-IDF).
 * Embeddings neurais locais exigem baixar pesos do Hugging Face, bloqueado no ambiente de nuvem
 * (ver RESULTADOS.md); por isso a implementação medida é lexical. A interface `Embedder`
 * permite trocar por embeddings reais no PC do usuário sem mexer no resto.
 */
export interface Example {
  id: string;
  text: string;
  tier: Tier;
}

const STOP = new Set(
  "a o e de da do das dos em no na nos nas um uma uns umas para por com que se os as the of to in and is it for on with that this be an are as at by from or".split(" "),
);

export function tokenize(s: string): string[] {
  const t = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/[^a-z0-9_]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
  const out = [...t];
  for (let i = 0; i + 1 < t.length; i++) out.push(t[i] + "_" + t[i + 1]); // bigramas
  return out;
}
/** Stemmer mínimo, suficiente para pt/en sem dependências. */
const stem = (w: string) => w.replace(/(ando|endo|ar|er|ir|ado|ido|acao|coes|cao|mente|ing|ed|es|s)$/u, (m) => (w.length - m.length >= 4 ? "" : m));

export interface Embedder {
  fit(texts: string[]): void;
  embed(text: string): Map<string, number>;
}

export class TfIdf implements Embedder {
  private idf = new Map<string, number>();
  fit(texts: string[]) {
    const df = new Map<string, number>();
    for (const t of texts) for (const w of new Set(tokenize(t))) df.set(w, (df.get(w) ?? 0) + 1);
    const n = texts.length;
    this.idf = new Map([...df].map(([w, d]) => [w, Math.log((n + 1) / (d + 1)) + 1]));
  }
  embed(text: string) {
    const tf = new Map<string, number>();
    for (const w of tokenize(text)) tf.set(w, (tf.get(w) ?? 0) + 1);
    const v = new Map<string, number>();
    let norm = 0;
    for (const [w, c] of tf) {
      const x = (1 + Math.log(c)) * (this.idf.get(w) ?? Math.log(2) + 1);
      v.set(w, x);
      norm += x * x;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [w, x] of v) v.set(w, x / norm);
    return v;
  }
}

const dot = (a: Map<string, number>, b: Map<string, number>) => {
  if (a.size > b.size) [a, b] = [b, a];
  let s = 0;
  for (const [w, x] of a) s += x * (b.get(w) ?? 0);
  return s;
};

export class SimilarityClassifier {
  private vecs: { ex: Example; v: Map<string, number> }[] = [];
  constructor(private examples: Example[], private k = 5, private emb: Embedder = new TfIdf()) {
    emb.fit(examples.map((e) => e.text));
    this.vecs = examples.map((ex) => ({ ex, v: emb.embed(ex.text) }));
  }
  /** Votos ponderados pela similaridade; confiança = fatia do voto vencedor, descontada se os vizinhos são pouco parecidos. */
  classify(task: string, excludeId?: string): LayerResult | null {
    const q = this.emb.embed(task);
    const nn = this.vecs
      .filter((x) => x.ex.id !== excludeId)
      .map((x) => ({ ex: x.ex, s: dot(q, x.v) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, this.k);
    if (!nn.length) return null;
    const votes: Record<Tier, number> = { light: 0, medium: 0, heavy: 0 };
    let tot = 0;
    for (const n of nn) { votes[n.ex.tier] += n.s; tot += n.s; }
    if (tot <= 0) return null;
    const [tier, v] = (Object.entries(votes) as [Tier, number][]).sort((a, b) => b[1] - a[1])[0];
    const meanSim = tot / nn.length;
    return { tier, confidence: (v / tot) * Math.min(1, meanSim / 0.25), note: `k=${nn.length} sim=${meanSim.toFixed(2)}` };
  }
}
