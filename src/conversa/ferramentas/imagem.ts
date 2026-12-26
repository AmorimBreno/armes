import { crc32, deflateSync } from "node:zlib";
import type { PixelsImagem } from "../tipos.js";

/** Luminância relativa WCAG 2.1 a partir de canais RGB (0..255). */
function luminanciaRelativa(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const s = Math.max(0, Math.min(255, c)) / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Medidas de uma imagem de interface, sem modelo: tamanho, paleta, contraste, margens e faixas lisas. O modelo erra cor e
 * medida no olho (docs/estudos/especialistas-2026-12/analise-visual.md); aqui saem os números, e ele explica o papel de cada um.
 */

export interface CorDaPaleta {
  /** "#RRGGBB" ou "transparente" */
  cor: string;
  proporcao: number;
  /** tom de um degradê ou de uma foto: amostra, não cor escolhida por alguém */
  degrade?: true;
}

export interface FaixaLisa {
  /** horizontal = deitada (inicio em y, tamanho = altura); vertical = em pé (inicio em x, tamanho = largura) */
  eixo: "horizontal" | "vertical";
  inicio: number;
  tamanho: number;
  cor: string;
  /** onde ela existe no outro eixo; ausente = atravessa a imagem */
  trecho?: { de: number; ate: number };
}

export interface MedidasImagem {
  largura: number;
  altura: number;
  /** até 12, da maior para a menor; soma ≤ 1 (o que falta é suavização de borda e tom raro) */
  paleta: CorDaPaleta[];
  /** entre as 6 maiores cores lisas, e das 2 maiores (os fundos) com as outras da paleta: cor de texto ocupa pouca área */
  contrastes: { a: string; b: string; razao: number }[];
  /** 8 px ou mais, em px do original, das que atravessam a imagem para as de dentro dos blocos */
  faixas: FaixaLisa[];
  /** da borda até a primeira mudança de cor */
  margens: { topo: number; direita: number; base: number; esquerda: number };
}

const MAX_CORES = 12;
/** das 12, quantas podem ser amostra de degradê ou de foto */
const MAX_TONS = 5;
const FAIXA_MINIMA = 8;
const MAX_FAIXAS = 200;
/** o app reduz a imagem para este lado antes de medir (PixelsImagem) */
const LADO_MEDIDO = 1600;
/** diferença por canal que ainda é a mesma cor: ruído de JPEG passa, #FFFFFF e #FAFAFA continuam duas */
const TOLERANCIA = 3;
/** distância em OKLab até onde dois tons são a mesma cor */
const MESMA_COR = 0.02;
/** fração da imagem abaixo da qual uma cor é ruído; um texto curto passa disto */
const MENOR_AREA = 0.0005;
const TRANSPARENTE = 0x1000000;

const hex = (c: number) => (c === TRANSPARENTE ? "transparente" : `#${c.toString(16).padStart(6, "0").toUpperCase()}`);

function igual(a: number, b: number): boolean {
  if (a === b) return true;
  if (a === TRANSPARENTE || b === TRANSPARENTE) return false;
  return Math.abs((a >> 16) - (b >> 16)) <= TOLERANCIA && Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) <= TOLERANCIA && Math.abs((a & 255) - (b & 255)) <= TOLERANCIA;
}

type Lab = readonly [number, number, number];
const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);

