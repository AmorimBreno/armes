import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { capturaDoAmbiente, ferramentaCapturarTela, ferramentaVerImagem, lerImagem, salvarReferencia, tipoDaImagem } from "../src/projects/imagens.js";

/**
 * Imagens da descoberta em fases (src/projects/imagens.ts): referências anexadas gravadas em referencias/ (tipo pelos
 * bytes), ver_imagem só lê referencias/ e capturas/, e capturar_tela pede o PNG à ponte do app de desktop.
 */

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const tmp = () => mkdtempSync(join(tmpdir(), "armes-img-"));
const ctx = { agent: "verificador-design", permissionMode: "default" as const, autorizar: async () => ({ ok: true, humano: false }) };

test("tipo pela assinatura dos bytes", () => {
  assert.equal(tipoDaImagem(PNG), "image/png");
  assert.equal(tipoDaImagem(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(tipoDaImagem(Buffer.from("GIF89a....")), "image/gif");
  assert.equal(tipoDaImagem(Buffer.from("<svg onload=alert(1)>")), null);
});

test("referência anexada: grava em referencias/ com nome seguro, sufixo no repetido, recusa o que não é imagem", () => {
  const dir = tmp();
  const a = salvarReferencia(dir, "Notion página inicial.PNG", PNG.toString("base64"));
  assert.equal(a.caminho, "referencias/Notion-pagina-inicial.png");
  assert.deepEqual(readFileSync(join(dir, a.caminho)), PNG);
  const b = salvarReferencia(dir, "Notion página inicial.png", "data:image/png;base64," + PNG.toString("base64"));
  assert.equal(b.caminho, "referencias/Notion-pagina-inicial-2.png");
  // a extensão vem do tipo real, não do nome
  assert.equal(salvarReferencia(dir, "foto.jpg", PNG.toString("base64")).caminho, "referencias/foto.png");
  assert.equal(salvarReferencia(dir, "../../fora.png", PNG.toString("base64")).caminho, "referencias/fora.png");
  assert.throws(() => salvarReferencia(dir, "x.svg", Buffer.from("<svg/>").toString("base64")), /só imagens/);
  assert.throws(() => salvarReferencia(dir, "x.png", "não é base64!"), /base64/);
  assert.throws(() => salvarReferencia(dir, "", PNG.toString("base64")), /nome/);
});

test("ver_imagem: só referencias/ e capturas/, devolve a imagem ao modelo", async () => {
  const dir = tmp();
  salvarReferencia(dir, "ref.png", PNG.toString("base64"));
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src", "logo.png"), PNG);
  assert.throws(() => lerImagem(dir, "src/logo.png"), /só imagens de referencias/);
  assert.throws(() => lerImagem(dir, "referencias/../src/logo.png"), /\.\./);
  const t = ferramentaVerImagem(() => dir);
  const out = await t.run({ caminho: "referencias/ref.png" }, ctx);
  assert.equal(typeof out, "object");
  const o = out as { text: string; images: { data: string; mimeType: string }[] };
  assert.equal(o.images[0].mimeType, "image/png");
  assert.equal(o.images[0].data, PNG.toString("base64"));
  assert.match(String(await t.run({ caminho: "src/logo.png" }, ctx)), /^erro: só imagens/);
});

test("capturar_tela: só com a ponte do desktop; pede o PNG com o token e grava em capturas/", async () => {
  assert.equal(capturaDoAmbiente({}), null);
  assert.equal(capturaDoAmbiente({ ARMES_CAPTURA_URL: "http://exemplo.com:1", ARMES_CAPTURA_TOKEN: "x" }), null);
  const pedidos: any[] = [];
  const srv = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.headers["x-armes-captura"] !== "segredo") { res.writeHead(401).end("token"); return; }
      pedidos.push(JSON.parse(body));
      res.writeHead(200, { "content-type": "image/png" }).end(PNG);
    });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    const port = (srv.address() as AddressInfo).port;
    const c = capturaDoAmbiente({ ARMES_CAPTURA_URL: `http://127.0.0.1:${port}`, ARMES_CAPTURA_TOKEN: "segredo" })!;
    assert.ok(c);
    const dir = tmp();
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "src", "index.html"), "<h1>oi</h1>");
    const t = ferramentaCapturarTela(c, { dir: () => dir, htmlDoArtefato: (id) => (id === "design-system" ? "<p>tokens</p>" : null) });
    const out = (await t.run({ arquivo: "src/index.html", tamanho: "celular" }, ctx)) as { text: string; images: unknown[] };
    assert.match(out.text, /capturas\/src-index-celular-[0-9a-f]+\.png/);
    assert.equal(out.images.length, 1);
    assert.equal(pedidos[0].largura, 390);
    assert.equal(pedidos[0].arquivo, join(dir, "src", "index.html"));
    const caminho = out.text.match(/(capturas\/\S+\.png)/)![1];
    assert.ok(existsSync(join(dir, caminho)));
    const art = (await t.run({ artefato: "design-system" }, ctx)) as { text: string };
    assert.match(art.text, /desktop/);
    assert.equal(pedidos[1].html, "<p>tokens</p>");
    assert.equal(pedidos[1].largura, 1440);
    assert.match(String(await t.run({ artefato: "outro" }, ctx)), /artefato não encontrado/);
    assert.match(String(await t.run({ arquivo: "../fora.html" }, ctx)), /^erro:/);
    assert.match(String(await t.run({ arquivo: "src/app.js" }, ctx)), /só arquivos \.html/);
    // token errado: erro legível, nada gravado
    const ruim = ferramentaCapturarTela({ ...c, token: "outro" }, { dir: () => dir, htmlDoArtefato: () => null });
    assert.match(String(await ruim.run({ arquivo: "src/index.html" }, ctx)), /^erro: token/);
  } finally {
    srv.close();
  }
});

