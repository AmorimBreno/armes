import type { Workspace } from "../agent/tools.js";
import { classificarComando } from "../core/loop/comando.js";
import { TOOL_CONTRATO } from "./ferramentas/descricoes.js";
import { assinaturaDaFalha, compararTestes } from "./sinais.js";
import { clip, type Contrato, type FeitoPeloAgente, type FerramentaDaConversa, type ItemContrato, type ItemRecibo, type ProvaContrato, type ResultadoDeTeste, type ResultadoRevisao, type SituacaoItem, type TrabalhoSalvo } from "./tipos.js";

/**
 * O contrato do Extra e do Máximo (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seção 5.7): o que vai ficar pronto e a prova de cada
 * item. Quem dá a situação é o app, pelo comando que rodou ou pela captura que o registro mostra; nunca a palavra do modelo.
 * As funções devolvem um contrato novo e não mexem no que receberam.
 */

export const ITENS_DO_CONTRATO = { min: 3, max: 10 } as const;

const linha = (v: unknown, n: number) => (typeof v === "string" ? clip(v.replace(/\s+/g, " ").trim(), n) : "");
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const campos = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const mesmoTexto = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// ---------------------------------------------------------------- ler e trocar de versão

/** comando que nunca dá erro */
const NUNCA_FALHA = /^[\s({]*(?:(?:echo|printf|true|sleep|pwd|date)(?=\s|$).*|:|exit\s+0)[\s)}]*$/;
/** recebe a saída de outro e termina bem, tenha ele falhado ou não */
const SO_FILTRA = /^\s*(?:head|tail|cat|tee|sort|uniq|wc|cut|tr|less|more)(?=\s|$)/;

/** O código de saída desta linha é 0 mesmo que tudo nela dê errado? Então ela não prova nada. */
function passaSempre(comando: string): boolean {
  // o que está entre aspas, ou dentro de `$( )`, não separa os comandos da linha
  const nu = comando.replace(/\\.|"(?:\\.|[^"\\])*"|'[^']*'/g, "_").replace(/\d?>&\d|&>/g, " ").replace(/[$<]\([^()]*\)|`[^`]*`/g, "_");
  if (/\s--if-present(?=\s|$)|(?<!&)&\s*$/.test(nu)) return true;
  const partes = nu.split(/(&&|\|\||[|;&\n])/);
  while (partes.length > 1 && /^[\s)}]*$/.test(partes.at(-1)!)) partes.splice(-2);
  // `x && echo ok` só chega ao fim se `x` passou; com `set -e`, `x; echo ok` também
  const para = /\bset\s+-\w*e/.test(nu) ? /^(?:&&|[;\n])$/ : /^&&$/;
  while (partes.length > 1 && para.test(partes.at(-2)!) && NUNCA_FALHA.test(partes.at(-1)!)) partes.splice(-2);
  const [ultimo, antes] = [partes.at(-1)!, partes.at(-2)];
  return NUNCA_FALHA.test(ultimo) || (antes === "|" && SO_FILTRA.test(ultimo) && !/\bpipefail\b/.test(nu));
}
/** servidor ou modo de observação: ficaria rodando até estourar o tempo */
const NAO_TERMINA = /^\s*(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:dev|start|serve|watch)\s*$|\s--watch(?:All)?(?=\s|$)|^\s*tail\s+-f\b/;

function lerProva(v: unknown): ProvaContrato | { falta: string } {
  const p = campos(v);
  if (p.tipo === "comando") {
    // o comando roda como veio: só as pontas saem
    const comando = typeof p.comando === "string" ? p.comando.trim() : "";
    if (!comando) return { falta: "prova.comando" };
    if (passaSempre(comando)) return { falta: `prova que possa falhar (\`${clip(comando, 80)}\` passa sempre; tire o que esconde o erro, como \`| tail\` ou \`|| true\`)` };
    if (NAO_TERMINA.test(comando)) return { falta: `comando que termine sozinho (\`${clip(comando, 80)}\` fica rodando)` };
    return { tipo: "comando", comando };
  }
  if (p.tipo === "tela") {
    const passos = linha(p.passos, 600);
    const url = linha(p.url, 300);
    return passos ? { tipo: "tela", ...(url ? { url } : {}), passos } : { falta: "prova.passos (o que fazer na tela e o que deve aparecer)" };
  }
  if (p.tipo === "manual") {
    const como = linha(p.como, 600);
    return como ? { tipo: "manual", como } : { falta: "prova.como (como a pessoa confere)" };
  }
  return { falta: "prova.tipo (comando, tela ou manual)" };
}