function oklab(c: number): Lab {
  const r = linear(c >> 16), g = linear((c >> 8) & 255), b = linear(c & 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const distancia = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Contraste WCAG cortado, e não arredondado, na segunda casa: 4,499 não pode virar 4,5 e passar. */
function contraste(a: number, b: number): number {
  const la = luminanciaRelativa(a >> 16, (a >> 8) & 255, a & 255), lb = luminanciaRelativa(b >> 16, (b >> 8) & 255, b & 255);
  return Math.floor(((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)) * 100 + 1e-6) / 100;
}

// ---------------------------------------------------------------- paleta

interface Grupo {
  cor: number;
  lab: Lab;
  /** pixels do grupo inteiro */
  n: number;
  /** pixels exatamente da cor do grupo */
  exatos: number;
  /** cantos de quadrados 2 × 2 dessa cor: área cheia, não traço fino */
  blocos: number;
  /** é um degrau de degradê, não uma cor escolhida */
  degrau: boolean;
}

/** Conta cores exatas e junta as próximas. Só vira grupo a cor que se repete no pixel vizinho: suavização não se repete. */
function agrupar(px: Uint32Array, largura: number): Grupo[] {
  const total = px.length;
  const chaves = new Uint32Array(total);
  for (let i = 0; i < total; i++) {
    const c = px[i];
    const direita = (i + 1) % largura !== 0 && px[i + 1] === c;
    const abaixo = i + largura < total && px[i + largura] === c;
    chaves[i] = c * 4 + (direita && abaixo && px[i + largura + 1] === c ? 2 : direita || abaixo ? 1 : 0);
  }
  chaves.sort();
  // cor rara demais não é cor do projeto: numa foto seriam centenas de milhares. Elas só contam somadas, por região da cor
  const minimo = Math.max(1, Math.floor(total / 50_000));
  const cores: { cor: number; lab: Lab; n: number; vizinhos: number; blocos: number }[] = [];
  const raras = new Map<number, { n: number; r: number; g: number; b: number }>();
  const somarRara = (cor: number, n: number) => {
    const chave = (cor >> 21) * 64 + ((cor >> 13) & 7) * 8 + ((cor >> 5) & 7);
    const c = raras.get(chave) ?? { n: 0, r: 0, g: 0, b: 0 };
    raras.set(chave, c);
    c.n += n;
    c.r += (cor >> 16) * n;
    c.g += ((cor >> 8) & 255) * n;
    c.b += (cor & 255) * n;
  };
  for (let i = 0; i < total; ) {
    const cor = Math.floor(chaves[i] / 4), inicio = i;
    let vizinhos = 0, blocos = 0;
    for (; i < total && Math.floor(chaves[i] / 4) === cor; i++) {
      if (chaves[i] & 3) vizinhos++;
      if (chaves[i] & 2) blocos++;
    }
    const n = i - inicio;
    if (n >= minimo) cores.push({ cor, lab: oklab(cor === TRANSPARENTE ? 0 : cor), n, vizinhos, blocos });
    else if (cor !== TRANSPARENTE) somarRara(cor, n);
  }
  const contadas = cores.sort((a, b) => b.n - a.n || a.cor - b.cor);
  // cartão branco sobre #F9FAFB: perto demais para o limite, mas são duas cores do projeto. Num degradê o tom teria vizinhos do mesmo tamanho
  const superficie = (c: (typeof contadas)[number]) => c.n >= total * 0.005 && c.blocos > c.n * 0.5 && contadas.reduce((s, o) => (o !== c && distancia(o.lab, c.lab) < 0.008 ? s + o.n : s), 0) < c.n * 0.5;
  const temVizinho = contadas.some((c) => c.vizinhos);
  const grupos: Grupo[] = [];
  for (const c of contadas) {
    const { lab } = c;
    let perto: Grupo | undefined, menor = superficie(c) ? 0.008 : MESMA_COR;
    for (const g of grupos) {
      if ((g.cor === TRANSPARENTE) !== (c.cor === TRANSPARENTE)) continue;
      const d = distancia(g.lab, lab);
      if (d < menor) (perto = g), (menor = d);
    }
    if (perto) perto.n += c.n;
    else if ((c.vizinhos || !temVizinho) && grupos.length < 512) grupos.push({ cor: c.cor, lab, n: c.n, exatos: c.n, blocos: c.blocos, degrau: false });
    else if (c.cor !== TRANSPARENTE) somarRara(c.cor, c.n);
  }
  // numa cor lisa quase todo pixel é a cor exata, e os tons ao lado são raros; num degradê há vários tons vizinhos do mesmo tamanho
  const vizinha = (a: number, b: number) => a !== b && Math.max(Math.abs((a >> 16) - (b >> 16)), Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)), Math.abs((a & 255) - (b & 255))) <= 4;
  const relevantes = grupos.filter((g) => g.n >= total * MENOR_AREA);
  for (const g of grupos) if (g.n < total * MENOR_AREA && g.cor !== TRANSPARENTE) somarRara(g.cor, g.n);
  for (const g of relevantes) g.degrau = g.cor !== TRANSPARENTE && (g.exatos < g.n * 0.3 || contadas.filter((c) => c.n * 4 >= g.exatos && c.n <= g.exatos * 4 && vizinha(c.cor, g.cor)).length >= 2);
  // pouca coisa rara é borda de letra; muita é foto, e aí vale dizer os tons dela
  const temFoto = [...raras.values()].reduce((s, c) => s + c.n, 0) >= total * 0.2;
  for (const { n, r, g, b } of temFoto ? raras.values() : []) {
    if (n < total * 0.005) continue;
    const cor = (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);
    relevantes.push({ cor, lab: oklab(cor), n, exatos: 0, blocos: 0, degrau: true });
  }
  return relevantes.sort((a, b) => b.n - a.n);
}

