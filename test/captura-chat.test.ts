import assert from "node:assert/strict";
import { createServer, request, type Server } from "node:http";
import { createRequire } from "node:module";
import { connect, type AddressInfo } from "node:net";
import { test } from "node:test";
import { desktopDoAmbiente } from "../src/conversa/ferramentas/desktop.js";

/**
 * Captura do chat no desktop (T1.10). O que protege o núcleo é testado sem Electron: a regra de endereço (função pura), a
 * política de um pedido (quem pediu, redirecionamento, iframe, DNS que muda) e o proxy por onde a janela sai. Depois, o cliente
 * do núcleo com `fetch` falso. Nada aqui usa rede de fora.
 */

type Resposta = { ok: true; tipo: "local" | "publico"; ips: string[] } | { ok: false; motivo: string };
interface Politica {
  local: string | null;
  recusa: string | null;
  falhas: Map<string, string>;
  inicial(url: string): Promise<Resposta>;
  conexao(url: string): Promise<Resposta>;
  pedido(d: Record<string, unknown>): Promise<Resposta>;
}
const captura = createRequire(import.meta.url)("../desktop/src/captura.cjs") as {
  enderecoPermitido(url: string, ctx?: Record<string, unknown>): Resposta;
  criarPolitica(o: Record<string, unknown>): Politica;
  abrirFiltro(p: Politica): Promise<{ porta: number; fechar(): void }>;
  iniciar(o: Record<string, unknown>): Promise<{ url: string; token: string; stop(): void }>;
};
const { enderecoPermitido } = captura;

const NUCLEO = 4317;
const PUBLICO = "93.184.216.34";
const passa = (url: string, ctx: Record<string, unknown> = {}) => enderecoPermitido(url, { portaDoNucleo: NUCLEO, ...ctx }).ok;
const motivo = (r: Resposta) => (r.ok ? "" : r.motivo);

// ---------------------------------------------------------------- a regra

test("regra: a porta do núcleo e as da captura nunca abrem, por nenhum jeito de escrever a máquina", () => {
  for (const host of ["localhost", "127.0.0.1", "[::1]", "2130706433", "0x7f.1", "127.1", "LOCALHOST", "[0:0:0:0:0:0:0:1]"]) {
    for (const esquema of ["http", "https", "ws", "wss"]) assert.match(motivo(enderecoPermitido(`${esquema}://${host}:${NUCLEO}/api/health`, { portaDoNucleo: NUCLEO })), /porta é do próprio Armes/, `${esquema} ${host}`);
    assert.equal(passa(`http://${host}:5001/`, { portasProibidas: [5001, 5002] }), false);
    assert.equal(passa(`http://${host}:5173/`), true, host);
  }
  assert.equal(passa(`http://localhost:${NUCLEO}/`, { pagina: `http://localhost:${NUCLEO}` }), false, "nem a própria página do núcleo");
  assert.equal(passa("http://localhost/", { portaDoNucleo: 80 }), false, "porta padrão conta");
});

test("regra: sem saber a porta do núcleo, nenhum endereço local abre; https público continua", () => {
  for (const portaDoNucleo of [undefined, null, 0, NaN, -1, "4317"]) {
    for (const url of ["http://localhost:5173/", "https://127.0.0.1:5173/", "http://[::1]:5173/"]) assert.match(motivo(enderecoPermitido(url, { portaDoNucleo })), /ainda não é conhecida/);
    assert.equal(enderecoPermitido("https://exemplo.com/", { portaDoNucleo, ips: [PUBLICO] }).ok, true);
  }
  assert.equal(enderecoPermitido("http://localhost:5173/").ok, false, "chamada sem contexto também recusa");
});

