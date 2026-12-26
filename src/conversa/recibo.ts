import { emDolares } from "../core/dinheiro.js";
import { verificarIntegridadeDiff } from "../core/loop/integridade.js";
import { tocouSeguranca } from "../core/loop/seguranca.js";
import { detectarSlopNoDiff } from "../core/loop/slop.js";
import { andamentoDe, antesDoOk, foraDoPlano, mudouForaDoPlano, partesQueFaltam } from "./condutor.js";
import { itensDoRecibo, marcoQueVale } from "./contrato.js";
import { TABELA_NIVEIS } from "./niveis.js";
import { consertados, faltaResponder, gravesAbertos, REVISOR_DE_FLUXO, REVISOR_DE_SEGURANCA } from "./revisao.js";
import { areaSensivel, arquivosDoDiff, compararTestes, nomesDosTestes, SEM_TESTES, soTextoEstiloDocs, tocaTela, type AreaSensivel, type FalhaDeTeste } from "./sinais.js";
import { SUBIU } from "./trabalho.js";
import { clip, type ItemRecibo, type LimiteBatido, type Recibo, type ResultadoDeTeste, type ResultadoRevisao, type SituacaoItem, type TrabalhoSalvo } from "./tipos.js";

/**
 * O recibo de um trabalho (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seções 2.8, 5.1 e 5.6). Quem lê não programa: frase curta,
 * sem jargão, dizendo o que não foi conferido e por quê. Só funções puras.
 */

export interface EntradaDoRecibo {
  /**
   * Com `estado`, `limite`, contadores, `ctx`, `revisoes` e `contrato` já atualizados. `parado` continua parado; esperando
   * algo é não concluído; nos outros estados, quem decide é o que ficou em aberto.
   */
  trabalho: TrabalhoSalvo;
  /** o que cada agente gastou, o Chefe primeiro; quem foi chamado várias vezes pode vir repetido */
  agentes: Recibo["agentes"];
  /** o diff desde a foto; ausente = não havia foto */
  patch?: string;
  /** o que foi feito antes de a foto ser trocada, como está agora */
  patchDeAntes?: string;
  /** o que `portoesDoDiff` devolveu na última conferência */
  portao?: string | null;
  /** os do fim, um por comando. Lista vazia = o projeto não tem comando de teste; ausente = não chegaram a rodar */
  testes?: ResultadoDeTeste[];
  /** `vista`: houve captura depois da última gravação. `motivo`: por que não houve */
  tela?: { vista: boolean; motivo?: string };
  /** gravados neste trabalho e invisíveis no diff, porque o projeto manda ignorar */
  foraDoDiff?: string[];
  /** o app fechou no meio e a foto original continuou valendo (seção 2.7) */
  pastaPodeTerMudado?: boolean;
  simulado?: boolean;
  /** o gasto do mês agora, já sem a reserva deste trabalho: com saldo, não foi o limite que o parou */
  mes?: { atingido?: boolean; reservadoUsd?: number };
}

// ---------------------------------------------------------------- frases