const textoDaProva = (p: ProvaContrato) => (p.tipo === "comando" ? p.comando : p.tipo === "tela" ? `${p.passos}${p.url ? ` em ${p.url}` : ""}` : p.como);
const mesmaProva = (a: ProvaContrato, b: ProvaContrato) => a.tipo === b.tipo && textoDaProva(a) === textoDaProva(b);

/** Aviso de que o item foi mexido depois de falhar: fica no começo do detalhe, e uma conferência nova não o apaga. */
const NOTA = /^Na versão \d+, .*? depois da falha\./;
const notaDe = (i: ItemContrato) => (i.detalhe && NOTA.exec(i.detalhe)?.[0]) || "";
const marcar = (i: ItemContrato, situacao: SituacaoItem, detalhe: string): ItemContrato => ({ ...i, situacao, detalhe: [notaDe(i), detalhe].filter(Boolean).join(" ") });
/** Falhou e ainda não passou. Trocar o texto de um item que falhou não o livra disso. */
const emDivida = (i: ItemContrato) => i.situacao === "não concluído" || (!!notaDe(i) && !i.situacao?.startsWith("conferido"));

const SAIU = "Saiu do combinado: ";

function comporVersao(args: Record<string, unknown>, anterior: Contrato | undefined, aPedido: boolean): { contrato: Contrato; avisos: string[] } | { faltou: string[] } {
  const faltou: string[] = [];
  const lidos: { id: string; comportamento: string; prova: ProvaContrato; marco?: number }[] = [];
  const brutos = lista(args.itens);
  brutos.forEach((b, n) => {
    const i = campos(b);
    const comportamento = linha(i.comportamento, 300);
    const prova = lerProva(i.prova);
    if (!comportamento) faltou.push(`item ${n + 1}: comportamento`);
    if ("falta" in prova) faltou.push(`item ${n + 1}: ${prova.falta}`);
    const igual = comportamento ? lidos.findIndex((x) => mesmoTexto(x.comportamento, comportamento)) : -1;
    if (igual >= 0) faltou.push(`item ${n + 1}: repete o item ${igual + 1}`);
    const marco = Number(i.marco);
    lidos.push({ id: linha(i.id, 10).toUpperCase(), comportamento, prova: "falta" in prova ? { tipo: "manual", como: "" } : prova, ...(Number.isInteger(marco) && marco > 0 ? { marco } : {}) });
  });
  const { min } = ITENS_DO_CONTRATO;
  // o item que falhou e não pôde sair pode ter passado o contrato do limite
  const max = Math.max(ITENS_DO_CONTRATO.max, anterior?.itens.length ?? 0);
  if (brutos.length < min || brutos.length > max) faltou.push(`itens: de ${min} a ${max} (${brutos.length === 1 ? "veio 1" : `vieram ${brutos.length}`})`);
  if (faltou.length) return { faltou };

  const versao = (anterior?.versao ?? 0) + 1;
  const avisos: string[] = [];
  const antigos = new Map((anterior?.itens ?? []).map((i) => [i.id, i]));
  let ultimo = Math.max(0, ...[...antigos.keys()].map((id) => Number(id.slice(1)) || 0));
  // primeiro quem diz o id, depois quem só repete o texto: um item novo sem id não pode tomar o lugar de um antigo
  const donos = lidos.map((l) => (antigos.has(l.id) ? l.id : ""));
  donos.forEach((id, n) => {
    if (id && donos.indexOf(id) < n) donos[n] = "";
  });
  lidos.forEach((l, n) => {
    if (!donos[n]) donos[n] = [...antigos.values()].find((a) => !donos.includes(a.id) && mesmoTexto(a.comportamento, l.comportamento))?.id ?? "";
  });
  const itens = lidos.map((l, n): ItemContrato => {
    const velho = antigos.get(donos[n]);
    // quem muda o contrato fora do plano não diz o marco: o item continua no dele
    const quando = l.marco ?? velho?.marco;
    const marco = quando ? { marco: quando } : {};
    if (!velho) return { id: `C${++ultimo}`, comportamento: l.comportamento, prova: l.prova, ...marco };
    const outroTexto = !mesmoTexto(velho.comportamento, l.comportamento);
    if (!outroTexto && mesmaProva(velho.prova, l.prova)) return { ...velho, ...marco };
    let nota = notaDe(velho);
    if (emDivida(velho) && !aPedido) {
      nota ||= `Na versão ${versao}, ${outroTexto ? `este item deixou de ser “${clip(velho.comportamento, 160)}”` : `a prova deste item deixou de ser “${linha(textoDaProva(velho.prova), 160)}”`} depois da falha.`;
      avisos.push(`${velho.id} tinha falhado e mudou: o recibo vai dizer isso ao usuário.`);
    }
    return { id: velho.id, comportamento: l.comportamento, prova: l.prova, ...marco, ...(nota ? { detalhe: nota } : {}) };
  });

  const fora = lista(args.fora).map((x) => linha(x, 300)).filter(Boolean).slice(0, 10);
  for (const f of anterior?.fora ?? []) if (f.startsWith(SAIU) && !fora.includes(f) && !itens.some((i) => mesmoTexto(SAIU + i.comportamento, f))) fora.push(f);
  for (const velho of antigos.values()) {
    if (donos.includes(velho.id)) continue;
    if (emDivida(velho) && !aPedido) {
      // tirar o item não faz a falha sumir: ele segue no contrato, e no recibo, até passar
      itens.push({ ...velho, detalhe: notaDe(velho) ? velho.detalhe : [`Na versão ${versao}, o Chefe tentou tirar este item depois da falha.`, velho.detalhe].filter(Boolean).join(" ") });
      avisos.push(`${velho.id} falhou e não pode sair: conserte, ou explique ao usuário e deixe que ele peça a mudança.`);
    } else {
      fora.push(SAIU + velho.comportamento);
      avisos.push(`${velho.id} saiu do contrato: o usuário vê isso em “Fica de fora”.`);
    }
  }
  const equipe = lista(args.equipe)
    .map(campos)
    .map((e) => ({ agente: linha(e.agente, 60), motivo: linha(e.motivo, 200) }))
    .filter((e) => e.agente)
    .slice(0, 24);
  return { contrato: { versao, itens, fora, equipe }, avisos };
}