test("regra: IP que não é de internet é recusado, escrito direto ou mapeado em IPv6", () => {
  const ruins = ["0.0.0.0", "127.0.0.2", "10.0.0.1", "172.16.0.1", "172.31.255.255", "192.168.0.1", "169.254.169.254", "100.64.0.1", "198.18.0.1", "224.0.0.1", "255.255.255.255",
    "[::]", "[::ffff:127.0.0.1]", "[::ffff:10.0.0.1]", "[::ffff:8.8.8.8]", "[::127.0.0.1]", "[fe80::1]", "[fc00::1]", "[fd12:3456::1]", "[ff02::1]", "[64:ff9b::7f00:1]", "[2002:7f00:1::]", "[2001::1]", "[2001:db8::1]"];
  for (const h of ruins) for (const esquema of ["http", "https"]) assert.equal(passa(`${esquema}://${h}:5173/`), false, `${esquema}://${h}`);
  for (const h of ["8.8.8.8", "172.32.0.1", "[2606:4700:4700::1111]", "[2001:4860:4860::8888]"]) assert.equal(passa(`https://${h}/`), true, h);
});

test("regra: nome público só passa se todos os IPs forem de internet e nenhum for desta máquina", () => {
  assert.equal(passa("https://exemplo.com/", { ips: [PUBLICO] }), true);
  for (const ips of [["127.0.0.1"], ["::1"], ["::ffff:127.0.0.1"], ["192.168.0.10"], [PUBLICO, "10.0.0.1"], ["fe80::1%3"], ["não é ip"]]) assert.match(motivo(enderecoPermitido("https://exemplo.com/", { portaDoNucleo: NUCLEO, ips })), /não é público/, String(ips));
  for (const ips of [undefined, []]) assert.match(motivo(enderecoPermitido("https://exemplo.com/", { portaDoNucleo: NUCLEO, ips })), /não achei o endereço/);
  assert.equal(passa("https://exemplo.com/", { ips: [PUBLICO], ipsDaMaquina: [PUBLICO] }), false);
  for (const nome of ["app.localhost", "localhost.", "localtest.me"]) assert.equal(passa(`http://${nome}:5173/`, { ips: ["127.0.0.1"] }), false, nome);
});

test("regra: só http e https; http de fora, usuário e senha no endereço e texto solto são recusados", () => {
  for (const url of ["file:///C:/Windows/win.ini", "ftp://exemplo.com/", "javascript:alert(1)", "data:text/html,oi", "chrome://settings", "armes://app/", "about:blank"]) assert.match(motivo(enderecoPermitido(url, { portaDoNucleo: NUCLEO, ips: [PUBLICO] })), /só http e https/, url);
  assert.match(motivo(enderecoPermitido("http://exemplo.com/", { portaDoNucleo: NUCLEO, ips: [PUBLICO] })), /sem https/);
  assert.equal(passa("https://ana:segredo@exemplo.com/", { ips: [PUBLICO] }), false);
  assert.equal(passa("http://localhost:5173@exemplo.com/", { ips: [PUBLICO] }), false);
  for (const url of ["", "localhost:5173", "não é endereço"]) assert.equal(passa(url), false, url);
});

test("regra: página de fora não alcança endereço local; página local só alcança a própria origem e https", () => {
  for (const pagina of ["https://exemplo.com", "null", "", "file://"]) assert.match(motivo(enderecoPermitido("http://localhost:5173/x", { portaDoNucleo: NUCLEO, pagina })), /página de fora/, pagina);
  const pagina = "http://localhost:5173";
  for (const url of ["http://localhost:5173/a", "ws://localhost:5173/hmr"]) assert.equal(passa(url, { pagina }), true, url);
  for (const url of ["http://localhost:3000/api", "http://127.0.0.1:5173/a", "http://[::1]:5173/", "https://localhost:5173/", "wss://localhost:5173/", "ws://localhost:5432/"]) assert.match(motivo(enderecoPermitido(url, { portaDoNucleo: NUCLEO, pagina })), /própria origem/, url);
  assert.equal(passa("https://fonts.exemplo.com/a.css", { pagina, ips: [PUBLICO] }), true);
});

// ---------------------------------------------------------------- a política de um pedido

const quadro = (frameTreeNodeId: number, parent: unknown = null) => ({ frameTreeNodeId, parent });
let serie = 0;
const pedidoDe = (url: string, o: Record<string, unknown> = {}) => ({ id: ++serie, url, resourceType: "xhr", frame: quadro(1), ...o });
function politica(o: { porta?: () => number | undefined; resolver?: (h: string) => Promise<string[]>; anotar?: (t: string) => void } = {}) {
  return captura.criarPolitica({ portaDoNucleo: o.porta ?? (() => NUCLEO), portasProibidas: [5999], resolver: o.resolver ?? (async () => [PUBLICO]), anotar: o.anotar });
}
const LOCAL = "http://localhost:5173";

