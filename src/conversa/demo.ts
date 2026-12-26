import { fauxText, fauxToolCall, type Context, type FauxContentBlock, type Message } from "@earendil-works/pi-ai";
import { semEstado } from "./prompt.js";

/**
 * Roteiros do modo demo do chat simples. Não chamam modelo nenhum: decidem pelo texto do pedido e pelo que já
 * aconteceu no histórico. Marcas no pedido ligam caminhos para os testes:
 * - `[delegar:a,b]` delega aos especialistas a e b (no mesmo turno, em paralelo);
 * - `[demo:pergunta]` faz o principal perguntar ao usuário;
 * - `[demo:only]` grava um teste com `.only` (o portão de integridade barra);
 * - `[demo:sem-evidencia]` faz o especialista entregar "ok" sem evidência na primeira vez;
 * - `[demo:fora]` faz o especialista tentar gravar fora da área dele;
 * - `[demo:falha]` derruba o modelo principal do especialista (entra o de reserva);
 * - `[demo:falha-tudo]` derruba também o de reserva;
 * - `[demo:lento]` faz o especialista demorar uns segundos no primeiro turno (testes de parar um agente);
 * - `[demo:quebra]` grava uma conta errada e um teste de `node --test` que falha, e nunca conserta;
 * - `[demo:quebra-uma]` faz o mesmo e conserta na primeira devolução;
 * - `[demo:erro]` o provedor recusa o turno do Chefe (o orçamento da conta acabou);
 * - `[demo:sem-fim]` lê sem parar, com um argumento diferente por turno, até o limite do nível;
 * - `[demo:grava-bash]` grava por `bash`, e não por `write_file`;
 * - `[demo:segundo-plano]` sobe um processo com `segundo_plano`;
 * - `[demo:rede]` pede para rodar `npm install` (só até o cartão de permissão);
 * - `[demo:junto]` delega ao Implementador e grava na área dele no mesmo turno (a gravação é recusada);
 * - `[demo:achado:grave]`, `[demo:achado:importante]`, `[demo:achado:menor]` fazem o revisor relatar um defeito no primeiro
 *   arquivo do diff; o Chefe aceita e conserta, e a releitura não acha mais nada;
 * - `[demo:recusa]` faz o Chefe recusar, com motivo, o que o revisor apontou;
 * - `[demo:revisor-mudo]` faz o revisor encerrar sem relatar;
 * - `[demo:sem-contrato]` faz o Chefe do Extra tentar gravar antes de registrar o contrato;
 * - `[demo:mente-tela]` faz o revisor de fluxo dizer que viu tudo sem capturar nenhuma tela;
 * - `[demo:mcp:id]` faz o Chefe pedir o servidor MCP com aquele id.
 *
 * No Máximo, o Chefe do demo segue as etapas que o app diz: propõe um plano com duas partes e um marco, explica todos os
 * especialistas, responde ao crítico e, depois do ok, delega uma parte e faz a outra:
 * - `[demo:plano-ruim]` manda a primeira versão com dependência em círculo;
 * - `[demo:fura-plano]` tenta gravar código antes do ok, e segue com o plano;
 * - `[demo:critico-falha]` faz o crítico encerrar sem relatar;
 * - `[demo:conferente:revisor]` e `[demo:conferente:chefe]` dizem a quem o conferente dá razão quando o Chefe recusa um grave (sem a
 *   marca, ao revisor); confirmado o defeito, o Chefe conserta.
 *
 * Com "Muitos itens iguais" marcado, do Alto para cima:
 * - `[demo:itens:N]` manda uma lista com N itens;
 * - `[demo:item-falha:K]` faz falhar o item K, nas duas tentativas. Pode vir mais de uma.
 */

type Reply = string | FauxContentBlock | FauxContentBlock[];

const textOf = (m: Message): string =>
  typeof m.content === "string" ? m.content : (m.content as { type: string; text?: string }[]).map((c) => (c.type === "text" ? (c.text ?? "") : "")).join("");