/** Tom de borda de letra: fica no meio do caminho entre duas cores maiores, sem nenhuma área cheia. */
function mistura(c: Grupo, maiores: Grupo[]): boolean {
  if (c.blocos > c.exatos * 0.15) return false;
  const ponto = (g: Grupo) => [g.cor >> 16, (g.cor >> 8) & 255, g.cor & 255];
  const p = ponto(c);
  for (const a of maiores)
    for (const b of maiores) {
      if (a === b || c.n > 0.6 * Math.min(a.n, b.n)) continue;
      const pa = ponto(a), v = ponto(b).map((x, i) => x - pa[i]);
      const t = v.reduce((s, x, i) => s + x * (p[i] - pa[i]), 0) / v.reduce((s, x) => s + x * x, 0);
      if (t > 0.05 && t < 0.95 && Math.hypot(...v.map((x, i) => pa[i] + t * x - p[i])) < 10) return true;
    }
  return false;
}

function paletaDe(px: Uint32Array, largura: number): { paleta: CorDaPaleta[]; lisas: number[] } {
  const grupos = agrupar(px, largura);
  const lisas: Grupo[] = [];
  const variadas: Grupo[] = [];
  for (const g of grupos) {
    if (g.degrau) variadas.push(g);
    else if (g.cor === TRANSPARENTE || !mistura(g, lisas.filter((l) => l.cor !== TRANSPARENTE))) lisas.push(g);
  }
  const tons: Grupo[] = [];
  for (const v of variadas) {
    const perto = tons.find((t) => distancia(t.lab, v.lab) < 0.15);
    if (perto) perto.n += v.n;
    else tons.push({ ...v });
  }
  const amostras = tons.sort((a, b) => b.n - a.n).slice(0, MAX_TONS);
  // as 6 maiores entram sempre; depois vale área e diferença, para um botão pequeno não perder a vez para o oitavo cinza
  const vagas = MAX_CORES - amostras.length;
  const escolhidas = lisas.slice(0, Math.min(6, vagas));
  const resto = lisas.slice(escolhidas.length);
  while (escolhidas.length < vagas && resto.length) {
    const peso = (g: Grupo) => g.n * Math.min(...escolhidas.map((e) => distancia(e.lab, g.lab))) ** 2;
    let melhor = 0;
    for (let i = 1; i < resto.length; i++) if (peso(resto[i]) > peso(resto[melhor])) melhor = i;
    escolhidas.push(...resto.splice(melhor, 1));
  }
  const paleta = [...escolhidas.map((g) => ({ g, degrade: false })), ...amostras.map((g) => ({ g, degrade: true }))]
    .sort((a, b) => b.g.n - a.g.n)
    .map(({ g, degrade }): CorDaPaleta => ({ cor: hex(g.cor), proporcao: Math.floor((g.n / px.length) * 10_000) / 10_000, ...(degrade ? { degrade: true as const } : {}) }));
  return { paleta, lisas: escolhidas.sort((a, b) => b.n - a.n).map((g) => g.cor).filter((c) => c !== TRANSPARENTE) };
}