test("política: a porta do núcleo é lida a cada pedido, inclusive no meio de uma captura", async () => {
  let porta: number | undefined = 4000;
  const p = politica({ porta: () => porta });
  assert.equal((await p.inicial(`${LOCAL}/`)).ok, true);
  assert.equal((await p.pedido(pedidoDe(`${LOCAL}/a`, { initiatorOrigin: LOCAL }))).ok, true);
  porta = 5173;   // o núcleo reiniciou bem na porta da página
  assert.match(motivo(await p.pedido(pedidoDe(`${LOCAL}/a`, { initiatorOrigin: LOCAL }))), /próprio Armes/);
  assert.equal((await p.conexao(`ws://localhost:5173/`)).ok, false, "o proxy também");
  porta = undefined;
  assert.match(motivo(await p.inicial("http://localhost:8080/")), /ainda não é conhecida/);
  const quebrada = politica({ porta: () => { throw new Error("sem núcleo"); } });
  assert.equal((await quebrada.inicial(`${LOCAL}/`)).ok, false);
});

test("política: DNS que muda não vale: o nome é resolvido uma vez, e a conexão usa o IP conferido", async () => {
  let vezes = 0;
  const resolver = async () => (++vezes === 1 ? [PUBLICO] : ["127.0.0.1"]);
  const p = politica({ resolver });
  assert.equal((await p.inicial("https://muda.exemplo/")).ok, true);
  for (let i = 0; i < 3; i++) {
    const r = await p.conexao("wss://muda.exemplo:443");
    assert.deepEqual(r.ok && r.ips, [PUBLICO]);
  }
  assert.equal(vezes, 1);
  assert.match(motivo(await politica({ resolver }).inicial("https://muda.exemplo/")), /não é público/, "o pedido seguinte resolve de novo e recusa");
  assert.match(motivo(await politica({ resolver: async () => { throw new Error("ENOTFOUND"); } }).inicial("https://nada.exemplo/")), /não achei/);
});

test("política: redirecionamento de fora para dentro é recusado, na janela e num pedido da página", async () => {
  const notas: string[] = [];
  const p = politica({ anotar: (t) => notas.push(t) });
  await p.inicial(`${LOCAL}/`);
  assert.equal((await p.pedido(pedidoDe("https://cdn.exemplo/a.js", { id: 900, initiatorOrigin: LOCAL }))).ok, true);
  assert.equal((await p.pedido(pedidoDe(`${LOCAL}/apagar?token=abc`, { id: 900, initiatorOrigin: LOCAL }))).ok, false, "mesmo pedido, segundo salto");
  assert.equal((await p.pedido(pedidoDe(`${LOCAL}/apagar`, { initiatorOrigin: LOCAL }))).ok, true, "a página, por conta própria, pode");
  assert.deepEqual(notas, [`pedido recusado, ${LOCAL}/apagar: página de fora não alcança endereço local`], "o aviso não leva a consulta");
  await p.pedido(pedidoDe("mailto:ana@exemplo.com?body=abc", { initiatorOrigin: LOCAL }));
  assert.equal(notas[1], "pedido recusado, mailto:ana@exemplo.com: mailto: não é aceito: só http e https", "endereço sem origem aparece com o esquema, não como null");

  // a janela local vai para fora: dali não volta
  assert.equal((await p.pedido(pedidoDe("https://exemplo.com/", { resourceType: "mainFrame", initiatorOrigin: LOCAL }))).ok, true);
  assert.equal(p.local, null);
  assert.equal((await p.pedido(pedidoDe(`${LOCAL}/`, { resourceType: "mainFrame" }))).ok, false);
  assert.match(p.recusa ?? "", /página de fora/);
  assert.equal((await p.conexao(`ws://localhost:5173`)).ok, false, "o proxy fecha junto");

  const publica = politica();
  await publica.inicial("https://exemplo.com/");
  assert.equal((await publica.pedido(pedidoDe("https://exemplo.com/", { id: 901, resourceType: "mainFrame" }))).ok, true);
  for (const url of [`${LOCAL}/`, "http://127.0.0.1:8080/", "http://169.254.169.254/latest", "file:///C:/a", "https://10.0.0.1/"]) assert.equal((await publica.pedido(pedidoDe(url, { id: 901, resourceType: "mainFrame" }))).ok, false, url);
});

