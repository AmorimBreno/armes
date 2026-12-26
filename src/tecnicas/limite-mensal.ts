import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ContaDoMes, GastoDoMes, ResultadoReserva, UsoDoMes } from "../core/conta-mes.js";

/**
 * A conta do mês (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, 2.6 e 3.1): todo dólar gasto entra em `gastos_mes`, e quem vai gastar
 * reserva antes. O gasto é lido do banco a cada pergunta; as reservas ficam só em memória, porque nenhum agente sobrevive ao
 * fechamento do app. Dinheiro real e simulado (modo demo) são duas contas no mesmo arquivo.
 */

export interface OpcoesLimiteMensal {
  limite(): number;
  /** função, e não valor: a chave chega depois que o núcleo sobe e pode sair com o app aberto */
  simulado(): boolean;
  agora?(): number;
  /** o que custa o menor passo de um trabalho, no modelo do Chefe: com menos que isto o mês já acabou. Ausente = zero */
  passo?(): number;
  /** gasto real de antes de esta conta existir, desde o primeiro instante do mês; só é pedido uma vez na vida do banco */
  semente?(desde: number): { usd: number; agente: string }[];
}

interface Reserva {
  usd: number;
  gasto: number;
  /** conta de quem gasta por ela; ausente = ninguém gastou ainda, vale o modo de agora */
  simulado?: boolean;
}

interface Linha {
  ts: number;
  mes: string;
  projeto: string | null;
  agente: string;
  modelo: string;
  usd: number;
  estimado: number;
  simulado: number;
}

type Ouvinte = Parameters<ContaDoMes["onMudanca"]>[0];

/** soma de centavos em ponto flutuante: 0,1 + 0,2 tem de caber em 0,3 */
const FOLGA = 1e-9;

// Os três textos viram mensagem de erro (LimiteMensalError). Começam igual para `explicarFalha` reconhecer, e não trazem
// valores: "US$ 500" seria lido como erro 500 do provedor, e o laço repetiria a chamada.
const semSaldo = (volta: string) => `O limite do mês acabou. Nada novo começa até ${volta}, ou até você aumentar o limite.`;
const TUDO_RESERVADO = "O limite do mês está todo comprometido: o que resta é de quem já está trabalhando.";
const NAO_CABE = "O limite do mês não cobre mais um passo.";

const mesDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const positivo = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
const retidoDe = (r: Reserva) => Math.max(0, r.usd - r.gasto);

export class LimiteMensal implements ContaDoMes {
  private db: DatabaseSync;
  private proprio: boolean;
  private reservas = new Map<string, Reserva>();
  private ouvintes = new Set<Ouvinte>();
  /** o que o banco recusou (disco cheio, arquivo preso): conta no limite e entra na próxima gravação */
  private naoGravados: Linha[] = [];