// ---------------------------------------------------------------- margens e faixas

interface Regiao {
  x0: number; y0: number; x1: number; y1: number;
  deitado: boolean;
  /** cortes seguidos que não dividiram nada */
  parado: number;
  /** quanto ignorar em cada ponta da linha: o canto arredondado do cartão não é conteúdo */
  canto: number;
  semMoldura: boolean;
}

class Grade {
  constructor(private px: Uint32Array, readonly largura: number, readonly altura: number) {}

  em(x: number, y: number): number {
    return this.px[y * this.largura + x];
  }

  /** passos iguais seguidos a partir de um ponto, até `max`: segue degradê suave e para em qualquer borda */
  corrida(x: number, y: number, dx: number, dy: number, max: number): number {
    let n = 1;
    while (n < max && igual(this.em(x + dx * n, y + dy * n), this.em(x + dx * (n - 1), y + dy * (n - 1)))) n++;
    return n;
  }

  margens() {
    const { largura: l, altura: a } = this;
    let esquerda = l, direita = l, topo = a, base = a;
    for (let y = 0; y < a; y++) {
      esquerda = Math.min(esquerda, this.corrida(0, y, 1, 0, esquerda));
      direita = Math.min(direita, this.corrida(l - 1, y, -1, 0, direita));
    }
    for (let x = 0; x < l; x++) {
      topo = Math.min(topo, this.corrida(x, 0, 0, 1, topo));
      base = Math.min(base, this.corrida(x, a - 1, 0, -1, base));
    }
    // correu a imagem toda sem mudar: não há conteúdo de que tirar margem
    return { esquerda: esquerda === l ? 0 : esquerda, direita: direita === l ? 0 : direita, topo: topo === a ? 0 : topo, base: base === a ? 0 : base };
  }

  /** para cada linha (ou coluna) da região, se ela é de uma cor só */
  lisas(r: Regiao): Uint8Array {
    const c = r.canto;
    if (r.deitado) {
      const n = r.x1 - r.x0 - 2 * c;
      return Uint8Array.from({ length: r.y1 - r.y0 }, (_, i) => (this.corrida(r.x0 + c, r.y0 + i, 1, 0, n) === n ? 1 : 0));
    }
    const ok = new Uint8Array(r.x1 - r.x0).fill(1);
    for (let y = r.y0 + c + 1; y < r.y1 - c; y++) for (let i = 0; i < ok.length; i++) if (ok[i] && !igual(this.em(r.x0 + i, y), this.em(r.x0 + i, y - 1))) ok[i] = 0;
    return ok;
  }