test("política: iframe de fora dentro da página local não alcança o local, nem trocando de documento nem pelos filhos", async () => {
  const p = politica();
  await p.inicial(`${LOCAL}/`);
  const janela = quadro(1), anuncio = quadro(2, janela), neto = quadro(3, anuncio), previa = quadro(4, janela);
  assert.equal((await p.pedido(pedidoDe("https://anuncio.exemplo/", { resourceType: "subFrame", frame: anuncio, initiatorOrigin: LOCAL }))).ok, true);
  const tentativas = [
    { frame: anuncio, initiatorOrigin: "https://anuncio.exemplo" },
    { frame: anuncio, initiatorOrigin: "null" },                                                       // virou data:
    { frame: anuncio, initiatorOrigin: LOCAL },                                                        // o navegador ainda não registrou a troca
    { frame: neto, initiatorOrigin: "null" },
    { frame: neto, initiatorOrigin: "https://anuncio.exemplo", resourceType: "subFrame" },
    { frame: janela, initiatorOrigin: "https://anuncio.exemplo", resourceType: "mainFrame" },           // top.location = ...
    { frame: null, initiatorOrigin: "https://anuncio.exemplo" },                                        // worker dele
    { frame: null, initiatorOrigin: "null" },
    { frame: null, initiatorOrigin: undefined },
  ];
  for (const t of tentativas) for (const url of [`${LOCAL}/x`, "ws://localhost:5173/x"]) assert.equal((await p.pedido(pedidoDe(url, t))).ok, false, JSON.stringify([url, t.initiatorOrigin, t.resourceType]));
  assert.equal((await p.pedido(pedidoDe("https://outro.exemplo/", { resourceType: "subFrame", frame: null, initiatorOrigin: LOCAL }))).ok, false, "quadro que não dá para acompanhar não vai para fora");

  // o que é da própria página continua: iframe com sandbox e service worker
  assert.equal((await p.pedido(pedidoDe(`${LOCAL}/previa`, { resourceType: "subFrame", frame: previa, initiatorOrigin: LOCAL }))).ok, true);
  assert.equal((await p.pedido(pedidoDe(`${LOCAL}/previa.css`, { frame: previa, initiatorOrigin: "null" }))).ok, true);
  assert.equal((await p.pedido(pedidoDe(`${LOCAL}/do-sw`, { frame: null, initiatorOrigin: LOCAL }))).ok, true);
  assert.equal((await p.pedido(pedidoDe(`http://localhost:${NUCLEO}/api`, { frame: null, initiatorOrigin: LOCAL }))).ok, false);
  const sumiu = { get frameTreeNodeId(): number { throw new Error("Render frame was disposed"); } };
  assert.equal((await p.pedido(pedidoDe(`${LOCAL}/x`, { frame: sumiu, initiatorOrigin: "null" }))).ok, false);
});

// ---------------------------------------------------------------- o proxy

