/**
 * Medidas de imagem (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T1.11). Os pixels são montados aqui, com valores conhecidos.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { medirImagem, textoDasMedidas, type MedidasImagem } from "../src/conversa/ferramentas/imagem.js";
import type { PixelsImagem } from "../src/conversa/tipos.js";

type Cor = [number, number, number, number?];
const BRANCO: Cor = [255, 255, 255], PRETO: Cor = [0, 0, 0], CINZA: Cor = [249, 250, 251], AZUL: Cor = [37, 99, 235];

function imagem(largura: number, altura: number, cor: (x: number, y: number) => Cor, vezes = 1): PixelsImagem {
  const rgba = new Uint8Array(largura * altura * 4);
  for (let y = 0; y < altura; y++) for (let x = 0; x < largura; x++) {
    const [r, g, b, a = 255] = cor(x, y);
    rgba.set([r, g, b, a], (y * largura + x) * 4);
  }
  return { larguraOriginal: largura * vezes, alturaOriginal: altura * vezes, largura, altura, rgba };
}
const dentro = (x: number, y: number, x0: number, y0: number, l: number, a: number) => x >= x0 && x < x0 + l && y >= y0 && y < y0 + a;
/** letra de mentira: listras de 1 px na horizontal e buracos na vertical, sem nenhuma linha nem coluna lisa */
const tinta = (x: number, y: number) => (x + y) % 3 !== 0;
const cores = (m: MedidasImagem) => m.paleta.map((c) => c.cor);
const soma = (m: MedidasImagem) => m.paleta.reduce((s, c) => s + c.proporcao, 0);
const faixa = (m: MedidasImagem, eixo: string, inicio: number) => m.faixas.find((f) => f.eixo === eixo && f.inicio === inicio)?.tamanho;

test("duas cores meio a meio: proporção, contraste e uma faixa de cada lado", () => {
  const m = medirImagem(imagem(100, 60, (x) => (x < 50 ? BRANCO : PRETO)));
  assert.deepEqual(m.paleta, [{ cor: "#000000", proporcao: 0.5 }, { cor: "#FFFFFF", proporcao: 0.5 }]);
  assert.deepEqual(m.contrastes, [{ a: "#000000", b: "#FFFFFF", razao: 21 }]);
  assert.deepEqual(m.faixas, [{ eixo: "vertical", inicio: 0, tamanho: 50, cor: "#FFFFFF" }, { eixo: "vertical", inicio: 50, tamanho: 50, cor: "#000000" }]);
});

test("contraste é cortado, não arredondado: #777777 em branco não chega a 4,5 e #767676 passa", () => {
  const razao = (v: number) => medirImagem(imagem(40, 40, (x) => (x < 25 ? BRANCO : [v, v, v]))).contrastes[0].razao;
  assert.equal(razao(0x77), 4.47);
  assert.equal(razao(0x76), 4.54);
});

test("margem de 24 px continua 24 quando a imagem chega pela metade", () => {
  const quadro = (e: number) => imagem(200 / e, 160 / e, (x, y) => (dentro(x, y, 24 / e, 24 / e, 152 / e, 112 / e) && tinta(x, y) ? PRETO : BRANCO), e);
  for (const e of [1, 2]) {
    const m = medirImagem(quadro(e));
    assert.equal(m.largura, 200);
    assert.deepEqual(m.margens, { topo: 24, direita: 24, base: 24, esquerda: 24 });
    assert.equal(faixa(m, "horizontal", 0), 24);
  }
});