const umaLinha = (s: string, n: number) => clip(s.replace(/\s+/g, " ").trim(), n);
/** Texto de outro lugar como frase: maiúscula no começo e ponto no fim. */
const frase = (s: string, n = 300) => {
  const t = umaLinha(s, n);
  return t && `${t[0].toUpperCase()}${t.slice(1)}${/[.!?…]$/.test(t) ? "" : "."}`;
};
const lista = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}` : (xs[0] ?? ""));
const algunsDe = (xs: readonly string[], n: number) => (xs.length > n ? `${xs.slice(0, n).join(", ")} e mais ${xs.length - n}` : lista(xs));

const LIMITE: Record<LimiteBatido, string> = {
  tempo: "Acabou o tempo de trabalho deste nível.",
  turnos: "Acabaram os passos que este nível permite.",
  correcoes: "As tentativas de conserto deste nível não resolveram.",
  delegacoes: "Acabaram os pedidos de ajuda deste nível, e o Chefe seguiu sozinho.",
  mes: "O limite de gasto do mês foi atingido.",
};
function fraseDoLimite(e: EntradaDoRecibo, limite: LimiteBatido): string {
  if (limite !== "mes" || !e.mes || e.mes.atingido) return LIMITE[limite];
  return e.mes.reservadoUsd ? "O que resta do limite do mês está reservado para outro trabalho em andamento." : "O que resta do limite do mês não cobre o próximo passo.";
}

/** depois de "mexe em" */
const AREA: Record<AreaSensivel, string> = {
  login: "login",
  permissão: "permissões",
  dinheiro: "dinheiro",
  migração: "estrutura do banco de dados",
  segredo: "chaves secretas",
  pinos: "pinos da placa",
  tensão: "tensão elétrica",
};

interface FrasesDoComando { passou: string; falhou: string; antes: string; naoRodou: string; semTestes: string }
/** O que o comando confere, para quem não o reconhece pelo nome. */
function frasesDoComando(comando: string, umSo = false): FrasesDoComando {
  if (/\bbuild\b/i.test(comando)) return { passou: "O projeto monta sem erro", falhou: "O projeto não monta", antes: "O projeto já não montava antes deste trabalho", naoRodou: "Não deu para ver se o projeto monta", semTestes: "Não deu para ver se o projeto monta" };
  if (/\b(?:tsc|type-?check|mypy|pyright|lint|eslint|biome|ruff|flake8|clippy|vet)\b|\bcargo check\b/i.test(comando))
    return { passou: "A checagem de erros do código passou", falhou: "A checagem de erros do código não passa", antes: "A checagem de erros do código já não passava antes deste trabalho", naoRodou: "A checagem de erros do código não rodou", semTestes: "Não deu para ver se a checagem de erros do código passou" };
  return { passou: "Os testes do projeto passaram", falhou: "Os testes do projeto não passam", antes: `${umSo ? "Um teste do projeto já falhava" : "Alguns testes do projeto já falhavam"} antes deste trabalho`, naoRodou: "Os testes do projeto não rodaram", semTestes: "O comando de testes terminou, mas nenhum teste rodou" };
}

// ---------------------------------------------------------------- itens

function itensDoPortao(e: EntradaDoRecibo): ItemRecibo[] {
  const patch = [e.patch, e.patchDeAntes].filter(Boolean).join("\n");
  const itens: ItemRecibo[] = [];
  // visto aqui de novo, e não só pelo `portao`: segredo gravado nunca pode sair como concluído, mesmo que quem chama esqueça
  const seg = tocouSeguranca(patch);
  if (seg.bloqueia) {
    const onde = [...new Set(seg.segredos.map((s) => s.arquivo))];
    itens.push({ texto: "Uma senha ou chave ficou escrita nos arquivos do projeto", situacao: "não concluído", detalhe: `Quem abrir o projeto consegue ler. Está em ${algunsDe(onde, 3)}. Tire de lá antes de publicar e, se ela for de verdade, troque por outra.` });
  }
  const integ = verificarIntegridadeDiff(patch);
  if (integ.bloqueia) itens.push({ texto: "Uma conferência do projeto foi enfraquecida", situacao: "não concluído", detalhe: `Um teste foi apagado, pulado ou afrouxado, e pode esconder um erro. Está em ${algunsDe([...new Set(integ.duros.map((d) => d.arquivo))], 3)}.` });
  const slop = detectarSlopNoDiff(patch).filter((a) => a.severidade === "duro");
  if (slop.length) itens.push({ texto: "Ficou código provisório no lugar do definitivo", situacao: "não concluído", detalhe: `Está em ${algunsDe([...new Set(slop.map((a) => a.arquivo))], 3)}.` });
  if (e.portao && !itens.length) itens.push({ texto: "O que mudou não passou na conferência do app", situacao: "não concluído", detalhe: frase(e.portao) });
  return itens;
}

function detalheDaFalha(f: FalhaDeTeste, antes = ""): string {
  const n = nomesDosTestes(f);
  return [antes, n.length ? `${n.length === 1 ? "Falha" : "Falham"}: ${algunsDe(n.map((x) => `“${umaLinha(x, 80)}”`), 3)}.` : "", frase(`Comando: ${umaLinha(f.comando, 120)}`)].filter(Boolean).join(" ");
}

function itensDosTestes(e: EntradaDoRecibo, soTexto: boolean): ItemRecibo[] {
  const t = e.trabalho;
  if (!e.testes) return [{ texto: "Os testes do projeto não rodaram", situacao: "não conferido", ...(t.estado === "parado" ? {} : { detalhe: "O trabalho parou antes dessa conferência." }) }];
  // texto e estilo não têm o que testar: o aviso seria só barulho
  if (!e.testes.length) return soTexto ? [] : [{ texto: "Este projeto não tem testes automáticos", situacao: "não conferido", detalhe: "Abra e veja se funciona como você pediu." }];
  const c = compararTestes(t.ctx.testesDeAntes, e.testes);
  const itens: ItemRecibo[] = [
    ...c.novas.map((f): ItemRecibo => ({ texto: frasesDoComando(f.comando).falhou, situacao: "não concluído", detalhe: detalheDaFalha(f) })),
    ...c.semSaber.map((f): ItemRecibo => ({ texto: frasesDoComando(f.comando).falhou, situacao: "não concluído", detalhe: detalheDaFalha(f, "Não sei se já falhava antes, porque não deu para conferir no começo.") })),
    ...c.antigas.map((f): ItemRecibo => ({ texto: frasesDoComando(f.comando, nomesDosTestes(f).length === 1).antes, situacao: "já falhava antes", detalhe: detalheDaFalha(f) })),
  ];
  for (const r of e.testes) {
    if (r.situacao === "passou") itens.push({ texto: frasesDoComando(r.comando).passou, situacao: "conferido por comando", detalhe: frase(`Comando: ${umaLinha(r.comando, 120)}`) });
    if (r.situacao !== "nao-rodou") continue;
    const semTestes = r.assinatura.includes(SEM_TESTES);
    itens.push({
      texto: frasesDoComando(r.comando)[semTestes ? "semTestes" : "naoRodou"],
      situacao: "não conferido",
      detalhe: `${semTestes ? "O comando não deu erro e não mostrou o que conferiu" : t.ctx.recusados.includes(r.comando) ? "O comando não foi liberado" : "O comando não chegou ao fim"}: ${umaLinha(r.comando, 120)}.`,
    });
  }
  return itens;
}

const FOCO: Partial<Record<ResultadoRevisao["foco"], string>> = { "contrato-e-logica": "se faz o que foi combinado", "seguranca-e-dados": "segurança e dados", tela: "a tela", correcao: "os consertos" };

/** Uma leitura da mudança: a do trabalho inteiro ou, num plano com mais de uma etapa, a de cada etapa (`n`). */
interface Leitura { n?: number; rs: ResultadoRevisao[] }

function leituras(t: TrabalhoSalvo): Leitura[] {
  if (!t.plano?.aprovacao) return [{ rs: t.revisoes }];
  const { marco, revisoes } = andamentoDe(t);
  // trabalho salvo antes de cada leitura levar a etapa: se não é da de agora, é de uma que já fechou. As do nível de baixo não são do plano
  const deBaixo = t.ctx.devolucoes.some(([chave]) => chave === SUBIU) || t.revisoes.slice(0, revisoes).some((r) => r.marco !== undefined);
  const semMarco = (n: number, i: number) => (i >= revisoes ? n === marco : n < marco && !deBaixo);
  const varias = t.plano.marcos.length > 1;
  return Array.from({ length: marco }, (_, i) => i + 1)
    .map((n): Leitura => ({ ...(varias ? { n } : {}), rs: t.revisoes.filter((r, i) => (r.marco === undefined ? semMarco(n, i) : r.marco === n)) }))
    // a etapa de agora só entra se alguém já a leu, ou se mudou algo nela que ninguém leu
    .filter((l, i) => i + 1 < marco || marco === 1 || l.rs.length > 0 || !t.ctx.revisado);
}

function porQueNaoRevisou(e: EntradaDoRecibo, itens: readonly ItemRecibo[], { n, rs }: Leitura = { rs: e.trabalho.revisoes }): string {
  const t = e.trabalho;
  const falhas = rs.filter((r) => r.estado === "falhou");
  // na etapa, quem devia ler tudo falhou primeiro; o segundo revisor desligado não é o motivo de ninguém ter lido
  const falhou = n === undefined ? falhas.at(-1) : falhas[0];
  // a etapa fechou sem leitura, e o trabalho seguiu: o motivo é o dela, e não o de agora
  if (n !== undefined && n < andamentoDe(t).marco) return falhou?.motivo ? frase(falhou.motivo) : t.ctx.semRevisao ? frase(t.ctx.semRevisao) : "";
  // que parou, e por quê, o recibo já diz uma vez
  if (t.estado === "parado" && !t.motivo) return "";
  if (t.simplificar) return "Você pediu para terminar mais simples.";
  if (t.ctx.semRevisao) return frase(t.ctx.semRevisao);
  if (falhou) return falhou.motivo ? frase(falhou.motivo) : "O revisor não conseguiu terminar.";
  if (t.estado === "parado") return "";
  if (t.limite && t.limite !== "delegacoes" && t.limite !== "correcoes") return fraseDoLimite(e, t.limite);
  if (itens.some((i) => i.situacao === "não concluído")) return "A revisão só começa quando o resto passa.";
  return "O trabalho terminou antes da revisão.";
}

function itensDaRevisao(e: EntradaDoRecibo, soTexto: boolean, anteriores: readonly ItemRecibo[]): ItemRecibo[] {
  const t = e.trabalho;
  const regras = TABELA_NIVEIS[t.nivel];
  const areas = areaSensivel(e.patch ?? "").map((a) => AREA[a]);
  const mexe = areas.length ? `a mudança mexe em ${lista(areas)}` : "";
  const partes = leituras(t).map((l) => {
    const leram = l.rs.filter((r) => r.estado !== "falhou" && r.foco !== "tela" && r.passada === 1);
    // só segurança não é a leitura inteira
    const leu = leram.some((r) => r.revisor !== REVISOR_DE_SEGURANCA) ? leram : [];
    return { ...l, leu, quantos: new Set(leu.filter((r) => r.estado === "ok").map((r) => `${r.revisor}|${r.modelo}`)).size };
  });
  const leu = partes.flatMap((p) => p.leu);
  const nadaMudou = e.patch !== undefined && !e.patch.trim();
  const abertos = gravesAbertos(t.revisoes);
  const itens: ItemRecibo[] = abertos.map(({ achado, porque }) => ({
    texto: `Defeito grave em aberto: ${umaLinha(achado.problema, 240)}`,
    situacao: "não concluído",
    detalhe: `${porque} Onde: ${achado.arquivo}${achado.linha ? `, linha ${achado.linha}` : ""}.`,
  }));

  const relidos = consertados(t.revisoes);
  const consertos: ItemRecibo[] = relidos.slice(0, 3).map((a) => ({ texto: `Consertado e relido: ${umaLinha(a.problema, 240)}`, situacao: "revisado" }));
  if (relidos.length > 3) consertos.push({ texto: `Mais ${relidos.length === 4 ? "um problema consertado e relido" : `${relidos.length - 3} problemas consertados e relidos`}`, situacao: "revisado" });

  // o Revisor de antes dos níveis só deixa marca no contexto
  if (!leu.length && !(t.ctx.houveRevisao && !t.revisoes.length)) {
    // o que mudou está fora do diff, e o item dele já diz que ninguém leu
    if (nadaMudou) return [...itens, ...consertos];
    // pedida pelo botão e sem resultado: o motivo é o da tentativa, não o do nível
    if (regras.revisao === "nenhuma" && !t.revisoes.length) {
      if (mexe) itens.push({ texto: `Ninguém revisou, e ${mexe}`, situacao: "não revisado", detalhe: `No nível ${regras.nome} não há revisão. Peça uma antes de usar de verdade.` });
    } else if (soTexto) itens.push({ texto: "A mudança não passou por revisão", situacao: "não revisado", detalhe: "Ela é só de texto, estilo ou documentação." });
    else {
      const porque = porQueNaoRevisou(e, anteriores);
      itens.push({ texto: mexe ? `Ninguém revisou, e ${mexe}` : "Ninguém revisou esta mudança", situacao: "não revisado", ...(porque ? { detalhe: porque } : {}) });
    }
    return [...itens, ...consertos];
  }

  const conta = (rs: readonly ResultadoRevisao[]) => {
    const achados = rs.flatMap((r) => r.achados.map((a) => ({ a, resposta: r.respostas.find((x) => x.id === a.id), decisao: r.conferente.find((x) => x.id === a.id) })));
    // o que continua em aberto já tem a linha dele
    const recusados = achados.filter((x) => x.resposta?.decisao === "recusado" && x.a.gravidade !== "menor" && !abertos.some((a) => a.achado.id === x.a.id));
    if (!achados.length) return rs.length ? "Nenhum defeito apontado." : "";
    return [`${achados.length === 1 ? "Apontou 1 problema" : `Apontou ${achados.length} problemas`}.`, ...recusados.slice(0, 2).map((x) => `O Chefe não concordou com “${umaLinha(x.a.problema, 120)}”: ${frase(x.resposta!.motivo, 160)}${x.decisao ? ` Um segundo olhar ${x.decisao.vale ? "confirmou o defeito" : "deu razão a ele"}: ${frase(x.decisao.motivo, 200)}` : ""}`)].join(" ");
  };
  const parou = (p: (typeof partes)[number]) => (p.leu.length ? !p.quantos : !t.revisoes.length && !!t.ctx.revisaoParcial);
  const leitura = (p: (typeof partes)[number]) => (parou(p) ? "parou" : t.revisoes.length && !p.leu.length ? "ninguém" : p.quantos);
  // todas as etapas lidas do mesmo jeito: vale dizer uma vez só, da mudança inteira
  const juntas = new Set(partes.map(leitura)).size === 1;
  const revisores = (n: number) => (n > 1 ? `${n === 2 ? "Dois" : n} revisores leram` : "Um revisor leu");
  for (const p of juntas ? partes.slice(0, 1) : partes) {
    const oque = juntas ? "a mudança" : `a etapa ${p.n}`;
    const disse = conta(juntas ? leu : p.leu);
    const como = leitura(p);
    // de quem usou a tela, cada item do contrato já diz o que faltou
    const faltaram = (juntas ? partes : [p]).flatMap(({ rs }) => rs.filter((r) => r.foco !== "correcao" && r.revisor !== REVISOR_DE_FLUXO && (r.estado === "falhou" || (r.estado === "parcial" && como !== "parou")) && !rs.some((o) => o !== r && o.estado === "ok" && o.foco === r.foco && o.revisor === r.revisor)));
    if (como === "ninguém") {
      const porque = porQueNaoRevisou(e, anteriores, p);
      itens.push({ texto: `Ninguém revisou ${oque}`, situacao: "não revisado", ...(porque ? { detalhe: porque } : {}) });
      continue;
    }
    const soUm = regras.revisao === "dois-revisores" && como !== "parou" && como < 2;
    if (como === "parou") itens.push({ texto: `A revisão parou antes do fim${juntas ? "" : ` n${oque}`}`, situacao: "não revisado", detalhe: [mexe && frase(mexe), disse].filter(Boolean).join(" ") || "Só parte da mudança foi lida." });
    else if (juntas || !soUm) itens.push({ texto: `${revisores(como)} ${oque}`, situacao: "revisado", ...(disse ? { detalhe: disse } : {}) });
    if (soUm) itens.push({ texto: `Só um revisor leu ${oque}`, situacao: "não revisado", detalhe: [`O nível ${regras.nome} pede dois.`, faltaram[0]?.motivo && frase(faltaram[0].motivo), !juntas && disse].filter(Boolean).join(" ") });
    else for (const r of faltaram) {
      const texto = `Uma parte da revisão não terminou${FOCO[r.foco] ? `: ${FOCO[r.foco]}` : ""}`;
      if (!itens.some((i) => i.texto === texto)) itens.push({ texto, situacao: "não revisado", ...(r.motivo ? { detalhe: frase(r.motivo) } : {}) });
    }
  }
  const agora = leitura(partes[partes.length - 1]);
  itens.push(...consertos);

  // de todas as passadas, também a da tela e a releitura do conserto
  const semResposta = t.revisoes.flatMap((r) => (r.estado === "falhou" ? [] : faltaResponder(r))).filter((a) => a.gravidade === "importante");
  if (semResposta.length) itens.push({ texto: `${semResposta.length === 1 ? "Um problema apontado na revisão ficou" : `${semResposta.length} problemas apontados na revisão ficaram`} sem resposta`, situacao: "não concluído", detalhe: frase(semResposta[0].problema, 240) });
  if (!t.ctx.revisado && !nadaMudou && agora !== "parou" && agora !== "ninguém") itens.push({ texto: "O que mudou depois da revisão não foi relido", situacao: "não revisado" });
  const doContrato = (r: ResultadoRevisao, s: string) => r.revisor === REVISOR_DE_FLUXO && !!t.contrato?.itens.some((i) => new RegExp(`\\b${i.id}\\b`, "i").test(s));
  const olhar = [...new Set(t.revisoes.flatMap((r) => (r.estado === "falhou" ? [] : r.naoConferido.filter((s) => !doContrato(r, s)))).map((s) => umaLinha(s, 240)).filter(Boolean))];
  for (const texto of olhar.slice(0, 5)) itens.push({ texto, situacao: "não conferido", detalhe: "Quem revisou avisou que não olhou." });
  if (olhar.length > 5) itens.push({ texto: `Mais ${olhar.length === 6 ? "um ponto" : `${olhar.length - 5} pontos`} que a revisão não olhou`, situacao: "não conferido" });
  return itens;
}

/** Parou antes do ok do plano: nada foi construído, e nada foi conferido. Pergunta simples sai sem itens. */
function itensSemOk(e: EntradaDoRecibo): ItemRecibo[] {
  const t = e.trabalho;
  const mudou = mudouForaDoPlano(e.patch ?? "", andamentoDe(t).aceitos);
  return [
    ...itensDoPortao(e),
    ...(mudou ? [{ texto: "Arquivos do projeto mudaram antes do seu ok", situacao: "não concluído", detalhe: `Nada disso foi conferido: ${algunsDe([...mudou.criados, ...mudou.mudados], 5)}.` } satisfies ItemRecibo] : []),
    ...(t.etapa !== "entender" ? [{ texto: "O plano não chegou ao seu ok", situacao: "não concluído", detalhe: "Nada foi construído." } satisfies ItemRecibo] : []),
  ];
}

/** O que o plano aprovado prometia e não ficou pronto, e o que mudou sem estar nele. */
function itensDoPlano(e: EntradaDoRecibo): ItemRecibo[] {
  const t = e.trabalho;
  if (!t.plano?.aprovacao) return [];
  const { marco } = andamentoDe(t);
  const faltam = partesQueFaltam(t);
  // quem pediu para terminar mais simples já sabe que ficou parte de fora
  const situacao = t.simplificar ? "não conferido" : "não concluído";
  const fora = foraDoPlano(t, arquivosDoDiff(e.patch ?? ""));
  // só no fim: antes disso ele ainda pode ser chamado
  const acabou = !faltam.length && !t.plano.marcos.some((m) => m.n > marco);
  const naoEntraram = acabou ? t.plano.equipe.filter((x) => x.marcado && !x.serve && !x.sempre && !e.agentes.some((a) => a.agente === x.id)) : [];
  return [
    ...t.plano.marcos.flatMap((m): ItemRecibo[] =>
      m.n > marco
        ? [{ texto: `A etapa ${m.n} do plano não começou: ${umaLinha(m.titulo, 160)}`, situacao }]
        : m.n === marco && faltam.length
          ? [{ texto: `A etapa ${m.n} do plano não ficou pronta: ${umaLinha(m.titulo, 160)}`, situacao, detalhe: `Falta entregar: ${algunsDe(faltam.map((p) => umaLinha(p.titulo, 80)), 4)}.` }]
          : [],
    ),
    ...(fora.length ? [{ texto: `${fora.length === 1 ? "Mudou um arquivo que não estava" : `Mudaram ${fora.length} arquivos que não estavam`} no plano`, situacao: "não conferido", detalhe: `Passou pelas mesmas conferências, mas você não tinha visto: ${algunsDe(fora, 5)}.` } satisfies ItemRecibo] : []),
    ...(naoEntraram.length ? [{ texto: `Você pediu ${lista(naoEntraram.map((x) => x.nome))}, e o Chefe não chamou`, situacao: "não conferido" } satisfies ItemRecibo] : []),
  ];
}

/** Extra: o que mudou antes de haver contrato, e continua mudado. */
function itensAntesDoContrato(e: EntradaDoRecibo): ItemRecibo[] {
  const agora = arquivosDoDiff(e.patch ?? "");
  const antes = (e.trabalho.antesDoContrato ?? []).filter((a) => agora.includes(a));
  return antes.length ? [{ texto: antes.length === 1 ? "Um arquivo mudou antes de haver o combinado" : `${antes.length} arquivos mudaram antes de haver o combinado`, situacao: "não conferido", detalhe: `Veja se é o que você queria: ${algunsDe(antes, 5)}.` }] : [];
}

/** O que foi gravado e o diff não mostra. Do Alto para cima havia quem lesse; abaixo, "não revisado" pediria uma revisão que também não o veria. */
function itensForaDoDiff(e: EntradaDoRecibo): ItemRecibo[] {
  const fora = e.foraDoDiff ?? [];
  if (!fora.length) return [];
  const um = fora.length === 1;
  return [{ texto: `${um ? "Um arquivo ficou" : `${fora.length} arquivos ficaram`} fora da conferência`, situacao: TABELA_NIVEIS[e.trabalho.nivel].revisao === "nenhuma" ? "não conferido" : "não revisado", detalhe: `O projeto manda ignorar ${um ? "este arquivo" : "estes arquivos"} (.gitignore), e ninguém leu o que mudou: ${algunsDe(fora, 5)}.` }];
}

/** Só o que mudou na pasta e o que foi combinado têm o que conferir: resposta a uma pergunta sai com o recibo sem itens. */
function itensDaMudanca(e: EntradaDoRecibo): ItemRecibo[] {
  const t = e.trabalho;
  const patch = e.patch;
  if (TABELA_NIVEIS[t.nivel].plano && antesDoOk(t) && !t.contrato) return itensSemOk(e);
  const combinado = [...(t.contrato ? itensDoRecibo(t.contrato, marcoQueVale(t)) : []), ...itensDoPlano(e)];
  const mudou = patch === undefined ? t.ctx.escreveu : !!patch.trim();
  if (!mudou && !t.ctx.ficouSemRevisao && !t.fezAntes?.length && !e.foraDoDiff?.length) return combinado.length ? [{ texto: "Nenhum arquivo mudou neste trabalho", situacao: "não conferido" }, ...combinado] : [];
  const soTexto = mudou && soTextoEstiloDocs(patch ?? "");
  const semContrato: ItemRecibo[] = TABELA_NIVEIS[t.nivel].contrato && !t.contrato ? [{ texto: "O que foi combinado não ficou escrito", situacao: "não conferido", detalhe: `O Chefe não registrou o contrato, então não dá para dizer, item por item, o que ficou pronto.${mudou && patch ? ` Mudou sem combinar: ${algunsDe(arquivosDoDiff(patch), 5)}.` : ""}` }] : [];
  const itens = [...itensDoPortao(e), ...itensDosTestes(e, soTexto), ...combinado, ...semContrato, ...itensAntesDoContrato(e)];
  itens.push(...itensDaRevisao(e, soTexto, itens), ...itensForaDoDiff(e));
  if (tocaTela(patch ?? ""))
    itens.push(
      e.tela?.vista
        ? { texto: "A tela foi aberta e olhada depois da mudança", situacao: "conferido na tela" }
        : { texto: "Tela não conferida", situacao: "não conferido", detalhe: `${t.simplificar ? "Você pediu para terminar mais simples." : e.tela?.motivo ? frase(e.tela.motivo) : "Ninguém abriu a tela depois da mudança."} Abra e veja se ficou como você queria.` },
    );
  if (patch === undefined) itens.push({ texto: "Não deu para ver tudo o que mudou na pasta", situacao: "não conferido", detalhe: "Faltou a cópia de antes do trabalho. Por isso não procurei senha escrita nos arquivos nem teste apagado." });
  if (t.ctx.ficouSemRevisao || t.fezAntes?.length) itens.push({ texto: "O que foi feito antes da pausa ficou fora desta conferência", situacao: "não conferido", detalhe: `A pasta mudou enquanto o trabalho esperava.${t.fezAntes?.length ? ` ${t.ctx.ficouSemRevisao ? "Ninguém releu" : "São estes"}: ${algunsDe(t.fezAntes, 5)}.` : ""}` });
  if (e.pastaPodeTerMudado) itens.push({ texto: "A pasta pode ter mudado enquanto o app estava fechado", situacao: "não conferido", detalhe: "O que mudou nesse tempo entrou aqui como se fosse deste trabalho." });
  return itens;
}

/** O que ficou para trás numa lista de muitos itens. O que deu certo está na resposta do Chefe. */
function itensDaLista(t: TrabalhoSalvo): ItemRecibo[] {
  const lista = t.ultracode?.itens ?? [];
  const falharam = lista.filter((i) => i.estado === "falhou");
  const faltam = lista.filter((i) => i.estado === "falta");
  const nomes = (l: typeof lista) => algunsDe(l.map((i) => umaLinha(i.alvo, 80)), 4);
  return [
    ...(falharam.length ? [{ texto: `${falharam.length === 1 ? "Um item" : `${falharam.length} itens`} da lista de ${lista.length} não ${falharam.length === 1 ? "deu" : "deram"} certo`, situacao: "não conferido", detalhe: `${nomes(falharam)}. ${frase(falharam[0].motivo ?? "", 200)}`.trim() } satisfies ItemRecibo] : []),
    ...(faltam.length ? [{ texto: `${faltam.length === 1 ? "Um item" : `${faltam.length} itens`} da lista de ${lista.length} não ${faltam.length === 1 ? "foi lido" : "foram lidos"}`, situacao: "não conferido", detalhe: `${nomes(faltam)}.` } satisfies ItemRecibo] : []),
  ];
}

/** O que a pessoa não liberou, e não rodou depois. */
function itensNegados(t: TrabalhoSalvo): ItemRecibo[] {
  const l = t.ctx.negados ?? [];
  return l.length ? [{ texto: `Não foi liberado, e ficou sem fazer: ${algunsDe(l.map((x) => `“${umaLinha(x, 120)}”`), 3)}`, situacao: "não conferido" }] : [];
}

/** O trabalho acabou, nada ficou quebrado, e mesmo assim uma parte do pedido não foi feita? */
export function faltouParte(t: TrabalhoSalvo): boolean {
  return !!t.ctx.negados?.length || !!t.ultracode?.itens.some((i) => i.estado === "falhou" || i.estado === "falta") || (!!t.plano?.aprovacao && (partesQueFaltam(t).length > 0 || t.plano.marcos.some((m) => m.n > andamentoDe(t).marco)));
}

// ---------------------------------------------------------------- recibo

/** Chamadas repetidas do mesmo agente no mesmo modelo viram uma linha. */
function somarAgentes(agentes: Recibo["agentes"]): Recibo["agentes"] {
  const por = new Map<string, Recibo["agentes"][number]>();
  for (const a of agentes) {
    const k = `${a.agente}|${a.modelo}`;
    const s = por.get(k);
    por.set(k, s ? { ...s, custoUsd: s.custoUsd + a.custoUsd, turnos: s.turnos + a.turnos } : { ...a });
  }
  return [...por.values()];
}

export function montarRecibo(e: EntradaDoRecibo): Recibo {
  const t = e.trabalho;
  const itens = [...itensDaMudanca(e), ...itensNegados(t), ...itensDaLista(t)];
  if (t.simplificar) itens.push({ texto: "Terminado mais simples, a seu pedido", situacao: "não conferido", detalhe: "Fechei com o que já estava feito: sem novas ajudas, sem novos consertos e sem revisão." });
  const aberto = itens.find((i) => i.situacao === "não concluído");
  const esperando = t.estado === "esperando_limite" || t.estado === "esperando_resposta" || t.estado === "esperando_plano";
  const estado: Recibo["estado"] = t.estado === "parado" ? "parado" : aberto || esperando || t.estado === "nao_concluido" ? "nao_concluido" : "concluido";
  const agentes = somarAgentes(e.agentes);
  const arquivos = new Set([...arquivosDoDiff(e.patch ?? ""), ...(t.fezAntes ?? []), ...(e.foraDoDiff ?? [])]).size;
  const limite = t.limite && fraseDoLimite(e, t.limite);
  const motivo =
    estado === "parado"
      ? t.motivo && frase(t.motivo)
      : estado === "concluido"
        ? t.limite === "delegacoes" ? limite : undefined
        : (limite ?? (t.motivo ? frase(t.motivo) : aberto && frase(aberto.texto)));
  return {
    trabalho: t.id,
    nivel: t.nivel,
    estado,
    ...(motivo ? { motivo } : {}),
    agentes,
    // o total nunca aparece menor que a soma das linhas, mesmo que um contador tenha ficado para trás
    custoUsd: Math.max(t.contadores.custoUsd, agentes.reduce((s, a) => s + a.custoUsd, 0)),
    tempoAtivoMs: t.contadores.tempoAtivoMs,
    arquivos,
    itens,
    ...(estado === "concluido" && faltouParte(t) ? { emParte: true as const } : {}),
    // sem item nenhum e com arquivo mudado, só pode ser texto ou estilo num projeto sem testes
    ...(arquivos && !itens.length ? { semItens: "Só mudou texto ou estilo: não há teste para isso." } : {}),
    ...(e.simulado ? { simulado: true } : {}),
  };
}

/** O recibo de um trabalho já terminado depois de uma revisão pedida pelo botão: só a parte dela muda. */
export function comRevisao(r: Recibo, e: Pick<EntradaDoRecibo, "trabalho" | "agentes" | "patch">): Recibo {
  const itens = [...r.itens.filter((i) => i.situacao !== "não revisado"), ...itensDaRevisao(e, false, [])];
  const aberto = itens.find((i) => i.situacao === "não concluído");
  const agentes = somarAgentes(e.agentes);
  const motivo = r.motivo ?? (aberto && frase(aberto.texto));
  const { emParte, semItens, ...resto } = r;
  return {
    ...resto,
    ...(emParte && !aberto ? { emParte } : {}),
    ...(semItens && !itens.length ? { semItens } : {}),
    estado: aberto ? "nao_concluido" : r.estado,
    ...(motivo ? { motivo } : {}),
    agentes,
    custoUsd: Math.max(e.trabalho.contadores.custoUsd, agentes.reduce((s, a) => s + a.custoUsd, 0)),
    itens,
  };
}

const GRUPOS_DO_TEXTO: { titulo: string; situacoes: SituacaoItem[] }[] = [
  { titulo: "Falta resolver", situacoes: ["não concluído"] },
  { titulo: "Ficou sem conferir", situacoes: ["não revisado", "não conferido"] },
  { titulo: "Já falhava antes", situacoes: ["já falhava antes"] },
  { titulo: "Conferido", situacoes: ["conferido por comando", "conferido na tela", "revisado"] },
];

/**
 * O recibo em texto, para o fim da resposta: primeiro o que falta, depois o que passou. Vazio quando não há o que dizer
 * (pergunta respondida, nada mudou).
 */
export function textoDoRecibo(r: Recibo): string {
  if (r.estado === "concluido" && !r.itens.length && !r.arquivos) return "";
  const falta = r.itens.some((i) => i.situacao === "não conferido" || i.situacao === "não revisado");
  const titulo = r.estado === "parado" ? "Parado." : r.estado === "nao_concluido" ? "Não concluído." : falta ? "Pronto, com partes sem conferir." : "Pronto.";
  const repetido = r.itens.some((i) => frase(i.texto) === r.motivo);
  const min = Math.round(r.tempoAtivoMs / 60_000);
  const pe = [
    `Nível ${TABELA_NIVEIS[r.nivel].nome}`,
    ...(r.agentes.length ? [lista([...new Set(r.agentes.map((a) => a.nome))])] : []),
    ...(r.arquivos ? [r.arquivos === 1 ? "1 arquivo mudado" : `${r.arquivos} arquivos mudados`] : []),
    min ? `${min} min` : "menos de 1 min",
    `${emDolares(r.custoUsd)}${r.simulado ? " (simulado)" : ""}`,
  ];
  return [
    // a tela tira este texto pelo título: o que muda vem depois dele
    `**${titulo}**${r.emParte ? " Uma parte do pedido não foi feita." : ""}${r.motivo && !repetido ? ` ${r.motivo}` : ""}`,
    ...GRUPOS_DO_TEXTO.map((g) => {
      const itens = r.itens.filter((i) => g.situacoes.includes(i.situacao));
      return itens.length ? `**${g.titulo}:**\n${itens.map((i) => `- ${frase(i.texto, 400)}${i.detalhe ? ` ${i.detalhe}` : ""}`).join("\n")}` : "";
    }),
    pe.join(" · "),
  ]
    .filter(Boolean)
    .join("\n\n");
}