async function servidor(corpo: string): Promise<{ porta: number; batidas: () => number; fechar(): void }> {
  let n = 0;
  const s: Server = createServer((q, r) => { r.setHeader("x-host", q.headers.host ?? ""); r.end(corpo + q.url); });
  s.on("connection", () => n++);
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  return { porta: (s.address() as AddressInfo).port, batidas: () => n, fechar: () => { s.closeAllConnections(); s.close(); } };
}
const peloProxy = (proxy: number, url: string) => new Promise<{ status: number; texto: string; host?: string }>((ok, falha) => {
  const r = request({ host: "127.0.0.1", port: proxy, path: url, headers: { host: new URL(url).host } }, (v) => { let t = ""; v.on("data", (c) => (t += c)); v.on("end", () => ok({ status: v.statusCode ?? 0, texto: t, host: v.headers["x-host"] as string })); });
  r.on("error", falha);
  r.end();
});
/** Pede um túnel e, se abrir, faz um GET por ele. Devolve tudo o que veio. */
const tunel = (proxy: number, destino: string) => new Promise<string>((ok) => {
  const s = connect(proxy, "127.0.0.1", () => s.write(`CONNECT ${destino} HTTP/1.1\r\nhost: ${destino}\r\n\r\n`));
  let t = "", pediu = false;
  s.on("data", (c) => { t += c; if (!pediu && t.startsWith("HTTP/1.1 200")) { pediu = true; s.write(`GET /tunel HTTP/1.1\r\nhost: ${destino}\r\nconnection: close\r\n\r\n`); } });
  s.on("error", () => ok(t));
  s.on("close", () => ok(t));
});

test("proxy: a página local chega à própria origem; o núcleo e outra porta local não recebem nem a conexão", async () => {
  const pagina = await servidor("pagina"), nucleo = await servidor("NUCLEO"), outro = await servidor("OUTRO");
  const p = captura.criarPolitica({ portaDoNucleo: () => nucleo.porta, portasProibidas: [], resolver: async () => ["127.0.0.1"] });
  await p.inicial(`http://localhost:${pagina.porta}/`);
  const f = await captura.abrirFiltro(p);
  try {
    assert.deepEqual(await peloProxy(f.porta, `http://localhost:${pagina.porta}/a?b=1`), { status: 200, texto: "pagina/a?b=1", host: `localhost:${pagina.porta}` });
    assert.match(await tunel(f.porta, `localhost:${pagina.porta}`), /pagina\/tunel/, "WebSocket da própria origem passa pelo túnel");
    const antes = pagina.batidas();
    for (const alvo of [nucleo.porta, outro.porta]) for (const h of ["localhost", "127.0.0.1", "[::1]", "0.0.0.0", "[::ffff:127.0.0.1]", "muda.exemplo"]) {
      assert.equal((await peloProxy(f.porta, `http://${h}:${alvo}/api`)).status, 403, `${h}:${alvo}`);
      assert.match(await tunel(f.porta, `${h}:${alvo}`), /^HTTP\/1\.1 403/, `${h}:${alvo}`);
    }
    p.local = null;   // a janela foi para um endereço público
    assert.equal((await peloProxy(f.porta, `http://localhost:${pagina.porta}/a`)).status, 403);
    assert.match(await tunel(f.porta, `localhost:${pagina.porta}`), /^HTTP\/1\.1 403/);
    assert.deepEqual([nucleo.batidas(), outro.batidas(), pagina.batidas()], [0, 0, antes]);
  } finally {
    f.fechar();
    for (const s of [pagina, nucleo, outro]) s.fechar();
  }
});

test("proxy: ninguém ouvindo na porta vira erro guardado, e fechar derruba o que está aberto", async () => {
  const vaga = await servidor("");
  vaga.fechar();
  const p = politica();
  await p.inicial(`http://localhost:${vaga.porta}/`);
  const f = await captura.abrirFiltro(p);
  await assert.rejects(peloProxy(f.porta, `http://localhost:${vaga.porta}/`));
  assert.equal(p.falhas.get(`localhost:${vaga.porta}`), "ECONNREFUSED");
  const preso = connect(f.porta, "127.0.0.1");
  await new Promise((ok) => preso.once("connect", ok));
  preso.on("error", () => {});
  const caiu = new Promise((ok) => preso.once("close", ok));
  f.fechar();
  await caiu;
});

// ---------------------------------------------------------------- o servidor de captura, sem Electron

