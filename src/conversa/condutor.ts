import { matchWritePath } from "../agent/permissions.js";
import { estimarAgente, type PrecoPorMilhao } from "../core/conta-mes.js";
import { parseDiffUnificado } from "../core/loop/escopo.js";
import { bashSoLe } from "./conferencia.js";
import { jaVale, lerContrato } from "./contrato.js";
import { areasSeCruzam } from "./delegacao.js";
import { dentroDasAreas, saiDaPasta } from "./especialistas.js";
import { TABELA_NIVEIS, TETOS } from "./niveis.js";
import {
  clip,
  GRUPOS,
  type AchadoRevisao,
  type AndamentoDoPlano,
  type Contrato,
  type EspecialistaNoPlano,
  type EtapaTrabalho,
  type GrupoEspecialista,
  type MudouFora,
  type PartePlano,
  type PlanoMaximo,
  type RespostaAoAchado,
  type TrabalhoSalvo,
} from "./tipos.js";

/**
 * O condutor do Máximo (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seção 5.8): o plano que o Chefe propõe, as etapas do trabalho e o
 * que cada uma deixa fazer. Só funções puras: recebem o trabalho e devolvem outro, sem mudar o recebido, sem relógio e sem
 * disco. Quem salva, abre cartão, chama agente e muda `estado` é `conversa.ts`. Etapa `fazer` é a dos outros níveis: aqui, nada
 * é barrado nela.
 */

const CHEFE = "chefe";
/** onde se grava antes do ok do usuário */
export const PASTAS_DE_PLANO: readonly string[] = ["plano/**", "artefatos/**", "referencias/**"];
const MAX_LEITORES = 4;
const MAX_MARCOS = 3;
const AJUDE = "ajude no que couber à sua área";
const VOCE_PEDIU = "você pediu";
const NAO_EXPLICOU = "o Chefe não explicou";

/** O que o condutor precisa saber de cada especialista instalado, na ordem em que a lista deve aparecer. */
export interface EspecialistaInstalado {
  id: string;
  nome: string;
  /** de `grupoPadrao`: arquivo antigo do usuário não traz o campo */
  grupo: GrupoEspecialista;
  /** áreas de gravação; vazio = só lê */
  escrita: readonly string[];
  /** por que não pode ser chamado agora; ausente = pode */
  indisponivel?: string;
}

export type Permissao = { ok: true } | { ok: false; motivo: string };
export type Passo = { ok: true; trabalho: TrabalhoSalvo } | { ok: false; erro: string };

const PODE: Permissao = { ok: true };
const nao = (motivo: string): Permissao => ({ ok: false, motivo });

export function andamentoDe(t: TrabalhoSalvo): AndamentoDoPlano {
  return { leitores: 0, pediuMotivos: false, marco: 1, prontas: [], desenhos: [], falhas: [], desfazer: { criados: [], mudados: [] }, aceitos: [], revisoes: 0, ...t.andamento };
}

/** O usuário ainda não aprovou o plano? Aqui nenhum código é gravado, e "Terminar mais simples" equivale a Parar. */
export function antesDoOk(t: TrabalhoSalvo): boolean {
  return t.etapa === "entender" || t.etapa === "planejar" || t.etapa === "criticar" || t.etapa === "aprovar";
}

// ---------------------------------------------------------------- ler e validar o plano

/** O plano como o Chefe mandou, antes de o app conferir e completar. */
export interface PlanoLido extends Pick<PlanoMaximo, "resumo" | "marcos" | "partes"> {
  contrato: Contrato | { faltou: string[] };
  equipe: Pick<EspecialistaNoPlano, "id" | "serve" | "tarefa" | "motivo">[];
}

const txt = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const textos = (v: unknown) => (Array.isArray(v) ? v.map(txt).filter(Boolean) : []);
const objetos = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map((x: unknown) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {})) : []);
const inteiro = (v: unknown) => (Number.isInteger(Number(v)) ? Number(v) : 0);

function caminho(p: string): string {
  const c = p.replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/^(\.\/)+/, "").replace(/\/$/, "/**");
  return c === "" || c === "." ? "**" : c;
}

/**
 * Lê os argumentos de `propor_plano`. Nunca recusa: o que falta fica vazio, e `validarPlano` diz tudo de uma vez.
 * `anterior` e `aPedido` são os de `lerContrato`.
 */
export function lerPlano(args: Record<string, unknown>, anterior?: Contrato, o: { aPedido?: boolean } = {}): PlanoLido {
  return {
    resumo: txt(args.resumo),
    contrato: lerContrato((args.contrato && typeof args.contrato === "object" ? args.contrato : {}) as Record<string, unknown>, anterior, o),
    marcos: objetos(args.marcos)
      .map((m) => ({ n: inteiro(m.n), titulo: txt(m.titulo), funciona: txt(m.funciona) }))
      .sort((a, b) => a.n - b.n),
    partes: objetos(args.partes).map((p) => ({
      id: txt(p.id).toUpperCase(),
      titulo: txt(p.titulo),
      autor: txt(p.autor).toLowerCase(),
      arquivos: [...new Set(textos(p.arquivos).map(caminho))],
      ...(txt(p.interface) ? { interface: txt(p.interface) } : {}),
      teste: txt(p.teste),
      depende: [...new Set(textos(p.depende).map((d) => d.toUpperCase()))],
      marco: inteiro(p.marco),
    })),
    equipe: objetos(args.equipe)
      // o Chefe não é especialista: listar a si mesmo não é erro, só não conta
      .filter((e) => txt(e.id).toLowerCase() !== CHEFE)
      .map((e) => ({ id: txt(e.id), serve: e.serve === true || e.serve === "true", motivo: txt(e.motivo), ...(txt(e.tarefa) ? { tarefa: txt(e.tarefa) } : {}) })),
  };
}

/** Os ciclos de dependência, cada um como o caminho que se fecha. */
function ciclos(partes: readonly PartePlano[]): string[][] {
  const achados: string[][] = [];
  const visto = new Set<string>();
  const visitar = (id: string, trilha: string[]) => {
    const volta = trilha.indexOf(id);
    if (volta >= 0) return void achados.push([...trilha.slice(volta), id]);
    if (visto.has(id)) return;
    visto.add(id);
    // depender de si mesma já é dito à parte
    for (const d of partes.find((p) => p.id === id)?.depende ?? []) if (d !== id) visitar(d, [...trilha, id]);
  };
  for (const p of partes) visitar(p.id, []);
  return achados;
}

const repetidos = (l: readonly string[]) => [...new Set(l.filter((x, i) => x && l.indexOf(x) !== i))];

/**
 * Confere o plano inteiro. `faltou`: o que impede de seguir, escrito para o Chefe. `semMotivo`: os especialistas instalados que
 * ele não explicou; ficam à parte porque isto o app pede uma vez e depois completa. Indisponível não precisa de motivo.
 */