  /** Cartão: o meio dos quatro lados é da mesma cor. Tira a borda e mede o canto; senão o recuo de 24 sairia 12 num raio de 12. */
  moldura(r: Regiao): Regiao | undefined {
    const l = r.x1 - r.x0, a = r.y1 - r.y0, mx = l >> 2, my = a >> 2;
    for (let i = 0; i <= 4; i++) {
      const cor = this.em(r.x0 + (l >> 1), r.y0 + i);
      const reto = this.corrida(r.x0 + mx, r.y0 + i, 1, 0, l - 2 * mx) === l - 2 * mx && this.corrida(r.x0 + mx, r.y1 - 1 - i, 1, 0, l - 2 * mx) === l - 2 * mx && this.corrida(r.x0 + i, r.y0 + my, 0, 1, a - 2 * my) === a - 2 * my && this.corrida(r.x1 - 1 - i, r.y0 + my, 0, 1, a - 2 * my) === a - 2 * my;
      if (!reto || ![this.em(r.x0 + mx, r.y1 - 1 - i), this.em(r.x0 + i, r.y0 + my), this.em(r.x1 - 1 - i, r.y0 + my)].every((c) => igual(c, cor))) continue;
      // depois da borda: a linha seguinte, no meio, já é o fundo de dentro
      if (!igual(this.em(r.x0 + (l >> 1), r.y0 + i + 1), cor)) continue;
      let canto = 0;
      while (canto < mx && !igual(this.em(r.x0 + i + canto, r.y0 + i), cor)) canto++;
      return { ...r, x0: r.x0 + i, y0: r.y0 + i, x1: r.x1 - i, y1: r.y1 - i, parado: 0, canto: Math.min(canto, mx, my), semMoldura: true };
    }
    return undefined;
  }

  /**
   * Corta a imagem nas faixas lisas, depois cada pedaço no outro eixo, e assim por diante: é o que acha o vão entre cartões
   * que ficam embaixo de um título, onde nenhuma coluna da página é lisa de ponta a ponta.
   */
  faixas(ex: number, ey: number): FaixaLisa[] {
    const saida: FaixaLisa[] = [];
    const fila: Regiao[] = [{ x0: 0, y0: 0, x1: this.largura, y1: this.altura, deitado: true, parado: 0, canto: 0, semMoldura: false }];
    for (let i = 0; i < fila.length && i < 600 && saida.length < MAX_FAIXAS; i++) {
      const r = fila[i];
      const escala = r.deitado ? ey : ex, outra = r.deitado ? ex : ey;
      const ini = r.deitado ? r.y0 : r.x0, fim = r.deitado ? r.y1 : r.x1;
      const de = r.deitado ? r.x0 : r.y0, ate = r.deitado ? r.x1 : r.y1;
      const inteira = de === 0 && ate === (r.deitado ? this.largura : this.altura);
      const lisas = this.lisas(r);
      const cor = (k: number) => (r.deitado ? this.em(r.x0 + r.canto, k) : this.em(k, r.y0 + r.canto));
      const pedacos: [number, number][] = [];
      let conteudo = ini, achou = false, recuo = 0;
      for (let k = ini; k < fim; ) {
        if (!lisas[k - ini]) { k++; continue; }
        let f = k + 1;
        while (f < fim && lisas[f - ini] && igual(cor(f), cor(f - 1))) f++;
        const a = Math.round(k * escala), tamanho = Math.round(f * escala) - a;
        if (tamanho >= FAIXA_MINIMA) {
          if (k === ini) recuo = tamanho;
          // o que sobra depois da última letra não é medida de ninguém; só vale quando repete o recuo do outro lado
          if (inteira || f < fim || tamanho === recuo) saida.push({ eixo: r.deitado ? "horizontal" : "vertical", inicio: a, tamanho, cor: hex(cor((k + f) >> 1)), ...(inteira ? {} : { trecho: { de: Math.round(de * outra), ate: Math.round(ate * outra) } }) });
          if (k > conteudo) pedacos.push([conteudo, k]);
          conteudo = f;
          achou = true;
        }
        k = f;
      }
      if (conteudo < fim) pedacos.push([conteudo, fim]);
      if (achou) {
        for (const [a, b] of pedacos) if ((b - a) * escala >= FAIXA_MINIMA) fila.push({ ...r, ...(r.deitado ? { y0: a, y1: b } : { x0: a, x1: b }), deitado: !r.deitado, parado: 0, canto: 0, semMoldura: false });
      } else if (r.parado === 0) fila.push({ ...r, deitado: !r.deitado, parado: 1 });
      else if (!r.semMoldura && Math.min((r.x1 - r.x0) * ex, (r.y1 - r.y0) * ey) >= 24) {
        const dentro = this.moldura(r);
        if (dentro) fila.push(dentro);
      }
    }
    return saida.slice(0, MAX_FAIXAS);
  }
}

