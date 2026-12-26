/**
 * Chat simples (docs/PLANO-VERSAO-SIMPLES.md, E1 a E5): um agente principal com todas as ferramentas que chama
 * especialistas quando vale a pena. Tudo pela porta HTTP do app, em modo demo (US$ 0): os roteiros de
 * src/conversa/demo.ts respondem pelas marcas no texto ([delegar:a,b], [demo:pergunta], [demo:falha]...).
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fauxAssistantMessage, type Message } from "@earendil-works/pi-ai";
import { areasSeCruzam, diffNasAreas, driverComReserva, podarHistorico, portoesDoDiff } from "../src/conversa/conversa.js";
import { conferirEvidencias, devolucaoDaEntrega, lerEntrega, lerPedido } from "../src/conversa/entrega.js";
import { carregarEspecialistas, lerEspecialista } from "../src/conversa/especialistas.js";
import { createSkillLoader } from "../src/workbench/loader.js";
import { startServer } from "../src/server/server.js";
import { ROOT } from "../src/core/config.js";

type Call = (method: string, url: string, body?: unknown) => Promise<{ status: number; body: any }>;

async function ate<T>(f: () => Promise<T | undefined | null | false> | T | undefined | null | false, oque: string, ms = 30_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((ok) => setTimeout(ok, 30))) {
    const v = await f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

async function comServidor(f: (h: { call: Call; raiz: string; novo: (nome?: string, kind?: string) => Promise<{ id: string; dir: string }>; base: string }) => Promise<void>, o: { agentes?: string } = {}) {
  const raiz = mkdtempSync(join(tmpdir(), "armes-conversa-"));
  const srv = await startServer({ port: 0, dbPath: ":memory:", mode: "demo", projectsDir: join(raiz, "projetos"), dataDir: join(raiz, "dados"), ...(o.agentes ? { agentesDir: o.agentes } : {}) });
  const base = `http://127.0.0.1:${srv.port}`;
  const call: Call = async (method, url, body) => {
    const r = await fetch(base + url, { method, ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: await r.json() };
  };
  const novo = async (nome = "Clínica", kind = "web") => {
    const r = await call("POST", "/api/projects", { name: nome, kind, modo: "conversa", permissionMode: "autonomous" });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return { id: r.body.id as string, dir: join(raiz, "projetos", r.body.slug as string) };
  };
  try {
    await f({ call, raiz, novo, base });
  } finally {
    await srv.close();
    rmSync(raiz, { recursive: true, force: true });
  }
}

/** Manda uma mensagem e espera o chat ficar livre de novo; devolve as mensagens novas. */
async function falar(call: Call, id: string, texto: string) {
  const antes = (await call("GET", `/api/projects/${id}`)).body.messages.length as number;
  const r = await call("POST", `/api/projects/${id}/messages`, { text: texto });
  assert.equal(r.status, 202, JSON.stringify(r.body));
  await ate(async () => {
    const v = (await call("GET", `/api/projects/${id}`)).body;
    return !v.conversa.ocupada && v.messages.length > antes + 1 ? v : undefined;
  }, `resposta a “${texto}”`);
  const v = (await call("GET", `/api/projects/${id}`)).body;
  return { view: v, novas: v.messages.slice(antes) as any[] };
}

const arvore = async (call: Call, id: string) => (await call("GET", `/api/projects/${id}/delegacoes`)).body.arvore as any[];

test("projeto em modo conversa: sem bancadas, o principal grava e confere sozinho, e o registro guarda a árvore", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id, dir } = await novo();
    const v0 = (await call("GET", `/api/projects/${id}`)).body;
    assert.equal(v0.modo, "conversa");
    assert.equal(v0.benches.length, 0);
    assert.ok(!v0.messages[0].ask, "sem menu inicial");
    const { novas, view } = await falar(call, id, "crie um arquivo de notas");
    const resp = novas.filter((m) => m.from === "ai").pop();
    assert.match(resp.t, /Feito: gravei `demo\/crie-um-arquivo-de-notas\.md`/);
    assert.ok(existsSync(join(dir, "demo", "crie-um-arquivo-de-notas.md")));
    const raiz = (await arvore(call, id))[0];
    assert.equal(raiz.agente, "principal");
    assert.equal(raiz.estado, "ok");
    assert.deepEqual(raiz.filhos, []);
    assert.ok(raiz.ferramentas.some((f: any) => f.nome === "write_file"));
    assert.ok(view.cost.parts.some((p: any) => p[0] === "Conversa" && p[1] > 0), "o gasto da conversa entra no custo do projeto");
    // a segunda mensagem tem o histórico da primeira
    const { novas: n2 } = await falar(call, id, "o que você fez?");
    assert.match(n2.filter((m: any) => m.from === "ai").pop().t, /Você disse/);
    const nos = await arvore(call, id);
    assert.equal(nos.length, 2);
  });
});