export function validarPlano(plano: PlanoLido, especialistas: readonly EspecialistaInstalado[]): { faltou: string[]; semMotivo: string[] } {
  const faltou: string[] = [];
  const { marcos, partes, equipe } = plano;
  const instalado = (id: string) => especialistas.find((e) => e.id === id);
  if (!plano.resumo) faltou.push("resumo");
  if ("faltou" in plano.contrato) faltou.push(...plano.contrato.faltou.map((f) => `contrato: ${f}`));
  else {
    const { itens } = plano.contrato;
    // o que já vinha de antes do plano, com situação ou nota, vale desde o primeiro marco
    const semMarco = marcos.length > 1 ? itens.filter((i) => !i.marco && !i.situacao && !i.detalhe) : [];
    if (semMarco.length) faltou.push(`contrato: diga em que marco funciona cada item (falta em ${semMarco.map((i) => `“${clip(i.comportamento, 60)}”`).join(", ")})`);
    for (const i of itens) if (i.marco && !marcos.some((m) => m.n === i.marco)) faltou.push(`contrato: “${clip(i.comportamento, 60)}” é do marco ${i.marco}, que não existe`);
  }

  if (!marcos.length || marcos.length > MAX_MARCOS) faltou.push(`marcos: de 1 a ${MAX_MARCOS} (${marcos.length === 1 ? "veio 1" : `vieram ${marcos.length}`})`);
  if (marcos.some((m, i) => m.n !== i + 1)) faltou.push(`marcos: numere em ordem a partir de 1 (vieram ${marcos.map((m) => m.n).join(", ")})`);
  for (const m of marcos) {
    const falta = (["titulo", "funciona"] as const).filter((c) => !m[c]);
    if (falta.length) faltou.push(`marco ${m.n}: falta ${falta.join(" e ")}`);
    if (!partes.some((p) => p.marco === m.n)) faltou.push(`marco ${m.n}: nenhuma parte é dele`);
  }

  if (!partes.length) faltou.push("partes: pelo menos uma");
  for (const id of repetidos(partes.map((p) => p.id))) faltou.push(`${id}: duas partes com o mesmo id`);
  const autores = especialistas.filter((e) => e.escrita.length && !e.indisponivel).map((e) => e.id);
  for (const [i, p] of partes.entries()) {
    const quem = /^P\d{1,3}$/.test(p.id) ? p.id : `parte ${i + 1}`;
    const diz = (s: string) => faltou.push(`${quem}: ${s}`);
    if (quem !== p.id) diz(`o id precisa ser P1, P2 e assim por diante${p.id ? ` (veio "${clip(p.id, 40)}")` : ""}`);
    const falta = [...(p.titulo ? [] : ["titulo"]), ...(p.autor ? [] : ["autor"]), ...(p.arquivos.length ? [] : ["arquivos"]), ...(p.teste ? [] : ["teste"])];
    if (falta.length) diz(`falta ${falta.join(", ")}`);
    if (!marcos.some((m) => m.n === p.marco)) diz(`o marco ${p.marco} não existe`);

    const autor = instalado(p.autor);
    if (p.autor && p.autor !== CHEFE) {
      if (!autor) diz(`o autor "${clip(p.autor, 40)}" não está instalado (use ${[CHEFE, ...autores].join(", ")})`);
      else if (autor.indisponivel) diz(`${autor.nome} está indisponível: ${autor.indisponivel}`);
      else if (!autor.escrita.length) diz(`${autor.nome} só lê, então não pode ser autor`);
    }
    for (const a of p.arquivos) {
      if (saiDaPasta(a)) diz(`\`${a}\` sai da pasta do projeto`);
      else if (autor?.escrita.length && !dentroDasAreas(a, autor.escrita)) diz(`\`${a}\` está fora das áreas de ${autor.nome} (${autor.escrita.join(", ")})`);
    }

    for (const d of p.depende) {
      const outra = partes.find((x) => x.id === d);
      if (d === p.id) diz("depende dela mesma");
      else if (!outra) diz(`depende de ${d}, que não existe`);
      else if (outra.marco > p.marco) diz(`é do marco ${p.marco} e depende de ${d}, que só vem no marco ${outra.marco}`);
    }
    const esperam = partes.filter((x) => x !== p && x.depende.includes(p.id)).map((x) => x.id);
    if (esperam.length && !p.interface) diz(`falta interface, porque ${esperam.join(" e ")} depende${esperam.length > 1 ? "m" : ""} dela`);
  }
  for (const c of ciclos(partes)) faltou.push(`dependência em círculo: ${c.join(" → ")}`);

  for (const id of repetidos(equipe.map((e) => e.id))) faltou.push(`equipe: ${id} aparece duas vezes`);
  for (const e of equipe) {
    const esp = instalado(e.id);
    const partesDele = partes.filter((p) => p.autor === e.id).map((p) => p.id);
    if (!esp) faltou.push(`equipe: "${clip(e.id, 40)}" não está instalado`);
    else if (e.serve && esp.indisponivel) faltou.push(`equipe: ${e.id} está indisponível (${esp.indisponivel}) e não pode servir`);
    else if (e.serve && !e.tarefa && !partesDele.length) faltou.push(`equipe: falta a tarefa de ${e.id}`);
    else if (!e.serve && partesDele.length) faltou.push(`equipe: ${e.id} é autor de ${partesDele.join(" e ")}, mas está como quem não serve`);
  }
  return { faltou, semMotivo: especialistas.filter((e) => !e.indisponivel && !equipe.find((x) => x.id === e.id)?.motivo).map((e) => e.id) };
}

/**
 * A lista que vai no cartão: todos os instalados, na ordem do grupo. Quem o Chefe não explicou entra com o motivo do app e
 * `semMotivo`; se ele for autor de uma parte, continua servindo, senão a parte dele sumiria sem ninguém pedir.
 */
export function completarEquipe(plano: PlanoLido, especialistas: readonly EspecialistaInstalado[]): EspecialistaNoPlano[] {
  const temTela = !("faltou" in plano.contrato) && plano.contrato.itens.some((i) => i.prova.tipo === "tela");
  return GRUPOS.flatMap((g) => especialistas.filter((e) => e.grupo === g)).map((esp) => {
    const dito = plano.equipe.find((e) => e.id === esp.id);
    const partes = plano.partes.filter((p) => p.autor === esp.id);
    const serve = !esp.indisponivel && (dito?.motivo ? dito.serve : partes.length > 0);
    const tarefa = dito?.tarefa ?? partes.map((p) => p.titulo).join("; ");
    return {
      id: esp.id,
      nome: esp.nome,
      grupo: esp.grupo,
      serve,
      ...(serve && tarefa ? { tarefa } : {}),
      motivo: dito?.motivo || (esp.indisponivel ? "não pode ser chamado agora" : NAO_EXPLICOU),
      ...(dito?.motivo || esp.indisponivel ? {} : { semMotivo: true }),
      marcado: serve,
      ...(esp.id === "revisor-codigo" || (esp.id === "revisor-fluxo" && temTela) ? { sempre: true } : {}),
    };
  });
}

