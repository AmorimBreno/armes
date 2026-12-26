/** O que o código vê no diff e nos testes, e o recibo que a pessoa lê (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T1.13). Sem modelo. */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { comRevisao, montarRecibo, textoDoRecibo, type EntradaDoRecibo } from "../src/conversa/recibo.js";
import { areaSensivel, arquivosDoDiff, assinaturaDaFalha, compararTestes, nomesDosTestes, SEM_TESTES, soTextoEstiloDocs, tocaTela } from "../src/conversa/sinais.js";
import { SUBIU } from "../src/conversa/trabalho.js";
import type { AchadoRevisao, ResultadoDeTeste, ResultadoRevisao, TrabalhoSalvo } from "../src/conversa/tipos.js";
import { createSnapshot, diffSnapshot } from "../src/workbench/git-snapshot.js";

/** Diff de um arquivo; cada linha já vem com `+`, `-` ou espaço. */
const diff = (caminho: string, ...linhas: string[]) =>
  `diff --git a/${caminho} b/${caminho}\n--- a/${caminho}\n+++ b/${caminho}\n@@ -1,${linhas.filter((l) => l[0] !== "+").length} +1,${linhas.filter((l) => l[0] !== "-").length} @@\n${linhas.join("\n")}\n`;

// ---------------------------------------------------------------- arquivos