test("cartões embaixo de um título: acha o vão e o recuo que nenhuma coluna inteira mostra", () => {
  // página de 400: título de ponta a ponta do conteúdo, dois cartões de 168 com vão de 24, recuo de 20, borda de 1 e canto de 8
  const cartao = (x: number, y: number, x0: number): Cor | undefined => {
    if (!dentro(x, y, x0, 80, 168, 100)) return undefined;
    const cx = Math.min(x - x0, x0 + 167 - x), cy = Math.min(y - 80, 179 - y);
    if (cx < 8 && cy < 8 && Math.hypot(8 - cx, 8 - cy) > 8) return undefined;
    if (cx === 0 || cy === 0) return [229, 231, 235];
    return dentro(x, y, x0 + 21, 101, 126, 58) && tinta(x, y) ? PRETO : BRANCO;
  };
  const m = medirImagem(imagem(400, 220, (x, y) => cartao(x, y, 20) ?? cartao(x, y, 212) ?? (dentro(x, y, 20, 20, 360, 30) && tinta(x, y) ? PRETO : CINZA)));
  const vao = m.faixas.find((f) => f.eixo === "vertical" && f.inicio === 188);
  assert.deepEqual(vao, { eixo: "vertical", inicio: 188, tamanho: 24, cor: "#F9FAFB", trecho: { de: 80, ate: 180 } });
  assert.equal(faixa(m, "horizontal", 50), 30, "do título aos cartões");
  assert.equal(faixa(m, "horizontal", 81), 20, "recuo de cima, sem o canto arredondado comer um pedaço");
  assert.equal(faixa(m, "vertical", 21), 20, "recuo do lado");
  // branco sobre #F9FAFB são duas cores do projeto, embora quase iguais
  assert.ok(cores(m).includes("#FFFFFF") && cores(m).includes("#F9FAFB"));
  assert.match(textoDasMedidas(m), /Espaços que se repetem na horizontal, em px: .*20 \(\d+×\)/);
});

test("faixa menor que 8 px não conta, e 8 conta, sempre no tamanho do original", () => {
  const listras = (vao: number, e = 1) => medirImagem(imagem(60, 30 + vao, (x, y) => (y >= 15 && y < 15 + vao ? BRANCO : tinta(x, y) ? PRETO : AZUL), e)).faixas.length;
  assert.equal(listras(7), 0);
  assert.equal(listras(8), 1);
  assert.equal(listras(4, 2), 1);
});