/**
 * Lê os argumentos da ferramenta `contrato`. Com `anterior`, é a versão seguinte: item igual mantém a situação, item mudado
 * volta a ser conferido, e item que falhou não sai. `aPedido`: a mudança veio do usuário, então ele pode tirar o que quiser.
 */
export function lerContrato(args: Record<string, unknown>, anterior?: Contrato, o: { aPedido?: boolean } = {}): Contrato | { faltou: string[] } {
  const r = comporVersao(args, anterior, !!o.aPedido);
  return "faltou" in r ? r : r.contrato;
}

/** A ferramenta `contrato` do Chefe. `registrar` guarda no trabalho e mostra no chat. */
export function ferramentaContrato(o: { atual(): Contrato | undefined; registrar(c: Contrato): void; aPedido?(): boolean }): FerramentaDaConversa {
  return {
    tool: TOOL_CONTRATO,
    run: async (args) => {
      const r = comporVersao(args, o.atual(), !!o.aPedido?.());
      if ("faltou" in r) return `erro: contrato não registrado. Falta: ${r.faltou.join("; ")}.`;
      o.registrar(r.contrato);
      return [`ok: contrato registrado, versão ${r.contrato.versao}. O usuário já viu; siga sem esperar.`, ...r.contrato.itens.map((i) => `- ${i.id}: ${clip(i.comportamento, 100)}`), ...r.avisos].join("\n");
    },
  };
}

// ---------------------------------------------------------------- marcos

/** Até que marco o contrato já tem de valer: enquanto um marco é construído, só os de antes dele. Sem plano, tudo. */
export function marcoQueVale(t: Pick<TrabalhoSalvo, "etapa" | "andamento" | "plano">): number {
  if (!t.plano?.aprovacao || !t.andamento) return Infinity;
  return t.etapa === "desenhar" || t.etapa === "construir" ? t.andamento.marco - 1 : t.andamento.marco;
}

export const jaVale = (i: ItemContrato, marco: number) => (i.marco ?? 1) <= marco;

// ---------------------------------------------------------------- provas por comando

export interface ProvaQueFalhou {
  id: string;
  comando: string;
  /** o fim da saída, para devolver ao Chefe */
  saida: string;
  assinatura: string[];
}

export interface OpcoesDasProvas {
  /** comandos que o usuário negou ou a política barrou: não rodam de novo; os recusados agora entram aqui */
  recusados?: Set<string>;
  /** testes do projeto que acabaram de rodar: o mesmo comando não roda duas vezes */
  jaRodados?: readonly ResultadoDeTeste[];
  /** testes de antes da primeira gravação: prova que já falhava igual não volta ao Chefe */
  antes?: readonly ResultadoDeTeste[];
  limiteMs?: number;
  /** itens de um marco depois deste ainda não têm o que provar */
  marco?: number;
}