/** Preço e máximo de turnos de um agente: "chefe" ou id do especialista. Sem preço, vale o do Chefe, para errar para mais. */
export type CustoDoAgente = (id: string) => { preco?: PrecoPorMilhao; turnos: number } | undefined;

/**
 * Faixa de custo do que vem depois do ok. `usdDe`: cada agente roda uma vez e nada falha. `usdAte`: cada parte falha até o Chefe
 * assumir, os revisores releem e o conferente decide. É a mesma conta presumida das reservas do mês, sem nada medido.
 */
export function estimarPlano(plano: Pick<PlanoMaximo, "contrato" | "marcos" | "partes" | "equipe">, custo: CustoDoAgente): PlanoMaximo["estimativa"] {
  const um = (id: string) => {
    const c = custo(id);
    return estimarAgente(c?.preco, c?.turnos ?? Infinity);
  };
  const chefe = um(CHEFE);
  const revisao = 2 * um("revisor-codigo") + (plano.contrato.itens.some((i) => i.prova.tipo === "tela") ? um("revisor-fluxo") : 0);
  let usdDe = plano.marcos.length * (chefe + revisao);
  let usdAte = plano.marcos.length * (2 * chefe + 2 * revisao + um("conferente"));
  for (const p of plano.partes) {
    usdDe += um(p.autor);
    // autor, correção, reforço no modelo do Chefe ou perto dele, e o Chefe no fim
    usdAte += p.autor === CHEFE ? 2 * chefe : 2 * um(p.autor) + 2 * Math.max(chefe, um(p.autor));
  }
  for (const e of plano.equipe) {
    if (!e.marcado || plano.partes.some((p) => p.autor === e.id)) continue;
    usdDe += um(e.id);
    usdAte += 2 * um(e.id);
  }
  return { usdDe, usdAte };
}

/**
 * A chamada `propor_plano` inteira: lê, confere, completa a equipe se for a segunda vez, estima e avança a etapa. `texto` é a
 * resposta ao Chefe. O trabalho volta sempre, também na recusa, porque ela precisa ser lembrada: salve-o.
 */
export function proporPlano(t: TrabalhoSalvo, args: Record<string, unknown>, o: { especialistas: readonly EspecialistaInstalado[]; custo: CustoDoAgente }): { ok: boolean; trabalho: TrabalhoSalvo; texto: string } {
  const { contratoVisto } = andamentoDe(t);
  const lido = lerPlano(args, contratoJaVisto(t), { aPedido: !!contratoVisto });
  const { faltou, semMotivo } = validarPlano(lido, o.especialistas);
  const semDestino = t.etapa === "criticar" ? semResposta(t.plano) : [];
  if (semDestino.length) faltou.push(`crítica: responda ${semDestino.join(", ")} com responder_revisao antes da versão nova`);
  const pedeMotivos = semMotivo.length > 0 && !andamentoDe(t).pediuMotivos;
  if (faltou.length || pedeMotivos || "faltou" in lido.contrato) {
    const tudo = [...faltou, ...(pedeMotivos ? [`equipe: falta o motivo de ${semMotivo.join(", ")} (por que serve, ou por que não)`] : [])];
    const p = proximaEtapa(t, { tipo: "plano-recusado", pediuMotivos: pedeMotivos });
    if (!p.ok) return { ok: false, trabalho: t, texto: `erro: ${p.erro}` };
    return { ok: false, trabalho: p.trabalho, texto: `erro: plano recusado. Corrija e mande o plano inteiro de novo:\n${tudo.map((f) => `- ${f}`).join("\n")}` };
  }
  const equipe = completarEquipe(lido, o.especialistas);
  const base = { resumo: lido.resumo, contrato: { ...lido.contrato, equipe: emContrato(equipe) }, marcos: lido.marcos, partes: lido.partes, equipe };
  const p = proximaEtapa(t, { tipo: "plano", plano: { ...base, estimativa: estimarPlano(base, o.custo) } });
  if (!p.ok) return { ok: false, trabalho: t, texto: `erro: ${p.erro}` };
  const v = p.trabalho.plano?.versao;
  return { ok: true, trabalho: p.trabalho, texto: `ok: plano versão ${v} aceito. ${p.trabalho.etapa === "aprovar" ? "Ele vai agora para o usuário aprovar." : "Um crítico vai ler antes do usuário."}` };
}

/**
 * O contrato contra o qual um plano novo é comparado: o do cartão que o usuário pediu para mudar ou, se o trabalho subiu do
 * Extra, o que já valia, com o que falhou nele. Rascunho que o usuário não viu não conta: tirar um item dali não é voltar atrás.
 */
const contratoJaVisto = (t: TrabalhoSalvo): Contrato | undefined => andamentoDe(t).contratoVisto ?? t.contrato;

const emContrato = (equipe: readonly EspecialistaNoPlano[]): Contrato["equipe"] => equipe.filter((e) => e.marcado).map((e) => ({ agente: e.id, motivo: e.motivo }));

// ---------------------------------------------------------------- etapas

export type EventoDoPlano =
  /** um leitor começou a trabalhar */
  | { tipo: "leitor" }
  | { tipo: "plano-recusado"; pediuMotivos?: boolean }
  | { tipo: "plano"; plano: Omit<PlanoMaximo, "versao" | "critica" | "aprovacao"> }
  | { tipo: "critica"; achados: AchadoRevisao[] }
  | { tipo: "critico-falhou"; motivo: string }
  /** `responder_revisao` sobre a crítica */
  | { tipo: "respostas"; respostas: RespostaAoAchado[] }
  /** antes de abrir o cartão, o diff mostrou mudança fora das pastas de plano */
  | { tipo: "mudou-fora"; mudou: MudouFora }
  | { tipo: "pedir-mudanca" }
  /** entrega de quem desenha */
  | { tipo: "desenho"; agente: string; entregou: boolean }
  /** quem estava marcado foi desligado, ou ficou sem modelo, depois do ok */
  | { tipo: "indisponivel"; agente: string }
  /** `passou`: entregue e com o teste dela passando */
  | { tipo: "parte"; id: string; passou: boolean }
  /** testes, contrato, uso real e revisores terminaram; `aCorrigir`: algo volta ao Chefe */
  | { tipo: "conferido"; aCorrigir: boolean }
  /** a correção foi relida, e o conferente decidiu o que foi recusado */
  | { tipo: "corrigido"; graveAberto: boolean }
  | { tipo: "marco-entregue" }
  /** o Chefe quer encerrar a etapa */
  | { tipo: "encerrou" };

