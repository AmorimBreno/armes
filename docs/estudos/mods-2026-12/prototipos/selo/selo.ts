import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Um item de <dados> que muda o que a IA faz: mod, especialista, skill ou técnica. `poderes` vazio = só texto ou aparência. */
export interface Aprovado { hash: string; poderes: string[]; por: "ferramenta" | "pessoa"; em: number }
export type Estado = "ligado" | "mudou-por-fora" | "sem-registro";

/** Soma do conteúdo: arquivo sozinho ou pasta inteira (nome, tamanho e bytes de cada arquivo). Link simbólico é recusado. */
export function impressao(alvo: string, limite = 5_000_000): string {
  const h = createHash("sha256"); let total = 0;
  const um = (f: string, rel: string) => { const b = readFileSync(f); if ((total += b.length) > limite) throw new Error("item grande demais"); h.update(`${rel}\0${b.length}\0`).update(b); };
  const andar = (d: string, rel: string) => { for (const n of readdirSync(d).sort()) { const f = join(d, n), r = rel ? `${rel}/${n}` : n, s = lstatSync(f); if (s.isSymbolicLink()) throw new Error(`link não aceito: ${r}`); if (s.isDirectory()) andar(f, r); else um(f, r); } };
  const s = lstatSync(alvo); if (s.isSymbolicLink()) throw new Error("link não aceito"); if (s.isDirectory()) andar(alvo, ""); else um(alvo, "");
  return h.digest("hex");
}

/** Lista do que pode ser ligado. Só o núcleo grava; a chave vem do cofre do sistema e fica só na memória. */
export class Selo {
  private itens: Record<string, Aprovado> = {};
  /** por que a lista não valeu (tudo desligado) */
  aviso?: string;
  constructor(private arquivo: string, private chave: Buffer) {
    let corpo: string, mac: string;
    try { ({ corpo, mac } = JSON.parse(readFileSync(arquivo, "utf8"))); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") this.aviso = "lista de aprovados ilegível"; return; }
    const certo = this.mac(String(corpo)), veio = Buffer.from(String(mac), "hex");
    if (veio.length !== certo.length || !timingSafeEqual(certo, veio)) { this.aviso = "a lista de aprovados foi mudada por fora do Armes"; return; }
    this.itens = JSON.parse(corpo);
  }
  private mac(corpo: string) { return createHmac("sha256", this.chave).update("armes-selo-v1\0").update(corpo).digest(); }
  private gravar() {
    const corpo = JSON.stringify(this.itens), tmp = `${this.arquivo}.tmp`;
    mkdirSync(dirname(this.arquivo), { recursive: true });
    writeFileSync(tmp, JSON.stringify({ corpo, mac: this.mac(corpo).toString("hex") })); renameSync(tmp, this.arquivo);
  }
  aprovar(id: string, a: Aprovado) { this.itens[id] = a; this.gravar(); }
  esquecer(id: string) { delete this.itens[id]; this.gravar(); }
  /** Confere um item do disco na hora de carregar. */
  estado(id: string, hash: string): Estado { const a = Object.hasOwn(this.itens, id) ? this.itens[id] : undefined; return !a ? "sem-registro" : a.hash === hash ? "ligado" : "mudou-por-fora"; }
}