/**
 * Roda as provas por comando, uma vez cada comando. Só "falhou" quem rodou e falhou: comando recusado, inexistente, parado
 * ou que estourou o tempo não prova nada, e o item fica não conferido.
 */
export async function rodarProvas(contrato: Contrato, ws: Pick<Workspace, "execAsync">, signal?: AbortSignal, o: OpcoesDasProvas = {}): Promise<{ contrato: Contrato; falhas: ProvaQueFalhou[] }> {
  const falhas: ProvaQueFalhou[] = [];
  const feitos = new Map<string, { situacao: SituacaoItem; detalhe: string; falha?: Omit<ProvaQueFalhou, "id"> }>();

  const conferir = async (comando: string): Promise<{ situacao: SituacaoItem; detalhe: string; falha?: Omit<ProvaQueFalhou, "id"> }> => {
    // comando que já termina em ponto (`test -d .`) não ganha outro
    const curto = linha(comando, 120).replace(/[.…]?$/, (p) => p || ".");
    const semProva = (porque: string) => ({ situacao: "não conferido" as const, detalhe: `${porque}: ${curto}` });
    const falhou = (assinatura: string[], saida: string, porque: string) => {
      const c = compararTestes(o.antes, [{ comando, situacao: "falhou", assinatura }]);
      if (c.antigas.length && !c.novas.length) return { situacao: "já falhava antes" as const, detalhe: `O comando que confere este item já falhava antes: ${curto}` };
      return { situacao: "não concluído" as const, detalhe: `O comando que confere este item falhou: ${curto}${porque ? ` Ele disse: ${porque}` : ""}`, falha: { comando, saida, assinatura } };
    };
    const ja = o.jaRodados?.find((r) => r.comando === comando && r.situacao !== "nao-rodou");
    if (ja) return ja.situacao === "passou" ? { situacao: "conferido por comando", detalhe: `Comando: ${curto}` } : falhou(ja.assinatura, ja.assinatura.join("\n"), "");
    if (o.recusados?.has(comando)) return semProva("O comando não foi liberado");
    if (signal?.aborted) return semProva("Você parou antes de rodar o comando");
    const saida = await ws.execAsync("bash", { command: comando, timeout_ms: o.limiteMs ?? 300_000 }, { ...(signal ? { signal } : {}) });
    if (signal?.aborted) return semProva("Você parou antes de o comando terminar");
    const cls = classificarComando("bash", { command: comando }, saida, { forcarVerificacao: true });
    switch (cls.resultado) {
      case "passou":
        return { situacao: "conferido por comando", detalhe: `Comando: ${curto}` };
      case "recusado":
        o.recusados?.add(comando);
        return semProva("O comando não foi liberado");
      case "tempo":
        return semProva("O comando não terminou a tempo");
      case "falhou":
        // 126 e 127: o programa nem começou
        if (cls.exitCode === 126 || cls.exitCode === 127) return semProva("O comando não existe neste computador");
        return falhou(assinaturaDaFalha(comando, saida), saida.slice(-3000), /^\[exit/.test(cls.ultimaLinha) ? "" : linha(cls.ultimaLinha, 160));
      default:
        return semProva("O comando rodou, mas não mostrou que conferiu alguma coisa");
    }
  };

  const itens: ItemContrato[] = [];
  for (const i of contrato.itens) {
    if (i.prova.tipo !== "comando" || !jaVale(i, o.marco ?? Infinity)) {
      itens.push(i);
      continue;
    }
    const { comando } = i.prova;
    const r = feitos.get(comando) ?? (await conferir(comando));
    feitos.set(comando, r);
    if (r.falha) falhas.push({ id: i.id, ...r.falha });
    itens.push(marcar(i, r.situacao, r.detalhe));
  }
  return { contrato: { ...contrato, itens }, falhas };
}

// ---------------------------------------------------------------- uso real

/** Caminho da página, sem servidor, porta nem busca: quem confere sobe o app em outra porta. */
function pagina(url: string): string[] {
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(url) ? url : url.startsWith("/") ? `http://x${url}` : /^[\w.-]+:\d+/.test(url) ? `http://${url}` : `http://x/${url}`);
    // `#/pedidos` é rota de página única; `#topo` é só um lugar nela
    return decodeURI(`${u.pathname}${u.hash.startsWith("#/") ? u.hash.slice(1) : ""}`).toLowerCase().split("/").filter(Boolean);
  } catch {
    // endereço que não se lê não prova página nenhuma
    return ["\0"];
  }
}

