import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/**
 * Propostas dos agentes (docs/TECNICAS.md, "Propostas"): o agente PROPÕE uma skill, um agente, um comando ou um MCP e o
 * usuário APROVA. A proposta fica num arquivo próprio (`<dados>/propostas.json`, escrita atômica), FORA das pastas do
 * registro: o carregador de técnicas nunca a enxerga, então uma pendente não tem como valer. Só a aprovação grava a
 * técnica (ou o agente na bancada).
 */

export const TIPOS_PROPOSTA = ["skill", "agente", "comando", "mcp", "bancada"] as const;
export type TipoProposta = (typeof TIPOS_PROPOSTA)[number];
export const ESCOPOS_PROPOSTA = ["bancada", "projeto", "global"] as const;
export type EscopoProposta = (typeof ESCOPOS_PROPOSTA)[number];
export type StatusProposta = "pendente" | "aprovada" | "recusada";

export interface Proposta {
  id: string;
  tipo: TipoProposta;
  status: StatusProposta;
  /** sempre "proposto pelo agente" (a autoria vai para a técnica aprovada) */
  autoria: string;
  /** nome do agente que propôs (ex.: "API · implementador", "Implementer") */
  agente: string;
  escopo: EscopoProposta;
  projeto: string;
  /** instância da bancada (escopo bancada) */
  bancada?: string;
  motivo: string;
  /** campos da proposta (dependem do tipo; já pré-validados) */
  dados: Record<string, unknown>;
  criadaEm: number;
  decididaEm?: number;
  /** id da técnica criada, ou `bancada/agente` */
  resultado?: string;
  /** mensagem do chat com o cartão Aprovar/Editar/Recusar */
  mensagem?: string;
  nota?: string;
}

export const AUTORIA_AGENTE = "proposto pelo agente";

export class PropostaStore {
  private items: Proposta[] = [];

  constructor(readonly file: string) {
    if (existsSync(file)) {
      try {
        const v = JSON.parse(readFileSync(file, "utf8"));
        if (Array.isArray(v)) this.items = v.filter((x) => x && typeof x.id === "string" && TIPOS_PROPOSTA.includes(x.tipo));
      } catch {
        this.items = []; // arquivo ilegível: começa vazio (nada pendente vale de qualquer jeito)
      }
    }
  }

  private save() {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(this.items, null, 2)}\n`);
    renameSync(tmp, this.file);
  }

  add(p: Omit<Proposta, "id" | "status" | "autoria" | "criadaEm">, now = Date.now()): Proposta {
    const full: Proposta = { ...p, id: `pr-${randomUUID().slice(0, 8)}`, status: "pendente", autoria: AUTORIA_AGENTE, criadaEm: now };
    this.items.push(full);
    // guarda só as 300 mais recentes decididas (as pendentes ficam sempre)
    const dec = this.items.filter((x) => x.status !== "pendente");
    if (dec.length > 300) {
      const fora = new Set(dec.slice(0, dec.length - 300).map((x) => x.id));
      this.items = this.items.filter((x) => !fora.has(x.id));
    }
    this.save();
    return full;
  }

  get(id: string) {
    return this.items.find((x) => x.id === id);
  }

  update(p: Proposta) {
    const i = this.items.findIndex((x) => x.id === p.id);
    if (i < 0) return;
    this.items[i] = p;
    this.save();
  }

  doProjeto(pid: string) {
    return this.items.filter((x) => x.projeto === pid);
  }
}
