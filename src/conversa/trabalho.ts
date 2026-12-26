import { DatabaseSync } from "node:sqlite";
import { emDolares } from "../core/dinheiro.js";
import { lerNivel, TABELA_NIVEIS } from "./niveis.js";
import type { BotaoTrabalho, ContextoSalvo, LimiteBatido, MsgCtx, Nivel, RegrasDoNivel, RepositorioTrabalhos, TrabalhoSalvo } from "./tipos.js";

/**
 * Trabalho salvo (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seções 2.7, 3.1 e 5.2): o que atende um pedido, do começo ao recibo,
 * atravessando mensagens, cartões e o fechamento do app. Aqui ficam o banco, o relógio do tempo ativo, os limites do nível
 * e o que o usuário pode fazer em cada estado. Quem muda o trabalho é `conversa.ts`.
 */

/** a que este app sabe ler; igual a `TrabalhoSalvo.versao` */
const VERSAO = 1;

// ---------------------------------------------------------------- banco

export class RepositorioSqlite implements RepositorioTrabalhos {
  /** `db`: a conexão já aberta do projeto (não é fechada aqui). */
  constructor(private db: DatabaseSync, private agora: () => number = Date.now) {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS conversa_trabalhos (id TEXT PRIMARY KEY, projeto TEXT, estado TEXT, dados TEXT, criado INTEGER, atualizado INTEGER);
      CREATE INDEX IF NOT EXISTS conversa_trabalhos_projeto ON conversa_trabalhos (projeto, estado);
    `);
  }

  /** Carimba `atualizado` no próprio trabalho e grava. */
  salvar(t: TrabalhoSalvo) {
    // veio de `ler` já sem o conteúdo (versão mais nova): gravar apagaria o original
    if (t.versao > VERSAO) return;
    t.atualizado = this.agora();
    this.db
      .prepare(
        `INSERT INTO conversa_trabalhos (id, projeto, estado, dados, criado, atualizado) VALUES (?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET estado = excluded.estado, dados = excluded.dados, atualizado = excluded.atualizado`,
      )
      .run(t.id, t.projeto, t.estado, JSON.stringify(t), t.criado, t.atualizado);
  }

  ler(projeto: string, id: string): TrabalhoSalvo | undefined {
    const r = this.db.prepare("SELECT * FROM conversa_trabalhos WHERE projeto = ? AND id = ?").get(projeto, id) as Linha | undefined;
    return r && deLinha(r);
  }

  /** Do mais novo para o mais antigo. Linha que não dá para ler fica de fora, sem impedir as outras. */
  listar(projeto: string, limite = 50): TrabalhoSalvo[] {
    const rs = this.db.prepare("SELECT * FROM conversa_trabalhos WHERE projeto = ? ORDER BY criado DESC, rowid DESC LIMIT ?").all(projeto, limite) as unknown as Linha[];
    return rs.map(deLinha).filter((t) => t !== undefined);
  }

  /**
   * Do mais antigo para o mais novo: os que esperam o usuário e os interrompidos que ele ainda não continuou, inclusive de
   * aberturas anteriores. Chamar duas vezes devolve o mesmo.
   */
  recuperar(projeto: string): TrabalhoSalvo[] {
    const rs = this.db
      .prepare("SELECT * FROM conversa_trabalhos WHERE projeto = ? AND estado NOT IN ('concluido', 'nao_concluido') ORDER BY criado, rowid")
      .all(projeto) as unknown as Linha[];
    const esperam: TrabalhoSalvo[] = [];
    for (const r of rs) {
      const t = deLinha(r);
      if (!t || t.versao > VERSAO) continue;
      if (t.estado === "rodando") {
        t.estado = "parado";
        t.interrompido = true;
        t.motivo = "o app fechou no meio";
        this.salvar(t);
      }
      if (t.estado !== "parado" || t.interrompido) esperam.push(t);
    }
    return esperam;
  }

  removerProjeto(projeto: string) {
    this.db.prepare("DELETE FROM conversa_trabalhos WHERE projeto = ?").run(projeto);
  }
}

/** Sem anfitrião que guarde (testes, medição): o mesmo banco, na memória, para não haver dois comportamentos. */
export class RepositorioMemoria extends RepositorioSqlite {
  constructor(agora?: () => number) {
    super(new DatabaseSync(":memory:"), agora);
  }
}

interface Linha {
  id: string;
  projeto: string;
  dados: string;
  criado: number;
  atualizado: number;
}

function deLinha(r: Linha): TrabalhoSalvo | undefined {
  let d: Partial<TrabalhoSalvo> | null;
  try {
    d = JSON.parse(r.dados) as Partial<TrabalhoSalvo> | null;
  } catch {
    return undefined;
  }
  if (typeof d?.versao !== "number") return undefined;
  if (d.versao > VERSAO) return deVersaoNova(r, d);
  return d.contadores && d.ctx ? (d as TrabalhoSalvo) : undefined;
}

/** App rebaixado: mostra que existe e por que não abre. Nada do conteúdo é aproveitado, porque a forma dele pode ser outra. */
function deVersaoNova(r: Linha, d: Partial<TrabalhoSalvo>): TrabalhoSalvo {
  return {
    id: r.id,
    projeto: r.projeto,
    versao: d.versao as 1,
    mensagens: [],
    raiz: "",
    nivel: lerNivel(d.nivel),
    soNesta: false,
    estado: "parado",
    motivo: "este trabalho foi salvo por uma versão mais nova do Armes; atualize o app para continuar",
    etapa: "fazer",
    contadores: { turnos: 0, delegacoes: 0, correcoes: 0, tempoAtivoMs: 0, custoUsd: 0, cotas: 1 },
    ctx: { pedido: "", porTarefa: [], devolucoes: [], recusados: [], chamadosComArroba: [], escreveu: false, revisado: false, houveRevisao: false, dominios: [], avisos: [] },
    revisoes: [],
    criado: r.criado,
    atualizado: r.atualizado,
  };
}

// ---------------------------------------------------------------- contexto

/** O que o trabalho guarda do contexto. `testesDeAntes` só existe no trabalho, então vem de lá. */
export function paraSalvar(ctx: MsgCtx): ContextoSalvo {
  const testesDeAntes = ctx.trabalho?.ctx.testesDeAntes;
  return {
    pedido: ctx.pedido,
    porTarefa: [...ctx.porTarefa],
    devolucoes: [...ctx.devolucoes],
    recusados: [...ctx.recusados],
    chamadosComArroba: [...(ctx.chamadosComArroba ?? [])],
    escreveu: ctx.escreveu,
    revisado: ctx.revisado,
    houveRevisao: ctx.houveRevisao,
    ...(ctx.revisaoParcial ? { revisaoParcial: true } : {}),
    ...(ctx.semRevisao ? { semRevisao: ctx.semRevisao } : {}),
    ...(ctx.ficouSemRevisao ? { ficouSemRevisao: true } : {}),
    ...(testesDeAntes ? { testesDeAntes } : {}),
    dominios: [...(ctx.dominios ?? [])],
    ...(ctx.faltouDelegacao ? { faltouDelegacao: true } : {}),
    ...(ctx.negados?.size ? { negados: [...ctx.negados] } : {}),
    avisos: [...(ctx.avisos ?? [])],
  };
}

/**
 * O contexto de volta, numa mensagem nova (`id`, `raiz`). As delegações já feitas vêm dos contadores do trabalho. Reservas,
 * relógio e regras são desta execução: quem chama põe. O que foi conferido não volta, para a conferência rodar de novo.
 */
export function doSalvo(c: ContextoSalvo, o: { id: string; raiz: string; trabalho?: TrabalhoSalvo }): MsgCtx {
  return {
    id: o.id,
    raiz: o.raiz,
    pedido: c.pedido,
    delegacoes: o.trabalho?.contadores.delegacoes ?? 0,
    porTarefa: new Map(c.porTarefa),
    custoEspecialistas: 0,
    revisado: c.revisado,
    escreveu: c.escreveu,
    devolucoes: new Map(c.devolucoes),
    pendencias: [],
    recusados: new Set(c.recusados),
    houveRevisao: c.houveRevisao,
    ...(c.revisaoParcial ? { revisaoParcial: true } : {}),
    ...(c.semRevisao ? { semRevisao: c.semRevisao } : {}),
    ...(c.ficouSemRevisao ? { ficouSemRevisao: true } : {}),
    ...(o.trabalho ? { trabalho: o.trabalho } : {}),
    chamadosComArroba: new Map(c.chamadosComArroba),
    dominios: new Set(c.dominios),
    ...(c.faltouDelegacao ? { faltouDelegacao: true } : {}),
    ...(c.negados?.length ? { negados: new Set(c.negados) } : {}),
    avisos: [...c.avisos],
  };
}

/** em `ctx.devolucoes`: o trabalho veio de um nível abaixo, com a pasta já mudada */
export const SUBIU = "subiu de nível";

// ---------------------------------------------------------------- tempo e limites

/** Motivos de parada que o `check` do laço devolve; compare por igualdade. */
export const PAROU_TEMPO = "limite de tempo";
export const PAROU_MES = "limite do mês";

/**
 * Tempo ativo de um trabalho: começa a contar ao ser criado e para enquanto há cartão bloqueante aberto. Dois cartões ao
 * mesmo tempo são duas pausas, e só volta a contar quando os dois fecham.
 */
export class Relogio {
  private pausas = 0;
  private desde: number;

  /** `ativo`: o que o trabalho já tinha gasto (`contadores.tempoAtivoMs`) */
  constructor(private ativo = 0, private agora: () => number = Date.now) {
    this.desde = agora();
  }

  ativoMs(): number {
    // a hora do sistema pode ser acertada para trás no meio
    return this.pausas ? this.ativo : this.ativo + Math.max(0, this.agora() - this.desde);
  }

  pausar() {
    this.ativo = this.ativoMs();
    this.pausas++;
  }

  retomar() {
    if (this.pausas && --this.pausas === 0) this.desde = this.agora();
  }

  esgotou(minutos: number): boolean {
    return this.ativoMs() >= minutos * 60_000;
  }
}

/** As regras do nível com as cotas que o usuário já somou com "Continuar". */
export function comCotas(r: RegrasDoNivel, cotas: number): RegrasDoNivel {
  return { ...r, turnos: r.turnos * cotas, minutos: r.minutos * cotas, delegacoes: r.delegacoes * cotas, correcoes: r.correcoes * cotas };
}

/** No Baixo a cota zero é regra do nível, não limite. Com uma cota a mais, a recusa antiga deixa de contar. */
const faltouDelegacao = (t: TrabalhoSalvo, r: RegrasDoNivel) => !!t.ctx.faltouDelegacao && r.delegacoes > 0 && t.contadores.delegacoes >= r.delegacoes * t.contadores.cotas;

/**
 * Os limites que o trabalho bateu, pela ordem em que o cartão os cita. `regras`: as do nível, sem multiplicar pelas cotas.
 * Trabalho concluído só pode ter ficado sem delegação: quem terminou no último turno não foi parado por ele. A mesma falha
 * repetida e o limite do mês não saem dos contadores: quem os vê marca `t.limite`.
 */
export function limitesBatidos(t: TrabalhoSalvo, regras: RegrasDoNivel): LimiteBatido[] {
  const c = t.contadores;
  const r = comCotas(regras, c.cotas);
  const aberto = t.estado !== "concluido";
  return [
    ...(aberto && c.tempoAtivoMs >= r.minutos * 60_000 ? ["tempo" as const] : []),
    ...(aberto && c.turnos >= r.turnos ? ["turnos" as const] : []),
    ...(aberto && c.correcoes >= r.correcoes ? ["correcoes" as const] : []),
    ...(faltouDelegacao(t, regras) ? ["delegacoes" as const] : []),
  ];
}

/** O que vai em `t.limite`. */
export const limiteBatido = (t: TrabalhoSalvo, regras: RegrasDoNivel): LimiteBatido | undefined => limitesBatidos(t, regras)[0];

// ---------------------------------------------------------------- ações

/** O que se sabe do gasto da próxima rodada é o que as de antes gastaram: nenhum número aqui é previsão. */
function explicarContinuar(t: TrabalhoSalvo, limite: LimiteBatido): string {
  const r = TABELA_NIVEIS[t.nivel];
  const gasto = t.contadores.custoUsd > 0 ? ` Até aqui o trabalho gastou ${emDolares(t.contadores.custoUsd)}.` : "";
  return `${limite === "correcoes" ? "Tenta consertar de novo" : `Mais uma rodada, de até ${r.minutos} minutos`}, no mesmo nível e com gasto novo.${gasto}`;
}
const explicarSubir = (n: Nivel) => `Quem faz: ${TABELA_NIVEIS[n].quemFaz}.${TABELA_NIVEIS[n].plano ? " Antes, você aprova um plano." : ""} Costuma gastar mais.`;
const ENTREGAR = { acao: "entregar", rotulo: "Entregar como está", explica: "Fecha o trabalho assim, sem gastar mais. O recibo guarda o que ficou em aberto." } satisfies BotaoTrabalho;

/**
 * O que o usuário pode fazer com o trabalho agora (seções 4.3 e 5.2): vira os botões da mensagem, as opções do cartão
 * `limite` e a recusa de `agir`. No limite, chame com `t.limite` e o recibo já postos: é por eles que se sabe se vale
 * oferecer o nível acima. `nivelAcima`: só se já estiver pronto.
 */
export function acoesPossiveis(t: TrabalhoSalvo, o: { nivelAcima?: Nivel; areaSensivel?: boolean } = {}): BotaoTrabalho[] {
  if (t.versao > VERSAO) return [];
  const continuar: BotaoTrabalho = { acao: "continuar", rotulo: "Continuar", precisaDeSaldo: true };
  const parar: BotaoTrabalho = { acao: "parar", rotulo: "Parar" };
  const temContrato = !!t.contrato && (t.nivel === "extra" || t.nivel === "maximo");
  // rodando, o pedido entra no próximo turno; terminado, abre um trabalho de correção, que é gasto novo
  const mudar = (precisaDeSaldo: boolean): BotaoTrabalho[] => (temContrato ? [{ acao: "mudar-contrato", rotulo: "Mudar o contrato", ...(precisaDeSaldo ? { precisaDeSaldo } : {}) }] : []);

  switch (t.estado) {
    case "rodando":
      return [...(t.simplificar ? [] : [{ acao: "simplificar", rotulo: "Terminar mais simples" } satisfies BotaoTrabalho]), parar, ...mudar(false)];
    case "esperando_limite":
      return [continuar];
    case "esperando_plano":
      return [parar];
    case "esperando_resposta": {
      const limite = t.limite ?? t.cartao?.limite?.qual;
      // pergunta comum: quem responde é o cartão dela
      if (!limite || (t.cartao && t.cartao.kind !== "limite")) return [parar];
      const falhou = limite === "correcoes" || !!t.recibo?.itens.some((i) => i.situacao === "não concluído");
      const subir = o.nivelAcima && (falhou || limite === "delegacoes" || faltouDelegacao(t, TABELA_NIVEIS[t.nivel]));
      return [
        { ...continuar, explica: explicarContinuar(t, limite) },
        ...(subir ? [{ acao: "subir-nivel", rotulo: `Continuar no ${TABELA_NIVEIS[o.nivelAcima!].nome}`, precisaDeSaldo: true, explica: explicarSubir(o.nivelAcima!) } satisfies BotaoTrabalho] : []),
        ENTREGAR,
        { ...parar, explica: "Deixa parado, sem gastar mais. Dá para continuar depois." },
      ];
    }
    case "parado":
      return [continuar, ...mudar(true)];
    case "concluido":
    case "nao_concluido": {
      // no Máximo sem plano aprovado não há o que consertar
      const aberto = t.estado === "nao_concluido" && !t.entregue && (t.nivel !== "maximo" || !!t.plano?.aprovacao) && !!t.recibo?.itens.some((i) => i.situacao === "não concluído");
      const revisar = o.areaSensivel && (t.nivel === "baixo" || t.nivel === "medio") && !t.ctx.houveRevisao;
      return [
        ...(aberto ? [{ ...continuar, rotulo: "Consertar", explica: "O Chefe volta para resolver o que ficou em aberto, com gasto novo." }, ENTREGAR] : []),
        ...(revisar ? [{ acao: "revisar-diff", rotulo: "Revisar este diff", precisaDeSaldo: true } satisfies BotaoTrabalho] : []),
        ...mudar(true),
      ];
    }
  }
}