// ---------------------------------------------------------------- entrada e saída

export function medirImagem(p: PixelsImagem): MedidasImagem {
  const inteiro = (n: number) => Number.isInteger(n) && n > 0;
  if (![p.largura, p.altura, p.larguraOriginal, p.alturaOriginal].every(inteiro)) throw new Error(`tamanho de imagem inválido: ${p.largura} × ${p.altura} (original ${p.larguraOriginal} × ${p.alturaOriginal})`);
  if (p.rgba.length !== p.largura * p.altura * 4) throw new Error(`pixels não batem com o tamanho: ${p.largura} × ${p.altura} pede ${p.largura * p.altura * 4} bytes e vieram ${p.rgba.length}`);
  const px = new Uint32Array(p.largura * p.altura);
  // meio transparente ou mais vale como furo; o resto usa a cor própria, porque a imagem não diz sobre que fundo ela vai
  for (let i = 0, j = 0; i < px.length; i++, j += 4) px[i] = p.rgba[j + 3] < 128 ? TRANSPARENTE : (p.rgba[j] << 16) | (p.rgba[j + 1] << 8) | p.rgba[j + 2];
  const ex = p.larguraOriginal / p.largura, ey = p.alturaOriginal / p.altura;
  const { paleta, lisas } = paletaDe(px, p.largura);
  const grade = new Grade(px, p.largura, p.altura);
  const m = grade.margens();
  return {
    largura: p.larguraOriginal,
    altura: p.alturaOriginal,
    paleta,
    contrastes: lisas.flatMap((a, i) => lisas.slice(i + 1, i < 2 ? undefined : 6).map((b) => ({ a: hex(a), b: hex(b), razao: contraste(a, b) }))),
    faixas: grade.faixas(ex, ey),
    margens: { topo: Math.round(m.topo * ey), direita: Math.round(m.direita * ex), base: Math.round(m.base * ey), esquerda: Math.round(m.esquerda * ex) },
  };
}

const num = (n: number, casas = 2) => String(Number(n.toFixed(casas))).replace(".", ",");
const pct = (p: number) => (p < 0.0001 ? "<0,01%" : `${num(p * 100, p >= 0.1 ? 0 : p >= 0.01 ? 1 : 2)}%`);