/** Em que etapa cada evento cabe, e como dizer quando não cabe. */
const CABE: Record<EventoDoPlano["tipo"], { em: readonly EtapaTrabalho[]; nome: string }> = {
  leitor: { em: ["entender"], nome: "leitura antes do plano" },
  "plano-recusado": { em: ["entender", "planejar", "criticar"], nome: "propor plano" },
  plano: { em: ["entender", "planejar", "criticar"], nome: "propor plano" },
  critica: { em: ["criticar"], nome: "crítica do plano" },
  "critico-falhou": { em: ["criticar"], nome: "crítica do plano" },
  respostas: { em: ["criticar"], nome: "resposta à crítica" },
  "mudou-fora": { em: ["criticar", "aprovar"], nome: "conferência antes do cartão" },
  "pedir-mudanca": { em: ["aprovar"], nome: "pedido de mudança" },
  desenho: { em: ["desenhar"], nome: "entrega de desenho" },
  indisponivel: { em: ["desenhar", "construir"], nome: "especialista que deixou de atender" },
  parte: { em: ["construir"], nome: "entrega de parte" },
  conferido: { em: ["conferir"], nome: "conferência" },
  corrigido: { em: ["corrigir"], nome: "correção" },
  "marco-entregue": { em: ["entregar"], nome: "entrega do marco" },
  encerrou: { em: ["desenhar", "construir", "corrigir"], nome: "encerrar a etapa" },
};

/** O crítico ainda precisa ler esta versão? É o que o app faz ao entrar em `criticar` e ao reabrir nela. */
export function esperaCritico(t: TrabalhoSalvo): boolean {
  return t.etapa === "criticar" && !t.plano?.critica;
}

/** Achados graves e importantes da crítica que o Chefe ainda não respondeu. */
function semResposta(plano: PlanoMaximo | undefined): string[] {
  const c = plano?.critica;
  return c ? c.achados.filter((a) => a.gravidade !== "menor" && !c.respostas.some((r) => r.id === a.id)).map((a) => a.id) : [];
}

/** Quem o usuário deixou entrar e desenha antes de alguém construir. Se ele é autor de uma parte, o trabalho dele é a parte. */
const temParte = (t: TrabalhoSalvo, id: string) => !!t.plano?.partes.some((p) => p.autor === id);
const desenhistas = (t: TrabalhoSalvo) => (t.plano?.equipe ?? []).filter((e) => e.marcado && e.grupo === "planejar" && !temParte(t, e.id));
const falhasDe = (a: AndamentoDoPlano, id: string) => a.falhas.filter((x) => x === id).length;
/** depois de duas falhas o especialista está desligado na conversa: esperar por ele prenderia o trabalho */
export const desenhosQueFaltam = (t: TrabalhoSalvo, a = andamentoDe(t)): EspecialistaNoPlano[] => desenhistas(t).filter((e) => !a.desenhos.includes(e.id) && falhasDe(a, e.id) < TETOS.falhasParaDesligar);
/** as do marco atual */
export const partesQueFaltam = (t: TrabalhoSalvo, a = andamentoDe(t)): PartePlano[] => (t.plano?.partes ?? []).filter((p) => p.marco === a.marco && !a.prontas.includes(p.id));

/**
 * O trabalho depois do evento, já na etapa seguinte, ou por que o evento não cabe agora. A aprovação é `aplicarAprovacao`.
 * Entrar em `aprovar` ainda não é abrir o cartão: antes, passe o diff por `mudouForaDoPlano`.
 */