async function comServidor(porta: () => number | undefined, fazer: (c: { url: string; token: string }, janelas: () => number) => Promise<void>) {
  let janelas = 0;
  const sessao = { webRequest: { onBeforeRequest() {}, onCompleted() {}, onErrorOccurred() {} }, setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, on() {}, closeAllConnections: async () => {}, clearStorageData: async () => {} };
  const c = await captura.iniciar({ BrowserWindow: class { constructor() { janelas++; throw new Error("não era para abrir janela"); } }, session: { fromPartition: () => sessao }, portaDoNucleo: porta, resolver: async () => ["10.0.0.1"], log: () => {} });
  try { await fazer(c, () => janelas); } finally { c.stop(); }
}
const manda = (c: { url: string; token: string }, rota: string, corpo: unknown, h: Record<string, string> = {}, method = "POST") =>
  fetch(c.url + rota, { method, headers: { "x-armes-captura": c.token, ...h }, ...(method === "POST" ? { body: JSON.stringify(corpo) } : {}) }).then(async (r) => ({ status: r.status, texto: await r.text() }));

test("servidor: rotas novas exigem o token, recusam página e rota desconhecida", async () => {
  await comServidor(() => NUCLEO, async (c) => {
    for (const rota of ["/captura-url", "/extrair", "/pixels"]) {
      assert.equal((await manda(c, rota, {}, { "x-armes-captura": "errado" })).status, 401);
      assert.equal((await manda(c, rota, {}, { origin: "https://exemplo.com" })).status, 403);
      assert.equal((await manda(c, rota, {}, {}, "GET")).status, 404);
      assert.equal((await manda(c, rota, null)).status, 400);
    }
    assert.equal((await manda(c, "/outra", {})).status, 404);
  });
});

test("servidor: endereço recusado, passo inválido e imagem de outro tipo voltam antes de abrir janela", async () => {
  let porta: number | undefined = NUCLEO;
  await comServidor(() => porta, async (c, janelas) => {
    const foto = (url: string, resto: object = {}) => manda(c, "/captura-url", { url, largura: 1440, altura: 900, ...resto });
    assert.deepEqual(await foto(`http://localhost:${NUCLEO}/`), { status: 403, texto: "endereço recusado: essa porta é do próprio Armes" });
    assert.equal((await foto(c.url)).status, 403, "a porta da própria captura");
    assert.equal((await foto("https://interno.exemplo/")).status, 403, "nome que leva a IP privado");
    assert.equal((await manda(c, "/extrair", { url: "file:///C:/a.html" })).status, 403);
    porta = undefined;
    assert.match((await foto("http://localhost:5173/")).texto, /ainda não é conhecida/);
    porta = 5173;
    assert.match((await foto("http://localhost:5173/")).texto, /próprio Armes/, "a mesma captura aberta, com o núcleo em outra porta");
    porta = NUCLEO;
    const ruins: [unknown, RegExp][] = [["clicar", /numa lista/], [Array(11).fill({ acao: "rolar" }), /até 10/], [[{ acao: "rodar" }], /passo 1: ação/], [[{ acao: "rolar" }, { acao: "clicar" }], /passo 2: clicar precisa/], [[{ acao: "tecla", texto: "Voar" }], /tecla desconhecida/], [[{ acao: "digitar", alvo: "#a" }], /precisa de um texto/], [[{ acao: "clicar", alvo: { a: 1 } }], /alvo inválido/]];
    for (const [passos, diz] of ruins) { const r = await foto("http://localhost:5173/", { passos }); assert.equal(r.status, 400); assert.match(r.texto, diz); }
    assert.equal((await foto("http://localhost:5173/", { largura: 99999 })).status, 400);
    for (const tema of ["azul", "toString", null]) assert.deepEqual(await foto("http://localhost:5173/", { tema }), { status: 400, texto: "tema é claro ou escuro" });
    assert.equal((await manda(c, "/pixels", { mime: "image/svg+xml", base64: "AAAA" })).status, 415);
    assert.equal((await manda(c, "/pixels", { mime: "image/png", base64: 'AA"+alert(1)+"' })).status, 400);
    assert.equal(janelas(), 0);
  });
});