test("delegar em paralelo: dois especialistas que só leem entregam, a entrega conferida volta ao principal", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id } = await novo();
    const { novas, view } = await falar(call, id, "@revisor-codigo [delegar:explorador,revisor-codigo] veja como está o projeto");
    assert.match(novas.filter((m) => m.from === "ai").pop().t, /^Pronto\. Entrega de Explorador: ok/);
    const [raiz] = await arvore(call, id);
    assert.equal(raiz.filhos.length, 2);
    assert.deepEqual(raiz.filhos.map((f: any) => f.agente).sort(), ["explorador", "revisor-codigo"]);
    assert.ok(raiz.filhos.every((f: any) => f.estado === "ok" && f.pai === raiz.id));
    const rev = raiz.filhos.find((f: any) => f.agente === "revisor-codigo");
    assert.match(rev.entrega.resumo, /Nenhum defeito/);
    // os dois rodaram juntos (não gravam, então não há trava)
    const [a, b] = raiz.filhos;
    assert.ok(a.inicio < b.fim && b.inicio < a.fim, "rodaram em paralelo");
    // a equipe fica na tela até a próxima mensagem, com as tarefas marcadas
    assert.equal(view.conversa.agentes.length, 2);
    assert.ok(view.conversa.agentes.every((x: any) => x.estado === "done"));
  });
});

test("entrega 'ok' sem evidência volta uma vez; gravação fora da área é recusada e fica no registro", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id, dir } = await novo();
    await falar(call, id, "@implementador [delegar:implementador] [demo:sem-evidencia] [demo:fora] adicione a tela de login");
    const [raiz] = await arvore(call, id);
    const imp = raiz.filhos[0];
    assert.equal(imp.agente, "implementador");
    assert.equal(imp.estado, "ok");
    assert.ok(imp.disparos.some((d: string) => /entrega recusada/.test(d)), JSON.stringify(imp.disparos));
    assert.ok(imp.disparos.some((d: string) => /gravação recusada fora da área: fora-da-area\/nota\.md/.test(d)));
    assert.ok(!existsSync(join(dir, "fora-da-area", "nota.md")));
    assert.ok(existsSync(join(dir, "src", "demo-implementador.md")));
    assert.ok(imp.entrega.evidenciasValidas.length >= 1);
    assert.deepEqual(imp.entrega.arquivos, ["src/demo-implementador.md"]);
  });
});

test("modelo de reserva: o principal do especialista falha, a reserva termina; os dois falhando duas vezes desligam o especialista", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id } = await novo();
    await falar(call, id, "@implementador [delegar:implementador] [demo:falha] adicione o rodapé");
    let [raiz] = await arvore(call, id);
    const imp = raiz.filhos[0];
    assert.equal(imp.estado, "ok");
    assert.ok(imp.reserva, "registro diz que a reserva entrou");
    assert.ok(imp.disparos.some((d: string) => /modelo de reserva/.test(d)));
    // reserva também falha: falhou; na segunda, o disjuntor desliga
    await falar(call, id, "@implementador [delegar:implementador] [demo:falha-tudo] adicione o cabeçalho");
    [raiz] = (await arvore(call, id)).slice(-1);
    assert.equal(raiz.filhos[0].estado, "falhou");
    const { novas } = await falar(call, id, "@implementador [delegar:implementador] [demo:falha-tudo] adicione o menu");
    assert.ok(novas.some((m: any) => m.system && /Implementador falhou 2 vezes/.test(m.t)), novas.map((m: any) => m.t).join("\n"));
    const { novas: n4 } = await falar(call, id, "@implementador [delegar:implementador] adicione a busca");
    // desligado: o principal nem recebe o implementador na lista; o pedido de delegar volta erro
    assert.match(n4.filter((m: any) => m.from === "ai").pop().t, /desligado|não/i);
    const ult = (await arvore(call, id)).slice(-1)[0];
    assert.equal(ult.filhos.length, 0);
  });
});

test("tetos por mensagem: a mesma tarefa ao mesmo especialista vai no máximo duas vezes", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id } = await novo();
    await falar(call, id, "[delegar:explorador,explorador,explorador] procure os testes");
    const [raiz] = await arvore(call, id);
    assert.equal(raiz.filhos.length, 2);
    assert.ok(raiz.disparos.some((d: string) => /teto: mesma tarefa para explorador/.test(d)));
  });
});