export function proximaEtapa(t: TrabalhoSalvo, ev: EventoDoPlano): Passo {
  const cabe = CABE[ev.tipo];
  const erro = (e: string): Passo => ({ ok: false, erro: e });
  if (!cabe.em.includes(t.etapa)) return erro(`${cabe.nome} não cabe na etapa ${t.etapa}`);
  const a = andamentoDe(t);
  const vai = (etapa: EtapaTrabalho, muda: Partial<AndamentoDoPlano> = {}, plano = t.plano): Passo => ({ ok: true, trabalho: { ...t, etapa, ...(plano ? { plano } : {}), andamento: { ...a, ...muda } } });

  switch (ev.tipo) {
    case "leitor":
      return vai("entender", { leitores: a.leitores + 1 });
    case "plano-recusado":
      return vai(t.etapa === "criticar" ? "criticar" : "planejar", ev.pediuMotivos ? { pediuMotivos: true } : {});
    case "plano": {
      const falta = t.etapa === "criticar" ? semResposta(t.plano) : [];
      if (falta.length) return erro(`antes da versão nova, responda ${falta.join(", ")} com responder_revisao`);
      // a versão 2 leva a crítica que a fez existir. Plano que voltou só para desfazer uma gravação também não paga outro crítico
      const soDesfez = a.desfazer.criados.length + a.desfazer.mudados.length > 0;
      const critica = t.etapa === "criticar" || soDesfez ? t.plano?.critica : undefined;
      const versao = (t.plano?.versao ?? 0) + 1;
      // o combinado leva o número do plano que a pessoa leu; se já havia um do nível de baixo, ele continua a conta
      const contrato = { ...ev.plano.contrato, versao: Math.max(versao, ev.plano.contrato.versao) };
      const plano: PlanoMaximo = { ...ev.plano, contrato, versao, ...(critica ? { critica } : {}) };
      return vai(critica ? "aprovar" : "criticar", { desfazer: { criados: [], mudados: [] } }, plano);
    }
    case "critica":
    case "critico-falhou": {
      if (!t.plano) return erro("não há plano para criticar");
      if (t.plano.critica) return erro("a crítica deste plano já chegou");
      const achados = ev.tipo === "critica" ? ev.achados : [];
      return vai(achados.length ? "criticar" : "aprovar", {}, { ...t.plano, critica: { achados, respostas: [], ...(ev.tipo === "critica" ? {} : { semCritico: ev.motivo.trim() || "sem motivo" }) } });
    }
    case "respostas": {
      const c = t.plano?.critica;
      if (!t.plano || !c?.achados.length) return erro("a crítica deste plano ainda não chegou");
      const fora = ev.respostas.filter((r) => !c.achados.some((x) => x.id === r.id)).map((r) => r.id);
      const semMotivo = ev.respostas.filter((r) => !r.motivo.trim()).map((r) => r.id);
      if (fora.length || semMotivo.length) return erro([fora.length ? `não há achado ${fora.join(", ")} (são ${c.achados.map((x) => x.id).join(", ")})` : "", semMotivo.length ? `falta o motivo em ${semMotivo.join(", ")}` : ""].filter(Boolean).join("; "));
      const novas = new Map([...c.respostas, ...ev.respostas].map((r) => [r.id, r]));
      return vai("criticar", {}, { ...t.plano, critica: { ...c, respostas: [...novas.values()] } });
    }
    case "mudou-fora":
      return vai("planejar", { desfazer: ev.mudou });
    case "pedir-mudanca":
      return vai("planejar", t.plano ? { contratoVisto: t.plano.contrato } : {});
    case "desenho": {
      if (!desenhistas(t).some((e) => e.id === ev.agente)) return erro(`${ev.agente} não está entre quem desenha neste plano`);
      const muda = ev.entregou ? { desenhos: [...new Set([...a.desenhos, ev.agente])] } : { falhas: [...a.falhas, ev.agente] };
      return vai(desenhosQueFaltam(t, { ...a, ...muda }).length ? "desenhar" : "construir", muda);
    }
    case "indisponivel": {
      // esperar por quem não atende mais prenderia o trabalho, também depois de Continuar
      if (desenhosQueFaltam(t, a).some((e) => e.id === ev.agente)) {
        const falhas = [...a.falhas, ...Array<string>(TETOS.falhasParaDesligar).fill(ev.agente)];
        return vai(desenhosQueFaltam(t, { ...a, falhas }).length ? "desenhar" : "construir", { falhas });
      }
      const dele = partesQueFaltam(t, a).filter((p) => p.autor === ev.agente);
      if (t.etapa !== "construir" || !dele.length) return erro(`${ev.agente} não tem o que entregar agora`);
      const passo = vai("construir");
      return passo.ok ? { ...passo, trabalho: { ...passo.trabalho, plano: { ...t.plano!, partes: t.plano!.partes.map((p) => (dele.includes(p) ? { ...p, autor: CHEFE } : p)) } } } : passo;
    }
    case "parte": {
      const parte = t.plano?.partes.find((p) => p.id === ev.id);
      if (!parte) return erro(`não há parte ${ev.id} no plano`);
      if (parte.marco !== a.marco) return erro(`${ev.id} é do marco ${parte.marco}, e este é o marco ${a.marco}`);
      const sem = a.prontas.filter((x) => x !== ev.id);
      const muda = ev.passou ? { prontas: [...sem, ev.id] } : { prontas: sem, falhas: [...a.falhas, ev.id] };
      return vai(partesQueFaltam(t, { ...a, ...muda }).length ? "construir" : "conferir", muda);
    }
    case "conferido":
      return vai(ev.aCorrigir && !t.simplificar ? "corrigir" : "entregar");
    case "corrigido": {
      const resta = t.contadores.correcoes < TABELA_NIVEIS[t.nivel].correcoes * t.contadores.cotas;
      return vai(ev.graveAberto && resta && !t.simplificar ? "corrigir" : "entregar");
    }
    case "marco-entregue":
      if (t.simplificar) return erro("o usuário pediu para terminar mais simples: nenhum marco novo");
      if (!t.plano?.marcos.some((m) => m.n === a.marco + 1)) return erro("este era o último marco");
      return vai("construir", { marco: a.marco + 1, revisoes: t.revisoes.length });
    case "encerrou": {
      if (t.simplificar) return vai(t.etapa === "corrigir" ? "entregar" : "conferir");
      if (t.etapa === "desenhar") return erro(`falta a entrega de ${desenhosQueFaltam(t, a).map((e) => e.id).join(", ")}`);
      if (t.etapa === "construir") {
        const faltam = partesQueFaltam(t, a).map((p) => p.id);
        return faltam.length ? erro(`falta entregar ${faltam.join(", ")}, com o teste de cada uma passando`) : vai("conferir");
      }
      return erro("a correção ainda não foi conferida");
    }
  }
}

/**
 * O usuário aprovou o plano com estes especialistas marcados. Quem é autor e foi desmarcado passa a parte ao Chefe. Só vale uma
 * vez: depois dela a etapa é outra, e a segunda chamada é recusada. `agora` vai na aprovação.
 */
export function aplicarAprovacao(t: TrabalhoSalvo, marcados: readonly string[], nota: string | undefined, o: { especialistas: readonly EspecialistaInstalado[]; agora: number }): Passo {
  if (t.etapa !== "aprovar" || !t.plano) return { ok: false, erro: "não há plano esperando aprovação" };
  const ids = [...new Set(marcados)];
  const estranhos = ids.filter((id) => !t.plano!.equipe.some((e) => e.id === id));
  if (estranhos.length) return { ok: false, erro: `não estão neste plano: ${estranhos.map((x) => clip(x, 40)).join(", ")}` };
  // a situação de agora, e não a de quando o cartão abriu: ele pode ter esperado dias
  const fora = ids.flatMap((id) => {
    const e = o.especialistas.find((x) => x.id === id);
    return !e ? [`${id} não está mais instalado`] : e.indisponivel ? [`${e.nome} está indisponível: ${e.indisponivel}`] : [];
  });
  if (fora.length) return { ok: false, erro: fora.join("; ") };
  const equipe = t.plano.equipe.map((e): EspecialistaNoPlano => {
    const marcado = ids.includes(e.id);
    // o motivo do Chefe era para ele não entrar: no combinado vale o de quem decidiu
    return { ...e, marcado, ...(marcado && !e.tarefa ? { tarefa: AJUDE } : {}), ...(marcado && !e.serve ? { motivo: VOCE_PEDIU } : {}) };
  });
  const contrato: Contrato = { ...t.plano.contrato, equipe: emContrato(equipe) };
  const plano: PlanoMaximo = {
    ...t.plano,
    contrato,
    equipe,
    partes: t.plano.partes.map((p) => (ids.includes(p.autor) ? p : { ...p, autor: CHEFE })),
    aprovacao: { em: o.agora, marcados: ids, ...(nota?.trim() ? { nota: nota.trim() } : {}) },
  };
  const { foto: _, ...a } = andamentoDe(t);
  const novo: TrabalhoSalvo = { ...t, plano, contrato, andamento: { ...a, marco: 1, prontas: [], desenhos: [], falhas: [], revisoes: t.revisoes.length } };
  return { ok: true, trabalho: { ...novo, etapa: desenhistas(novo).length ? "desenhar" : "construir" } };
}

// ---------------------------------------------------------------- o que cada etapa deixa fazer

/**
 * O que o diff mostra fora das pastas de plano, ou `undefined` se nada. É a última porta antes do cartão: o que passou por um
 * `bash` mal lido aparece aqui. `aceitos`: mudanças de que o usuário já sabe.
 */
export function mudouForaDoPlano(patch: string, aceitos: readonly string[] = []): MudouFora | undefined {
  const r: MudouFora = { criados: [], mudados: [] };
  const fora = (c: string | undefined): c is string => c !== undefined && !matchWritePath(c, PASTAS_DE_PLANO) && !aceitos.includes(c);
  for (const f of parseDiffUnificado(patch)) {
    const renomeado = !!f.caminhoAntigo && !!f.caminhoNovo && f.caminhoAntigo !== f.caminhoNovo;
    if (fora(f.caminho)) (f.adicionado || renomeado ? r.criados : r.mudados).push(f.caminho || "(arquivo que não deu para identificar)");
    if (renomeado && fora(f.caminhoAntigo)) r.mudados.push(f.caminhoAntigo);
  }
  return r.criados.length + r.mudados.length ? r : undefined;
}