test("servidor: passos só em endereço local; cada pedido tem sessão nova na memória, tudo pelo proxy, e certificado caseiro só no local", async () => {
  const sessoes: { particao: string; proxy?: { proxyRules: string; proxyBypassRules: string }; certificado?: (q: { hostname: string }, cb: (n: number) => void) => void }[] = [];
  const session = {
    fromPartition(particao: string) {
      const s: (typeof sessoes)[number] = { particao };
      sessoes.push(s);
      return { webRequest: { onBeforeRequest() {}, onCompleted() {}, onErrorOccurred() {} }, setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, on() {}, closeAllConnections: async () => {}, clearStorageData: async () => {},
        setProxy: async (p: typeof s.proxy) => { s.proxy = p; }, setCertificateVerifyProc: (f: typeof s.certificado) => { s.certificado = f; } };
    },
  };
  const c = await captura.iniciar({ BrowserWindow: class { constructor() { throw new Error("parou na janela"); } }, session, portaDoNucleo: () => NUCLEO, resolver: async () => [PUBLICO], log: () => {} });
  try {
    sessoes.length = 0;   // a da rota antiga
    const foto = (url: string, resto: object = {}) => manda(c, "/captura-url", { url, largura: 1440, altura: 900, ...resto });
    const comPassos = await foto("https://exemplo.com/", { passos: [{ acao: "clicar", alvo: "Comprar" }] });
    assert.deepEqual(comPassos, { status: 400, texto: "passos só em endereço local" });
    for (const url of [`${LOCAL}/`, `${LOCAL}/`, "https://exemplo.com/"]) assert.match((await foto(url)).texto, /parou na janela/);
    assert.equal(new Set(sessoes.map((s) => s.particao)).size, 4, "nenhum pedido reaproveita a sessão de outro");
    assert.ok(sessoes.every((s) => !s.particao.startsWith("persist:")), "nada vai para o disco, nem vem dele");
    for (const s of sessoes.slice(1)) {
      assert.match(s.proxy!.proxyRules, /^127\.0\.0\.1:\d+$/);
      assert.equal(s.proxy!.proxyBypassRules, "<-loopback>", "sem isto localhost não passaria pelo proxy");
    }
    const aceita = (i: number, hostname: string) => { let r = NaN; sessoes[i]!.certificado!({ hostname }, (n) => (r = n)); return r === 0; };
    assert.deepEqual([aceita(1, "localhost"), aceita(1, "exemplo.com"), aceita(3, "exemplo.com"), aceita(3, "localhost")], [true, false, false, false]);
  } finally { c.stop(); }
});

// ---------------------------------------------------------------- o cliente, no núcleo

const AMBIENTE = { ARMES_CAPTURA_URL: "http://127.0.0.1:5000", ARMES_CAPTURA_TOKEN: "tok" };
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString("base64");
const FOTO = { url: "http://localhost:5173/", titulo: "Loja", alturaTotal: 900, partes: [{ n: 1, png: PNG }], erros: [] };
const PEDIDO = { url: "http://localhost:5173/", largura: 1440, altura: 900 };
type Chamada = { url: string; init: RequestInit };
function cliente(responder: (c: Chamada) => Response | Promise<Response>, prazoMs?: number) {
  const chamadas: Chamada[] = [];
  const d = desktopDoAmbiente(AMBIENTE, (async (url: string, init: RequestInit) => { chamadas.push({ url, init }); return responder({ url, init }); }) as typeof fetch, prazoMs);
  assert.ok(d);
  return { d, chamadas };
}
/** só termina quando o pedido é cancelado, como um app que travou */
const nunca = ({ init }: Chamada) => new Promise<Response>((_ok, falha) => init.signal!.addEventListener("abort", () => falha(init.signal!.reason)));

test("cliente: sem as variáveis, ou com endereço que não é desta máquina, não existe desktop", () => {
  for (const env of [{}, { ARMES_CAPTURA_URL: AMBIENTE.ARMES_CAPTURA_URL }, { ARMES_CAPTURA_TOKEN: "tok" }, { ...AMBIENTE, ARMES_CAPTURA_URL: "http://exemplo.com:5000" }]) assert.equal(desktopDoAmbiente(env), undefined);
});