test("dois especialistas que gravam na mesma área não rodam ao mesmo tempo", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id } = await novo();
    await falar(call, id, "@implementador [delegar:implementador,implementador] adicione as duas telas");
    const [raiz] = await arvore(call, id);
    assert.equal(raiz.filhos.length, 2);
    const [a, b] = [...raiz.filhos].sort((x: any, y: any) => x.inicio - y.inicio);
    assert.ok(b.inicio >= a.fim, `o segundo esperou o primeiro (${a.inicio}-${a.fim} / ${b.inicio}-${b.fim})`);
  });
});

test("perguntar: o principal abre um cartão, encerra, e a resposta vira a próxima mensagem", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id } = await novo();
    const { novas } = await falar(call, id, "[demo:pergunta] organize o projeto");
    const cartao = novas.find((m) => m.ask);
    assert.ok(cartao, "abriu o cartão");
    assert.equal(cartao.ask.kind, "question");
    assert.deepEqual(cartao.ask.opts, ["Caminho A", "Caminho B"]);
    assert.equal(cartao.ask.recomendada, "Caminho A");
    assert.equal(cartao.ask.livre, true);
    const r = await call("POST", `/api/projects/${id}/decision`, { messageId: cartao.id, answer: "Caminho B" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const fim = await ate(async () => {
      const v = (await call("GET", `/api/projects/${id}`)).body;
      return !v.conversa.ocupada && v.messages.find((m: any) => /^Anotado\. Você escolheu: Caminho B/.test(m.t));
    }, "resposta à escolha");
    assert.ok(fim);
    const v = (await call("GET", `/api/projects/${id}`)).body;
    assert.equal(v.messages.find((m: any) => m.id === cartao.id).ask.picked, "Caminho B");
    // parar com uma pergunta do chefe aberta só fecha o cartão: nada vira resposta
    const { novas: n2 } = await falar(call, id, "[demo:pergunta] organize de novo");
    const c2 = n2.find((m: any) => m.ask);
    await call("POST", `/api/projects/${id}/stop`);
    await new Promise((ok) => setTimeout(ok, 300));
    const v2 = (await call("GET", `/api/projects/${id}`)).body;
    assert.ok(v2.messages.find((m: any) => m.id === c2.id).ask.picked);
    assert.ok(!v2.messages.some((m: any) => /Devolver ao chefe/.test(m.t) && m.from === "me"));
    assert.equal(v2.conversa.ocupada, false);
  });
});

test("perguntar: resposta só escrita (sem opção) chega ao chefe e o cartão mostra o texto", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id } = await novo();
    const { novas } = await falar(call, id, "[demo:pergunta] organize o projeto");
    const cartao = novas.find((m) => m.ask);
    const r = await call("POST", `/api/projects/${id}/decision`, { messageId: cartao.id, answer: [], texto: "Nenhum dos dois: use tons de verde" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const fim = await ate(async () => {
      const v = (await call("GET", `/api/projects/${id}`)).body;
      return !v.conversa.ocupada && v.messages.find((m: any) => /^Anotado\. Você escolheu: Nenhum dos dois: use tons de verde/.test(m.t));
    }, "o chefe recebeu o texto escrito");
    assert.ok(fim);
    const v = (await call("GET", `/api/projects/${id}`)).body;
    const fechado = v.messages.find((m: any) => m.id === cartao.id);
    assert.equal(fechado.ask.picked, "Outra resposta");
    assert.equal(fechado.ask.texto, "Nenhum dos dois: use tons de verde");
    assert.ok(!v.messages.some((m: any) => /resposta escrita/.test(m.t) || m.ask?.picked === "resposta escrita"));
  });
});