/** `src/api` pode ser um arquivo ou a pasta: vale para os dois. */
export const areasDasPartes = (partes: readonly PartePlano[]) => [...new Set(partes.flatMap((p) => p.arquivos))].flatMap((x) => (x.endsWith("*") ? [x] : [x, `${x}/**`]));

/** Destes arquivos, os que o plano aprovado não citava. Antes do ok, nenhum. */
export function foraDoPlano(t: Pick<TrabalhoSalvo, "plano">, arquivos: readonly string[]): string[] {
  if (!t.plano?.aprovacao) return [];
  const areas = [...areasDasPartes(t.plano.partes), ...PASTAS_DE_PLANO];
  return arquivos.filter((a) => !matchWritePath(a, areas));
}

/**
 * Onde `quem` ("chefe" ou id do especialista) pode gravar agora. `["**"]` = sem corte do plano, valem as áreas dele. Serve de
 * `grava_em` de quem é chamado.
 */
export function areasPara(t: TrabalhoSalvo, quem: string = CHEFE): readonly string[] {
  const a = andamentoDe(t);
  const desfazer = [...a.desfazer.criados, ...a.desfazer.mudados];
  switch (t.etapa) {
    case "fazer":
      return ["**"];
    // o Chefe só lê; o `produto` anota em `plano/` o que o usuário respondeu
    case "entender":
      return quem === CHEFE ? [] : PASTAS_DE_PLANO;
    case "planejar":
    case "criticar":
      return quem === CHEFE ? [...PASTAS_DE_PLANO, ...desfazer] : PASTAS_DE_PLANO;
    case "desenhar":
      return quem === CHEFE ? PASTAS_DE_PLANO : ["**"];
    case "construir":
    case "corrigir": {
      const partes = (t.plano?.partes ?? []).filter((p) => p.marco <= a.marco);
      const dele = partes.filter((p) => p.autor === quem && (p.marco === a.marco || t.etapa === "corrigir"));
      // o Chefe junta as partes, e quem foi marcado sem parte ajuda nelas
      const comPastas = areasDasPartes(quem === CHEFE || !dele.length ? partes : dele);
      return quem === CHEFE ? [...comPastas, ...PASTAS_DE_PLANO] : comPastas;
    }
    default:
      return [];
  }
}

const POR_QUE_NAO_GRAVA: Partial<Record<EtapaTrabalho, string>> = {
  entender: "nesta etapa você só lê; quando souber o que construir, chame propor_plano",
  aprovar: "o plano está esperando o ok do usuário",
  conferir: "a conferência está rodando",
  entregar: "o marco já foi conferido",
};

/** `caminho` é relativo à pasta do projeto. */
export function podeGravar(t: TrabalhoSalvo, caminhoDoArquivo: string, quem: string = CHEFE): Permissao {
  const areas = areasPara(t, quem);
  if (!saiDaPasta(caminhoDoArquivo) && matchWritePath(caminhoDoArquivo, areas)) return PODE;
  const porque = POR_QUE_NAO_GRAVA[t.etapa];
  if (porque && !(t.etapa === "entender" && quem !== CHEFE)) return nao(porque);
  if (antesDoOk(t)) return nao(`antes do ok do usuário, só se grava em ${PASTAS_DE_PLANO.join(", ")}`);
  if (t.etapa === "desenhar") return nao(`nesta etapa quem desenha trabalha, e você só grava em ${PASTAS_DE_PLANO.join(", ")}`);
  const depois = t.plano?.partes.find((p) => p.marco > andamentoDe(t).marco && matchWritePath(caminhoDoArquivo, areasDasPartes([p])));
  if (depois) return nao(`\`${caminhoDoArquivo}\` é da parte ${depois.id}, do marco ${depois.marco}, que ainda não abriu`);
  // o plano esquece arquivos, e quem junta as partes precisa deles: o recibo conta quais foram
  if (quem === CHEFE && !saiDaPasta(caminhoDoArquivo)) return PODE;
  return nao(`\`${caminhoDoArquivo}\` não está no plano aprovado, que grava em ${areas.join(", ")}. Se ele fizer falta, termine o que cabe no plano e conte em \`pendente\` o que ficou`);
}

/** Comando de `bash`, de qualquer agente. Antes do ok, só o que reconhecidamente lê. */
export function podeRodar(t: TrabalhoSalvo, comando: string): Permissao {
  if (!antesDoOk(t) || bashSoLe(comando) || apagaCriado(comando, andamentoDe(t).desfazer.criados)) return PODE;
  return nao("antes do ok do usuário, o bash só roda comando que lê (ls, cat, grep, git log e parecidos)");
}