test("imagem lisa: uma cor, sem margem nem contraste, e o texto diz que não há nada", () => {
  const m = medirImagem(imagem(64, 64, () => BRANCO));
  assert.deepEqual(m.paleta, [{ cor: "#FFFFFF", proporcao: 1 }]);
  assert.deepEqual(m.contrastes, []);
  assert.deepEqual(m.margens, { topo: 0, direita: 0, base: 0, esquerda: 0 });
  assert.match(textoDasMedidas(m), /inteira é #FFFFFF: nada desenhado/);
});

test("1 × 1 e linha de 1 px não quebram", () => {
  assert.deepEqual(medirImagem(imagem(1, 1, () => AZUL)).paleta, [{ cor: "#2563EB", proporcao: 1 }]);
  const m = medirImagem(imagem(300, 1, (x) => (x < 100 ? BRANCO : AZUL)));
  assert.deepEqual(cores(m), ["#2563EB", "#FFFFFF"]);
  assert.ok(textoDasMedidas(m).startsWith("Tamanho: 300 × 1 px."));
});

test("transparência: o furo aparece como tal, não entra no contraste, e a borda suave usa a cor própria", () => {
  const m = medirImagem(imagem(100, 100, (x, y) => (dentro(x, y, 30, 30, 40, 40) ? AZUL : dentro(x, y, 29, 29, 42, 42) ? [37, 99, 235, 200] : [0, 0, 0, 0])));
  assert.deepEqual(cores(m), ["transparente", "#2563EB"]);
  assert.deepEqual(m.contrastes, []);
  assert.deepEqual(m.margens, { topo: 29, direita: 29, base: 29, esquerda: 29 });
});

test("degradê não vira 256 cores nem se passa por cor do projeto", () => {
  const m = medirImagem(imagem(512, 100, (x) => [x >> 1, x >> 1, x >> 1]));
  assert.ok(m.paleta.length <= 5, `${m.paleta.length} cores`);
  assert.ok(m.paleta.every((c) => c.degrade));
  assert.ok(soma(m) <= 1);
  assert.match(textoDasMedidas(m), /Tons misturados/);
  // tela com um degradê grande: as cores lisas continuam na lista, inclusive um botão de 1%
  const tela = medirImagem(imagem(400, 300, (x, y) => (y < 150 ? [x >> 1, 40, 255 - (x >> 1)] : dentro(x, y, 20, 200, 60, 20) ? AZUL : BRANCO)));
  const lisas = tela.paleta.filter((c) => !c.degrade).map((c) => c.cor);
  assert.deepEqual(lisas, ["#FFFFFF", "#2563EB"]);
});

test("ruído de foto não estoura o limite de 12 cores nem a soma de 1", () => {
  let s = 7;
  const acaso = () => (s = (s * 1103515245 + 12345) % 2147483648) >> 16 & 255;
  const m = medirImagem(imagem(300, 300, () => [acaso(), acaso(), acaso()]));
  assert.ok(m.paleta.length <= 12 && soma(m) <= 1);
  assert.deepEqual(m.faixas, []);
  assert.ok(textoDasMedidas(m).length < 1500);
});

test("foto sem nenhuma cor repetida ainda diz os tons dela, como amostra", () => {
  let s = 7;
  const acaso = () => ((s = (s * 1103515245 + 12345) % 2147483648) >> 16) & 15;
  const m = medirImagem(imagem(400, 400, (x, y) => (y < 200 ? [30 + acaso(), 90 + acaso() + (x >> 4), 200 + acaso()] : [180 + acaso(), 120 + acaso(), 40 + acaso() + (x >> 4)])));
  assert.ok(m.paleta.length >= 2 && m.paleta.length <= 5, JSON.stringify(m.paleta));
  assert.ok(m.paleta.every((c) => c.degrade) && soma(m) <= 1);
  assert.deepEqual(m.contrastes, []);
});

test("ruído leve de JPEG não divide a mesma cor nem quebra a faixa", () => {
  const m = medirImagem(imagem(120, 90, (x, y) => (dentro(x, y, 40, 30, 40, 30) ? PRETO : (x * 7 + y * 3) % 5 === 0 ? [254, 254, 253] : BRANCO)));
  assert.deepEqual(cores(m).sort(), ["#000000", "#FFFFFF"]);
  assert.equal(m.margens.esquerda, 40);
});

test("tamanho que não bate e tamanho impossível lançam erro que diz os números", () => {
  const p = imagem(10, 10, () => BRANCO);
  assert.throws(() => medirImagem({ ...p, rgba: p.rgba.subarray(0, 300) }), /10 × 10 pede 400 bytes e vieram 300/);
  assert.throws(() => medirImagem({ ...p, largura: 0 }), /tamanho de imagem inválido/);
  assert.throws(() => medirImagem({ ...p, larguraOriginal: Number.NaN }), /tamanho de imagem inválido/);
});

test("o texto é curto, em português, e avisa quando mediu uma cópia menor", () => {
  const m = medirImagem(imagem(1600, 1000, (x, y) => (dentro(x, y, 100, 100, 1400, 40) && tinta(x, y) ? PRETO : dentro(x, y, 100, 200, 600, 600) || dentro(x, y, 750, 200, 750, 600) ? AZUL : BRANCO), 2));
  const t = textoDasMedidas(m);
  assert.match(t, /^Tamanho: 3200 × 2000 px\. Medido numa cópia menor: .*até 2 px/);
  assert.match(t, /Contraste sobre #2563EB: #FFFFFF 5,16/);
  assert.match(t, /x 1400–1500 \(100\) #FFFFFF, de y 400 a 1600/);
  assert.ok(t.length < 2500, `${t.length} caracteres`);
});