test("abrir pasta: nasce no chat simples, com um aviso só do que foi gravado, e o cartão de confiança funciona", async () => {
  await comServidor(async ({ call, raiz }) => {
    const pasta = join(raiz, "de-fora");
    mkdirSync(pasta);
    writeFileSync(join(pasta, "package.json"), JSON.stringify({ name: "de-fora", scripts: { test: "node -e 0" } }));
    const r = await call("POST", "/api/projects/open-folder", { dir: pasta });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const p = r.body.project;
    assert.equal(p.modo, "conversa");
    assert.deepEqual(p.benches, []);
    const confianca = p.messages.find((m: any) => m.ask?.ref === "confiar-pasta");
    const avisos: string[] = [...(confianca.ask.avisos ?? []), ...(confianca.ask.notas ?? [])];
    assert.ok(!(confianca.ask.avisos ?? []).some((a: string) => /\.gitignore/.test(a)), "o que o Armes gravou vai em notas, não em avisos");
    assert.ok(!avisos.some((a) => /Faltam linhas/.test(a)), JSON.stringify(avisos));
    const doGitignore = avisos.filter((a) => /\.gitignore/.test(a));
    assert.equal(doGitignore.length, 1, JSON.stringify(avisos));
    assert.match(doGitignore[0], /^Criei um \.gitignore \(com \.armes\/ e \.scratch\/\)/);
    assert.equal(existsSync(join(pasta, ".gitignore")), true);
    // a cópia de segurança inicial (snapshot) fica em .armes/: o aviso diz isso quando ela foi criada
    if (existsSync(join(pasta, ".armes"))) assert.match(doGitignore[0], /e a pasta \.armes\/, com uma cópia de segurança inicial/);
    // pedir bancadas continua possível
    const outra = join(raiz, "outra");
    mkdirSync(outra);
    writeFileSync(join(outra, ".gitignore"), "node_modules/\n");
    const rb = await call("POST", "/api/projects/open-folder", { dir: outra, modo: "bancadas" });
    assert.equal(rb.status, 201, JSON.stringify(rb.body));
    assert.equal(rb.body.project.modo, "bancadas");
    assert.ok(rb.body.project.benches.length > 0);
    assert.ok(rb.body.project.messages.find((m: any) => m.ask?.ref === "confiar-pasta").ask.notas.some((a: string) => /^Acrescentei \.armes\/ e \.scratch\/ ao seu \.gitignore/.test(a)));
    // só leitura: a gravação é negada e o demo diz que não gravou (não "Feito: gravei")
    const { novas } = await falar(call, p.id, "crie um arquivo de notas");
    const negada = novas.filter((m) => m.from === "ai" && !m.system).pop();
    assert.match(negada.t, /^Não consegui gravar demo\/crie-um-arquivo-de-notas\.md: a pasta está em modo somente leitura/);
    assert.equal(existsSync(join(pasta, "demo", "crie-um-arquivo-de-notas.md")), false);
    // no chat simples, o cartão de confiança libera a pasta (não é uma pergunta da conversa)
    const d = await call("POST", `/api/projects/${p.id}/decision`, { messageId: confianca.id, answer: "Confiar nesta pasta" });
    assert.equal(d.status, 200, JSON.stringify(d.body));
    const v = (await call("GET", `/api/projects/${p.id}`)).body;
    assert.equal(v.pastaConfiavel, true);
    // a confirmação fala com a pessoa: sem nome interno de modo e sem crase (mensagem do sistema não vira markdown)
    const conf = v.messages.filter((m: any) => m.system && /^Confiança confirmada/.test(m.t)).pop();
    assert.ok(conf, "mensagem de confiança confirmada");
    assert.doesNotMatch(conf.t, /acceptEdits|autonomous|modo:|`/);
    // arquivado: o erro de enviar é texto para pessoa
    await call("DELETE", `/api/projects/${p.id}`);
    const arq = await call("POST", `/api/projects/${p.id}/messages`, { text: "oi" });
    assert.equal(arq.status, 409);
    assert.match(JSON.stringify(arq.body), /Este projeto está arquivado\. Restaure para continuar\./);
    assert.equal(v.messages.find((m: any) => m.id === confianca.id).ask.picked, "Confiar nesta pasta");
  });
});

test("conversa direta: o Produto pergunta ao usuário pelo chat, grava o plano e entrega ao principal; 'Devolver ao chefe' encerra parcial", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id, dir } = await novo();
    await call("POST", `/api/projects/${id}/messages`, { text: "@produto vamos fazer a descoberta do produto" });
    const cartao = await ate(async () => (await call("GET", `/api/projects/${id}`)).body.messages.find((m: any) => m.ask && !m.ask.picked), "pergunta do Produto");
    assert.match(cartao.t, /\*\*Produto\*\* está conversando com você/);
    assert.ok(cartao.ask.opts.includes("Devolver ao chefe"));
    // quem fala é o Produto, não o chefe (a tela mostra o nome e o rosto dele)
    assert.deepEqual(cartao.quem, { nome: "Produto", papel: "planejador" });
    assert.equal(cartao.ask.quem, "Produto");
    const v1 = (await call("GET", `/api/projects/${id}`)).body;
    assert.equal(v1.conversa.agentes[0].estado, "waiting");
    // escrever no chat enquanto o especialista espera conta como resposta
    const r = await call("POST", `/api/projects/${id}/messages`, { text: "Pacientes, sem dúvida" });
    assert.equal(r.body.resposta, true);
    await ate(async () => !(await call("GET", `/api/projects/${id}`)).body.conversa.ocupada, "fim da descoberta");
    const plano = readFileSync(join(dir, "plano", "produto", "demo-produto.md"), "utf8");
    assert.match(plano, /Pacientes, sem dúvida/);
    const [raiz] = await arvore(call, id);
    assert.equal(raiz.filhos[0].agente, "produto");
    assert.equal(raiz.filhos[0].estado, "ok");

    // segunda vez: devolve ao chefe pelo botão
    await call("POST", `/api/projects/${id}/messages`, { text: "@produto refaça a descoberta" });
    const c2 = await ate(async () => (await call("GET", `/api/projects/${id}`)).body.messages.find((m: any) => m.ask && !m.ask.picked && m.id !== cartao.id), "nova pergunta");
    await call("POST", `/api/projects/${id}/decision`, { messageId: c2.id, answer: "Devolver ao chefe" });
    await ate(async () => !(await call("GET", `/api/projects/${id}`)).body.conversa.ocupada, "fim");
    const nos = await arvore(call, id);
    assert.equal(nos[1].filhos[0].estado, "parcial");
  });
});

test("portões no diff: um teste com .only volta ao principal, que corrige antes de responder", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id, dir } = await novo();
    const { novas } = await falar(call, id, "[demo:only] crie um teste do login");
    const arq = join(dir, "test", "crie-um-teste-do-login.test.ts");
    assert.doesNotMatch(readFileSync(arq, "utf8"), /\.only/);
    const [raiz] = await arvore(call, id);
    assert.ok(raiz.disparos.some((d: string) => /portão/.test(d) && /\.only|integridade/i.test(d)), JSON.stringify(raiz.disparos));
    assert.ok(novas.some((m: any) => m.from === "ai"));
  });
});

test("nível Forte: o Revisor roda sozinho depois da mudança; com conselho, dois revisores de modelos diferentes", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id } = await novo();
    assert.equal((await call("PATCH", `/api/projects/${id}/verificacao`, { nivel: "forte" })).status, 200);
    await falar(call, id, "crie o arquivo de configuração");
    let [raiz] = await arvore(call, id);
    assert.deepEqual(raiz.filhos.map((f: any) => f.agente), ["revisor-codigo"]);
    assert.equal((await call("PATCH", `/api/projects/${id}`, { chefe: { conselho: true } })).status, 200);
    await falar(call, id, "crie o arquivo de rotas");
    raiz = (await arvore(call, id))[1];
    assert.equal(raiz.filhos.length, 2);
    assert.notEqual(raiz.filhos[0].modelo, raiz.filhos[1].modelo, "conselho com modelos diferentes");
  });
});

test("parar um especialista no meio: ele entrega parcial e o principal segue", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id } = await novo();
    await call("POST", `/api/projects/${id}/messages`, { text: "[delegar:explorador] [demo:lento] procure os testes" });
    const ag = await ate(async () => (await call("GET", `/api/projects/${id}`)).body.conversa.agentes.find((a: any) => a.estado === "working"), "especialista trabalhando");
    assert.equal(ag.agente, "explorador");
    const r = await call("POST", `/api/projects/${id}/agentes/${ag.id}/parar`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const fim = await ate(async () => {
      const v = (await call("GET", `/api/projects/${id}`)).body;
      return !v.conversa.ocupada && v.messages.find((m: any) => /^Pronto\./.test(m.t));
    }, "o principal termina");
    assert.match(fim.t, /parcial/);
    const [raiz] = await arvore(call, id);
    assert.equal(raiz.estado, "ok");
    assert.equal(raiz.filhos[0].estado, "parado");
  });
});

test("parar: tudo para; parar um agente que não roda dá 404; trocar de modo com o projeto livre", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id } = await novo();
    assert.equal((await call("POST", `/api/projects/${id}/agentes/d-nada/parar`)).status, 404);
    assert.equal((await call("POST", `/api/projects/${id}/stop`)).status, 200);
    const p = await call("PATCH", `/api/projects/${id}`, { modo: "bancadas" });
    assert.equal(p.status, 200);
    assert.equal(p.body.modo, "bancadas");
    assert.equal((await call("PATCH", `/api/projects/${id}`, { modo: "outro" })).status, 400);
  });
});

test("especialistas do usuário sobrepõem os do Armes; arquivo inválido é ignorado com aviso", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "armes-agentes-"));
  try {
    writeFileSync(join(pasta, "explorador.md"), "---\nnome: Explorador local\nquando_usar: teste\nferramentas: [read_file, list_dir]\n---\nVocê lê.\n");
    writeFileSync(join(pasta, "quebrado.md"), "---\nnome: Quebrado\nferramentas: [voar]\n---\nx\n");
    const r = carregarEspecialistas([
      { dir: join(ROOT, "agentes"), origem: "armes" },
      { dir: pasta, origem: "usuario" },
    ]);
    const ex = r.lista.find((e) => e.id === "explorador")!;
    assert.equal(ex.nome, "Explorador local");
    assert.equal(ex.origem, "usuario");
    assert.ok(r.erros.some((e) => /quebrado/.test(e)));
    const ids = r.lista.map((e) => e.id);
    for (const id of ["api", "banco-de-dados", "designer", "explorador", "firmware", "hardware", "implementador", "produto", "revisor-codigo", "revisor-ui"]) assert.ok(ids.includes(id), id);
    assert.ok(!ids.includes("verificador-design"), "virou revisor-ui");
    assert.deepEqual(r.lista.filter((e) => e.tipos).map((e) => [e.id, e.tipos]), [["firmware", ["hardware"]], ["hardware", ["hardware"]]]);
    // toda skill citada por um especialista do Armes existe (uma skill que falta sumiria calada do prompt)
    const skills = new Set(["agentes/skills", "bancadas/ecc/skills"].flatMap((d) => createSkillLoader({ dir: join(ROOT, d), maxChars: 200_000 }).index().map((s) => s.name)));
    for (const e of r.lista) for (const s of e.skills) assert.ok(skills.has(s), `${e.id} cita a skill ${s}, que não existe`);
    writeFileSync(join(pasta, "tipo.md"), "---\nnome: X\nquando_usar: teste\nferramentas: [read_file]\ntipos: [foguete]\n---\nx\n");
    assert.match(String(lerEspecialista(join(pasta, "tipo.md"), "usuario")), /tipos desconhecidos: foguete/);
    const produto = r.lista.find((e) => e.id === "produto")!;
    assert.equal(produto.conversaDireta, true);
    assert.deepEqual(produto.escrita, ["plano/produto.md", "plano/produto/**"]);
    assert.equal(typeof lerEspecialista(join(pasta, "quebrado.md"), "usuario"), "string");
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test("peças: pedido e entrega, evidências conferidas, áreas, diff por área, portões, histórico e reserva", async () => {
  assert.deepEqual((lerPedido({ agente: "x", tarefa: "" }, ["x"]) as { faltou: string[] }).faltou.length > 0, true);
  const e = lerEntrega({ estado: "ok", resumo: "feito", evidencias: [{ comando: "npm test", resultado: "passou" }, { comando: "cat a.md", resultado: "ok" }] });
  const conf = conferirEvidencias(e, [{ comando: "cat a.md", saida: "x", ok: true }]);
  assert.equal(conf.validas.length, 1);
  assert.equal(conf.descartadas.length, 1);
  assert.match(devolucaoDaEntrega(lerEntrega({ estado: "ok", resumo: "x" }), conferirEvidencias(lerEntrega({ estado: "ok", resumo: "x" }), []), true) ?? "", /^Entrega recusada/);
  assert.equal(devolucaoDaEntrega(lerEntrega({ estado: "ok", resumo: "x" }), conferirEvidencias(lerEntrega({ estado: "ok", resumo: "x" }), []), false), null);

  assert.equal(areasSeCruzam(["src/**"], ["src/app/**"]), true);
  assert.equal(areasSeCruzam(["plano/**"], ["src/**"]), false);
  const patch = "diff --git a/src/a.ts b/src/a.ts\n+x\ndiff --git a/plano/p.md b/plano/p.md\n+y\n";
  assert.match(diffNasAreas(patch, ["plano/**"]), /plano\/p\.md/);
  assert.doesNotMatch(diffNasAreas(patch, ["plano/**"]), /src\/a\.ts/);
  assert.match(portoesDoDiff('diff --git a/test/x.test.ts b/test/x.test.ts\n--- a/test/x.test.ts\n+++ b/test/x.test.ts\n@@ -1 +1 @@\n-it("a", () => {});\n+it.only("a", () => {});\n') ?? "", /integridade/);
  assert.equal(portoesDoDiff("diff --git a/README.md b/README.md\n+++ b/README.md\n+oi\n"), null);

  // histórico: rodadas antigas viram resumo quando passa do teto
  const msgs: Message[] = [];
  for (let i = 0; i < 40; i++) {
    msgs.push({ role: "user", content: `pedido ${i} ${"x".repeat(2000)}`, timestamp: 0 });
    msgs.push(fauxAssistantMessage(`resposta ${i}`) as Message);
  }
  const podado = podarHistorico(msgs, 30_000);
  assert.ok(JSON.stringify(podado).length <= 60_000);
  assert.match(String(podado[0].content), /^\[Resumo das mensagens anteriores/);
  assert.match(String(podado[0].content), /pedido 0/);

  // reserva: o primeiro motorista falha (erro), o segundo responde; a troca é avisada
  let avisou = "";
  const ruim = { model: "a", turn: async () => { throw new Error("400 recusado"); } };
  const bom = { model: "b", turn: async () => ({ message: fauxAssistantMessage("oi") as never, usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, costUsd: 0 } }) };
  const d = driverComReserva(ruim, bom, (err) => (avisou = err));
  const r = await d.turn({ messages: [] }, {});
  assert.equal(d.usouReserva(), true);
  assert.equal(d.model, "b");
  assert.match(avisou, /400/);
  assert.equal((r.message.content[0] as { text: string }).text, "oi");
  mkdirSync(join(tmpdir(), "armes-nada"), { recursive: true });
});

test("modelo e esforço escolhidos na caixa de texto valem para o principal; fora do catálogo é recusado", async () => {
  await comServidor(async ({ call, novo }) => {
    const { id } = await novo();
    const cat = (await call("GET", "/api/settings")).body.modelos.catalogo as any[];
    assert.ok(cat.length > 1, "o catálogo tem modelos");
    assert.ok(cat.every((m) => "cache" in m), "o catálogo traz o preço de cache");
    const escolhido = cat[cat.length - 1].id as string;
    const r = await call("POST", `/api/projects/${id}/messages`, { text: "crie um arquivo de notas", modelo: escolhido, esforco: "high" });
    assert.equal(r.status, 202, JSON.stringify(r.body));
    await ate(async () => !(await call("GET", `/api/projects/${id}`)).body.conversa.ocupada && (await arvore(call, id))[0]?.estado === "ok", "a resposta");
    assert.equal((await arvore(call, id))[0].modelo, escolhido);
    // a escolha fica para as próximas mensagens
    await falar(call, id, "o que você fez?");
    assert.equal((await arvore(call, id))[1].modelo, escolhido);
    const fora = await call("POST", `/api/projects/${id}/messages`, { text: "oi", modelo: "nao/existe" });
    assert.equal(fora.status, 400);
    const esf = await call("POST", `/api/projects/${id}/messages`, { text: "oi", esforco: "maximo" });
    assert.equal(esf.status, 400);
  });
});

/** Junta os eventos do SSE do projeto até `fim` dizer que chega. */
async function eventos(base: string, id: string, agir: () => Promise<unknown>, fim: (evs: any[]) => boolean) {
  const ac = new AbortController();
  const r = await fetch(`${base}/api/projects/${id}/events`, { signal: ac.signal });
  const evs: any[] = [];
  const dec = new TextDecoder();
  let buf = "";
  const agindo = agir();
  const limite = setTimeout(() => ac.abort(), 60_000);
  try {
    for await (const pedaco of r.body as any) {
      buf += dec.decode(pedaco, { stream: true });
      const linhas = buf.split("\n");
      buf = linhas.pop()!;
      for (const l of linhas) if (l.startsWith("data: ")) evs.push(JSON.parse(l.slice(6)));
      if (fim(evs)) break;
    }
  } finally {
    clearTimeout(limite);
    ac.abort();
  }
  await agindo;
  return evs;
}
/** O que a tela teria no lugar de cada bolha ao vivo: texto somado, retirada ou gravada. */
function bolhas(evs: any[]) {
  const m = new Map<string, { texto: string; fim: "retirada" | "gravada" | "" }>();
  for (const e of evs) {
    if (e.type === "delta" && e.target === "message") {
      if (e.start) m.set(e.id, { texto: "", fim: "" });
      const b = m.get(e.id)!;
      if (e.cancel) b.fim = "retirada";
      else b.texto += e.text;
    } else if (e.type === "message" && m.has(e.message.id)) {
      const b = m.get(e.message.id)!;
      b.fim = "gravada";
      b.texto = `${b.texto}|${e.message.t}`;
    }
  }
  return [...m.values()];
}
const parou = (evs: any[]) => evs.some((e) => e.type === "equipe" && e.ocupada) && evs[evs.length - 1]?.type !== "delta" && evs.filter((e) => e.type === "equipe").pop()?.ocupada === false && evs.some((e) => e.type === "message" && e.message.from === "ai");

test("texto ao vivo: a resposta aparece enquanto é escrita e vira a mensagem; a frase antes de uma ferramenta sai e vira narração", async () => {
  await comServidor(async ({ call, novo, base }) => {
    const { id } = await novo();
    const evs = await eventos(base, id, () => call("POST", `/api/projects/${id}/messages`, { text: "crie um arquivo de notas" }), parou);
    const bs = bolhas(evs);
    const gravadas = bs.filter((b) => b.fim === "gravada");
    assert.equal(gravadas.length, 1, JSON.stringify(bs));
    const [vivo, final] = gravadas[0].texto.split("|");
    assert.match(final, /^Feito: gravei/);
    assert.equal(vivo, final, "o que se leu ao vivo é o que ficou");
    assert.ok(evs.filter((e) => e.type === "delta" && e.target === "message" && e.text).length > 3, "chegou aos pedaços");
    const retiradas = bs.filter((b) => b.fim === "retirada").map((b) => b.texto);
    const narracoes = evs.filter((e) => e.type === "narration").map((e) => e.text);
    assert.ok(narracoes.includes("Vejo o que já existe na pasta."));
    assert.deepEqual(retiradas, narracoes, "cada frase retirada virou narração");
    assert.ok(bs.every((b) => b.fim), "nenhuma bolha ficou para trás");
  });
});

test("texto ao vivo: resposta recusada por um portão sai da tela; parar no meio guarda o que já foi lido", async () => {
  await comServidor(async ({ call, novo, base }) => {
    const { id } = await novo();
    const evs = await eventos(base, id, () => call("POST", `/api/projects/${id}/messages`, { text: "[demo:only] crie um teste do login" }), parou);
    const bs = bolhas(evs);
    assert.ok(bs.some((b) => b.fim === "retirada" && /^Feito: gravei/.test(b.texto)), "o “Feito” que o portão recusou saiu");
    assert.equal(bs.filter((b) => b.fim === "gravada").length, 1);

    const outro = (await novo("Longa")).id;
    let mandouParar = false;
    const evs2 = await eventos(
      base,
      outro,
      () => call("POST", `/api/projects/${outro}/messages`, { text: `conte ${"uma história comprida ".repeat(8)}` }),
      (l) => {
        if (!mandouParar && l.filter((e) => e.type === "delta" && e.text).length >= 3) {
          mandouParar = true;
          void call("POST", `/api/projects/${outro}/stop`);
        }
        return parou(l);
      },
    );
    const [b] = bolhas(evs2);
    assert.equal(b.fim, "gravada", JSON.stringify(b));
    assert.match(b.texto, /_\(interrompido\)_$/);
    const v = (await call("GET", `/api/projects/${outro}`)).body;
    assert.ok(v.messages.some((m: any) => m.recibo?.estado === "parado" && m.t === "Nada foi gravado."));
  });
});

test("especialistas por tipo de projeto: os de hardware só entram em projeto de hardware; a árvore traz o nome de cada um", async () => {
  await comServidor(async ({ call, novo }) => {
    const web = await novo("Loja");
    await falar(call, web.id, "@firmware [delegar:firmware] escreva o código do sensor");
    assert.equal((await arvore(call, web.id))[0].filhos.length, 0, "não existe em projeto web");
    const hw = await novo("Estufa", "hardware");
    await falar(call, hw.id, "@hardware @firmware [delegar:hardware,firmware] monte o leitor de temperatura");
    const r = (await call("GET", `/api/projects/${hw.id}/delegacoes`)).body;
    assert.deepEqual(r.arvore[0].filhos.map((f: any) => [f.agente, f.estado]).sort(), [["firmware", "ok"], ["hardware", "ok"]]);
    assert.deepEqual(r.agentes.hardware, { nome: "Hardware", papel: "planejador" });
    assert.ok(existsSync(join(hw.dir, "hw", "demo-hardware.md")) && existsSync(join(hw.dir, "fw", "demo-firmware.md")));
    // áreas do banco e da API não se cruzam com as do hardware; as da API e do banco têm testes em comum e vão em fila
    await falar(call, web.id, "@api @banco-de-dados [delegar:api,banco-de-dados] prepare os pedidos da loja");
    const filhos = (await arvore(call, web.id))[1].filhos;
    assert.deepEqual(filhos.map((f: any) => f.estado), ["ok", "ok"]);
  });
});