/** `rm` de um arquivo só, criado durante o trabalho fora das pastas de plano. O que já existia volta por `edit_file`. */
function apagaCriado(comando: string, criados: readonly string[]): boolean {
  const m = /^\s*rm(?:\s+-f)?\s+(?:"([^"]+)"|'([^']+)'|(\S+))\s*$/.exec(comando);
  const alvo = m?.[1] ?? m?.[2] ?? m?.[3];
  // o nome de um arquivo também pode ter `$(...)`
  return !!alvo && !/[$`*?]/.test(alvo) && criados.includes(alvo.replace(/\\/g, "/").replace(/^\.\//, ""));
}

/** O Chefe (ou um `@` do usuário) pode chamar este especialista nesta etapa? O nível e as cotas são conferidos à parte. */
export function podeDelegar(t: TrabalhoSalvo, e: EspecialistaInstalado): Permissao {
  if (t.etapa === "fazer") return PODE;
  if (e.indisponivel) return nao(`${e.nome} está indisponível: ${e.indisponivel}`);
  if (t.simplificar) return nao("o usuário pediu para terminar mais simples: nenhuma delegação nova");
  const soPlano = e.escrita.every((x) => dentroDasAreas(x, PASTAS_DE_PLANO));
  const marcado = !!t.plano?.equipe.some((x) => x.id === e.id && x.marcado);
  switch (t.etapa) {
    case "entender":
      if (e.id === "produto" && soPlano) return PODE;
      if (e.grupo !== "ler" || e.escrita.length) return nao(`antes do plano, só quem lê e o produto: ${e.nome} ${e.escrita.length ? "grava" : "não é do grupo que lê"}`);
      return andamentoDe(t).leitores < MAX_LEITORES ? PODE : nao(`já foram ${MAX_LEITORES} leitores; use o que eles trouxeram e proponha o plano`);
    case "planejar":
    case "criticar":
      return (e.grupo === "ler" || e.grupo === "planejar") && soPlano ? PODE : nao(`antes do ok do usuário, só quem lê ou planeja, sem gravar fora de ${PASTAS_DE_PLANO.join(", ")}`);
    case "desenhar":
      if (marcado && e.grupo !== "ler" && e.grupo !== "planejar") return nao(`${e.nome} entra depois que os desenhos forem entregues`);
      break;
    case "construir":
    case "corrigir":
      break;
    default:
      return nao(POR_QUE_NAO_GRAVA[t.etapa] ?? "não cabe nesta etapa");
  }
  return marcado ? PODE : nao(`o usuário não marcou ${e.nome} no plano; faça você mesmo`);
}

/** O que estas áreas e as do especialista têm em comum. Nada em comum = `undefined`, e valem as dele. */
function emComum(areas: readonly string[], escrita: readonly string[]): string[] | undefined {
  const r = [...new Set([...areas.filter((a) => dentroDasAreas(a, escrita)), ...escrita.filter((e) => dentroDasAreas(e, areas))])];
  return r.length ? r : undefined;
}

/**
 * O que um pedido a este especialista é, depois do ok: as partes que ele vai entregar (nenhuma = ajuda), onde ele grava e se é a
 * vez do modelo pesado. O Chefe diz a parte pelo id; com uma só dele faltando, não precisa.
 */
export function pedidoDeParte(t: TrabalhoSalvo, e: EspecialistaInstalado, tarefa: string): { partes: PartePlano[]; gravaEm?: string[]; reforco: boolean } | { erro: string } {
  const a = andamentoDe(t);
  const ajuda = () => {
    const gravaEm = e.escrita.length ? emComum(areasPara(t, e.id), e.escrita) : undefined;
    // sem corte valeriam as áreas dele inteiras, e com elas a parte do marco que ainda não abriu
    const espera = gravaEm ? undefined : t.plano?.partes.find((p) => p.autor === e.id && p.marco > a.marco);
    if (espera) return { erro: `${e.nome} só tem a parte ${espera.id}, do marco ${espera.marco}, e este é o marco ${a.marco}` };
    return { partes: [], ...(gravaEm ? { gravaEm } : {}), reforco: false };
  };
  if (t.etapa !== "construir") return ajuda();
  const citadas = [...new Set([...tarefa.matchAll(/\bP\d{1,3}\b/gi)].map((m) => m[0].toUpperCase()))];
  const depois = t.plano?.partes.find((p) => p.autor === e.id && p.marco > a.marco && citadas.includes(p.id));
  if (depois) return { erro: `${depois.id} é do marco ${depois.marco}, e este é o marco ${a.marco}` };
  const dele = partesQueFaltam(t, a).filter((p) => p.autor === e.id);
  if (!dele.length) return ajuda();
  const ditas = dele.filter((p) => citadas.includes(p.id));
  const partes = ditas.length ? ditas : dele.length === 1 ? dele : [];
  if (!partes.length) return { erro: `diga em \`tarefa\` o id da parte: ${dele.map((p) => p.id).join(" ou ")}` };
  for (const p of partes) {
    if (quemFaz(t, p).tentativa === "chefe-assume") return { erro: `${p.id} já falhou três vezes: agora faça você mesmo` };
    const falta = p.depende.filter((d) => !a.prontas.includes(d) && !partes.some((x) => x.id === d));
    if (falta.length) return { erro: `${p.id} depende de ${falta.join(" e ")}, que ainda não ${falta.length > 1 ? "estão prontas" : "está pronta"}. Se for sua, grave, rode o teste dela e peça de novo` };
  }
  const gravaEm = emComum(areasDasPartes(partes), e.escrita);
  return { partes, ...(gravaEm ? { gravaEm } : {}), reforco: partes.some((p) => quemFaz(t, p).tentativa === "reforco") };
}

// ---------------------------------------------------------------- partes

/**
 * A ordem das partes de um marco: cada onda só tem partes que já podem começar e que não dividem arquivo. `prontas`: as que já
 * foram entregues, que não aparecem. Dependência de outro marco já está pronta quando este começa.
 */
export function ondasDePartes(plano: Pick<PlanoMaximo, "partes">, marco: number, prontas: readonly string[] = []): PartePlano[][] {
  // no Windows, `src/App.ts` e `src/app.ts` são o mesmo arquivo
  const areas = (p: PartePlano) => p.arquivos.map((x) => x.toLowerCase());
  let faltam = plano.partes.filter((p) => p.marco === marco && !prontas.includes(p.id));
  const ondas: PartePlano[][] = [];
  while (faltam.length) {
    const onda: PartePlano[] = [];
    for (const p of faltam) {
      if (p.depende.some((d) => faltam.some((x) => x.id === d)) || onda.some((x) => areasSeCruzam(areas(x), areas(p)))) continue;
      onda.push(p);
    }
    // só com ciclo, que `validarPlano` recusa: melhor uma ordem ruim do que nunca acabar
    if (!onda.length) onda.push(faltam[0]);
    ondas.push(onda);
    faltam = faltam.filter((p) => !onda.includes(p));
  }
  return ondas;
}

/**
 * Quem faz a parte agora, pelo que já falhou: o autor, o autor de novo com o que falhou, o autor uma vez no nível `pesado`, e
 * por fim o Chefe.
 */
export function quemFaz(t: TrabalhoSalvo, p: PartePlano): { agente: string; tentativa: "primeira" | "correcao" | "reforco" | "chefe-assume" } {
  const n = falhasDe(andamentoDe(t), p.id);
  if (p.autor === CHEFE || n < 3) return { agente: p.autor, tentativa: n === 0 ? "primeira" : n === 1 || p.autor === CHEFE ? "correcao" : "reforco" };
  return { agente: CHEFE, tentativa: "chefe-assume" };
}

// ---------------------------------------------------------------- o que dizer ao Chefe

const TENTATIVA = { primeira: "", correcao: "já falhou uma vez: corrija com o que a falha mostrou", reforco: "falhou duas vezes: mesmo pedido, agora no modelo pesado", "chefe-assume": "falhou três vezes: agora é sua" };

function linhaDaParte(t: TrabalhoSalvo, p: PartePlano): string {
  const { agente, tentativa } = quemFaz(t, p);
  return [`${p.id} ${p.titulo}`, `quem: ${agente === CHEFE ? "você" : agente}`, `grava em: ${p.arquivos.join(", ")}`, `teste: ${p.teste}`, p.interface ? `interface: ${p.interface}` : "", TENTATIVA[tentativa]].filter(Boolean).join(" | ");
}