  /** `db`: arquivo SQLite (ou ":memory:"); ou a conexão já aberta dos projetos (não é fechada aqui). */
  constructor(db: string | DatabaseSync, private o: OpcoesLimiteMensal) {
    if (typeof db === "string" && db !== ":memory:") mkdirSync(dirname(db), { recursive: true });
    this.proprio = typeof db === "string";
    this.db = typeof db === "string" ? new DatabaseSync(db) : db;
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS gastos_avisos (mes TEXT, limite REAL, simulado INTEGER, PRIMARY KEY (mes, limite, simulado));
    `);
    this.estrear();
  }

  close() {
    if (this.proprio) this.db.close();
  }

  uso(): UsoDoMes {
    const simulado = this.o.simulado();
    const d = new Date(this.agora());
    const limiteUsd = this.limite();
    const gastoUsd = this.gasto(simulado);
    const reservadoUsd = this.retido(simulado);
    return {
      mes: mesDe(d),
      limiteUsd,
      gastoUsd,
      reservadoUsd,
      restanteUsd: Math.max(0, limiteUsd - gastoUsd),
      reiniciaEm: new Date(d.getFullYear(), d.getMonth() + 1, 1).toISOString(),
      aviso80: gastoUsd >= limiteUsd * 0.8 - FOLGA,
      atingido: gastoUsd >= limiteUsd - FOLGA || gastoUsd + positivo(this.o.passo?.() ?? 0) > limiteUsd + FOLGA,
      simulado,
    };
  }

  motivoParaNaoComecar(): string | undefined {
    const u = this.uso();
    if (u.atingido) return semSaldo(new Date(u.reiniciaEm).toLocaleDateString("pt-BR", { day: "numeric", month: "long" }));
    return u.restanteUsd - u.reservadoUsd <= FOLGA ? TUDO_RESERVADO : undefined;
  }

  /** `simulado`: a conta de quem vai gastar, quando ele já sabe (`Llm`); ausente = o modo de agora, até o primeiro gasto. */
  reservar(o: { usd: number; agente: string; projeto?: string; simulado?: boolean }): ResultadoReserva {
    const usd = Number.isNaN(o.usd) ? Infinity : Math.max(0, o.usd);
    const r: Reserva = { usd, gasto: 0, simulado: o.simulado };
    if (!this.cabe(r, usd)) return { ok: false, motivo: this.motivoParaNaoComecar() ?? (this.gasto(r.simulado ?? this.o.simulado()) + usd <= this.limite() + FOLGA ? TUDO_RESERVADO : NAO_CABE) };
    const id = `mes-${randomUUID()}`;
    this.reservas.set(id, r);
    return { ok: true, id };
  }

  garantir(id: string, usd: number): boolean {
    const r = this.reservas.get(id);
    // confere mesmo o que já estava retido: o limite pode ter baixado, e outro agente pode ter passado da reserva dele
    if (!r || !this.cabe(r, usd)) return false;
    r.usd = Math.max(r.usd, r.gasto + usd);
    return true;
  }

  registrar(g: GastoDoMes) {
    const simulado = g.simulado ?? this.o.simulado();
    const usd = positivo(g.usd);
    const r = g.reserva === undefined ? undefined : this.reservas.get(g.reserva);
    if (r) {
      r.gasto += usd;
      r.simulado = simulado;
    }
    const ts = this.agora();
    this.gravar({ ts, mes: mesDe(new Date(ts)), projeto: g.projeto ?? null, agente: g.agente, modelo: g.modelo, usd, estimado: g.estimado ? 1 : 0, simulado: simulado ? 1 : 0 });
    this.avisar(true, g.projeto);
  }

  soltar(id: string) {
    const r = this.reservas.get(id);
    if (!r) return;
    this.reservas.delete(id);
    // sem isto a tela ficaria mostrando um valor reservado que não existe mais
    if (retidoDe(r) > 0) this.avisar(false);
  }

  onMudanca(f: Ouvinte): () => void {
    this.ouvintes.add(f);
    return () => void this.ouvintes.delete(f);
  }

  limiteMudou() {
    this.avisar(true);
  }

  private agora(): number {
    return this.o.agora?.() ?? Date.now();
  }

  /** valor ilegível vira zero: na dúvida, nada gasta */
  private limite(): number {
    return Math.max(0, this.o.limite()) || 0;
  }

  /** gasto do mês corrente, lido do banco: outro processo do Armes pode estar gastando na mesma conta */
  private gasto(simulado: boolean): number {
    const mes = mesDe(new Date(this.agora()));
    const r = this.db.prepare("SELECT COALESCE(SUM(usd), 0) AS s FROM gastos_mes WHERE mes = ? AND simulado = ?").get(mes, simulado ? 1 : 0) as { s: number };
    return this.naoGravados.reduce((s, l) => (l.mes === mes && l.simulado === (simulado ? 1 : 0) ? s + l.usd : s), r.s);
  }

  /** Reserva aberta atravessa a virada do mês: o que falta gastar dela sai do mês novo. */
  private retido(simulado: boolean, menos?: Reserva): number {
    let s = 0;
    for (const r of this.reservas.values()) if (r !== menos && (r.simulado ?? this.o.simulado()) === simulado) s += retidoDe(r);
    return s;
  }

  /** `usd` a mais cabem na conta de `r`, fora o que ela mesma já retém? */
  private cabe(r: Reserva, usd: number): boolean {
    const simulado = r.simulado ?? this.o.simulado();
    return this.gasto(simulado) + this.retido(simulado, r) + usd <= this.limite() + FOLGA;
  }

  private gravar(l: Linha) {
    this.naoGravados.push(l);
    try {
      const ins = this.db.prepare("INSERT INTO gastos_mes (ts, mes, projeto, agente, modelo, usd, estimado, simulado) VALUES (?,?,?,?,?,?,?,?)");
      for (let x = this.naoGravados[0]; x; x = this.naoGravados[0]) {
        ins.run(x.ts, x.mes, x.projeto, x.agente, x.modelo, x.usd, x.estimado, x.simulado);
        this.naoGravados.shift();
      }
    } catch (e) {
      // o turno já foi pago: lançar aqui jogaria a resposta fora, e o laço pagaria outra
      console.error(`[armes] gasto do mês fora do banco, contado só em memória: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Quem ouve recebe a conta do modo de agora, que é a que a tela mostra. Nunca lança: o gasto já está registrado. */
  private avisar(podeCruzar: boolean, projeto?: string) {
    if (!this.ouvintes.size) return;
    try {
      const u = this.uso();
      const chave = [u.mes, u.limiteUsd, u.simulado ? 1 : 0];
      const cruzou80 = podeCruzar && u.aviso80 && !this.db.prepare("SELECT 1 FROM gastos_avisos WHERE mes = ? AND limite = ? AND simulado = ?").get(...chave);
      let apareceu = false;
      for (const f of [...this.ouvintes]) {
        try {
          if (f({ ...u }, { cruzou80, ...(projeto === undefined ? {} : { projeto }) }) === true) apareceu = true;
        } catch (e) {
          console.error(`[armes] aviso do limite do mês: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      if (cruzou80 && apareceu) this.db.prepare("INSERT OR IGNORE INTO gastos_avisos (mes, limite, simulado) VALUES (?,?,?)").run(...chave);
    } catch (e) {
      console.error(`[armes] aviso do limite do mês: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /**
   * Cria a tabela com o gasto que veio de antes dela. As duas coisas na mesma transação: é a existência da tabela que diz que a
   * semente já entrou, mesmo vazia. Pedir de novo depois contaria duas vezes o que esta conta já registrou.
   */
  private estrear() {
    const existe = () => !!this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'gastos_mes'").get();
    if (existe()) return;
    const d = new Date(this.agora());
    const semente = this.o.semente?.(new Date(d.getFullYear(), d.getMonth(), 1).getTime()) ?? [];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      // outro processo pode ter criado enquanto a semente era lida
      if (!existe()) {
        this.db.exec(`
          CREATE TABLE gastos_mes (id INTEGER PRIMARY KEY, ts INTEGER, mes TEXT, projeto TEXT, agente TEXT, modelo TEXT, usd REAL, estimado INTEGER, simulado INTEGER);
          CREATE INDEX gastos_mes_conta ON gastos_mes (mes, simulado, usd);
        `);
        const ins = this.db.prepare("INSERT INTO gastos_mes (ts, mes, agente, modelo, usd, estimado, simulado) VALUES (?,?,?,'',?,0,0)");
        for (const s of semente) if (positivo(s.usd)) ins.run(d.getTime(), mesDe(d), s.agente, s.usd);
      }
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
}