/** A captura parou na página do item, ou numa que fica dentro dela? `:id`, `{id}` e `[id]` valem qualquer trecho. */
function ehDaPagina(captura: string, esperada: string): boolean {
  const c = pagina(captura);
  return pagina(esperada).every((s, n) => (/^[:{[]/.test(s) ? !!c[n] : s === c[n]));
}

/**
 * Aplica o que o revisor de fluxo relatou aos itens de tela. "Conferido na tela" pede uma captura feita por ele: com `url`
 * no item, daquela página. O defeito é do item quando `problema` começa pelo id dele, e o que ele citou em `naoConferido`
 * não conta. Quem gravar depois disto precisa conferir de novo.
 */
export function aplicarUsoReal(contrato: Contrato, relato: Pick<ResultadoRevisao, "estado" | "achados" | "naoConferido" | "motivo">, feito: Pick<FeitoPeloAgente, "capturas">, marco = Infinity): Contrato {
  const itens = contrato.itens.map((i) => {
    if (i.prova.tipo !== "tela" || !jaVale(i, marco)) return i;
    const { url } = i.prova;
    const comeca = new RegExp(`^\\W*(?:item\\s+)?${i.id}\\b`, "i");
    const cita = new RegExp(`\\b${i.id}\\b`, "i");
    const semId = (s: string) => linha(s.replace(comeca, "").replace(/^[\s:.,)\]*–-]+/, ""), 240);
    const achados = relato.achados.filter((a) => comeca.test(a.problema));
    const defeito = achados.find((a) => a.gravidade !== "menor");
    if (defeito) return marcar(i, "não concluído", `Ao usar a tela: ${semId(defeito.problema)}`);
    if (relato.estado === "falhou") return marcar(i, "não conferido", `Quem ia usar a tela não conseguiu terminar${relato.motivo ? `: ${linha(relato.motivo, 200)}` : ""}.`);
    const deixou = relato.naoConferido.find((n) => cita.test(n));
    if (deixou) return marcar(i, "não conferido", semId(deixou));
    const provas = feito.capturas.filter((c) => !url || ehDaPagina(c.url, url));
    if (!provas.length) return marcar(i, "não conferido", feito.capturas.length ? `Nenhuma imagem mostra a página ${url}.` : "Quem conferiu disse que olhou, mas nenhuma imagem da tela foi feita.");
    // parou no meio sem dizer o que deixou: só vale o item que dá para ligar a uma captura
    if (relato.estado === "parcial" && !url) return marcar(i, "não conferido", "Quem usou a tela parou no meio e não disse se chegou aqui.");
    return marcar(i, "conferido na tela", achados[0] ? `Funciona, com um detalhe: ${semId(achados[0].problema)}` : "");
  });
  return { ...contrato, itens: itens.map(({ detalhe, ...i }) => (detalhe ? { ...i, detalhe } : i)) };
}

/** Itens deste tipo que ninguém conferiu, ou que alguém mexeu depois de conferir: `porque` devolve o motivo, e sem ele o item fica como está. */
export function semConferir(contrato: Contrato, tipo: ProvaContrato["tipo"], porque: (i: ItemContrato) => string | undefined): Contrato {
  const itens = contrato.itens.map((i) => {
    const motivo = i.prova.tipo === tipo && (!i.situacao || i.situacao.startsWith("conferido")) ? porque(i) : undefined;
    return motivo ? marcar(i, "não conferido", motivo) : i;
  });
  return { ...contrato, itens };
}

// ---------------------------------------------------------------- recibo

/** Um item de recibo por item do contrato. Sem situação, ninguém conferiu, e o detalhe diz por quê. `marco`: o último que ficou pronto. */
export function itensDoRecibo(contrato: Contrato, marco = Infinity): ItemRecibo[] {
  return contrato.itens.map((i) => {
    if (!jaVale(i, marco)) return { texto: i.comportamento, situacao: "não conferido", detalhe: `É do marco ${i.marco ?? 1}, que não ficou pronto.` };
    const falta = i.prova.tipo === "comando" ? "O comando que confere este item não chegou a rodar." : i.prova.tipo === "tela" ? "Ninguém abriu a tela para conferir." : `Só dá para conferir à mão: ${i.prova.como}`;
    const detalhe = i.situacao ? i.detalhe : [notaDe(i), falta].filter(Boolean).join(" ");
    return { texto: i.comportamento, situacao: i.situacao ?? "não conferido", ...(detalhe ? { detalhe } : {}) };
  });
}