test("cliente: manda o token e devolve a foto, o site e os pixels", async () => {
  const site = { url: "https://exemplo.com/", titulo: "x", fontes: [], cores: [] };
  const { d, chamadas } = cliente(({ url }) => url.endsWith("/captura-url") ? Response.json({ ...FOTO, passoQueFalhou: { n: 1, motivo: "não achei" } }) : url.endsWith("/extrair") ? Response.json(site)
    : new Response(new Uint8Array(8).fill(9), { headers: { "x-armes-imagem": JSON.stringify({ larguraOriginal: 4, alturaOriginal: 2, largura: 2, altura: 1 }) } }));
  assert.deepEqual(await d.capturar({ ...PEDIDO, passos: [{ acao: "clicar", alvo: "Entrar" }] }), { ...FOTO, passoQueFalhou: { n: 1, motivo: "não achei" } });
  assert.deepEqual(await d.extrairSite("https://exemplo.com/"), site);
  assert.deepEqual(await d.pixels({ mime: "image/png", base64: PNG }), { larguraOriginal: 4, alturaOriginal: 2, largura: 2, altura: 1, rgba: new Uint8Array(8).fill(9) });
  assert.deepEqual(chamadas.map((c) => c.url), ["/captura-url", "/extrair", "/pixels"].map((r) => AMBIENTE.ARMES_CAPTURA_URL + r));
  for (const c of chamadas) assert.equal((c.init.headers as Record<string, string>)["x-armes-captura"], "tok");
  assert.deepEqual(JSON.parse(chamadas[0].init.body as string).passos, [{ acao: "clicar", alvo: "Entrar" }]);
});

test("cliente: 401 diz o que fazer; a recusa do app chega com o motivo; erro sem texto leva o código", async () => {
  await assert.rejects(cliente(() => new Response("token inválido", { status: 401 })).d.capturar(PEDIDO), /reinicie o Armes/);
  await assert.rejects(cliente(() => new Response("endereço recusado: essa porta é do próprio Armes", { status: 403 })).d.capturar(PEDIDO), /^Error: endereço recusado: essa porta/);
  await assert.rejects(cliente(() => new Response("", { status: 500 })).d.extrairSite("https://a.b/"), /\(500\)/);
  await assert.rejects(cliente(() => { throw new TypeError("fetch failed"); }).d.capturar(PEDIDO), /não respondeu direito: fetch failed/);
});

test("cliente: tempo esgotado é erro claro; parada do usuário sai com o motivo dela, não como falha da captura", async () => {
  await assert.rejects(cliente(nunca, 30).d.capturar(PEDIDO), /não respondeu em 0 s/);
  const c = new AbortController(), parou = new Error("o usuário parou");
  const espera = cliente(nunca).d.pixels({ mime: "image/png", base64: PNG }, c.signal);
  c.abort(parou);
  await assert.rejects(espera, (e) => e === parou);
});

test("cliente: resposta cortada ou sem a imagem é erro, nunca uma tela em branco", async () => {
  const inteira = JSON.stringify(FOTO);
  await assert.rejects(cliente(() => new Response(inteira.slice(0, 40))).d.capturar(PEDIDO), /veio cortada/);
  const queCai = () => new Response(new ReadableStream({ start(s) { s.enqueue(new TextEncoder().encode(inteira.slice(0, 40))); s.error(new TypeError("terminated")); } }));
  await assert.rejects(cliente(queCai).d.capturar(PEDIDO), /terminated/);
  for (const ruim of [null, {}, { ...FOTO, partes: [] }, { ...FOTO, partes: [{ n: 1 }] }, { ...FOTO, partes: [{ n: 1, png: Buffer.from("<html>").toString("base64") }] }]) await assert.rejects(cliente(() => Response.json(ruim)).d.capturar(PEDIDO), /não respondeu direito/, JSON.stringify(ruim));
  await assert.rejects(cliente(() => Response.json({ url: "x" })).d.extrairSite("https://a.b/"), /incompleta/);
  const medidas = JSON.stringify({ larguraOriginal: 2, alturaOriginal: 2, largura: 2, altura: 2 });
  await assert.rejects(cliente(() => new Response(new Uint8Array(15), { headers: { "x-armes-imagem": medidas } })).d.pixels({ mime: "image/png", base64: PNG }), /veio cortada/);
  await assert.rejects(cliente(() => new Response(new Uint8Array(16))).d.pixels({ mime: "image/png", base64: PNG }), /sem medidas/);
});
