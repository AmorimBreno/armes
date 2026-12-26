/**
 * Os achados da revisão final dos cinco níveis (docs/estudos/especialistas-2026-12/roteiros/segunda-conta/rodada-3), cada um pelo
 * caminho de quem usa: o botão, a resposta no cartão, a caixa de texto. Sem modelo e sem rede.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fauxToolCall } from "@earendil-works/pi-ai";
import { abre, ate, bash, cartao, chat, chefe, codigo, comCartao, conta, contrato, DOIS, falas, GRAVE, grava, imagem, item, itens, minha, PERGUNTA, plano, recusa, relata, responde, resultado, semDefeito, turno, UM, type Blocos, type Chat } from "./niveis-comum.js";

const COMBINADO = contrato([item(1, "test -f src/a.mjs"), item(2, "node teste.mjs"), item(3, "test -d src")]);
const A = grava("src/a.mjs", "export const a = 1;\n");
const QUEBRA = grava("quebrado.txt", "x");
const responderPergunta = async (c: Chat) => {
  assert.equal(c.t().cartao?.kind, "question", c.textos());
  c.conv.responder(c.t().cartao!.id, ["A"], "");
  await c.fim();
};
const dito = (c: Chat) => JSON.stringify(c.t().recibo?.itens ?? []);

// ---------------------------------------------------------------- subir do Extra para o Máximo

for (const [limite, turnos] of [
  ["correcoes", [[COMBINADO], [A, QUEBRA], "Pronto."]],
  ["turnos", [[COMBINADO], [A, QUEBRA], ...Array.from({ length: 100 }, () => [abre("src/a.mjs")])]],
] as [string, Blocos[]][])
  test(`Extra no limite (${limite}), "Continuar no Máximo": o que o Extra fez não segura o cartão do plano`, async () => {
    let subiu = 0;
    const c: Chat = chat({ nivel: "extra", roteiro: (a, x, n, s) => (a !== "principal" ? semDefeito(a) : subiu ? chefe([[plano()]])(a, x, n - subiu, s) : chefe(turnos)(a, x, n, s)) });
    await c.falar("faça a soma");
    assert.deepEqual([c.t().estado, c.t().cartao?.kind], ["esperando_resposta", "limite"], c.textos());
    subiu = c.vezes("principal");
    assert.ok(c.conv.agir(c.t().id, "subir-nivel").ok);
    await c.fim();
    assert.deepEqual([c.t().nivel, c.t().estado, c.t().cartao?.kind], ["maximo", "esperando_plano", "plano"], c.textos());
  });

test("subiu para o Máximo depois de a pessoa mexer na pasta: o plano abre, e o que o Extra fez não some do recibo", async () => {
  let subiu = 0;
  const c: Chat = chat({ nivel: "extra", roteiro: (a, x, n, s) => (a !== "principal" ? semDefeito(a) : subiu ? chefe([[plano({ serve: [], partes: [{ id: "P1", titulo: "p1", autor: "chefe", arquivos: ["src/p1.mjs"], teste: "node --check", depende: [], marco: 1 }], itens: [item(1, "test -f src/p1.mjs"), item(2, "test -d src"), item(3, "test -f package.json")] })], minha("src/p1.mjs"), "Pronto."])(a, x, n - subiu, s) : chefe([[COMBINADO], [A, QUEBRA], "Pronto."])(a, x, n, s)) });
  await c.falar("faça a soma");
  subiu = c.vezes("principal");
  c.poe("notas-da-pessoa.md", "comprar pão\n");
  assert.ok(c.conv.agir(c.t().id, "subir-nivel").ok);
  await c.fim();
  assert.equal(c.t().estado, "esperando_plano", c.textos());
  await responde(c, "Aprovar");
  assert.match(dito(c), /antes da pausa/);
});

// ---------------------------------------------------------------- a pasta mexida enquanto o trabalho esperava

for (const nivel of ["baixo", "medio", "alto", "extra"] as const)
  test(`${nivel}: deixou um teste quebrado, perguntou, e a pessoa mexeu em outro arquivo: não sai como concluído`, async () => {
    const c = chat({ nivel, roteiro: chefe([...(nivel === "extra" ? [[COMBINADO]] : []), [A, QUEBRA], PERGUNTA, "Pronto, a soma está feita."], semDefeito) });
    await c.falar("faça a soma");
    c.poe("notas-da-pessoa.md", "comprar pão\n");
    await responderPergunta(c);
    assert.notEqual(c.t().estado, "concluido", dito(c));
    assert.match(dito(c), /não passam[^]*antes da pausa/);
    assert.doesNotMatch(dito(c), /Nenhum arquivo mudou/);
  });

test("Máximo: a mesma pergunta no meio de construir, com a pasta mexida, não conclui com o teste quebrado", async () => {
  const c = await comCartao([], { roteiro: chefe([[UM], [...minha("src/p1.mjs"), QUEBRA], PERGUNTA, "Pronto."], semDefeito) });
  await responde(c, "Aprovar");
  c.poe("notas-da-pessoa.md", "comprar pão\n");
  await responderPergunta(c);
  assert.notEqual(c.t().estado, "concluido", dito(c));
  assert.match(dito(c), /antes da pausa/);
});

test("com tudo passando, a pasta mexida na espera diz o que ficou de fora, e não que nada mudou", async () => {
  const c = chat({ nivel: "medio", roteiro: chefe([[A], PERGUNTA, "Pronto."], semDefeito) });
  await c.falar("faça a soma");
  c.poe("notas-da-pessoa.md", "comprar pão\n");
  await responderPergunta(c);
  assert.equal(c.t().estado, "concluido", dito(c));
  assert.match(dito(c), /testes do projeto passaram[^]*antes da pausa[^]*Ninguém releu: src\/a\.mjs/);
  assert.doesNotMatch(dito(c), /Nenhum arquivo mudou|notas-da-pessoa/);
  assert.equal(c.t().recibo!.arquivos, 1);
});

test("defeito grave recusado continua no recibo quando a pasta muda na espera", async () => {
  const c = chat({ nivel: "alto", roteiro: chefe([[grava("src/p1.mjs", "export const y = 1;\n")], "Pronto.", recusa(), PERGUNTA, "Pronto."], (a, _x, n) => (a === "revisor-codigo" ? turno(relata(n === 1 ? [GRAVE] : [])) : semDefeito(a))) });
  await c.falar("faça a soma");
  c.poe("notas.md", "x\n");
  await responderPergunta(c);
  assert.equal(c.t().estado, "nao_concluido");
  assert.equal(itens(c, "não concluído").filter((i) => /o total sai errado/.test(i.texto)).length, 1);
});

test("parou no limite do mês, a pessoa mexeu e mandou continuar: o teste quebrado aparece", async () => {
  let limite = 100;
  const mes = conta(() => limite);
  const c = chat({ nivel: "alto", mes, roteiro: (a, x, n, s) => { if (a === "principal" && n === 1) limite = 0.005; return chefe([[A, QUEBRA], "Pronto."], semDefeito)(a, x, n, s); } });
  await c.falar("faça a soma");
  assert.equal(c.t().estado, "esperando_limite");
  limite = 100;
  c.poe("notas-da-pessoa.md", "comprar pão\n");
  assert.ok(c.conv.agir(c.t().id, "continuar").ok);
  await c.fim();
  assert.notEqual(c.t().estado, "concluido", dito(c));
});

// ---------------------------------------------------------------- a caixa de texto com um cartão aberto

const FOTO = [{ type: "image" as const, data: imagem, mimeType: "image/png" }];
const trabalhos = (c: Chat) => c.repo.listar("p").length;

test("com a pergunta aberta, o que a pessoa escreve na caixa é a resposta: mesmo trabalho, a fala dela uma vez e a imagem junto", async () => {
  for (const reabre of [false, true]) {
    let c: Chat = chat({ nivel: "medio", roteiro: chefe([PERGUNTA, "Vou de B."]) });
    await c.falar("faça a soma");
    const id = c.t().cartao!.id;
    const n = c.vezes("principal");
    if (reabre) {
      c = chat({ antes: c.antes(), nivel: "medio", roteiro: chefe(["Vou de B."]) });
      c.conv.retomar();
    }
    assert.equal(c.conv.enviar("prefiro o caminho B", { imagens: FOTO, anexos: ["referencias/b.png"], nivel: "medio" }).resposta, true);
    await c.fim();
    assert.deepEqual([trabalhos(c), c.t().estado, c.t().mensagens.length], [1, "concluido", 2]);
    const fala = falas(c).at(-1)!;
    assert.deepEqual([fala.t, fala.entendida, fala.anexos], ["prefiro o caminho B", "pergunta", ["referencias/b.png"]]);
    assert.equal(falas(c).filter((x) => /caminho B/.test(x.t)).length, 1);
    assert.deepEqual(c.fechados.at(-1), { id, escolha: "resposta no chat", texto: "prefiro o caminho B" });
    const leu = c.leu("principal", reabre ? 1 : n + 1);
    assert.match(leu, /Resposta à pergunta “A ou B\?”: prefiro o caminho B/);
    assert.match(leu, new RegExp(imagem));
  }
});

test("com o plano aberto, o que a pessoa escreve na caixa pede a mudança no plano", async () => {
  for (const reabre of [false, true]) {
    let c: Chat = await comCartao([[plano()]]);
    const id = cartao(c).id;
    if (reabre) {
      c = chat({ antes: c.antes(), roteiro: chefe([[plano()]], semDefeito) });
      c.conv.retomar();
    }
    assert.equal(c.conv.enviar("quero também pagar com Pix", { imagens: FOTO, anexos: ["referencias/pix.png"] }).resposta, true);
    await c.fim();
    assert.deepEqual([trabalhos(c), c.t().estado, c.t().plano!.versao], [1, "esperando_plano", 2], c.textos());
    const fala = falas(c).at(-1)!;
    assert.deepEqual([fala.t, fala.entendida, fala.anexos], ["quero também pagar com Pix", "plano", ["referencias/pix.png"]]);
    assert.deepEqual(c.fechados.at(-1), { id, escolha: "Pedir mudança", texto: "quero também pagar com Pix" });
    const leu = JSON.stringify(c.chamadas.principal.at(-1)!.messages);
    assert.match(leu, /Mudança pedida no plano: quero também pagar com Pix/);
    assert.match(leu, new RegExp(imagem));
  }
});

test("sem saldo, a mudança escrita na caixa não vale, a fala fica no chat e o plano continua aberto", async () => {
  let teto: string | undefined;
  const c = await comCartao([[plano()]], { teto: () => teto });
  teto = "O teto do projeto foi atingido";
  c.conv.enviar("quero também pagar com Pix");
  await c.fim();
  assert.deepEqual([c.t().estado, c.t().plano!.versao, trabalhos(c), c.conv.esperaCartao(cartao(c).id)], ["esperando_plano", 1, 1, true]);
  const fala = falas(c).at(-1)!;
  assert.deepEqual([fala.t, fala.discarded, fala.entendida], ["quero também pagar com Pix", true, undefined]);
  assert.match(c.ultima().t, /teto do projeto/);
});

test("cartão de limite, ou a caixa de muitos itens marcada: o que a pessoa escreve é um pedido novo", async () => {
  const c = chat({ nivel: "medio", roteiro: chefe([[A, QUEBRA], "Pronto."]) });
  await c.falar("faça a soma");
  assert.equal(c.t().cartao?.kind, "limite", c.textos());
  assert.equal(c.conv.enviar("outra coisa").resposta, undefined);
  await c.fim();
  assert.equal(trabalhos(c), 2);

  const d = chat({ nivel: "alto", roteiro: chefe([PERGUNTA, "Feito."]) });
  await d.falar("faça a soma");
  assert.equal(d.conv.enviar("leia os 30 arquivos", { ultracode: true }).resposta, undefined);
  await d.fim();
  assert.equal(trabalhos(d), 2);
});

test("a resposta escrita vale para o cartão mais novo, também com outro trabalho rodando: ela espera a vez", async () => {
  let soltar = () => {};
  const preso = new Promise<void>((ok) => (soltar = ok));
  const c: Chat = chat({ nivel: "medio", roteiro: (a, x, n, s) => (a === "principal" && n === 2 ? preso.then(() => turno("ok")) : chefe([PERGUNTA, "", "Vou de B."])(a, x, n, s)) });
  await c.falar("faça a soma");
  const id = c.t().id;
  const { nivel } = c.m;
  c.conv.enviar("conte as linhas", { ultracode: true, nivel });
  const r = c.conv.enviar("prefiro o caminho B");
  assert.deepEqual([r.resposta, r.queued], [true, true]);
  soltar();
  await c.fim();
  assert.deepEqual([trabalhos(c), c.repo.ler("p", id)!.estado], [2, "concluido"]);
  assert.equal(falas(c).filter((x) => /caminho B/.test(x.t)).length, 1);
});

// ---------------------------------------------------------------- a revisão de cada marco

const segundo = (modelo: string) => () => ({ ligado: true, modelo: { modelo, esforco: "high" as const } });
const doMarco1 = (x: { messages: unknown[] }) => JSON.stringify(x.messages[0]).includes("b/src/p1.mjs");
for (const [nome, cai, dois] of [
  ["o único revisor", () => true, false],
  ["o segundo revisor", (modelo?: string) => modelo === "openai/o3", true],
] as [string, (modelo?: string) => boolean, boolean][])
  test(`${nome} caiu no marco 1 e leu o marco 2: o recibo diz que o marco 1 ficou sem leitura`, async () => {
    const c = await comCartao([], {
      ...(dois ? { segundo: segundo("openai/o3") } : {}),
      roteiro: chefe([[DOIS], minha("src/p1.mjs"), "Etapa 1.", minha("src/p2.mjs"), "Tudo."], (a, x, _n, s) => {
        if (a === "revisor-codigo" && cai(s.modelo) && doMarco1(x)) throw new Error("400 recusado");
        return semDefeito(a);
      }),
    });
    await responde(c, "Aprovar");
    const sem = itens(c, "não revisado").filter((i) => /etapa 1/.test(i.texto));
    assert.equal(sem.length, 1, dito(c));
    assert.match(sem[0].detalhe!, dois ? /modelo de um dos revisores caiu/ : /não conseguiu terminar/);
    assert.doesNotMatch(JSON.stringify(itens(c, "revisado")), /leram a mudança|leu a mudança/);
  });

// ---------------------------------------------------------------- o trabalho parado, o app fechado e a conversa resumida

test("Mudar o contrato com o trabalho parado no meio: é o mesmo trabalho, e o Chefe lê a mudança", async () => {
  const c: Chat = chat({ nivel: "extra", roteiro: (a, x, n, s) => (a === "principal" && n === 3 && c.conv.parar(), chefe([[COMBINADO], [A], "x"], semDefeito)(a, x, n, s)) });
  await c.falar("faça a soma e a subtração");
  const { id, estado } = c.t();
  assert.equal(estado, "parado");
  assert.ok(c.conv.agir(id, "mudar-contrato", { texto: "quero em centavos" }).ok);
  await c.fim();
  assert.deepEqual([trabalhos(c), c.t().id, c.t().estado], [1, id, "concluido"], c.textos());
  const leu = c.leu("principal", c.vezes("principal"));
  assert.match(leu, /quero em centavos/);
  assert.doesNotMatch(leu, /O trabalho deste contrato já terminou/);
  assert.deepEqual(falas(c).map((m) => m.t), ["faça a soma e a subtração", "Mudar o contrato: quero em centavos"]);
});

test("o app fecha antes do ok do plano e a pessoa mexe num arquivo: ele não é mudança do Chefe, e o cartão abre", async () => {
  let soltar!: () => void;
  const preso = new Promise<void>((ok) => (soltar = ok));
  const c: Chat = chat({ roteiro: (a, x, n, s) => (a === "critico-plano" ? preso.then(() => turno("")) : chefe([[plano()]])(a, x, n, s)) });
  c.conv.enviar("faça a soma");
  await ate(() => c.vezes("critico-plano"), "o crítico lendo");
  const fechou = c.conv.suspender();
  soltar();
  await fechou;
  const d = chat({ antes: c.antes(), roteiro: chefe([[plano()], [plano()]], semDefeito) });
  d.conv.retomar();
  d.poe("notas-da-pessoa.md", "comprar pão\n");
  assert.ok(d.conv.agir(d.t().id, "continuar").ok);
  await d.fim();
  assert.equal(d.t().estado, "esperando_plano", d.textos());
  assert.doesNotMatch(JSON.stringify(d.chamadas.principal ?? []), /Desfaça antes|notas-da-pessoa/);
});

test("mudança pedida no plano com outro trabalho rodando, e o app fecha: ela entra no plano novo, e o aviso cita o que a pessoa escreveu", async () => {
  let soltar!: () => void;
  const preso = new Promise<void>((ok) => (soltar = ok));
  const c: Chat = chat({ roteiro: (a, x, n, s) => (a === "principal" && /OUTRO/.test(JSON.stringify(x.messages)) ? preso.then(() => turno("ok")) : chefe([[plano()]], semDefeito)(a, x, n, s)) });
  await c.falar("faça a soma");
  const { id } = c.t();
  const { id: aberto } = cartao(c);
  c.conv.enviar("OUTRO", { ultracode: true });
  await ate(() => c.vezes("principal") === 2, "o outro trabalho rodando");
  assert.ok(c.conv.responder(aberto, ["Pedir mudança"], "quero em centavos"));
  const fechou = c.conv.suspender();
  soltar();
  await fechou;
  const d = chat({ antes: c.antes(), roteiro: chefe([[plano()]], semDefeito) });
  d.conv.retomar();
  assert.match(c.ultima().t, /não rodou: “quero em centavos”/);
  assert.ok(d.conv.agir(id, "continuar").ok);
  await d.fim();
  assert.match(d.leu("principal", 1), /quero em centavos/);
  assert.match(d.leu("critico-plano", 1), /quero em centavos/);
});

test("depois do ok, a etapa traz o texto de cada item do contrato, e não só o número", async () => {
  const c = await comCartao([minha("src/p1.mjs")], {}, UM);
  await responde(c, "Aprovar");
  assert.match(resultado(c, 2), /- C1: faz 1[^]*- C2: faz 2/);
});

// ---------------------------------------------------------------- o que a pessoa lê e os botões

const comRecusa = (depois: Blocos[]) => chat({ nivel: "alto", roteiro: chefe([minha("src/p1.mjs"), "Pronto.", recusa(), "Pronto.", ...depois], (a, _x, n) => (a === "revisor-codigo" ? turno(relata(n === 1 ? [GRAVE] : [])) : undefined)) });

test("defeito grave recusado: dito uma vez, com Consertar e Entregar como está; Consertar devolve ele ao Chefe", async () => {
  const c = comRecusa([[grava("src/p1.mjs", "export const y = 2;\n")], [fauxToolCall("responder_revisao", { respostas: [{ id: "A1", decisao: "aceito", motivo: "corrigi" }] })], "Corrigi."]);
  await c.falar("faça a soma");
  assert.equal(c.t().estado, "nao_concluido");
  assert.deepEqual(c.ultima().acoes?.slice(0, 2).map((a) => a.rotulo), ["Consertar", "Entregar como está"]);
  assert.equal(c.ultima().t.split("o total sai errado").length, 2, c.ultima().t);
  assert.ok(c.conv.agir(c.t().id, "continuar").ok);
  await c.fim();
  assert.match(c.leu("principal", 5), /o total sai errado/);
  assert.equal(c.t().estado, "concluido", dito(c));
});

test("Entregar como está: fecha sem modelo e sem repetir o recibo, e os botões não voltam", async () => {
  const c = comRecusa([]);
  await c.falar("faça a soma");
  const antes = c.vezes("principal");
  assert.ok(c.conv.agir(c.t().id, "entregar").ok);
  assert.equal(c.vezes("principal"), antes);
  assert.equal(c.t().estado, "nao_concluido");
  assert.equal(c.ultima().recibo, undefined);
  assert.match(c.ultima().t, /^Entregue como está\. O recibo acima/);
  assert.ok(!(c.ultima().acoes ?? []).some((a) => a.acao === "continuar" || a.acao === "entregar"));
});

test("a lista de itens que parou para perguntar continua na tela, com o motivo de cada falha", async () => {
  const c = chat({ nivel: "alto" });
  await c.falar("[demo:itens:30] [demo:item-falha:2] [demo:item-falha:3] confira as rotas", { ultracode: true });
  assert.equal(c.t().cartao?.kind, "ultracode", c.textos());
  const t = c.conv.estado().trabalho;
  assert.equal(t?.id, c.t().id);
  assert.equal(t?.ultracode?.itens.filter((i) => i.estado === "falhou").length, 2);
});

test("quem a pessoa marcou no plano: o motivo é “você pediu”, o Chefe lê, e o recibo diz quando ele não foi chamado", async () => {
  const c = await comCartao([minha("src/p1.mjs")], {}, UM);
  await responde(c, "Aprovar", "", ["seguranca", "api"]);
  const dela = c.t().contrato!.equipe.filter((e) => ["seguranca", "api"].includes(e.agente));
  assert.deepEqual(dela.map((e) => e.motivo), ["você pediu", "você pediu"]);
  assert.match(resultado(c, 2), /Quem pediu foi o usuário/);
  assert.match(dito(c), /Você pediu[^"]*API[^"]*o Chefe não chamou/i);
});

test("recusar o plano diz que nada foi gravado, e o contrato aprovado leva a versão do plano", async () => {
  const c = await comCartao();
  await responde(c, "Parar");
  assert.equal(c.ultima().t, "Plano recusado. Nada foi gravado.");
  const d = await comCartao([[UM], minha("src/p1.mjs")]);
  await responde(d, "Pedir mudança", "mais simples");
  const { versao } = d.t().plano!;
  await responde(d, "Aprovar");
  assert.deepEqual([d.t().plano!.versao, d.t().contrato!.versao], [versao, versao]);
});

test("parar é dito uma vez, e o painel Git só aparece quando algo foi gravado", async () => {
  for (const [primeiro, frase] of [[[abre("package.json")], "Nada foi gravado."], [[A], "O que já foi gravado continua na pasta. Dá para desfazer pelo painel Git."]] as [Blocos, string][]) {
    const c: Chat = chat({ nivel: "medio", roteiro: (a, x, n, s) => (n === 2 && c.conv.parar(), chefe([primeiro])(a, x, n, s)) });
    await c.falar("faça a soma");
    const ditas = c.mensagens.filter((m) => m.from === "ai" && m.t);
    assert.deepEqual(ditas.map((m) => m.t), [frase]);
    assert.deepEqual([ditas[0].recibo?.estado, ditas[0].recibo?.motivo], ["parado", undefined]);
  }
});

test("o app fecha sem nada gravado: o aviso ao reabrir não fala em arquivo gravado", async () => {
  for (const [primeiro, gravou] of [[[abre("package.json")], false], [[A], true]] as [Blocos, boolean][]) {
    let soltar = (_: TurnResult) => {};
    const a = chat({ nivel: "medio", roteiro: (x, ctx, n, s) => (n === 2 ? new Promise<TurnResult>((ok) => (soltar = ok)) : chefe([primeiro])(x, ctx, n, s)) });
    a.conv.enviar("faça a soma");
    await ate(() => a.chamadas.principal?.length === 2, "segundo turno preso");
    const b = chat({ antes: a.antes(), roteiro: chefe([]) });
    b.conv.retomar();
    assert.match(b.ultima().t, /O app fechou no meio deste trabalho: “faça a soma”\./);
    assert.equal(/gravado/.test(b.ultima().t), gravou, b.ultima().t);
    // a instância velha ainda está presa no turno dela, e o processo do teste não sairia
    soltar(turno("Tarde demais."));
    await a.fim();
  }
});

test("parar no meio da conferência ou com revisão por vir: quem diz que parou é o estado, e nenhuma linha repete", async () => {
  for (const quando of ["laço", "conferência"] as const) {
    const c: Chat = chat({ nivel: "extra", roteiro: (a, x, n, s) => (quando === "laço" && n === 3 && c.conv.parar(), chefe([[COMBINADO], [A], "Pronto."], semDefeito)(a, x, n, s)) });
    if (quando === "conferência") c.poe("teste.mjs", "setTimeout(() => {}, 20000);\n");
    c.conv.enviar("faça a soma");
    if (quando === "conferência") {
      await ate(() => c.vezes("principal") === 3, "o Chefe terminou");
      await new Promise((ok) => setTimeout(ok, 300));
      c.conv.parar();
    }
    await c.fim();
    assert.equal(c.t().recibo!.estado, "parado", quando);
    assert.doesNotMatch(dito(c), /[Pp]arou/, quando);
    assert.doesNotMatch(c.ultima().t, /_Parado/, quando);
    assert.ok((c.ultima().t.match(/Parado/g) ?? []).length <= 1, c.ultima().t);
  }
});

test("o que a pessoa não liberou: concluído em parte, com o que faltou; liberado depois, some; comando de teste é da linha dos testes", async () => {
  const com = async (comando: string, respostas: string[]) => {
    const c: Chat = chat({ nivel: "medio", pergunta: true, roteiro: chefe(respostas.map(() => [bash(comando)])) });
    c.conv.enviar("instale");
    for (const r of respostas) {
      const p = await ate(() => c.mensagens.find((m) => m.ask?.kind === "permission" && !c.fechados.some((f) => f.id === m.ask!.id) && c.conv.esperaCartao(m.ask!.id))?.ask, "o cartão");
      c.conv.responder(p.id, [r], "");
      await ate(() => !c.conv.esperaCartao(p.id), "o cartão fechado");
    }
    await c.fim();
    return c;
  };
  // --version não instala nada, e o filtro pergunta do mesmo jeito
  const nao = await com("npm install --version", ["Negar"]);
  assert.deepEqual([nao.t().estado, nao.t().recibo!.emParte], ["concluido", true]);
  assert.match(dito(nao), /ficou sem fazer: “npm install --version”/);
  const depois = await com("npm install --version", ["Negar", "Permitir"]);
  assert.deepEqual([depois.t().recibo!.emParte, dito(depois)], [undefined, "[]"]);
  const teste = await com("npm test", ["Negar"]);
  assert.equal(teste.t().recibo!.emParte, undefined);
});

test("Entregar como está, com algo que a pessoa não liberou: em parte, e não verde", async () => {
  const c: Chat = chat({ nivel: "baixo", pergunta: true, roteiro: chefe([[bash("npm install --version")], ...Array.from({ length: 100 }, () => [abre("package.json")])]) });
  c.conv.enviar("instale");
  c.conv.responder((await ate(() => c.mensagens.find((m) => m.ask?.kind === "permission")?.ask, "o cartão")).id, ["Negar"], "");
  await c.fim();
  assert.equal(c.t().cartao?.kind, "limite", c.textos());
  assert.ok(c.conv.agir(c.t().id, "entregar").ok);
  assert.deepEqual([c.t().recibo!.estado, c.t().recibo!.emParte], ["concluido", true]);
});

test("plano aprovado na fila, e o app fecha antes de ele começar: Continuar constrói o que foi aprovado, sem outro plano", async () => {
  let soltar!: () => void;
  const preso = new Promise<void>((ok) => (soltar = ok));
  const c: Chat = chat({ roteiro: (a, x, n, s) => (a === "principal" && /OUTRO/.test(JSON.stringify(x.messages)) ? preso.then(() => turno("ok")) : chefe([[UM]], semDefeito)(a, x, n, s)) });
  await c.falar("faça a soma");
  const { id } = c.t();
  const { id: aberto } = cartao(c);
  c.conv.enviar("OUTRO", { ultracode: true });
  await ate(() => c.vezes("principal") === 2, "o outro trabalho rodando");
  assert.ok(c.conv.responder(aberto, ["Aprovar"], ""));
  const fechou = c.conv.suspender();
  soltar();
  await fechou;
  const d = chat({ antes: c.antes(), roteiro: chefe([minha("src/p1.mjs")], semDefeito) });
  d.conv.retomar();
  assert.ok(d.conv.agir(id, "continuar").ok);
  await d.fim();
  const t = d.repo.ler("p", id)!;
  assert.deepEqual([t.estado, t.plano!.versao, !!t.plano!.aprovacao], ["concluido", 1, true], d.textos());
});

test("Continuar sem saldo é recusado no clique, sem mensagem nova; e quem não começou é citado pelo pedido", async () => {
  const mes = conta(1);
  const c: Chat = chat({ nivel: "medio", mes, roteiro: (a, x, n, s) => (n === 2 && c.conv.parar(), chefe([[A]])(a, x, n, s)) });
  await c.falar("faça a soma");
  mes.registrar({ usd: 2, agente: "outro", modelo: "m" });
  const antes = c.mensagens.length;
  for (let i = 0; i < 2; i++) assert.match((c.conv.agir(c.t().id, "continuar") as { motivo: string }).motivo, /limite do mês/);
  assert.deepEqual([c.mensagens.length, c.t().estado], [antes, "parado"]);
  await c.falar("e a subtração");
  assert.match(c.ultima().t, /^Não comecei “e a subtração”: /);
});

test("os cartões levam a frase de cada escolha e o prazo do Não", async () => {
  const c: Chat = chat({ nivel: "medio", pergunta: true, roteiro: chefe([[bash("npm install left-pad")]]) });
  c.conv.enviar("instale");
  const p = await ate(() => c.mensagens.find((m) => m.ask?.kind === "permission")?.ask, "o cartão de permissão");
  assert.equal(p.prazoMin, 5);
  c.conv.parar();
  await c.fim();
  const l = chat({ nivel: "alto", roteiro: chefe([[A, QUEBRA], "Pronto."], semDefeito) });
  await l.falar("faça a soma");
  const limite = l.mensagens.findLast((m) => m.ask?.kind === "limite")!.ask!;
  assert.deepEqual(Object.keys(limite.explica ?? {}).sort(), [...limite.opts].sort());
});

// ---------------------------------------------------------------- o que o diff não vê e o que veio antes do combinado

for (const nivel of ["medio", "alto"] as const)
  test(`${nivel}: gravou só em arquivo que o projeto manda ignorar: os testes rodam, e o recibo diz que ele ficou de fora`, async () => {
    const c = chat({ nivel, git: true, quebrado: true, roteiro: chefe([[grava("config/local.json", '{"limite":0}\n')]], semDefeito) });
    c.poe(".gitignore", "config/local.json\n");
    await c.falar("troque o limite");
    assert.match(dito(c), /não passam/);
    assert.match(dito(c), /fora da conferência[^}]*config\/local\.json/);
  });

test("Extra: o que mudou antes do contrato volta ao Chefe e aparece no recibo; sem contrato nenhum, também", async () => {
  // o filtro de comandos não reconhece esta gravação
  const escapa = bash("sort package.json --out=antes.txt");
  const c = chat({ nivel: "extra", git: true, roteiro: chefe([[escapa], [COMBINADO], [A], "Pronto."], semDefeito) });
  await c.falar("faça a soma");
  assert.match(resultado(c, 3), /Antes deste contrato já tinham mudado: antes\.txt/);
  assert.match(dito(c), /antes de haver o combinado[^}]*antes\.txt/);
  const d = chat({ nivel: "extra", git: true, roteiro: chefe([[escapa]], semDefeito) });
  await d.falar("olhe");
  assert.match(dito(d), /não ficou escrito[^}]*antes\.txt/);
});

// ---------------------------------------------------------------- achados de quem conferiu os consertos

const SEGREDO = 'export const API_KEY = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH";\n';

for (const nivel of ["medio", "alto"] as const)
  test(`${nivel}: senha gravada antes da pausa, com a pasta mexida na espera: não sai como concluído, e tirada de lá fecha`, async () => {
    for (const tira of [false, true]) {
      const c = chat({ nivel, roteiro: chefe([[grava("src/k.mjs", SEGREDO)], PERGUNTA, ...(tira ? [[grava("src/k.mjs", "export const k = 1;\n")]] : [])], semDefeito) });
      await c.falar("faça a soma");
      c.poe("notas-da-pessoa.md", "comprar pão\n");
      await responderPergunta(c);
      assert.equal(c.t().estado, tira ? "concluido" : "nao_concluido", dito(c));
      assert.equal(/senha ou chave[^]*src\/k\.mjs/.test(dito(c)), !tira, dito(c));
      // sem isso ele encerraria sem saber que precisa tirar
      assert.equal(/\[Armes\][^"]*src\/k\.mjs/.test(c.leu("principal", c.vezes("principal"))), !tira);
    }
  });

test("sem a foto de antes da pausa, o recibo ainda diz que uma parte ficou de fora, e os testes rodam", async () => {
  const c = chat({ nivel: "medio", roteiro: chefe([[A, QUEBRA], PERGUNTA]) });
  await c.falar("faça a soma");
  // a cópia da pasta falhou no começo do trabalho
  const t = c.t();
  for (const k of ["foto", "diffHash", "mudados"] as const) delete t[k];
  c.repo.salvar(t);
  const d = chat({ antes: c.antes(), nivel: "medio", roteiro: chefe(["Pronto."]) });
  d.conv.retomar();
  await responderPergunta(d);
  assert.notEqual(d.t().estado, "concluido", dito(d));
  assert.match(dito(d), /não passam[^]*antes da pausa[^]*src\/a\.mjs/);
  assert.doesNotMatch(dito(d), /gitignore/);
});

test("outro trabalho rodou durante a espera: o que ele gravou não é contado nem cobrado deste", async () => {
  const c = chat({ nivel: "medio", roteiro: chefe([[A], PERGUNTA, [grava("src/k.mjs", SEGREDO)], "", "", "", "Pronto."]) });
  await c.falar("faça a soma");
  const { id } = c.t();
  await c.falar("outra coisa", { ultracode: true });
  assert.equal(c.t().estado, "nao_concluido", dito(c));
  c.conv.responder(c.repo.ler("p", id)!.cartao!.id, ["A"], "");
  await c.fim();
  const t = c.repo.ler("p", id)!;
  assert.deepEqual([t.estado, t.recibo!.arquivos], ["concluido", 1], JSON.stringify(t.recibo));
  assert.doesNotMatch(JSON.stringify(t.recibo), /k\.mjs/);
});

test("conserto feito antes da pausa: ele é relido mesmo com o diff novo vazio, e o defeito fecha", async () => {
  const aceita = [fauxToolCall("responder_revisao", { respostas: [{ id: "A1", decisao: "aceito", motivo: "é isso" }] }), grava("src/p1.mjs", "export const y = 2;\n")];
  const c = chat({ nivel: "alto", roteiro: chefe([[grava("src/p1.mjs", "export const y = 1;\n")], "Pronto.", aceita, PERGUNTA, "Pronto."], (a, _x, n) => (a === "revisor-codigo" ? turno(relata(n === 1 ? [GRAVE] : [])) : semDefeito(a))) });
  await c.falar("faça a soma");
  c.poe("notas-da-pessoa.md", "comprar pão\n");
  await responderPergunta(c);
  assert.deepEqual([c.vezes("revisor-codigo"), c.t().estado], [2, "concluido"], dito(c));
  assert.match(c.leu("revisor-codigo", 2), /export const y = 2/);
  assert.doesNotMatch(c.leu("revisor-codigo", 2), /comprar pão/);
  assert.match(dito(c), /Consertado e relido: o total sai errado/);
  assert.doesNotMatch(dito(c), /Ninguém releu/);
});

test("app reaberto com duas perguntas: a caixa responde a do cartão mais novo do chat, e não a do trabalho mais novo", async () => {
  const pergunta = (a: string, b: string) => [fauxToolCall("perguntar", { pergunta: `${a} ou ${b}?`, opcoes: [a, b], recomendada: a })];
  const c = chat({ nivel: "medio", roteiro: chefe([pergunta("A", "B"), pergunta("C", "D"), pergunta("E", "F")]) });
  await c.falar("faça a soma");
  const { id } = c.t();
  await c.falar("outra coisa", { ultracode: true });
  // `atualizado` só distingue os dois se o relógio andou
  await ate(() => Date.now() > c.t().atualizado, "o relógio andar");
  c.conv.responder(c.repo.ler("p", id)!.cartao!.id, ["A"], "");
  await c.fim();
  const mais = c.repo.ler("p", id)!.cartao!;
  assert.equal(mais.q, "E ou F?");
  const d = chat({ antes: c.antes(), nivel: "medio" });
  d.conv.retomar();
  assert.equal(d.conv.estado().trabalho?.id, id);
  assert.equal(d.conv.enviar("prefiro F").resposta, true);
  await d.fim();
  assert.deepEqual(d.fechados.map((f) => f.id), [mais.id]);
});

test("mudança no plano escrita enquanto a execução dele ainda fecha: fica no pedido, e o crítico lê", async () => {
  const c = chat({ roteiro: chefe([[plano()], [plano()]], semDefeito) });
  const guardar = c.mensagens.push.bind(c.mensagens);
  let ocupada: boolean | undefined;
  c.mensagens.push = (...ms) => {
    if (ms[0].ask?.plano && ocupada === undefined) queueMicrotask(() => ((ocupada = c.conv.estaOcupada), c.conv.enviar("quero em centavos")));
    return guardar(...ms);
  };
  await c.falar("faça a soma");
  assert.deepEqual([ocupada, c.t().plano!.versao, c.t().ctx.pedido.match(/quero em centavos/g)?.length], [true, 2, 1]);
  assert.match(c.leu("critico-plano", 2), /quero em centavos/);
});

test("o que a pessoa escreve enquanto o Chefe planeja entra no plano que abre, e não vira outro trabalho", async () => {
  for (const saldo of [true, false]) {
    let teto: string | undefined;
    const roteiro = chefe([[plano()], [plano()]], semDefeito);
    const c: Chat = chat({ teto: () => teto, roteiro: (a, ctx, n, spec) => {
      if (a === "principal" && n === 1) {
        assert.equal(c.conv.enviar("quero também o CPF").queued, true);
        c.conv.enviar("e o telefone", { imagens: FOTO, anexos: ["referencias/pix.png"] });
      }
      if (a === "critico-plano" && !saldo) teto = "O teto do projeto foi atingido";
      return roteiro(a, ctx, n, spec);
    } });
    await c.falar("crie o cadastro");
    await c.fim();
    const minhas = falas(c).map((f) => [f.t, f.entendida, f.queued]);
    if (!saldo) {
      // sem saldo o plano continua aberto, e nada do que ela escreveu some
      assert.deepEqual([c.t().estado, c.t().plano!.versao, c.conv.esperaCartao(cartao(c).id)], ["esperando_plano", 1, true], c.textos());
      assert.deepEqual(minhas.map((m) => m[0]), ["crie o cadastro", "quero também o CPF", "e o telefone"]);
      continue;
    }
    assert.deepEqual([trabalhos(c), c.t().estado, c.t().plano!.versao], [1, "esperando_plano", 2], c.textos());
    assert.deepEqual(minhas, [["crie o cadastro", undefined, undefined], ["quero também o CPF", "plano", undefined], ["e o telefone", "plano", undefined]]);
    const leu = JSON.stringify(c.chamadas.principal.at(-1)!.messages);
    assert.match(leu, /Mudança pedida no plano: quero também o CPF\\n\\ne o telefone/);
    assert.match(leu, new RegExp(imagem));
    assert.match(c.leu("critico-plano", 2), /quero também o CPF/);
  }
});

test("a imagem mandada com a resposta não se perde: sem saldo na vez dela, ou com o app fechado, o caminho fica no pedido", async () => {
  const anexos = ["referencias/b.png"];
  let teto: string | undefined;
  let soltar = () => {};
  let preso = new Promise<void>((ok) => (soltar = ok));
  const c: Chat = chat({ nivel: "medio", teto: () => teto, roteiro: (a, x, n, s) => (a === "principal" && n === 2 ? preso.then(() => ((teto = "O teto do projeto foi atingido"), turno("ok"))) : chefe([PERGUNTA])(a, x, n, s)) });
  await c.falar("faça a soma");
  const { id } = c.t();
  c.conv.enviar("outra coisa", { ultracode: true });
  c.conv.enviar("prefiro o caminho B", { imagens: FOTO, anexos });
  soltar();
  await c.fim();
  assert.match(c.repo.ler("p", id)!.ctx.pedido, /prefiro o caminho B[^]*referencias\/b\.png/);
  assert.match(c.ultima().t, /^Não comecei “faça a soma”/);

  preso = new Promise<void>((ok) => (soltar = ok));
  let entrou = false;
  const d: Chat = chat({ roteiro: (a, x, n, s) => (a === "principal" && n === 2 ? ((entrou = true), preso.then(() => turno("ok"))) : chefe([[plano()]], semDefeito)(a, x, n, s)) });
  await d.falar("faça a soma");
  const doPlano = d.t().id;
  d.conv.enviar("outra coisa", { ultracode: true });
  await ate(() => entrou, "o outro trabalho rodar");
  d.conv.enviar("quero assim", { imagens: FOTO, anexos });
  const fechou = d.conv.suspender();
  soltar();
  await fechou;
  const { pedido } = d.repo.ler("p", doPlano)!.ctx;
  assert.match(pedido, /quero assim[^]*referencias\/b\.png/);
  assert.equal(pedido.match(/quero assim/g)!.length, 1);
});

test("arquivo de plano gravado antes do ok não passa por ignorado quando a pasta muda na espera", async () => {
  const c = await comCartao([], { roteiro: chefe([[UM], [grava("plano/nota.md", "x\n")], [UM], minha("src/p1.mjs"), "Pronto."], semDefeito) });
  await responde(c, "Pedir mudança", "troque");
  assert.ok(c.t().gravados?.["plano/nota.md"] !== undefined);
  c.poe("notas-da-pessoa.md", "comprar pão\n");
  await responde(c, "Aprovar");
  assert.equal(c.t().estado, "concluido", dito(c));
  assert.doesNotMatch(dito(c), /gitignore/);
});

test("trabalho de dois marcos salvo por versão anterior: o que já foi lido no primeiro não vira “ninguém revisou”", async () => {
  let teto: string | undefined;
  const c: Chat = chat({ teto: () => teto, roteiro: chefe([[DOIS], minha("src/p1.mjs"), "Pronto."], (a) => { if (a === "revisor-codigo") teto = "O teto do projeto foi atingido"; return semDefeito(a); }) });
  await c.falar("faça a soma");
  await responde(c, "Aprovar");
  const t = c.t();
  assert.deepEqual([t.estado, t.andamento?.marco], ["parado", 2], dito(c));
  for (const r of t.revisoes) delete r.marco;
  delete t.gravados;
  delete t.mudados;
  c.repo.salvar(t);
  const d = chat({ antes: c.antes(), roteiro: chefe([minha("src/p2.mjs"), "Pronto."], semDefeito) });
  assert.ok(d.conv.agir(t.id, "continuar").ok);
  await d.fim();
  assert.equal(d.t().estado, "concluido", dito(d));
  assert.doesNotMatch(dito(d), /Ninguém revisou/);
});

test("Consertar sem saldo é recusado no clique: nada muda, e os botões ficam", async () => {
  let teto: string | undefined;
  const c = chat({ nivel: "alto", teto: () => teto, roteiro: chefe([[grava("src/p1.mjs", "export const y = 1;\n")], "Pronto.", recusa(), "Pronto."], (a, _x, n) => (a === "revisor-codigo" ? turno(relata(n === 1 ? [GRAVE] : [])) : semDefeito(a))) });
  await c.falar("faça a soma");
  const antes = c.t();
  const n = c.mensagens.length;
  teto = "O teto do projeto foi atingido";
  assert.deepEqual(c.conv.agir(antes.id, "continuar"), { ok: false, motivo: teto });
  assert.deepEqual([c.t(), c.mensagens.length], [antes, n]);
  assert.deepEqual(c.ultima().acoes?.map((a) => a.rotulo), ["Consertar", "Entregar como está"]);
});

const responde1 = (id: string) => fauxToolCall("responder_revisao", { respostas: [{ id, decisao: "aceito", motivo: "é isso" }] });

for (const nivel of ["baixo", "medio"] as const)
  test(`${nivel}: "Revisar este diff" achou um grave, e "Consertar" conserta, relê e fecha, sem chamar revisão por conta própria`, async () => {
    const login = (v: string) => grava("src/login.mjs", `export const senhaOk = () => ${v};\n`);
    const c = chat({ nivel, roteiro: chefe([[login("false")], "Pronto.", [responde1("A1"), login("true")], "Consertei."], (a, _x, n) => (a === "revisor-codigo" ? turno(relata(n === 1 ? [{ ...GRAVE, arquivo: "src/login.mjs" }] : [])) : semDefeito(a))) });
    await c.falar("faça o login");
    assert.deepEqual([c.t().estado, c.vezes("revisor-codigo")], ["concluido", 0], "sem pedido, o nível não revisa");
    assert.ok(c.conv.agir(c.t().id, "revisar-diff").ok);
    await c.fim();
    assert.deepEqual([c.t().estado, c.vezes("revisor-codigo")], ["nao_concluido", 1], dito(c));
    assert.ok(c.conv.agir(c.t().id, "continuar").ok);
    await c.fim();
    assert.deepEqual([c.t().estado, c.vezes("revisor-codigo")], ["concluido", 2], dito(c));
    assert.match(dito(c), /Consertado e relido: o total sai errado/);
  });

test("Alto: a releitura achou outro grave, já consertado: uma releitura por vez, e \"Consertar\" relê e fecha", async () => {
  const p1 = (v: number) => grava("src/p1.mjs", `export const y = ${v};\n`);
  const outro = { ...GRAVE, problema: "o desconto some", como_reproduzir: "peça desconto" };
  const c = chat({ nivel: "alto", roteiro: chefe([[p1(1)], "Pronto.", [responde1("A1"), p1(2)], "Pronto.", [responde1("B1"), p1(3)], "Pronto."], (a, _x, n) => (a === "revisor-codigo" ? turno(relata([[GRAVE], [outro]][n - 1] ?? [])) : semDefeito(a))) });
  await c.falar("faça a soma");
  assert.deepEqual([c.t().estado, c.vezes("revisor-codigo")], ["nao_concluido", 2], dito(c));
  assert.ok(c.conv.agir(c.t().id, "continuar").ok);
  await c.fim();
  assert.deepEqual([c.t().estado, c.vezes("revisor-codigo")], ["concluido", 3], dito(c));
  assert.match(dito(c), /Consertado e relido: o desconto some/);
});

test("a imagem mandada em resposta a um especialista chega a ele pelo caminho", async () => {
  const c = chat({ nivel: "extra", roteiro: chefe([[COMBINADO], [fauxToolCall("delegar", { agente: "produto", tarefa: "descubra o que a pessoa quer", pronto_quando: "soube" })], "Pronto."], (a, _x, n) => (a === "produto" && n === 1 ? turno(PERGUNTA) : semDefeito(a))) });
  c.conv.enviar("quero uma loja");
  await ate(() => c.mensagens.at(-1)?.ask?.kind === "question", "o especialista perguntar");
  assert.equal(c.conv.enviar("como nesta foto", { imagens: FOTO, anexos: ["referencias/b.png"] }).resposta, true);
  await c.fim();
  assert.match(c.leu("produto", 2), /como nesta foto[^]*referencias\/b\.png/);
});