/** O texto do app ao Chefe na entrada de uma etapa e ao retomar nela: sai só do trabalho salvo. Vazio na etapa `fazer`. */
export function instrucaoDaEtapa(t: TrabalhoSalvo): string {
  const a = andamentoDe(t);
  const linhas = dizer(t, a);
  return linhas.length ? `[Armes, etapa: ${t.etapa}]\n${linhas.join("\n")}` : "";
}

function dizer(t: TrabalhoSalvo, a: AndamentoDoPlano): string[] {
  const p = t.plano;
  const pastas = PASTAS_DE_PLANO.join(", ");
  if (t.simplificar && (t.etapa === "desenhar" || t.etapa === "corrigir")) return ["O usuário pediu para terminar mais simples. Não chame mais ninguém nem comece nada: encerre com o que está pronto."];
  switch (t.etapa) {
    case "fazer":
      return [];
    case "entender":
      return [
        "Descubra o que precisa para planejar. Por enquanto você só lê, também no `bash`.",
        a.leitores < MAX_LEITORES ? `Você pode chamar quem lê, um assunto para cada (${MAX_LEITORES - a.leitores} de ${MAX_LEITORES} ainda), e o \`produto\`, que tira com o usuário as dúvidas que mudam o que será construído.` : "Os leitores já foram usados; o `produto` ainda pode tirar dúvidas com o usuário.",
        "Quando souber o que construir, mande `propor_plano`. Se o pedido é só uma pergunta, responda: não precisa de plano.",
      ];
    case "planejar": {
      const { criados, mudados } = a.desfazer;
      const visto = contratoJaVisto(t);
      return [
        ...(criados.length + mudados.length
          ? [
              "O plano não foi para o usuário: apareceu mudança fora das pastas de plano. Desfaça antes de mandar de novo.",
              criados.length ? `Criados, apague um por vez com \`rm\`: ${criados.join(", ")}` : "",
              mudados.length ? `Mudados, volte ao que eram com \`edit_file\` ou \`write_file\`: ${mudados.join(", ")}` : "",
              "Se não foi você quem mudou, pode ter sido o usuário: pergunte a ele antes de desfazer.",
            ].filter(Boolean)
          : ["Monte o plano inteiro: contrato, marcos, partes e o motivo de cada especialista instalado, sirva ou não."]),
        ...(visto ? [`Itens de contrato que o usuário já conhece; o que continuar vai com o mesmo id: ${visto.itens.map((i) => `${i.id} ${i.comportamento}${i.situacao === "não concluído" ? " (falhou)" : ""}`).join("; ")}`] : []),
        `Só se grava em ${pastas}; o \`bash\` só lê. Termine com \`propor_plano\`.`,
      ];
    }
    case "criticar": {
      const c = p?.critica;
      if (!c) return ["O crítico está lendo o plano. Espere o que ele achar."];
      const falta = semResposta(p);
      return [
        "O crítico leu o pedido e o plano, sem ver a conversa, e achou:",
        ...c.achados.map((x) => `- ${x.id} (${x.gravidade}): ${x.problema}${x.sugestao ? ` Sugestão: ${x.sugestao}` : ""}`),
        falta.length ? `Responda ${falta.join(", ")} com \`responder_revisao\` e depois mande a versão nova inteira com \`propor_plano\`.` : "Achados respondidos. Mande a versão nova inteira com `propor_plano`, mesmo que nada mude.",
      ];
    }
    case "aprovar":
      return ["O plano está com o usuário. Nada anda até ele responder."];
    case "desenhar":
      return [
        "O usuário aprovou o plano. Antes do código, chame quem desenha:",
        ...desenhosQueFaltam(t, a).map((e) => `- ${e.id}: ${e.tarefa ?? AJUDE}`),
        ...notaDoUsuario(p),
        `Quando todos entregarem, começa a construção. Até lá, você só grava em ${pastas}.`,
      ];
    case "construir": {
      const m = p?.marcos.find((x) => x.n === a.marco);
      const itens = t.contrato?.itens.filter((i) => jaVale(i, a.marco)).map((i) => `- ${i.id}: ${i.comportamento}`) ?? [];
      const abre = [`Marco ${a.marco} de ${p?.marcos.length ?? 1}: ${m?.titulo ?? ""}. No fim dele, funciona: ${m?.funciona ?? ""}`, ...(itens.length ? ["Itens do contrato que já têm de valer no fim dele:", ...itens] : [])];
      if (!partesQueFaltam(t, a).length) return [...abre, "Todas as partes foram entregues. Junte o que falta juntar, rode o conjunto e encerre: o Armes confere em seguida."];
      return [
        ...abre,
        ...(t.simplificar
          ? ["O usuário pediu para terminar mais simples: feche o que está no meio, sozinho, e não comece parte nova. Faltam:"]
          : ["Partes que faltam, na ordem. As da mesma onda podem ir juntas; a seguinte espera."]),
        ...ondasDePartes({ partes: p?.partes ?? [] }, a.marco, a.prontas).flatMap((o, i) => [`Onda ${i + 1}:`, ...o.map((x) => `- ${linhaDaParte(t, x)}`)]),
        ...ajudantes(t),
        ...notaDoUsuario(p),
        "Ao delegar, diga em `tarefa` o id da parte. Ela só está pronta com o teste dela passando. As suas, faça e confira você. Arquivo que o plano não citou você pode gravar se fizer falta, e o recibo conta ao usuário. Chame só quem ele marcou.",
      ];
    }
    case "conferir":
      return ["O Armes está rodando os testes e o contrato, e dois revisores estão lendo a mudança. Não grave nada até o resultado."];
    case "corrigir":
      return ["Responda cada achado com `responder_revisao` e corrija os aceitos, nas áreas do plano. Grave recusado vai a um conferente, que decide. Depois, só a correção é relida."];
    case "entregar":
      return [
        `Marco ${a.marco} de ${p?.marcos.length ?? 1} conferido. Conte ao usuário o que já funciona, como usar e o que ficou sem conferir.`,
        ...(!t.simplificar && p?.marcos.some((m) => m.n === a.marco + 1) ? ["O próximo marco começa em seguida."] : []),
      ];
  }
}

const notaDoUsuario = (p: PlanoMaximo | undefined) => (p?.aprovacao?.nota ? [`Recado do usuário ao aprovar: ${p.aprovacao.nota}`] : []);

/** Marcados que não têm parte nem desenham: o Chefe decide o momento e detalha o pedido. */
function ajudantes(t: TrabalhoSalvo): string[] {
  const l = (t.plano?.equipe ?? []).filter((e) => e.marcado && e.grupo !== "planejar" && !temParte(t, e.id));
  return l.length && !t.simplificar ? ["Também entram, quando você achar a hora. Detalhe o pedido:", ...l.map((e) => `- ${e.id}: ${e.tarefa ?? AJUDE}${e.serve || e.sempre ? "" : ". Quem pediu foi o usuário: chame antes de encerrar"}`)] : [];
}
