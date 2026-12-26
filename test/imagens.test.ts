import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { capturaDoAmbiente, lerImagem, salvarReferencia, tipoDaImagem } from "../src/projects/imagens.js";

/**
 * Imagens do projeto (src/projects/imagens.ts): referências anexadas gravadas em referencias/ (tipo pelos bytes), leitura só
 * de referencias/ e capturas/, e a ponte de captura do app de desktop só por endereço local. As ferramentas: ferramentas-tela.test.ts.
 */

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const tmp = () => mkdtempSync(join(tmpdir(), "armes-img-"));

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

test("lerImagem: só referencias/ e capturas/", () => {
  const dir = tmp();
  salvarReferencia(dir, "ref.png", PNG.toString("base64"));
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src", "logo.png"), PNG);
  assert.throws(() => lerImagem(dir, "src/logo.png"), /só imagens de referencias/);
  assert.throws(() => lerImagem(dir, "referencias/../src/logo.png"), /\.\./);
  const o = lerImagem(dir, "referencias/ref.png");
  assert.deepEqual([o.rel, o.mime, o.data], ["referencias/ref.png", "image/png", PNG.toString("base64")]);
});

test("captura: só com a ponte do desktop, e só em endereço local", () => {
  assert.equal(capturaDoAmbiente({}), null);
  assert.equal(capturaDoAmbiente({ ARMES_CAPTURA_URL: "http://exemplo.com:1", ARMES_CAPTURA_TOKEN: "x" }), null);
  assert.ok(capturaDoAmbiente({ ARMES_CAPTURA_URL: "http://127.0.0.1:4000", ARMES_CAPTURA_TOKEN: "segredo" }));
});