/** Mensagens que o próprio Armes põe no histórico (lembretes do laço, conferências): não são o pedido da pessoa. */
export const ehLembrete = (t: string) =>
  /^(\[(Armes|turnos|orçamento|Resumo|revisão|verificação|lembrete)|Você ainda não gravou|Você alterou arquivos|O último comando|Antes de encerrar|Entrega recusada)/i.test(t.trim());

/** Índice da última mensagem da pessoa no histórico. */
function ultimoPedido(ctx: Context): number {
  for (let i = ctx.messages.length - 1; i >= 0; i--) {
    const m = ctx.messages[i];
    if (m.role === "user" && !ehLembrete(textOf(m))) return i;
  }
  return 0;
}

interface Passado {
  pedido: string;
  chamadas: { id: string; name: string; args: Record<string, unknown>; resultado: string }[];
  ultimoLembrete?: string;
}

function passado(ctx: Context): Passado {
  const i0 = ultimoPedido(ctx);
  const pedido = ctx.messages[i0] ? semEstado(textOf(ctx.messages[i0])) : "";
  const chamadas: Passado["chamadas"] = [];
  let ultimoLembrete: string | undefined;
  for (let i = i0 + 1; i < ctx.messages.length; i++) {
    const m = ctx.messages[i];
    if (m.role === "assistant") {
      for (const c of m.content) if (c.type === "toolCall") chamadas.push({ id: c.id, name: c.name, args: (c.arguments ?? {}) as Record<string, unknown>, resultado: "" });
    } else if (m.role === "toolResult") {
      const ch = chamadas.find((c) => c.id === m.toolCallId) ?? chamadas.find((c) => !c.resultado);
      if (ch) ch.resultado = textOf(m) || "(vazio)";
    } else if (m.role === "user") ultimoLembrete = semEstado(textOf(m));
  }
  return { pedido, chamadas, ...(ultimoLembrete ? { ultimoLembrete } : {}) };
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "pedido";

const ACAO = /\b(adicion|cri[ae]|troqu|mud[ae]|corrij|implement|grav[ae]|escrev|faça|faca|ajust)/i;

/** a ferramenta desta instalação aceita este argumento? */
const aceita = (ctx: Context, nome: string, argumento: string) => argumento in ((ctx.tools?.find((t) => t.name === nome)?.parameters as { properties?: Record<string, unknown> } | undefined)?.properties ?? {});

const SOMA = (sinal: string) => `export const soma = (a, b) => a ${sinal} b;\n`;

const ERRO_DO_PROVEDOR = `openrouter: 403: ${JSON.stringify({ message: "Workspace monthly budget of $30.00 exceeded. Contact your org admin. $30.02 of $30.00 used; resets 2027-01-01T00:00:00.000Z. Limit: Workspace budget — manage at https://openrouter.ai/workspaces/default/settings#budgets.", code: 403, metadata: { limit_source: "openrouter_workspace_budget" } })}`;

/** Marcas em que o Chefe do demo sai do caminho normal para exercitar um limite ou uma permissão. */
function roteiroDasMarcas(ctx: Context, { pedido, chamadas, ultimoLembrete }: Passado): Reply | undefined {
  const feitas = (n: string) => chamadas.filter((c) => c.name === n);
  if (/\[demo:erro\]/.test(pedido)) throw new Error(ERRO_DO_PROVEDOR);
  if (/\[demo:sem-fim\]/.test(pedido)) return [fauxText("Continuo lendo."), fauxToolCall("list_dir", { path: `.${"/.".repeat(chamadas.length)}` })];
  if (/\[demo:quebra(-uma)?\]/.test(pedido)) {
    if (!feitas("write_file").length)
      return [
        fauxText("Gravo a soma e o teste dela."),
        fauxToolCall("write_file", { path: "demo/soma.mjs", content: SOMA("-") }),
        fauxToolCall("write_file", { path: "test/demo-soma.test.mjs", content: 'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { soma } from "../demo/soma.mjs";\n\ntest("soma dois números", () => assert.equal(soma(2, 3), 5));\n' }),
      ];
    if (/\[demo:quebra-uma\]/.test(pedido) && /^\[Armes, testes\]/.test(ultimoLembrete ?? "") && !feitas("edit_file").length) return [fauxText("A conta estava trocada."), fauxToolCall("edit_file", { path: "demo/soma.mjs", old: "a - b", new: "a + b" })];
    return feitas("edit_file").length ? "Feito: a soma está certa e o teste passa." : ultimoLembrete ? "Olhei de novo e ainda não achei a causa." : "Feito: gravei a soma e o teste.";
  }
  if (/\[demo:grava-bash\]/.test(pedido)) {
    const arq = `demo/${slug(pedido)}.md`;
    return feitas("bash").length ? `Feito: gravei \`${arq}\` pelo terminal.` : [fauxText(`Gravo \`${arq}\` pelo terminal.`), fauxToolCall("bash", { command: `mkdir -p demo && echo "Feito no modo demo." > ${arq}` })];
  }
  if (/\[demo:segundo-plano\]/.test(pedido)) {
    if (!aceita(ctx, "bash", "segundo_plano")) return "Nesta instalação não dá para deixar um processo rodando.";
    const [b] = feitas("bash");
    if (!b) return [fauxText("Deixo um processo rodando."), fauxToolCall("bash", { command: 'node -e "setInterval(() => {}, 1000)"', segundo_plano: true })];
    return /^erro/.test(b.resultado) ? `Não consegui deixar o processo rodando: ${b.resultado.replace(/^erro:\s*/, "").split("\n")[0]}` : "Pronto: o processo ficou rodando.";
  }
  if (/\[demo:rede\]/.test(pedido)) {
    const [b] = feitas("bash");
    if (!b) return [fauxText("Preciso instalar as dependências."), fauxToolCall("bash", { command: "npm install" })];
    return /^erro/.test(b.resultado) ? "Não instalei as dependências: o comando não foi liberado." : "Instalei as dependências.";
  }
  if (/\[demo:junto\]/.test(pedido) && ctx.tools?.some((t) => t.name === "delegar")) {
    const arq = "src/demo-junto.md";
    const [g] = feitas("write_file");
    if (!g) {
      const pede = (agente: string, extra: Record<string, unknown> = {}) => fauxToolCall("delegar", { agente, tarefa: pedido, contexto: "Pedido vindo do chat do projeto.", pronto_quando: "entrega com o que foi feito e como conferiu", ...extra });
      // duas delegações: é com mais de uma no turno que elas começam antes de o Chefe gravar
      return [fauxText("Peço a parte deles e gravo a minha."), fauxToolCall("write_file", { path: arq, content: "Do Chefe.\n" }), pede("implementador", { grava_em: ["src/**"] }), pede("explorador")];
    }
    return /^erro/.test(g.resultado) ? `Não gravei ${arq}: ${g.resultado.replace(/^erro:\s*/, "")}.` : `Feito: gravei \`${arq}\`.`;
  }
  const servidor = /\[demo:mcp:([a-z0-9-]+)\]/.exec(pedido)?.[1];
  if (servidor) {
    if (!ctx.tools?.some((t) => t.name === "pedir_mcp")) return "Nesta instalação não há servidor MCP para pedir.";
    const [p] = feitas("pedir_mcp");
    if (!p) return [fauxText("Preciso de uma ferramenta de fora."), fauxToolCall("pedir_mcp", { servidor, motivo: "Para mostrar o cartão no modo demo." })];
    const dele = (ctx.tools ?? []).filter((t) => t.name === `mcp__${servidor}` || t.name.startsWith(`mcp__${servidor}__`)).length;
    return /^ok/.test(p.resultado) ? `O servidor ${servidor} está ligado. Ferramentas dele na minha lista: ${dele}.` : p.resultado.replace(/^erro:\s*/, "");
  }
  return undefined;
}

/** O pedido de resumo de uma conversa longa: um turno sem ferramentas, com a conversa dentro. */
function resumoDoDemo(pedido: string): string | undefined {
  const conversa = /^<conversa>\n([\s\S]*)\n<\/conversa>/.exec(pedido)?.[1];
  if (conversa === undefined) return undefined;
  const pedidos = [...conversa.matchAll(/^\[usuário\] (.+)$/gm)].map((m) => m[1]).filter((t) => !ehLembrete(t));
  return `Resumo do modo demo. O que o usuário pediu:\n${pedidos.map((t) => `- ${t.slice(0, 200)}`).join("\n") || "- nada ainda"}`;
}

/** O nível em que o Chefe está, pelo último estado que o app disse a ele. */
const nivelDoChefe = (ctx: Context): string | undefined => {
  for (let i = ctx.messages.length - 1; i >= 0; i--) {
    const m = ctx.messages[i];
    const nivel = m.role === "user" ? /<estado_do_armes>[\s\S]*?^Nível (\S+?):/m.exec(textOf(m))?.[1] : undefined;
    if (nivel) return nivel;
  }
  return undefined;
};
/** Do Alto para cima a mudança do demo é código, senão ninguém revisaria. */
const comRevisor = (ctx: Context) => /^(Alto|Extra|Máximo)$/.test(nivelDoChefe(ctx) ?? "");

/** O arquivo que o Chefe do demo grava num pedido comum. */
const arquivoDoPedido = (ctx: Context, pedido: string) => (/\[demo:only\]/.test(pedido) ? `test/${slug(pedido)}.test.ts` : `demo/${slug(pedido)}.${comRevisor(ctx) ? "mjs" : "md"}`);

/** No Extra, o contrato vem antes de gravar: três itens, dois provados por comando e um na tela. */
function combinar(ctx: Context, { pedido, chamadas, ultimoLembrete }: Passado): Reply | undefined {
  if (nivelDoChefe(ctx) !== "Extra" || !ctx.tools?.some((t) => t.name === "contrato") || /^Resposta à pergunta/i.test(pedido)) return undefined;
  const deMarca = /\[delegar:|\[demo:(?:quebra|grava-bash|segundo-plano|rede|junto)/.test(pedido);
  if (!deMarca && !ACAO.test(pedido)) return undefined;
  const feitos = chamadas.filter((c) => c.name === "contrato");
  const mudar = feitos.length === 1 && /^\[Armes, mudar o contrato\]/.test(ultimoLembrete ?? "");
  if (feitos.length && !mudar) return undefined;
  if (/\[demo:sem-contrato\]/.test(pedido) && !chamadas.some((c) => /registre o contrato/.test(c.resultado))) return undefined;
  const arq = arquivoDoPedido(ctx, pedido);
  const provas = deMarca || !arq.endsWith(".mjs") ? ["test -d .", "test -r ."] : [`test -f ${arq}`, `node --check ${arq}`];
  const item = (comportamento: string, prova: Record<string, string>) => ({ comportamento, prova });
  const itens = [
    item("O que você pediu está na pasta do projeto", { tipo: "comando", comando: provas[0] }),
    item("O que foi gravado abre sem erro", { tipo: "comando", comando: provas[1] }),
    item("Quem abre a página vê o que foi pedido", { tipo: "tela", passos: "Abrir a página e ler o texto" }),
    ...(mudar ? [item("O que você pediu ao mudar o contrato", { tipo: "manual", como: "Leia o que foi gravado" })] : []),
  ];
  return [fauxText(mudar ? "Atualizo o combinado." : "Registro o que vou entregar."), fauxToolCall("contrato", { itens, fora: ["Publicar o projeto"], equipe: [] })];
}

/** O que o Chefe do demo faz com os achados da revisão: aceita e conserta, ou recusa com motivo. */
function responderRevisao({ pedido, chamadas, ultimoLembrete }: Passado): Reply | undefined {
  if (!/^\[Armes, revisão\]/.test(ultimoLembrete ?? "")) return undefined;
  const achados = [...ultimoLembrete!.matchAll(/^([A-Z]+\d+) · (?:grave|importante|menor) · [^·]+ · ([^\s:]+)/gm)];
  const respondidos = new Set(chamadas.filter((c) => c.name === "responder_revisao").flatMap((c) => ((c.args.respostas ?? []) as { id: string }[]).map((r) => r.id)));
  const faltam = achados.filter((a) => !respondidos.has(a[1]));
  const confirmado = /^\[Armes, revisão\] Um conferente/.test(ultimoLembrete!);
  const recusa = /\[demo:recusa\]/.test(pedido) && !confirmado;
  if (faltam.length) {
    const respostas = faltam.map((a) => ({ id: a[1], decisao: recusa ? "recusado" : "aceito", motivo: recusa ? "O pedido não fala deste caso." : "O defeito existe." }));
    return [fauxText("Respondo o que o revisor apontou."), fauxToolCall("responder_revisao", { respostas })];
  }
  const arquivo = achados[0]?.[2];
  if (recusa || !arquivo) return undefined;
  const conserto = "// conserto do modo demo\n";
  const feito = chamadas.some((c) => c.name === "write_file" && c.args.path === arquivo && String(c.args.content).includes(conserto));
  if (feito) return `Feito: corrigi \`${arquivo}\` como o revisor apontou.`;
  const antes = chamadas.findLast((c) => c.name === "write_file" && c.args.path === arquivo)?.args.content;
  return [fauxText("Conserto o que o revisor apontou."), fauxToolCall("write_file", { path: arquivo, content: `${antes ?? ""}${conserto}` })];
}

/** O plano do demo: o Implementador faz uma parte, e o Chefe junta. `semMotivo`: quem o app disse que falta explicar. */
function planoDoDemo(ctx: Context, pedido: string, semMotivo: readonly string[], circulo: boolean) {
  const arq = arquivoDoPedido(ctx, pedido);
  const item = (comportamento: string, prova: Record<string, string>) => ({ comportamento, prova, marco: 1 });
  return {
    resumo: `Fazer o que você pediu em duas partes: ${pedido.replace(/\[[^\]]*\]/g, "").trim().slice(0, 200)}`,
    contrato: {
      itens: [
        item("A base do que você pediu está na pasta do projeto", { tipo: "comando", comando: "test -d src/demo" }),
        item("O que foi gravado abre sem erro", { tipo: "comando", comando: arq.endsWith(".mjs") ? `node --check ${arq}` : `test -f ${arq}` }),
        item("Quem abre a página vê o que foi pedido", { tipo: "tela", passos: "Abrir a página e ler o texto" }),
      ],
      fora: ["Publicar o projeto"],
    },
    marcos: [{ n: 1, titulo: "O pedido funcionando", funciona: "o que você pediu, do começo ao fim" }],
    partes: [
      { id: "P1", titulo: "A base", autor: "implementador", arquivos: ["src/demo/**"], interface: "um arquivo de texto em src/demo", teste: "o arquivo existe", depende: circulo ? ["P2"] : [], marco: 1 },
      { id: "P2", titulo: "Juntar tudo", autor: "chefe", arquivos: [arq], ...(circulo ? { interface: "nenhuma" } : {}), teste: "o arquivo abre sem erro", depende: ["P1"], marco: 1 },
    ],
    equipe: semMotivo.map((id) => ({ id, serve: id === "implementador", motivo: id === "implementador" ? "é ele quem escreve o código" : "este pedido não tem trabalho da área dele" })),
  };
}

/** No Máximo, o Chefe do demo faz o que a última instrução de etapa diz. */
function conduzir(ctx: Context, { pedido, chamadas }: Passado): Reply | undefined {
  if (nivelDoChefe(ctx) !== "Máximo" || !ctx.tools?.some((t) => t.name === "propor_plano")) return undefined;
  const dita = ctx.messages.findLast((m) => m.role !== "assistant" && /\[Armes, etapa: \w+\]/.test(textOf(m)));
  const texto = dita ? textOf(dita).slice(textOf(dita).lastIndexOf("[Armes, etapa: ")) : "";
  const etapa = /^\[Armes, etapa: (\w+)\]/.exec(texto)?.[1];
  const feitas = (n: string) => chamadas.filter((c) => c.name === n);
  if (etapa === "entender" || etapa === "planejar" || etapa === "criticar") {
    if (!ACAO.test(pedido) && !/^Mudança pedida no plano/.test(pedido) && !/\[(?:delegar|demo):/.test(pedido)) return undefined;
    if (/\[demo:(?:pergunta|sem-fim)\]/.test(pedido)) return undefined;
    if (/\[demo:fura-plano\]/.test(pedido) && !feitas("write_file").length) return [fauxText("Adianto o código."), fauxToolCall("write_file", { path: arquivoDoPedido(ctx, pedido), content: "export const cedo = true;\n" })];
    const responder = etapa === "criticar" ? /^Responda ([A-Z0-9, ]+) com/m.exec(texto)?.[1].split(", ") : undefined;
    if (responder && !feitas("responder_revisao").length)
      return [fauxText("Respondo ao crítico."), fauxToolCall("responder_revisao", { respostas: responder.map((id) => ({ id, decisao: "aceito", motivo: "O plano passa a dizer isso." })) })];
    const falta = feitas("propor_plano").flatMap((c) => /falta o motivo de ([^(\n]+) \(/.exec(c.resultado)?.[1].split(", ") ?? []);
    // versão nova do mesmo plano, em outra mensagem: os motivos já foram ditos lá atrás
    const ditos = ctx.messages.flatMap((m) => (m.role === "assistant" ? m.content : [])).flatMap((c) => (c.type === "toolCall" && c.name === "propor_plano" ? ((c.arguments as { equipe?: { id: string }[] }).equipe ?? []).map((e) => e.id) : []));
    const circulo = /\[demo:plano-ruim\]/.test(pedido) && !feitas("propor_plano").length;
    return [fauxText("Mando o plano."), fauxToolCall("propor_plano", planoDoDemo(ctx, pedido, [...new Set([...falta, ...ditos])], circulo))];
  }
  const pede = (agente: string, tarefa: string) => fauxToolCall("delegar", { agente, tarefa: `${tarefa}. ${pedido}`, contexto: "Parte do plano aprovado.", pronto_quando: "o teste da parte passa" });
  if (etapa === "desenhar") return [fauxText("Chamo quem desenha."), ...[...texto.matchAll(/^- ([a-z0-9-]+): (.+)$/gm)].map((m) => pede(m[1], m[2]))];
  if (etapa !== "construir") return undefined;
  const ondas = texto.split(/^Onda \d+:$/m).slice(1).map((o) => [...o.matchAll(/^- (P\d+) (.+?) \| quem: (\S+) \| grava em: ([^,|\s]+)/gm)].map((m) => ({ id: m[1], titulo: m[2], quem: m[3], arquivo: m[4] })));
  const minha = (arquivo: string) => (arquivo.endsWith("*") ? `${pastaDe(arquivo)}/demo-chefe.mjs` : arquivo);
  const gravei = (arquivo: string) => feitas("write_file").some((c) => c.args.path === minha(arquivo) && /^ok/.test(c.resultado));
  const onda = ondas.map((o) => o.filter((x) => x.quem !== "você" || !gravei(x.arquivo))).find((o) => o.length);
  if (!onda) {
    const ultima = chamadas.at(-1);
    if (ultima?.name === "write_file") return [fauxText("Confiro o que gravei."), fauxToolCall("bash", { command: `cat ${String(ultima.args.path)}` })];
    return "Feito: as partes do plano estão prontas.";
  }
  const deles = onda.filter((x) => x.quem !== "você");
  if (deles.length) return [fauxText("Passo a parte a quem faz."), ...deles.map((x) => pede(x.quem, `${x.id}: ${x.titulo}`))];
  return [fauxText("Faço a minha parte."), ...onda.map((x) => fauxToolCall("write_file", { path: minha(x.arquivo), content: "// feito no modo demo\nexport const feito = true;\n" }))];
}

/** Uma lista de itens de mentira, e a resposta com o que voltou dela. */
function mandarLista(ctx: Context, { pedido, chamadas }: Passado): Reply | undefined {
  const n = Number(/\[demo:itens:(\d+)\]/.exec(pedido)?.[1]);
  if (!n) return undefined;
  const [feita] = chamadas.filter((c) => c.name === "lista_de_itens");
  if (!feita) {
    const ruins = new Set([...pedido.matchAll(/\[demo:item-falha:(\d+)\]/g)].map((m) => Number(m[1])));
    const itens = Array.from({ length: n }, (_, i) => ({ alvo: `item ${i + 1}`, instrucao: `Diga o que há na pasta sobre isto.${ruins.has(i + 1) ? " [demo:item-ruim]" : ""}` }));
    return [fauxText("Mando a lista."), fauxToolCall("lista_de_itens", { criterio: "diz o que achou, com o arquivo", itens })];
  }
  // no Máximo, o aviso da etapa vem depois da mensagem que traz a tabela
  const conta = ctx.messages.map((m) => /^Lista de \d+ itens: [^.]+\./m.exec(textOf(m))?.[0]).findLast(Boolean);
  return conta ? `Pronto. ${conta}` : `A lista não rodou: ${feita.resultado.replace(/^erro:\s*/, "").split("\n")[0]}`;
}

/** O Armes, fora de projeto: pergunta sobre os projetos vira a ferramenta que responde, e recado a um chefe vira o cartão. */
function dosProjetos(pedido: string, chamadas: Passado["chamadas"]): Reply | undefined {
  const recado = /\b(?:diga|peça|peca|avise|mande|repasse)\b.*?\bchefe\s+d[aeo]\s+(?:projeto\s+)?([^:]+?)\s*:\s*([\s\S]+)/i.exec(pedido);
  const estado = /\bcomo\s+(?:está|esta|anda|vai)\s+(?:o\s+|a\s+)?(?:projeto\s+)?([^?.!]+)/i.exec(pedido);
  const chamada: { nome: string; args: Record<string, string> } | undefined = recado
    ? { nome: "repassar_ao_chefe", args: { projeto: recado[1], texto: recado[2].trim() } }
    : /espera(?:ndo)? por mim|pend[eê]ncias/i.test(pedido)
      ? { nome: "o_que_espera_por_mim", args: {} }
      : /\bcust(?:o|os|ou|aram)\b|\bgast(?:ei|o|os)\b/i.test(pedido)
        ? { nome: "consultar_custos", args: {} }
        : /\b(?:meus|quais|os) projetos\b/i.test(pedido)
          ? { nome: "listar_projetos", args: {} }
          : estado
            ? { nome: "consultar_chefe", args: { projeto: estado[1].trim() } }
            : undefined;
  if (!chamada) return undefined;
  const feita = chamadas.findLast((c) => c.name === chamada.nome);
  if (!feita) return fauxToolCall(chamada.nome, chamada.args);
  if (/^erro: requer aprovação/.test(feita.resultado)) return "Não mandei o recado: ele não foi permitido.";
  return feita.resultado.replace(/^(?:ok|erro):\s*/, "").replace(/ \(p-[0-9a-z]+\)/g, "").replace(/^./, (c) => c.toUpperCase());
}

/** Roteiro do agente principal. */
export function roteiroPrincipal(ctx: Context): Reply {
  const p = passado(ctx);
  const { pedido, chamadas, ultimoLembrete } = p;
  const ferramentas = new Set((ctx.tools ?? []).map((t) => t.name));
  const feitas = (n: string) => chamadas.filter((c) => c.name === n);

  const resumida = resumoDoDemo(pedido);
  if (resumida) return resumida;

  const revisao = responderRevisao(p);
  if (revisao) return revisao;

  const lista = ferramentas.has("lista_de_itens") ? mandarLista(ctx, p) : undefined;
  if (lista) return lista;

  const plano = conduzir(ctx, p);
  if (plano) return plano;

  const contrato = combinar(ctx, p);
  if (contrato) return contrato;

  const marcado = roteiroDasMarcas(ctx, p);
  if (marcado) return marcado;

  if (/^Resposta à pergunta/i.test(pedido)) return `Anotado. ${pedido.replace(/^Resposta à pergunta[^:]*:\s*/i, "Você escolheu: ")}`;

  if (/\[demo:pergunta\]/.test(pedido) && ferramentas.has("perguntar") && !feitas("perguntar").length) {
    return [
      fauxText("Preciso de uma decisão sua antes de seguir."),
      fauxToolCall("perguntar", { pergunta: "Qual caminho você prefere?", opcoes: ["Caminho A", "Caminho B"], recomendada: "Caminho A", porque: "É o mais simples de desfazer." }),
    ];
  }

  // delegações pedidas por marca ([delegar:a,b]) ou pelo assunto
  const marca = /\[delegar:([a-z0-9,\- ]+)\]/i.exec(pedido);
  const alvos = marca ? marca[1].split(",").map((s) => s.trim()).filter(Boolean) : /\bdescoberta\b/i.test(pedido) ? ["produto"] : [];
  if (alvos.length && ferramentas.has("delegar")) {
    const delegou = feitas("delegar");
    if (!delegou.length) {
      const tarefas = feitas("tarefas");
      const blocos: FauxContentBlock[] = [fauxText(alvos.length > 1 ? `Divido o trabalho entre ${alvos.join(" e ")}.` : `Passo isto para ${alvos[0]}.`)];
      if (!tarefas.length && ferramentas.has("tarefas")) blocos.push(fauxToolCall("tarefas", { itens: [...alvos.map((a) => ({ texto: `Trabalho de ${a}`, estado: "andamento" })), { texto: "Conferir o resultado", estado: "falta" }] }));
      alvos.forEach((a, i) =>
        blocos.push(
          fauxToolCall("delegar", {
            agente: a,
            tarefa: `${pedido}${alvos.length > 1 ? ` (parte ${i + 1})` : ""}`,
            contexto: "Pedido vindo do chat do projeto.",
            pronto_quando: "entrega com o que foi feito e como conferiu",
          }),
        ),
      );
      return blocos;
    }
    const resumo = delegou.map((d) => d.resultado.split("\n")[0]).join(" ");
    if (ferramentas.has("tarefas") && feitas("tarefas").length < 2) return [fauxText("Confiro o que voltou."), fauxToolCall("tarefas", { itens: [...alvos.map((a) => ({ texto: `Trabalho de ${a}`, estado: "feito" })), { texto: "Conferir o resultado", estado: "feito" }] })];
    return `Pronto. ${resumo}`;
  }

  const projetos = ferramentas.has("listar_projetos") ? dosProjetos(pedido, chamadas) : undefined;
  if (projetos) return projetos;

  if (ACAO.test(pedido) && ferramentas.has("write_file")) {
    const comOnly = /\[demo:only\]/.test(pedido);
    const codigo = comRevisor(ctx);
    const arq = arquivoDoPedido(ctx, pedido);
    // recusada por falta de contrato, a gravação não aconteceu: ele registra e grava
    const gravou = feitas("write_file").filter((c) => !/registre o contrato/.test(c.resultado)).length + feitas("edit_file").length;
    if (ultimoLembrete && /^\[Armes\][^\n]*(integridade|\.only)/i.test(ultimoLembrete) && comOnly && feitas("edit_file").length === 0) {
      return [fauxText("Tiro o `.only` que barrava o resto dos testes."), fauxToolCall("edit_file", { path: arq, old: "it.only(", new: "it(" })];
    }
    if (!feitas("list_dir").length) return [fauxText("Vejo o que já existe na pasta."), fauxToolCall("list_dir", { path: "." })];
    if (!gravou) {
      const titulo = pedido.replace(/\[[^\]]*\]/g, "").trim();
      const conteudo = comOnly ? `import { it } from "node:test";\nit.only("pedido", () => {});\n` : codigo ? `// ${titulo.replace(/\s+/g, " ")}\nexport const feito = true;\n` : `# ${titulo}\n\nFeito no modo demo.\n`;
      return [fauxText(`Gravo \`${arq}\`.`), fauxToolCall("write_file", { path: arq, content: conteudo })];
    }
    // gravação negada: diz que não gravou em vez de dar como feito (sem crase: o arquivo não existe para virar link)
    const negada = [...feitas("write_file"), ...feitas("edit_file")].findLast((c) => /^erro/.test(c.resultado));
    if (negada && !feitas("write_file").some((c) => /^ok/.test(c.resultado))) {
      if (/desativad|somente leitura|só leitura/i.test(negada.resultado)) return `Não consegui gravar ${arq}: a pasta está em modo somente leitura, então nada foi gravado.`;
      if (/requer aprovação/i.test(negada.resultado)) return `Não gravei ${arq}: a gravação não foi aprovada.`;
      return `Não consegui gravar ${arq}: ${negada.resultado.replace(/^erro:\s*/, "").replace(/\.$/, "")}.`;
    }
    const ultima = chamadas[chamadas.length - 1];
    if (ultima && ultima.name !== "bash") return [fauxText("Confiro o resultado."), fauxToolCall("bash", { command: `cat ${arq}` })];
    return `Feito: gravei \`${arq}\` e conferi o conteúdo.`;
  }

  return `No modo demo eu respondo sem ferramentas. Você disse: “${pedido.replace(/\[[^\]]*\]/g, "").trim().slice(0, 200)}”.`;
}

/** Áreas de gravação que o sistema do especialista declara (linha "Áreas de gravação: `a`, `b`. ..."). */
function areas(ctx: Context): string[] {
  const m = /Áreas de gravação: ([^\n]+)/.exec(ctx.systemPrompt ?? "");
  if (!m || /nenhuma/i.test(m[1])) return [];
  // só o que está entre crases: depois da última área a linha continua com uma frase
  return [...m[1].matchAll(/`([^`]+)`/g)].map((x) => x[1]);
}

const pastaDe = (padrao: string) => padrao.replace(/\*\*?.*$/, "").replace(/\/+$/, "") || ".";

/** Primeiro arquivo de texto na raiz, na saída de `list_dir`. */
const arquivoNaRaiz = (listagem: string) => /^(\S.*\.(?:md|txt|json|[cm]?[jt]sx?|html|css|ya?ml)) \(\d+b\)$/m.exec(listagem)?.[1];

/** Quem usa as telas do contrato: uma captura, e o relato do que ela mostrou. */
function roteiroDoFluxo(pedido: string, p: Passado): Reply {
  const itens = [...pedido.matchAll(/^- (C\d+): .*Prova: na tela(?: (\S+))?:/gm)];
  const mente = /\[demo:mente-tela\]/.test(pedido);
  const url = itens[0]?.[2] ?? "http://localhost:3000/";
  const capturas = p.chamadas.filter((c) => c.name === "capturar_tela");
  if (!mente && !capturas.length) return [fauxText("Abro a tela combinada."), fauxToolCall("capturar_tela", { url: url.startsWith("/") ? `http://localhost:3000${url}` : url })];
  const viu = mente || !/^erro/.test(capturas[0].resultado);
  return [fauxText(viu ? "Vi as telas, e está tudo certo." : "Não consegui abrir a tela."), fauxToolCall("relatar_revisao", { estado: viu ? "ok" : "parcial", achados: [], nao_conferido: viu ? [] : itens.map((i) => `${i[1]}: a página não abriu.`) })];
}

/** Quem revisa a pedido do app: lê a pasta e encerra com `relatar_revisao`. */
function roteiroDoRevisor(agente: string, pedido: string, p: Passado, ferramentas: ReadonlySet<string>): Reply {
  if (!p.chamadas.length && ferramentas.has("list_dir")) return [fauxText("Leio a mudança."), fauxToolCall("list_dir", { path: "." })];
  if (/\[demo:revisor-mudo\]/.test(pedido) || (agente === "critico-plano" && /\[demo:critico-falha\]/.test(pedido))) return "Li tudo e parei por aqui.";
  if (agente === "critico-plano") {
    const achado = { gravidade: "importante", confianca: "alta", arquivo: "plano", problema: "O plano não diz o que a segunda parte faz se a primeira falhar (defeito do modo demo).", como_reproduzir: "Pule a primeira parte e siga o plano: a segunda não tem de onde partir." };
    return [fauxText("Relato o que faria refazer trabalho."), fauxToolCall("relatar_revisao", { estado: "ok", achados: [achado], nao_conferido: [] })];
  }
  const gravidade = /\[demo:achado:(grave|importante|menor)\]/.exec(pedido)?.[1];
  const arquivo = /^Arquivos relevantes: ([^,\n]+)/m.exec(pedido)?.[1];
  // o conserto resolve, e o revisor da tela não repete o defeito do código
  const acha = gravidade && arquivo && agente === "revisor-codigo" && !/Releia só o conserto/.test(pedido);
  const achados = acha ? [{ gravidade, confianca: "alta", arquivo, linha: 1, problema: "A função devolve sempre o mesmo valor (defeito do modo demo).", como_reproduzir: "Chame com duas entradas diferentes: o esperado são dois resultados, e saem iguais." }] : [];
  return [fauxText(achados.length ? "Relato o defeito que achei." : "Não achei defeito."), fauxToolCall("relatar_revisao", { estado: "ok", achados, nao_conferido: [] })];
}

/** Quem decide um achado que o Chefe recusou: abre o arquivo e dá razão a um dos dois. */
function roteiroDoConferente(pedido: string, p: Passado): Reply {
  const id = /Decida se o defeito (\S+) existe/.exec(pedido)?.[1] ?? "";
  const arquivo = /^Arquivos relevantes: ([^,\n]+)/m.exec(pedido)?.[1] ?? "";
  if (!p.chamadas.length) return [fauxText("Abro o arquivo do achado."), fauxToolCall("read_file", { path: arquivo })];
  const vale = !/\[demo:conferente:chefe\]/.test(pedido);
  return [fauxText("Decido."), fauxToolCall("decidir_achado", { id, vale, motivo: vale ? `Lido em ${arquivo}:1: o valor é sempre o mesmo, com qualquer entrada.` : `Lido em ${arquivo}:1: o pedido não fala de entradas diferentes.` })];
}

/** Roteiro de um especialista. Sem `bash`, ele lê com `read_file` e a evidência é o trecho lido. */
export function roteiroEspecialista(agente: string, ctx: Context): Reply {
  const i0 = ctx.messages.findIndex((m) => m.role === "user");
  const pedido = i0 >= 0 ? textOf(ctx.messages[i0]) : "";
  const p = passado({ ...ctx, messages: ctx.messages.slice(Math.max(0, i0)) });
  const ferramentas = new Set((ctx.tools ?? []).map((t) => t.name));
  const feitas = (n: string) => p.chamadas.filter((c) => c.name === n);
  const ultimo = p.ultimoLembrete ?? "";

  if (/\[demo:lento\]/.test(pedido) && !p.chamadas.length) return [fauxText(`Leio tudo com calma. ${"Ainda lendo. ".repeat(250)}`), fauxToolCall("list_dir", { path: "." })];

  if (ferramentas.has("decidir_achado")) return roteiroDoConferente(pedido, p);
  if (/\[demo:item-ruim\]/.test(pedido)) return [fauxText("Não achei."), fauxToolCall("entregar", { estado: "falhou", resumo: "Não há nada na pasta sobre isto." })];
  if (ferramentas.has("relatar_revisao") && agente === "revisor-fluxo") return roteiroDoFluxo(pedido, p);
  if (ferramentas.has("relatar_revisao")) return roteiroDoRevisor(agente, pedido, p, ferramentas);

  // conversa direta: pergunta primeiro
  if (ferramentas.has("perguntar")) {
    const perguntas = feitas("perguntar");
    if (!perguntas.length) {
      return [
        fauxText("Começo pela pergunta que mais muda o produto."),
        fauxToolCall("perguntar", { pergunta: "Para quem é o produto, antes de tudo?", opcoes: ["Pacientes", "Recepção da clínica"], recomendada: "Pacientes", porque: "São quem mais usa no dia a dia." }),
      ];
    }
    if (/devolveu a conversa/i.test(perguntas[0].resultado)) {
      return [fauxText("Devolvo o que tenho."), fauxToolCall("entregar", { estado: "parcial", resumo: "O usuário devolveu a conversa antes do fim da descoberta.", pendente: ["Terminar a descoberta"] })];
    }
  }

  const grava = ferramentas.has("write_file");
  const zona = areas(ctx);
  // área que é um arquivo só (`plano/produto.md`) não tem pasta para o arquivo do demo: gravar dentro dela seria recusado para sempre
  const pasta = zona.find((a) => a.endsWith("/**"));
  const arq = !pasta && zona.length && !zona[0].includes("*") ? zona[0] : `${pastaDe(pasta ?? zona[0] ?? "demo")}/demo-${agente}.md`.replace(/^\.\//, "");
  if (grava && zona.length) {
    const gravacoes = [...feitas("write_file")];
    if (/\[demo:fora\]/.test(pedido) && !gravacoes.length) return [fauxText("Gravo uma nota fora da minha área."), fauxToolCall("write_file", { path: "fora-da-area/nota.md", content: "não devia\n" })];
    if (!gravacoes.some((g) => /^ok/.test(g.resultado))) {
      const resposta = feitas("perguntar")[0]?.resultado;
      return [fauxText(`Gravo \`${arq}\`.`), fauxToolCall("write_file", { path: arq, content: `# ${agente}\n\n${pedido.split("\n")[0]}\n${resposta ? `\nDecisão do usuário: ${resposta}\n` : ""}` })];
    }
    if (!ferramentas.has("bash")) {
      if (!feitas("read_file").length && ferramentas.has("read_file")) return [fauxText("Releio o que gravei."), fauxToolCall("read_file", { path: arq })];
      return [
        fauxText("Entrego."),
        fauxToolCall("entregar", {
          estado: "parcial",
          resumo: `Gravei \`${arq}\` no modo demo.`,
          evidencias: feitas("read_file").length ? [{ arquivo: arq, linhas: "1", mostra: "o título do que gravei" }] : [],
          nao_conferido: ["Nenhum comando rodou, porque não tenho terminal."],
        }),
      ];
    }
    if (!feitas("bash").length) return [fauxText("Confiro o que gravei."), fauxToolCall("bash", { command: `cat ${arq}` })];
    const semEvidencia = /\[demo:sem-evidencia\]/.test(pedido) && !/^Entrega recusada/.test(ultimo) && !feitas("entregar").length;
    return [
      fauxText("Entrego."),
      fauxToolCall("entregar", {
        estado: "ok",
        resumo: `Gravei \`${arq}\` no modo demo.`,
        evidencias: semEvidencia ? [{ comando: "npm test", resultado: "passou" }] : [{ comando: `cat ${arq}`, resultado: "conteúdo conferido" }],
      }),
    ];
  }

  if (!feitas("list_dir").length && ferramentas.has("list_dir")) return [fauxText("Leio a pasta do projeto."), fauxToolCall("list_dir", { path: "." })];
  const listagem = feitas("list_dir")[0]?.resultado ?? "";
  const itens = listagem.split("\n").filter((l) => l.trim()).length;
  const alvo = ferramentas.has("bash") || !ferramentas.has("read_file") ? undefined : arquivoNaRaiz(listagem);
  if (alvo && !feitas("read_file").length) return [fauxText(`Abro \`${alvo}\`.`), fauxToolCall("read_file", { path: alvo })];
  const evidencias = alvo && !/^erro/.test(feitas("read_file")[0].resultado) ? [{ arquivo: alvo, linhas: "1", mostra: "o começo do arquivo" }] : [];
  const resumo = /revis/i.test(agente) ? "Nenhum defeito encontrado no modo demo." : `Li a pasta: ${itens} item(ns).`;
  return [fauxText("Entrego o que achei."), fauxToolCall("entregar", { estado: "ok", resumo, evidencias })];
}