/** As medidas em poucas linhas, do que mais ajuda a refazer a tela para o que menos ajuda. */
export function textoDasMedidas(m: MedidasImagem): string {
  const lado = Math.max(m.largura, m.altura);
  const linhas = [`Tamanho: ${m.largura} × ${m.altura} px.${lado > LADO_MEDIDO ? ` Medido numa cópia menor: posição e espaço têm erro de até ${Math.ceil(lado / LADO_MEDIDO)} px, e linha fina pode ter a cor misturada.` : ""}`];
  if (m.paleta.length === 1 && !m.paleta[0].degrade && m.paleta[0].proporcao > 0.999) return `${linhas[0]} A imagem inteira é ${m.paleta[0].cor}: nada desenhado.`;
  const cores = (degrade: boolean) => m.paleta.filter((c) => !!c.degrade === degrade).map((c) => `${c.cor} ${pct(c.proporcao)}`).join(" · ");
  if (cores(false)) linhas.push(`Cores lisas, por área: ${cores(false)}`);
  if (cores(true)) linhas.push(`Tons misturados, de foto, degradê ou borda de letra (amostras; não use como cor do projeto): ${cores(true)}`);

  // par abaixo de 1,5 é superfície sobre superfície: não informa nada sobre leitura
  const sobre = (fundo?: string) => m.contrastes.filter((c) => c.a === fundo && c.razao >= 1.5).map((c) => `${c.b} ${num(c.razao)}`).join(" · ");
  const [primeiro] = m.contrastes;
  const pares = primeiro ? [primeiro.a, ...(primeiro.razao >= 1.3 ? [primeiro.b] : [])].filter(sobre) : [];
  for (const fundo of pares) linhas.push(`Contraste sobre ${fundo}: ${sobre(fundo)}`);
  if (pares.length) linhas.push("Mínimo: 4,5 em texto normal; 3 em texto grande, ícone e borda. Só conta entre cores que de fato se sobrepõem.");

  const { topo, direita, base, esquerda } = m.margens;
  linhas.push(`Da borda até o primeiro desenho: topo ${topo}, direita ${direita}, base ${base}, esquerda ${esquerda} px.`);

  // o que repete é regra da tela; o que aparece uma vez costuma ser sobra
  const somar = (eixo: FaixaLisa["eixo"]) => {
    const vezes = new Map<number, number>();
    for (const f of m.faixas) if (f.eixo === eixo) vezes.set(f.tamanho, (vezes.get(f.tamanho) ?? 0) + 1);
    return [...vezes].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 6).map(([px, n]) => `${px} (${n}×)`).join(" · ");
  };
  const alturas = somar("horizontal"), larguras = somar("vertical");
  if (alturas) linhas.push(`Espaços que se repetem na vertical, em px: ${alturas}`);
  if (larguras) linhas.push(`Espaços que se repetem na horizontal, em px: ${larguras}`);

  const desenho = (f: FaixaLisa) => `${f.eixo === "horizontal" ? "y" : "x"} ${f.inicio}–${f.inicio + f.tamanho} (${f.tamanho}) ${f.cor}`;
  const inteiras = m.faixas.filter((f) => !f.trecho).slice(0, 8);
  if (inteiras.length) linhas.push(`Faixas lisas de ponta a ponta: ${inteiras.map(desenho).join(" · ")}`);
  const altura = (f: FaixaLisa) => (f.trecho ? f.trecho.ate - f.trecho.de : 0);
  const colunas = m.faixas.filter((f) => f.trecho && f.eixo === "vertical").sort((a, b) => altura(b) - altura(a)).filter((f, i, todas) => todas.findIndex((o) => o.inicio === f.inicio && o.tamanho === f.tamanho) === i).slice(0, 7);
  if (colunas.length) linhas.push(`Espaços entre colunas e recuos laterais, dos mais altos para os mais baixos: ${colunas.map((f) => `${desenho(f)}, de y ${f.trecho!.de} a ${f.trecho!.ate}`).join(" · ")}`);
  if (m.faixas.length) linhas.push("O espaço vai até a tinta da letra, não até a caixa da CSS: perto de texto, a margem real é um pouco menor. Cor de texto miúdo pode faltar na lista.");
  return linhas.join("\n");
}

/** PNG de uma imagem já reduzida, para quando o arquivo original passa do limite do provedor. */
export function pngDe(p: PixelsImagem): Buffer {
  const linha = p.largura * 4;
  const cru = Buffer.alloc((linha + 1) * p.altura);
  for (let y = 0; y < p.altura; y++) cru.set(p.rgba.subarray(y * linha, (y + 1) * linha), y * (linha + 1) + 1);
  const bloco = (tipo: string, dados: Buffer) => {
    const corpo = Buffer.concat([Buffer.from(tipo, "latin1"), dados]);
    const saida = Buffer.alloc(corpo.length + 8);
    saida.writeUInt32BE(dados.length, 0);
    corpo.copy(saida, 4);
    saida.writeUInt32BE(crc32(corpo), corpo.length + 4);
    return saida;
  };
  const cabecalho = Buffer.alloc(13);
  cabecalho.writeUInt32BE(p.largura, 0);
  cabecalho.writeUInt32BE(p.altura, 4);
  cabecalho.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloco("IHDR", cabecalho), bloco("IDAT", deflateSync(cru)), bloco("IEND", Buffer.alloc(0))]);
}