test("arquivosDoDiff: diff de verdade, com arquivo novo, apagado, renomeado, com espaço e acento", async () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-sinais-"));
  try {
    mkdirSync(join(dir, "src"));
    for (const f of ["velho.ts", "sai.ts", "muda.ts"]) writeFileSync(join(dir, "src", f), `export const x = "${f}";\n`);
    const s = await createSnapshot(dir, "antes");
    assert.ok(s.ok);
    renameSync(join(dir, "src", "velho.ts"), join(dir, "src", "novo nome é.ts"));
    rmSync(join(dir, "src", "sai.ts"));
    writeFileSync(join(dir, "src", "muda.ts"), "export const x = 2;\n");
    writeFileSync(join(dir, "vazio.ts"), "");
    const d = await diffSnapshot(dir, s.id);
    assert.ok(d.ok);
    assert.deepEqual(arquivosDoDiff(d.patch).sort(), ["src/muda.ts", "src/novo nome é.ts", "src/sai.ts", "src/velho.ts", "vazio.ts"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("arquivosDoDiff: renomeado pelo git entra com os dois nomes; diff vazio não tem arquivo", () => {
  assert.deepEqual(arquivosDoDiff("diff --git a/src/a.ts b/src/b.ts\nsimilarity index 100%\nrename from src/a.ts\nrename to src/b.ts\n"), ["src/a.ts", "src/b.ts"]);
  assert.deepEqual(arquivosDoDiff(""), []);
});

test("soTextoEstiloDocs: vale a extensão, e um arquivo de código basta para revisar", () => {
  assert.ok(soTextoEstiloDocs(diff("README.md", "+oi") + diff("ui/app.css", "+a { color: red }") + diff("LICENSE", "+MIT")));
  assert.ok(!soTextoEstiloDocs(diff("README.md", "+oi") + diff("src/a.ts", "+1")));
  assert.ok(!soTextoEstiloDocs(diff("src/Botao.tsx", "+  <b style={{ color: 'red' }} />")), "CSS dentro de .tsx é código");
  assert.ok(!soTextoEstiloDocs(diff("requirements.txt", "+flask")), "requirements.txt instala coisa");
  assert.ok(!soTextoEstiloDocs("diff --git a/src/a.ts b/docs/a.md\nsimilarity index 90%\nrename from src/a.ts\nrename to docs/a.md\n"), "código que virou texto sumiu do projeto");
  assert.ok(!soTextoEstiloDocs("diff --git a/src/a.ts b/src/a.ts\ndeleted file mode 100644\n--- a/src/a.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n"), "apagar código também é mudar código");
  assert.ok(!soTextoEstiloDocs(diff("logo.svg", '+<svg onload="x()">')));
  assert.ok(!soTextoEstiloDocs(diff("hw/esquematico/ligacoes.md", "+VCC no 5V")), "numa placa, a ligação está no texto");
  assert.ok(!soTextoEstiloDocs(""), "nada mudou não é só texto");
});

test("tocaTela: componente, estilo e página sem framework; teste e servidor não", () => {
  assert.ok(tocaTela(diff("src/Botao.tsx", "+x")));
  assert.ok(tocaTela(diff("ui/app.css", "+a{}")));
  assert.ok(tocaTela(diff("js/app.js", ' const el = document.querySelector("#a");', '+el.textContent = "oi";')), "a linha em volta diz que é tela");
  assert.ok(!tocaTela(diff("src/Botao.test.tsx", "+x")));
  assert.ok(!tocaTela(diff("src/server/rotas.ts", '+app.get("/x", f);')));
  assert.ok(!tocaTela(diff("README.md", "+document.body")));
});

// ---------------------------------------------------------------- área sensível

test("areaSensivel: cada motivo, na ordem da lista", () => {
  const casos: [string, string[], string[]][] = [
    ["src/entrar.ts", ["+const ok = await verificar(hashPassword(entrada));"], ["login"]],
    ["src/rotas.ts", ['+app.post("/login", entrar);'], ["login"]],
    ["src/rotas.ts", ["+export const handleSignIn = f;"], ["login"]],
    ["src/api.ts", ["+if (!user.isAdmin) return negar();"], ["permissão"]],
    ["firestore.rules", ["+allow read: if true;"], ["permissão"]],
    ["src/loja.ts", ["+const total = aplicarDesconto(pedido);"], ["dinheiro"]],
    ["src/carrinho.ts", ["+total += item.price * item.qtd;"], ["dinheiro"]],
    ["src/checkout/index.ts", ["+f();"], ["dinheiro"]],
    ["db/0002.sql", ["+ALTER TABLE clientes ADD COLUMN email TEXT;"], ["migração"]],
    ["src/db.ts", ["+db.exec(`CREATE TABLE IF NOT EXISTS notas (id TEXT)`);"], ["migração"]],
    ["prisma/migrations/1/migration.sql", ["+-- nada"], ["migração"]],
    [".env", ["+PORTA=3000"], ["segredo"]],
    ["fw/main.ino", ["+#define LED_PIN 5"], ["pinos"]],
    ["src/placa.py", ["+led = machine.Pin(5)"], ["pinos"]],
    ["hw/esquematico/ligacoes.md", ["+| GPIO5 | sensor | 3.3V |"], ["pinos", "tensão"]],
    ["src/pagar.ts", ["+if (session.user.isAdmin) await stripe.refunds.create(p);", "+validarSenha(p);"], ["login", "permissão", "dinheiro"]],
  ];
  for (const [arquivo, linhas, motivos] of casos) assert.deepEqual(areaSensivel(diff(arquivo, ...linhas)), motivos, `${arquivo}: ${linhas[0]}`);
});

test("areaSensivel: tirar a conferência de senha conta tanto quanto pôr", () => {
  assert.deepEqual(areaSensivel(diff("src/entrar.ts", "-if (!verifyPassword(x)) return;", " seguir();")), ["login"]);
  assert.deepEqual(areaSensivel("diff --git a/src/auth.ts b/src/auth.ts\ndeleted file mode 100644\n--- a/src/auth.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-export {};\n"), ["login"]);
});

test("areaSensivel: palavra solta em texto, comentário, tradução, link e teste não é área sensível", () => {
  const nada: [string, string][] = [
    ["README.md", "+Faça login com a senha e veja o preço. session, permission, ALTER TABLE x"],
    ["src/a.ts", "+// o login vem depois"],
    ["src/a.ts", "+ * Faz login e confere a senha"],
    ["src/a.ts", '+const t = "Faça login para continuar";'],
    ["src/a.ts", "+for (const log in logs) somar(log);"],
    ["src/Topo.tsx", '+<a href="/login">Entrar</a>'],
    ["src/Topo.tsx", "+<h1>Faça login para ver o preço</h1>"],
    ["src/Planos.tsx", "+<Plano price={29} />"],
    ["src/Topo.tsx", '+<button>Create table</button>'],
    ["src/i18n/pt.json", '+"login": "Entrar", "senha": "Senha"'],
    [".github/workflows/ci.yml", "+  - uses: actions/checkout@v4"],
    ["ui/app.css", "+.login .price { color: red }"],
    ["src/a.test.ts", "+await login(senha);"],
    ["package-lock.json", '+"node_modules/stripe": {}'],
    [".env.example", "+PORTA=3000"],
  ];
  for (const [arquivo, linha] of nada) assert.deepEqual(areaSensivel(diff(arquivo, linha)), [], `${arquivo}: ${linha}`);
});

test("areaSensivel: linha gigante não trava", () => {
  const t0 = Date.now();
  areaSensivel(diff("src/a.ts", `+${"'a\\".repeat(200_000)}`, `+${"<a ".repeat(200_000)}`) + diff("src/b.tsx", `+${">x".repeat(200_000)}`));
  assert.ok(Date.now() - t0 < 3000);
});

// ---------------------------------------------------------------- assinatura

const NODE = (ms: string, dir: string, linha: number) =>
  `✖ soma dá 4 (${ms}ms)\n✔ outro (0.2ms)\nℹ fail 1\n\n✖ failing tests:\n\ntest at a.test.mjs:${linha}:1\n✖ soma dá 4 (${ms}ms)\n  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:\n  \n  3 !== 4\n  \n      at X (file:///${dir}/a.test.mjs:${linha}:29)\n[exit 1]`;

test("assinaturaDaFalha: tempo, caminho absoluto, endereço, linha, hora e cor não mudam a assinatura", () => {
  assert.deepEqual(assinaturaDaFalha("npm test", NODE("4.05", "C:/Users/a/proj", 2)), assinaturaDaFalha("npm test", NODE("912.7", "D:/outra/proj", 40)));
  const erro = (s: string) => assinaturaDaFalha("npm test", s);
  assert.deepEqual(erro("TypeError: ruim em /home/ana/p/src/a.ts:10:3 (0x7ffee3b2)"), erro("\x1b[31mTypeError: ruim em /tmp/x1/src/a.ts:99:1 (0x1234abcd)\x1b[0m"));
  assert.deepEqual(erro("Error: parou às 2026-12-24T10:00:01.123Z em localhost:5123"), erro("Error: parou às 2026-12-25T11:30:59Z em localhost:49152"));
});

test("assinaturaDaFalha: falhas diferentes não se confundem", () => {
  const a = (s: string) => assinaturaDaFalha("npm test", s);
  assert.notDeepEqual(a("✖ soma (1ms)"), a("✖ subtração (1ms)"));
  assert.notDeepEqual(a("✖ soma (1ms)\nAssertionError: 3 !== 4"), a("✖ soma (1ms)\nAssertionError: 5 !== 4"), "mesmo teste, outro resultado: houve progresso");
  assert.notDeepEqual(a("✖ GET /api/pedidos (1ms)"), a("✖ GET /admin/pedidos (1ms)"), "rota não é caminho de arquivo");
  assert.notDeepEqual(a("src/a.ts(3,5): error TS2322: x"), a("src/a.ts(3,5): error TS2322: x\nsrc/a.ts(9,5): error TS2322: x"), "dois erros iguais são dois");
  assert.notDeepEqual(a("src/a.ts\n  3:5  error  sem uso  no-unused"), a("src/b.ts\n  3:5  error  sem uso  no-unused"), "o eslint diz o arquivo numa linha à parte");
});

test("assinaturaDaFalha: lê o nome do teste no jeito de cada ferramenta e ignora o que não falhou", () => {
  const nome = (s: string) => nomesDosTestes({ comando: "", linhas: assinaturaDaFalha("x", s) });
  assert.deepEqual(nome("not ok 3 - soma\n  duration_ms: 1.2\nnot ok 4 - depois # TODO"), ["soma"]);
  assert.deepEqual(nome(" FAIL  src/a.test.ts > conta > soma\n × soma 3ms"), ["src/a.test.ts > conta > soma"]);
  assert.deepEqual(nome("  ● conta › soma\n    ✕ soma (3 ms)"), ["conta › soma"]);
  assert.deepEqual(nome("FAILED tests/test_a.py::test_soma - assert 3 == 4"), ["tests/test_a.py::test_soma"]);
  assert.deepEqual(nome("--- FAIL: TestSoma (0.00s)"), ["TestSoma"]);
  assert.deepEqual(nome("test conta::soma ... FAILED\ntest conta::ok ... ok"), ["conta::soma"]);
});

test("assinaturaDaFalha: saída sem nada que se reconheça ainda dá uma assinatura", () => {
  assert.deepEqual(assinaturaDaFalha("exit 1", "\n[exit 1]"), ["erro: exit 1 falhou sem dizer por quê"]);
  assert.deepEqual(assinaturaDaFalha("make", "algo quebrou\n[exit 2]"), ["erro: algo quebrou"]);
});

// ---------------------------------------------------------------- antes e depois

const falhou = (comando: string, ...assinatura: string[]): ResultadoDeTeste => ({ comando, situacao: "falhou", assinatura });
const outra = (comando: string, situacao: "passou" | "nao-rodou"): ResultadoDeTeste => ({ comando, situacao, assinatura: [] });

test("compararTestes: falha nova junto de uma antiga volta, e a antiga não", () => {
  const r = compararTestes([falhou("npm test", "erro: 1 !== 2", "teste: velho")], [falhou("npm test", "erro: 7 !== 8", "teste: novo", "teste: velho")]);
  assert.deepEqual(r, { novas: [{ comando: "npm test", linhas: ["teste: novo"] }], antigas: [{ comando: "npm test", linhas: ["teste: velho"] }], semSaber: [] });
});

test("compararTestes: teste antigo com outra mensagem continua antigo; erro repetido uma vez a mais é novo", () => {
  assert.deepEqual(compararTestes([falhou("t", "erro: a", "teste: velho")], [falhou("t", "erro: b", "teste: velho")]).novas, []);
  assert.deepEqual(compararTestes([falhou("t", "erro: x")], [falhou("t", "erro: x", "erro: x")]).novas, [{ comando: "t", linhas: ["erro: x"] }]);
});

test("compararTestes: passava antes, ou não havia teste antes, é novo; sem resultado de antes não se sabe; cada comando com o seu", () => {
  for (const antes of [[], [outra("t", "passou")]]) assert.equal(compararTestes(antes, [falhou("t", "teste: a")]).novas.length, 1);
  for (const antes of [undefined, [outra("t", "nao-rodou")], [falhou("outro", "teste: a")]]) {
    const r = compararTestes(antes, [falhou("t", "teste: a")]);
    assert.deepEqual([r.novas.length, r.antigas.length, r.semSaber.length], [0, 0, 1]);
  }
  // terminou sem erro e sem rodar teste nenhum: nada falhava, e a falha é daqui
  assert.equal(compararTestes([{ ...outra("t", "nao-rodou"), assinatura: [SEM_TESTES] }], [falhou("t", "teste: a")]).novas.length, 1);
  assert.deepEqual(compararTestes(undefined, [outra("t", "passou"), outra("u", "nao-rodou")]), { novas: [], antigas: [], semSaber: [] });
});

// ---------------------------------------------------------------- recibo

const MUDOU = diff("src/a.ts", "+export const x = 1;");
const trabalho = (o: Omit<Partial<TrabalhoSalvo>, "ctx"> & { ctx?: Partial<TrabalhoSalvo["ctx"]> } = {}): TrabalhoSalvo => ({
  id: "t1", projeto: "p", versao: 1, mensagens: ["m1"], raiz: "p-m1", nivel: "medio", soNesta: false, estado: "rodando", etapa: "fazer",
  contadores: { turnos: 3, delegacoes: 0, correcoes: 0, tempoAtivoMs: 125_000, custoUsd: 0.42, cotas: 1 },
  revisoes: [], criado: 1, atualizado: 1,
  ...o,
  ctx: { pedido: "mude x", porTarefa: [], devolucoes: [], recusados: [], chamadosComArroba: [], escreveu: true, revisado: false, houveRevisao: false, dominios: [], avisos: [], ...o.ctx },
});
const CHEFE = { agente: "principal", nome: "Chefe", modelo: "g/x", custoUsd: 0.4, turnos: 3 };
const recibo = (t: TrabalhoSalvo, e: Partial<EntradaDoRecibo> = {}) => montarRecibo({ trabalho: t, agentes: [CHEFE], patch: MUDOU, testes: [outra("npm test", "passou")], ...e });
const item = (r: ReturnType<typeof recibo>, re: RegExp) => r.itens.find((i) => re.test(`${i.texto} ${i.detalhe ?? ""}`));
const achado = (id: string, gravidade: AchadoRevisao["gravidade"] = "grave"): AchadoRevisao => ({ id, revisor: "revisor-codigo", gravidade, confianca: "alta", arquivo: "src/a.ts", linha: 3, problema: `perde o pedido ${id}`, como_reproduzir: "clique" });
const revisao = (o: Partial<ResultadoRevisao> = {}): ResultadoRevisao => ({ passada: 1, foco: "tudo", revisor: "revisor-codigo", modelo: "a/x", estado: "ok", achados: [], naoConferido: [], respostas: [], conferente: [], ...o });
const REVISADO = { houveRevisao: true, revisado: true };

test("recibo: mudança com teste passando é concluída, com custo, tempo e arquivos", () => {
  const r = recibo(trabalho(), { simulado: true });
  assert.equal(r.estado, "concluido");
  assert.deepEqual(r.itens.map((i) => i.situacao), ["conferido por comando"]);
  assert.deepEqual([r.trabalho, r.nivel, r.custoUsd, r.tempoAtivoMs, r.arquivos, r.simulado, r.motivo], ["t1", "medio", 0.42, 125_000, 1, true, undefined]);
  assert.match(textoDoRecibo(r), /^\*\*Pronto\.\*\*\n[\s\S]*Os testes do projeto passaram\.[\s\S]*Nível Médio · Chefe · 1 arquivo mudado · 2 min · US\$ 0,42 \(simulado\)$/);
});

test("recibo: com segredo nunca é concluído, mesmo sem o portão avisar, e a chave não aparece", () => {
  const chave = "sk-or-v1-1234567890abcdef1234567890abcdef";
  for (const estado of ["rodando", "concluido", "nao_concluido", "esperando_resposta", "parado"] as const) {
    const r = recibo(trabalho({ estado, simplificar: true }), { patch: diff("src/env.ts", `+const K = "${chave}";`), portao: null });
    assert.notEqual(r.estado, "concluido", estado);
    assert.equal(item(r, /senha ou chave.*src\/env\.ts/)?.situacao, "não concluído");
    assert.ok(!JSON.stringify(r).includes(chave.slice(8)) && !textoDoRecibo(r).includes(chave.slice(8)));
  }
  assert.equal(recibo(trabalho(), { patch: diff("README.md", `+${chave}`), testes: [] }).estado, "nao_concluido", "em texto também");
});

test("recibo: portão que só quem chama viu também impede o concluído", () => {
  const r = recibo(trabalho(), { portao: "Portão novo: algo ruim" });
  assert.equal(r.estado, "nao_concluido");
  assert.ok(item(r, /algo ruim/));
});

test("recibo: teste pulado pelo agente é dito sem jargão", () => {
  const r = recibo(trabalho(), { patch: diff("test/a.test.ts", '+test.only("x", () => {});') });
  assert.equal(r.estado, "nao_concluido");
  assert.ok(item(r, /conferência do projeto foi enfraquecida.*test\/a\.test\.ts/));
});

test("recibo: falha nova, antiga e sem resultado de antes saem cada uma do seu jeito", () => {
  const testes = [falhou("npm test", "teste: novo", "teste: velho")];
  const r = recibo(trabalho({ ctx: { testesDeAntes: [falhou("npm test", "teste: velho")] } }), { testes });
  assert.deepEqual(r.itens.slice(0, 2).map((i) => i.situacao), ["não concluído", "já falhava antes"]);
  assert.match(r.itens[0].detalhe!, /“novo”/);
  assert.match(r.itens[1].detalhe!, /“velho”/);

  const semAntes = recibo(trabalho(), { testes });
  assert.equal(semAntes.estado, "nao_concluido");
  assert.match(textoDoRecibo(semAntes), /Não sei se já falhava antes/);

  const soAntiga = recibo(trabalho({ ctx: { testesDeAntes: testes } }), { testes });
  assert.equal(soAntiga.estado, "concluido", "o que já estava quebrado não é cobrado deste trabalho");
});

test("recibo: teste que não rodou diz por quê", () => {
  const naoRodou = [outra("npm test", "nao-rodou")];
  assert.match(item(recibo(trabalho({ ctx: { recusados: ["npm test"] } }), { testes: naoRodou }), /não rodaram/)!.detalhe!, /não foi liberado: npm test/);
  assert.match(item(recibo(trabalho(), { testes: naoRodou }), /não rodaram/)!.detalhe!, /não chegou ao fim/);
  assert.equal(item(recibo(trabalho({ estado: "parado" }), { testes: undefined }), /não rodaram/)!.detalhe, undefined, "que parou, o estado já diz");
  assert.match(item(recibo(trabalho({ estado: "esperando_limite" }), { testes: undefined }), /não rodaram/)!.detalhe!, /parou antes dessa conferência/);
  assert.equal(item(recibo(trabalho(), { testes: [] }), /não tem testes automáticos/)?.situacao, "não conferido");
  assert.equal(recibo(trabalho(), { testes: [], patch: diff("README.md", "+oi") }).itens.length, 0, "texto não tem o que testar");
});

test("recibo: Baixo e Médio avisam quando a mudança mexe em área sensível", () => {
  const patch = diff("src/entrar.ts", "+verifyPassword(x);") + diff("src/pagar.ts", "+stripe.charge(x);");
  for (const nivel of ["baixo", "medio"] as const) {
    const r = recibo(trabalho({ nivel }), { patch });
    assert.equal(item(r, /mexe em login e dinheiro/)?.situacao, "não revisado");
    assert.equal(r.estado, "concluido", "avisar não é reprovar");
    assert.match(textoDoRecibo(r), /Pronto, com partes sem conferir/);
  }
  assert.equal(item(recibo(trabalho()), /revis/i), undefined, "sem área sensível, o nível já diz que não revisa");
});

test("recibo: do Alto para cima, sem revisão é dito com o motivo e nunca conta como revisado", () => {
  const motivo = (t: Parameters<typeof trabalho>[0], e?: Partial<EntradaDoRecibo>) => {
    const i = item(recibo(trabalho({ nivel: "alto", ...t }), e), /Ninguém revisou|não passou por revisão/)!;
    assert.equal(i.situacao, "não revisado");
    return i.detalhe!;
  };
  assert.match(motivo({ ctx: { semRevisao: "limite do mês" } }), /^Limite do mês\.$/);
  assert.match(motivo({ simplificar: true }), /Você pediu para terminar mais simples/);
  assert.match(motivo({ revisoes: [revisao({ estado: "falhou", motivo: "o modelo caiu" })] }), /O modelo caiu/);
  for (const parado of [{}, { motivo: "o app fechou no meio" }]) assert.equal(item(recibo(trabalho({ nivel: "alto", estado: "parado", ...parado })), /Ninguém revisou/)!.detalhe, undefined, "que parou, o recibo já diz");
  assert.match(motivo({}, { testes: [falhou("npm test", "teste: a")] }), /só começa quando o resto passa/);
  assert.match(motivo({}, { patch: diff("app.css", "+a{}") }), /só de texto, estilo ou documentação/);
});

test("recibo: achado grave sem resposta, recusado sem desempate ou aceito sem releitura fica em aberto", () => {
  const com = (r: Partial<ResultadoRevisao>, ...mais: ResultadoRevisao[]) => recibo(trabalho({ nivel: "alto", revisoes: [revisao({ achados: [achado("A1")], ...r }), ...mais], ctx: REVISADO }));
  const aceito = [{ id: "A1", decisao: "aceito", motivo: "ok" }] as const;
  const recusado = [{ id: "A1", decisao: "recusado", motivo: "é assim mesmo" }] as const;
  const releitura = revisao({ passada: 2, foco: "correcao" });
  for (const [r, porque] of [
    [com({}), /sem resposta/],
    [com({ respostas: [...recusado] }), /ninguém desempatou.*é assim mesmo/],
    [com({ respostas: [...aceito] }), /ninguém releu/],
    [com({ respostas: [...aceito] }, { ...releitura, estado: "falhou" }), /ninguém releu/],
    [com({ respostas: [...recusado], conferente: [{ id: "A1", vale: true, motivo: "existe" }] }), /confirmou o defeito/],
    [com({ respostas: [...aceito] }, { ...releitura, achados: [achado("B1")] }), /sem resposta/],
  ] as const) {
    assert.equal(r.estado, "nao_concluido");
    assert.match(item(r, /Defeito grave em aberto: perde o pedido/)!.detalhe!, porque);
  }
  for (const r of [com({ respostas: [...aceito] }, releitura), com({ respostas: [...recusado], conferente: [{ id: "A1", vale: false, motivo: "não existe" }] })]) {
    assert.equal(r.estado, "concluido");
    assert.equal(item(r, /revisor/)?.situacao, "revisado");
  }
});

test("recibo: defeito consertado e relido sai em uma linha, com o que era; com outro em aberto no mesmo arquivo, não", () => {
  const aceita = (...ids: string[]) => ids.map((id) => ({ id, decisao: "aceito" as const, motivo: "ok" }));
  const relida = (o: Partial<ResultadoRevisao> = {}) => revisao({ passada: 2, foco: "correcao", ...o });
  const linhas = (...revisoes: ResultadoRevisao[]) => recibo(trabalho({ nivel: "alto", revisoes, ctx: REVISADO })).itens.filter((i) => /onsertado/.test(i.texto));
  const primeira = revisao({ achados: [achado("A1"), achado("A2", "importante"), achado("A3", "menor")], respostas: aceita("A1", "A2", "A3") });
  assert.deepEqual(linhas(primeira, relida()), [{ texto: "Consertado e relido: perde o pedido A1", situacao: "revisado" }, { texto: "Consertado e relido: perde o pedido A2", situacao: "revisado" }], "detalhe não entra");
  assert.deepEqual(linhas(primeira), [], "ninguém releu");
  assert.deepEqual(linhas(primeira, relida({ estado: "falhou" })), []);
  // a releitura apontou de novo no mesmo arquivo: pode ser o mesmo defeito, e o recibo não se contradiz
  assert.deepEqual(linhas(primeira, relida({ achados: [achado("B1")] })), []);
  assert.deepEqual(linhas(primeira, relida({ achados: [achado("B1")], respostas: aceita("B1") })), []);
  assert.equal(linhas(primeira, relida({ achados: [{ ...achado("B1"), arquivo: "src/b.ts" }] })).length, 2);
  // recusado e desempatado: vale se o defeito existia
  const desempate = (vale: boolean) => linhas(revisao({ achados: [achado("A1")], respostas: [{ id: "A1", decisao: "recusado", motivo: "não" }], conferente: [{ id: "A1", vale, motivo: "vi" }] }), relida()).length;
  assert.deepEqual([desempate(true), desempate(false)], [1, 0]);
  const muitos = ["A1", "A2", "A3", "A4", "A5"];
  assert.deepEqual(linhas(revisao({ achados: muitos.map((id) => achado(id)), respostas: aceita(...muitos) }), relida()).map((i) => i.texto).slice(3), ["Mais 2 problemas consertados e relidos"]);
});

test("recibo: terminou sem fazer uma parte do pedido sai em parte, e não verde", () => {
  const lista = (...estados: ("pronto" | "falhou" | "falta")[]) => ({ criterio: "x", fase: "tudo", aprovados: 1, itens: estados.map((estado, i) => ({ id: `${i}`, alvo: `a${i}.ts`, estado, ...(estado === "falhou" ? { motivo: "sem saída" } : {}) })) }) as unknown as TrabalhoSalvo["ultracode"];
  const negado = recibo(trabalho({ ctx: { negados: ["npm install"] } }), { patch: "", testes: undefined });
  assert.deepEqual([negado.estado, negado.emParte], ["concluido", true]);
  assert.equal(negado.itens[0].texto, "Não foi liberado, e ficou sem fazer: “npm install”");
  assert.match(textoDoRecibo(negado), /^\*\*Pronto, com partes sem conferir\.\*\* Uma parte do pedido não foi feita\./);
  const dois = recibo(trabalho({ ultracode: lista("pronto", "falhou", "falhou", "falta") }));
  assert.equal(dois.emParte, true);
  assert.ok(item(dois, /^2 itens da lista de 4 não deram certo/));
  assert.ok(item(dois, /^Um item da lista de 4 não foi lido/));
  assert.ok(item(recibo(trabalho({ ultracode: lista("pronto", "falhou") })), /^Um item da lista de 2 não deu certo/));
  assert.equal(recibo(trabalho({ ultracode: lista("pronto") })).emParte, undefined);
  assert.equal(recibo(trabalho()).emParte, undefined);
  // só existe em trabalho concluído
  for (const o of [{ estado: "parado" as const }, { estado: "nao_concluido" as const }]) assert.equal(recibo(trabalho({ ...o, ctx: { negados: ["x"] } })).emParte, undefined);
});

test("recibo: sem nada a conferir, diz por quê; e uma revisão pedida depois tira a frase", () => {
  const texto = recibo(trabalho({ nivel: "baixo" }), { patch: diff("README.md", "+oi"), testes: [] });
  assert.deepEqual([texto.itens.length, texto.semItens], [0, "Só mudou texto ou estilo: não há teste para isso."]);
  assert.equal(recibo(trabalho(), { patch: "", testes: undefined }).semItens, undefined, "a tela já diz que nenhum arquivo mudou");
  assert.equal(recibo(trabalho()).semItens, undefined);
  const depois = comRevisao({ ...texto, emParte: true }, { trabalho: trabalho({ nivel: "baixo", revisoes: [revisao({ achados: [achado("A1")] })], ctx: REVISADO }), agentes: [CHEFE], patch: diff("README.md", "+oi") });
  assert.deepEqual([depois.estado, depois.emParte, depois.semItens], ["nao_concluido", undefined, undefined]);
});

test("recibo: parou pelo mês com saldo: diz se o resto é de outro trabalho ou se só não cobre o próximo passo", () => {
  const com = (mes: EntradaDoRecibo["mes"], nivel: TrabalhoSalvo["nivel"] = "medio") => recibo(trabalho({ nivel, estado: "esperando_limite", limite: "mes" }), { mes });
  assert.equal(com({ atingido: true, reservadoUsd: 0 }).motivo, "O limite de gasto do mês foi atingido.");
  assert.equal(com({ atingido: false, reservadoUsd: 9.2 }).motivo, "O que resta do limite do mês está reservado para outro trabalho em andamento.");
  assert.equal(com({ atingido: false, reservadoUsd: 0 }).motivo, "O que resta do limite do mês não cobre o próximo passo.");
  assert.match(item(com({ atingido: false, reservadoUsd: 9.2 }, "alto"), /Ninguém revisou/)!.detalhe!, /reservado para outro trabalho/);
});

test("recibo: um teste só, ou um ponto só, no singular", () => {
  const velho = (...n: string[]) => { const t = [falhou("npm test", ...n.map((x) => `teste: ${x}`))]; return recibo(trabalho({ ctx: { testesDeAntes: t } }), { testes: t }).itens[0].texto; };
  assert.equal(velho("a"), "Um teste do projeto já falhava antes deste trabalho");
  assert.equal(velho("a", "b"), "Alguns testes do projeto já falhavam antes deste trabalho");
  const olhar = (n: number) => recibo(trabalho({ nivel: "alto", revisoes: [revisao({ naoConferido: Array.from({ length: n }, (_, i) => `ponto ${i}`) })], ctx: REVISADO }));
  assert.ok(item(olhar(6), /^Mais um ponto que a revisão não olhou/));
  assert.ok(item(olhar(7), /^Mais 2 pontos que a revisão não olhou/));
});

test("recibo: revisão pela metade, conserto não relido e o que o revisor não olhou aparecem", () => {
  const alto = (revisoes: ResultadoRevisao[], ctx: Partial<TrabalhoSalvo["ctx"]> = REVISADO) => recibo(trabalho({ nivel: "alto", revisoes, ctx }));
  const metade = alto([revisao({ estado: "parcial" })]);
  assert.equal(item(metade, /parou antes do fim/)?.situacao, "não revisado");
  assert.ok(!metade.itens.some((i) => i.situacao === "revisado"));
  assert.equal(item(alto([revisao()], { houveRevisao: true, revisado: false }), /depois da revisão não foi relido/)?.situacao, "não revisado");
  assert.equal(item(alto([revisao({ naoConferido: ["o envio de e-mail"] })]), /o envio de e-mail/)?.situacao, "não conferido");
  const importante = alto([revisao({ achados: [achado("A1", "importante")] })]);
  assert.equal(importante.estado, "nao_concluido", "importante sem resposta");
  // o Revisor de hoje não preenche `revisoes`
  assert.equal(item(alto([]), /revisor leu/)?.situacao, "revisado");
  assert.equal(item(alto([], { ...REVISADO, revisaoParcial: true }), /parou antes do fim/)?.situacao, "não revisado");
});

test("recibo: no Máximo, um revisor só é dito", () => {
  const maximo = (...revisoes: ResultadoRevisao[]) => recibo(trabalho({ nivel: "maximo", revisoes, ctx: REVISADO }));
  const a = revisao({ foco: "contrato-e-logica" });
  assert.ok(item(maximo(a, revisao({ foco: "seguranca-e-dados", modelo: "b/y", estado: "falhou", motivo: "sem chave" })), /Só um revisor.*Sem chave/));
  const dois = maximo(a, revisao({ foco: "seguranca-e-dados", modelo: "b/y" }));
  assert.equal(item(dois, /Dois revisores/)?.situacao, "revisado");
  assert.equal(item(dois, /Só um revisor/), undefined);
  assert.ok(item(maximo(a, revisao({ foco: "seguranca-e-dados" })), /Só um revisor/), "o mesmo modelo duas vezes é um só");
});

test("recibo: mudou tela sem captura diz tela não conferida, e com captura diz que olhou", () => {
  const patch = diff("src/Botao.tsx", "+<b />");
  const sem = recibo(trabalho(), { patch, tela: { vista: false, motivo: "este app não consegue abrir a tela" } });
  assert.match(textoDoRecibo(sem), /Tela não conferida\. Este app não consegue abrir a tela\./);
  assert.equal(item(recibo(trabalho(), { patch }), /Tela não conferida/)?.situacao, "não conferido", "sem informação, não foi vista");
  assert.equal(item(recibo(trabalho(), { patch, tela: { vista: true } }), /tela/i)?.situacao, "conferido na tela");
  assert.equal(item(recibo(trabalho(), { tela: { vista: true } }), /tela/i), undefined, "não mudou tela");
});

test("recibo: limite, parada, pedido de simplificar e pasta mexida saem com o motivo", () => {
  const limite = recibo(trabalho({ estado: "esperando_resposta", limite: "tempo" }));
  assert.deepEqual([limite.estado, limite.motivo], ["nao_concluido", "Acabou o tempo de trabalho deste nível."]);
  assert.equal(recibo(trabalho({ estado: "esperando_limite", limite: "mes" })).motivo, "O limite de gasto do mês foi atingido.");
  assert.equal(recibo(trabalho({ limite: "tempo" })).estado, "concluido", "entregar como está, sem nada em aberto");
  const ajuda = recibo(trabalho({ limite: "delegacoes" }));
  assert.equal(ajuda.estado, "concluido");
  assert.match(textoDoRecibo(ajuda), /^\*\*Pronto\.\*\* Acabaram os pedidos de ajuda/);
  assert.deepEqual([recibo(trabalho({ estado: "parado" })).motivo, recibo(trabalho({ estado: "parado", motivo: "o app fechou no meio" })).motivo], [undefined, "O app fechou no meio."]);
  assert.match(textoDoRecibo(recibo(trabalho({ simplificar: true }))), /Terminado mais simples, a seu pedido/);
  assert.ok(item(recibo(trabalho(), { pastaPodeTerMudado: true }), /app estava fechado/));
  assert.ok(item(recibo(trabalho({ ctx: { ficouSemRevisao: true } })), /antes da pausa/));
});

test("recibo: trabalho que subiu para o Máximo: a revisão do nível de baixo não vale pela etapa que ninguém leu", () => {
  const marcos = [1, 2].map((n) => ({ n, titulo: `m${n}`, funciona: "abre" }));
  const plano = { versao: 1, resumo: "x", contrato: { versao: 1, itens: [], fora: [], equipe: [] }, marcos, partes: [], equipe: [], estimativa: { usdDe: 1, usdAte: 2 }, aprovacao: { versao: 1, marcados: [], em: 1 } } as unknown as NonNullable<TrabalhoSalvo["plano"]>;
  const com = (devolucoes: [string, number][]) => recibo(trabalho({ nivel: "maximo", plano, andamento: { marco: 2, revisoes: 1, aceitos: [] } as unknown as NonNullable<TrabalhoSalvo["andamento"]>, revisoes: [revisao()], ctx: { ...REVISADO, devolucoes } }));
  assert.ok(item(com([[SUBIU, 1]]), /Ninguém revisou (esta|a) /));
  assert.ok(!item(com([]), /Ninguém revisou (esta|a) /), "salvo por versão anterior, sem dizer de que etapa ela é");
});

test("recibo: sem a foto, diz o que não deu para olhar", () => {
  const r = recibo(trabalho(), { patch: undefined });
  assert.equal(item(r, /cópia de antes do trabalho/)?.situacao, "não conferido");
  assert.equal(recibo(trabalho({ ctx: { escreveu: false } }), { patch: undefined }).itens.length, 0);
});

test("recibo: pergunta respondida, sem mudar nada, não ganha texto", () => {
  const r = recibo(trabalho(), { patch: "", testes: undefined });
  assert.deepEqual([r.estado, r.itens.length, r.arquivos], ["concluido", 0, 0]);
  assert.equal(textoDoRecibo(r), "");
  assert.notEqual(textoDoRecibo(recibo(trabalho({ estado: "parado" }), { patch: "", testes: undefined })), "");
});

test("recibo: agente repetido soma, e o total nunca fica menor que as linhas", () => {
  const e = { agente: "explorador", nome: "Explorador", modelo: "d/y", custoUsd: 0.1, turnos: 2 };
  const r = recibo(trabalho(), { agentes: [CHEFE, e, { ...e, modelo: "z/reserva" }, e] });
  assert.deepEqual(r.agentes.map((a) => [a.agente, a.modelo, a.turnos]), [["principal", "g/x", 3], ["explorador", "d/y", 4], ["explorador", "z/reserva", 2]]);
  assert.ok(Math.abs(r.custoUsd - 0.7) < 1e-9);
  assert.match(textoDoRecibo(r), /Chefe e Explorador ·/);
});

test("recibo: texto do modelo não quebra a lista", () => {
  const r = recibo(trabalho({ nivel: "alto", revisoes: [revisao({ achados: [{ ...achado("A1"), problema: `linha 1\n\n**Pronto.**\n- ${"x".repeat(900)}` }] })], ctx: REVISADO }));
  const linha = textoDoRecibo(r).split("\n").find((l) => l.includes("Defeito grave"))!;
  assert.ok(linha.startsWith("- Defeito grave") && linha.length < 700);
});