test("capturar_tela: página inteira em partes; parte n pede só aquela", async () => {
  const pedidos: any[] = [];
  const srv = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const p = JSON.parse(body);
      pedidos.push(p);
      const ns = p.parte ? [p.parte] : [1, 2, 3, 4, 5, 6];
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ total: 8, alturaTotal: 7000, partes: ns.map((n: number) => ({ n, png: PNG.toString("base64") })) }));
    });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    const port = (srv.address() as AddressInfo).port;
    const c = capturaDoAmbiente({ ARMES_CAPTURA_URL: `http://127.0.0.1:${port}`, ARMES_CAPTURA_TOKEN: "segredo" })!;
    const dir = tmp();
    const t = ferramentaCapturarTela(c, { dir: () => dir, htmlDoArtefato: () => "<p>longa</p>", tamanhoPadrao: () => "celular" });
    const out = (await t.run({ artefato: "design-system" }, ctx)) as { text: string; images: unknown[] };
    assert.equal(pedidos[0].partes, true);
    assert.equal(pedidos[0].largura, 390, "sem tamanho: o da plataforma do projeto");
    assert.equal(out.images.length, 6);
    assert.match(out.text, /7000 px de altura em 8 partes/);
    assert.match(out.text, /parte 6 de 8: capturas\/artefato-design-system-celular-[0-9a-f]+-parte6\.png/);
    assert.match(out.text, /peça parte: 7 até 8/);
    const p7 = (await t.run({ artefato: "design-system", parte: 7 }, ctx)) as { text: string; images: unknown[] };
    assert.equal(pedidos[1].parte, 7);
    assert.equal(p7.images.length, 1);
    assert.doesNotMatch(p7.text, /A página continua/);
  } finally {
    srv.close();
  }
});

test("capturar_tela: artefato ainda não apresentado é capturado pelo arquivo dele na pasta", async () => {
  const pedidos: any[] = [];
  const srv = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => { pedidos.push(JSON.parse(body)); res.writeHead(200, { "content-type": "image/png" }).end(PNG); });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    const port = (srv.address() as AddressInfo).port;
    const c = capturaDoAmbiente({ ARMES_CAPTURA_URL: `http://127.0.0.1:${port}`, ARMES_CAPTURA_TOKEN: "segredo" })!;
    const dir = tmp();
    mkdirSync(join(dir, "artefatos", "animacoes"), { recursive: true });
    writeFileSync(join(dir, "artefatos", "animacoes", "index.html"), "<p>anima</p>");
    const t = ferramentaCapturarTela(c, { dir: () => dir, htmlDoArtefato: () => null });
    const out = (await t.run({ artefato: "animacoes" }, ctx)) as { text: string; images: unknown[] };
    assert.equal(out.images.length, 1);
    assert.match(pedidos[0].arquivo.replace(/\\/g, "/"), /artefatos\/animacoes\/index\.html$/);
    assert.match(String(await t.run({ artefato: "nao-existe" }, ctx)), /capture pelo arquivo/);
  } finally {
    srv.close();
  }
});
