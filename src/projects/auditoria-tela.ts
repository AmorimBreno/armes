import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Auditoria determinística de tela (VERI-11a) e linha de base visual entre fases (VERI-12):
 * - `SCRIPT_AUDITORIA_TELA`: script JS puro injetável no DOM para medir contraste WCAG 2.1, overflow horizontal,
 *   alvos clicáveis pequenos, cores literais fora de `var(--...)` em estilos inline, texto cortado e placeholders.
 * - `avaliarMedidasTela`: classifica achados duros vs avisos; sem captura retorna `inconclusive`.
 * - `formatarMedidasTela`: gera bloco compacto `"Medidas"`.
 * - `salvarLinhaBaseVisual`, `carregarLinhaBaseVisual`, `compararLinhaBaseVisual`: linha de base visual por fase (VERI-12).
 */

export interface ContrasteMedido {
  seletor: string;
  texto?: string;
  contraste: number;
  textoGrande: boolean;
  corTexto?: string;
  corFundo?: string;
}

export interface AlvoClicavelMedido {
  seletor: string;
  largura: number;
  altura: number;
  texto?: string;
}

export interface CorLiteralMedida {
  seletor: string;
  propriedade: string;
  valor: string;
}

export interface TextoCortadoMedido {
  seletor: string;
  texto: string;
}

export interface PlaceholderMedido {
  seletor: string;
  trecho: string;
}

export interface MedidasTelaBrutas {
  viewport?: { largura: number; altura: number; touch?: boolean };
  fase?: "esqueleto" | "funcional" | "detalhes" | string;
  overflowHorizontalPx?: number;
  scrollWidth?: number;
  innerWidth?: number;
  contrastes?: ContrasteMedido[];
  alvosPequenos?: AlvoClicavelMedido[];
  coresLiterais?: CorLiteralMedida[];
  textosCortados?: TextoCortadoMedido[];
  placeholders?: PlaceholderMedido[];
  errosConsole?: string[];
  errosRede?: string[];
}

export type RegraTela =
  | "contraste-aa"
  | "overflow-horizontal"
  | "erro-console"
  | "erro-rede"
  | "placeholder"
  | "alvo-clicavel"
  | "cor-literal"
  | "texto-cortado";

export interface AchadoTela {
  regra: RegraTela;
  severidade: "duro" | "aviso";
  detalhe: string;
  seletor?: string;
}

export interface ResultadoAuditoriaTela {
  veredito: "pass" | "fail" | "inconclusive" | "warn";
  resumo: string;
  duros: AchadoTela[];
  avisos: AchadoTela[];
  medidasFormatadas?: string;
}

/** Luminância relativa WCAG 2.1 a partir de canais RGB (0..255). */
export function luminanciaRelativa(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const s = Math.max(0, Math.min(255, c)) / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Razão de contraste WCAG 2.1 entre duas cores RGB (1.0 a 21.0). */
export function contrasteWcag(
  cor1: readonly [number, number, number],
  cor2: readonly [number, number, number],
): number {
  const l1 = luminanciaRelativa(cor1[0], cor1[1], cor1[2]);
  const l2 = luminanciaRelativa(cor2[0], cor2[1], cor2[2]);
  const clara = Math.max(l1, l2);
  const escura = Math.min(l1, l2);
  return Number(((clara + 0.05) / (escura + 0.05)).toFixed(2));
}

/**
 * Script JS puro injetável em contexto de janela/DOM (Playwright / Electron `executeJavaScript`).
 * Retorna um objeto compatível com `MedidasTelaBrutas`.
 */
export const SCRIPT_AUDITORIA_TELA = `(() => {
  function parseRgb(str) {
    if (!str || str === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    const m = /rgba?\\(\\s*(\\d+(?:\\.\\d+)?)\\s*[,\\s]+(\\d+(?:\\.\\d+)?)\\s*[,\\s]+(\\d+(?:\\.\\d+)?)(?:\\s*[,\\/]\\s*(\\d+(?:\\.\\d+)?))?\\s*\\)/i.exec(str);
    if (!m) return null;
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
  }

  function blend(fg, bg) {
    const a = fg.a;
    return {
      r: fg.r * a + bg.r * (1 - a),
      g: fg.g * a + bg.g * (1 - a),
      b: fg.b * a + bg.b * (1 - a),
      a: 1,
    };
  }

  function lum(c) {
    const lin = (v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  }

  function ratio(c1, c2) {
    const l1 = lum(c1);
    const l2 = lum(c2);
    return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
  }

  function fundoEfetivo(el) {
    const camadas = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const bg = parseRgb(getComputedStyle(cur).backgroundColor);
      if (bg && bg.a > 0) {
        camadas.push(bg);
        if (bg.a >= 0.999) break;
      }
      cur = cur.parentElement;
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = camadas.length - 1; i >= 0; i--) {
      base = blend(camadas[i], base);
    }
    return base;
  }

  function seletorCurto(el) {
    const tag = (el.tagName || "el").toLowerCase();
    if (el.id) return tag + "#" + el.id;
    const cls = typeof el.className === "string" ? el.className.trim().split(/\\s+/).filter(Boolean).slice(0, 2).join(".") : "";
    return cls ? tag + "." + cls : tag;
  }

  function visivel(el) {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  const touch = Boolean(
    (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches) ||
      (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0)
  );
  const innerWidth = window.innerWidth || 0;
  const innerHeight = window.innerHeight || 0;
  const scrollWidth = document.documentElement ? document.documentElement.scrollWidth : innerWidth;
  const overflowHorizontalPx = Math.max(0, Math.round(scrollWidth - innerWidth));

  const contrastes = [];
  const alvosPequenos = [];
  const coresLiterais = [];
  const textosCortados = [];
  const placeholders = [];

  const minAlvo = touch ? 44 : 24;
  const placeholderRe = /\\b(?:Lorem ipsum|John Doe|Jane Doe|Exemplo\\s+\\d+|TODO|FIXME)\\b/i;
  const corPropRe = /^(?:color|background|background-color|border-color|fill|stroke)$/i;
  const corLiteralRe = /(?:#[0-9a-f]{3,8}\\b|rgba?\\s*\\(|hsla?\\s*\\()/i;

  const todos = Array.from(document.querySelectorAll("*"));
  for (const el of todos) {
    if (!visivel(el)) continue;
    const cs = getComputedStyle(el);
    const sel = seletorCurto(el);

    // Texto direto no elemento
    let textoDireto = "";
    for (const n of el.childNodes) {
      if (n.nodeType === 3 && n.textContent) textoDireto += n.textContent;
    }
    textoDireto = textoDireto.replace(/\\s+/g, " ").trim();

    if (textoDireto) {
      const fgRaw = parseRgb(cs.color);
      if (fgRaw) {
        const bg = fundoEfetivo(el);
        const fg = fgRaw.a < 1 ? blend(fgRaw, bg) : fgRaw;
        const c = ratio(fg, bg);
        const fontSize = parseFloat(cs.fontSize) || 16;
        const fontWeight = parseInt(cs.fontWeight, 10) || 400;
        const textoGrande = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
        if (c < (textoGrande ? 3.0 : 4.5)) {
          contrastes.push({
            seletor: sel,
            texto: textoDireto.slice(0, 60),
            contraste: c,
            textoGrande,
            corTexto: cs.color,
            corFundo: "rgb(" + Math.round(bg.r) + ", " + Math.round(bg.g) + ", " + Math.round(bg.b) + ")",
          });
        }
      }

      const mPh = placeholderRe.exec(textoDireto);
      if (mPh) {
        placeholders.push({ seletor: sel, trecho: textoDireto.slice(0, 80) });
      }

      const cortadoHoriz = el.scrollWidth > el.clientWidth + 1 && (cs.textOverflow === "ellipsis" || cs.overflowX === "hidden");
      const cortadoVert = el.scrollHeight > el.clientHeight + 2 && cs.overflowY === "hidden";
      const temReticencias = /(?:\\.{3}|\\u2026)$/.test(textoDireto);
      if (cortadoHoriz || cortadoVert || temReticencias) {
        textosCortados.push({ seletor: sel, texto: textoDireto.slice(0, 80) });
      }
    }

    // Cores literais fora de var(--...) em estilos inline
    const inlineStyle = el.getAttribute("style");
    if (inlineStyle) {
      const decls = inlineStyle.split(";");
      for (const d of decls) {
        const idx = d.indexOf(":");
        if (idx === -1) continue;
        const prop = d.slice(0, idx).trim();
        const val = d.slice(idx + 1).trim();
        if (corPropRe.test(prop) && corLiteralRe.test(val) && !/var\\(\\s*--/i.test(val)) {
          coresLiterais.push({ seletor: sel, propriedade: prop, valor: val.slice(0, 60) });
        }
      }
    }
  }

  // Tamanho de alvos clicáveis
  const interativos = document.querySelectorAll('a, button, input, select, textarea, [role="button"], [role="link"], [onclick], [tabindex]:not([tabindex="-1"])');
  for (const el of interativos) {
    if (!visivel(el)) continue;
    const rect = el.getBoundingClientRect();
    const largura = Math.round(rect.width);
    const altura = Math.round(rect.height);
    if (largura < minAlvo || altura < minAlvo) {
      alvosPequenos.push({
        seletor: seletorCurto(el),
        largura,
        altura,
        texto: (el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 40),
      });
    }
  }

  return {
    viewport: { largura: innerWidth, altura: innerHeight, touch },
    overflowHorizontalPx,
    scrollWidth,
    innerWidth,
    contrastes,
    alvosPequenos,
    coresLiterais,
    textosCortados,
    placeholders,
    errosConsole: [],
    errosRede: [],
  };
})();`;

function calcularOverflow(medidas: MedidasTelaBrutas): number {
  if (typeof medidas.overflowHorizontalPx === "number") return medidas.overflowHorizontalPx;
  if (typeof medidas.scrollWidth === "number" && typeof medidas.innerWidth === "number") {
    return Math.max(0, medidas.scrollWidth - medidas.innerWidth);
  }
  return 0;
}

/**
 * Formata um bloco compacto `"Medidas"` resumindo as medições de tela coletadas (VERI-11a).
 */
export function formatarMedidasTela(
  medidas: MedidasTelaBrutas,
  resultado?: Pick<ResultadoAuditoriaTela, "veredito" | "duros" | "avisos">,
): string {
  const vp = medidas.viewport
    ? `${medidas.viewport.largura}x${medidas.viewport.altura}${medidas.viewport.touch ? " (touch)" : ""}`
    : "indefinida";
  const overflow = calcularOverflow(medidas);
  const contrastesFalhos = (medidas.contrastes ?? []).filter(
    (c) => c.contraste < (c.textoGrande ? 3.0 : 4.5),
  );
  const minAlvo = medidas.viewport?.touch ? 44 : 24;
  const alvosPequenos = (medidas.alvosPequenos ?? []).filter(
    (a) => a.largura < minAlvo || a.altura < minAlvo,
  );
  const errosConsole = medidas.errosConsole?.length ?? 0;
  const errosRede = medidas.errosRede?.length ?? 0;
  const coresLiterais = medidas.coresLiterais?.length ?? 0;
  const textosCortados = medidas.textosCortados?.length ?? 0;
  const placeholders = medidas.placeholders?.length ?? 0;

  const linhas = [
    "Medidas",
    `- Viewport: ${vp}${medidas.fase ? ` · fase: ${medidas.fase}` : ""}`,
    `- Overflow horizontal: ${overflow}px`,
    `- Contraste AA abaixo do mínimo: ${contrastesFalhos.length}`,
    `- Erros: console=${errosConsole}, rede=${errosRede}`,
    `- Alvos clicáveis < ${minAlvo}px: ${alvosPequenos.length}`,
    `- Cores literais inline: ${coresLiterais} · textos cortados: ${textosCortados} · placeholders: ${placeholders}`,
  ];

  if (resultado) {
    linhas.push(
      `- Veredito: ${resultado.veredito} (duros=${resultado.duros.length}, avisos=${resultado.avisos.length})`,
    );
  }

  return linhas.join("\n");
}

/**
 * Classifica medições brutas de tela em achados duros (4.1) vs avisos (VERI-11a).
 * Sem ponte de captura (`null`/`undefined`), retorna `{ veredito: "inconclusive", resumo: "sem captura disponível" }`.
 */
export function avaliarMedidasTela(medidas: MedidasTelaBrutas | null | undefined): ResultadoAuditoriaTela {
  if (!medidas) {
    return {
      veredito: "inconclusive",
      resumo: "sem captura disponível",
      duros: [],
      avisos: [],
    };
  }

  const duros: AchadoTela[] = [];
  const avisos: AchadoTela[] = [];

  // 1) Contraste AA (duro: < 4.5 texto normal, < 3.0 texto grande)
  for (const c of medidas.contrastes ?? []) {
    const limiar = c.textoGrande ? 3.0 : 4.5;
    if (c.contraste < limiar) {
      duros.push({
        regra: "contraste-aa",
        severidade: "duro",
        seletor: c.seletor,
        detalhe: `contraste ${c.contraste}:1 abaixo de ${limiar}:1 (${c.textoGrande ? "texto grande" : "texto normal"}) em ${c.seletor}`,
      });
    }
  }

  // 2) Overflow horizontal > 2px na viewport-alvo (duro)
  const overflow = calcularOverflow(medidas);
  if (overflow > 2) {
    duros.push({
      regra: "overflow-horizontal",
      severidade: "duro",
      detalhe: `overflow horizontal de ${overflow}px (> 2px)`,
    });
  }

  // 3) Erros de console e rede (duro)
  for (const err of medidas.errosConsole ?? []) {
    duros.push({
      regra: "erro-console",
      severidade: "duro",
      detalhe: `erro de console: ${err}`,
    });
  }
  for (const err of medidas.errosRede ?? []) {
    duros.push({
      regra: "erro-rede",
      severidade: "duro",
      detalhe: `erro de rede: ${err}`,
    });
  }

  // 4) Placeholder: duro na fase `detalhes`, aviso nas demais fases
  const ehDetalhes = medidas.fase === "detalhes";
  for (const ph of medidas.placeholders ?? []) {
    const achado: AchadoTela = {
      regra: "placeholder",
      severidade: ehDetalhes ? "duro" : "aviso",
      seletor: ph.seletor,
      detalhe: `texto placeholder em ${ph.seletor}: "${ph.trecho}"`,
    };
    if (ehDetalhes) duros.push(achado);
    else avisos.push(achado);
  }

  // 5) Alvos clicáveis pequenos (aviso: < 24px desktop, < 44px touch)
  const minAlvo = medidas.viewport?.touch ? 44 : 24;
  for (const alvo of medidas.alvosPequenos ?? []) {
    if (alvo.largura < minAlvo || alvo.altura < minAlvo) {
      avisos.push({
        regra: "alvo-clicavel",
        severidade: "aviso",
        seletor: alvo.seletor,
        detalhe: `alvo clicável pequeno (${alvo.largura}x${alvo.altura}px < ${minAlvo}px) em ${alvo.seletor}`,
      });
    }
  }

  // 6) Cores literais fora de var(--...) em estilos inline (aviso)
  for (const cor of medidas.coresLiterais ?? []) {
    avisos.push({
      regra: "cor-literal",
      severidade: "aviso",
      seletor: cor.seletor,
      detalhe: `cor literal inline (${cor.propriedade}: ${cor.valor}) fora de var(--...) em ${cor.seletor}`,
    });
  }

  // 7) Textos cortados / reticências (aviso)
  for (const tc of medidas.textosCortados ?? []) {
    avisos.push({
      regra: "texto-cortado",
      severidade: "aviso",
      seletor: tc.seletor,
      detalhe: `texto cortado/reticências em ${tc.seletor}: "${tc.texto}"`,
    });
  }

  const veredito: ResultadoAuditoriaTela["veredito"] =
    duros.length > 0 ? "fail" : avisos.length > 0 ? "warn" : "pass";

  const resumo =
    veredito === "fail"
      ? `auditoria de tela reprovou (${duros.length} achado(s) duro(s), ${avisos.length} aviso(s))`
      : veredito === "warn"
        ? `auditoria de tela passou com ${avisos.length} aviso(s)`
        : "auditoria de tela aprovada sem achados";

  const medidasFormatadas = formatarMedidasTela(medidas, { veredito, duros, avisos });

  return {
    veredito,
    resumo,
    duros,
    avisos,
    medidasFormatadas,
  };
}

// ---------------------------------------------------------------- VERI-12: Linha de base visual entre fases

export interface CaixaElemento {
  seletor: string;
  x: number;
  y: number;
  largura: number;
  altura: number;
}

export interface LinhaBaseVisual {
  fase: string;
  hash: string;
  caixas: CaixaElemento[];
  capturadaEm: number;
}

export interface AchadoDeslocamentoVisual {
  seletor: string;
  deltaPx: number;
  eixos: Array<"x" | "y" | "largura" | "altura">;
  antes: CaixaElemento;
  depois: CaixaElemento;
  detalhe: string;
}

export interface ResultadoComparacaoVisual {
  status: "ok" | "falha" | "inconclusivo";
  achados: AchadoDeslocamentoVisual[];
  motivo?: string;
  hashBase?: string;
  hashAtual?: string;
}

const TOLERANCIA_VISUAL_PADRAO_PX = 4;

function sanitizarNomeFaseVisual(fase: string): string {
  const limpo = String(fase ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return limpo || "fase";
}

function normalizarNumVisual(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function canonizarCaixasVisuais(caixas: readonly CaixaElemento[]): CaixaElemento[] {
  return caixas
    .map((c) => ({
      seletor: String(c.seletor ?? "").trim(),
      x: normalizarNumVisual(c.x),
      y: normalizarNumVisual(c.y),
      largura: normalizarNumVisual(c.largura),
      altura: normalizarNumVisual(c.altura),
    }))
    .filter((c) => c.seletor.length > 0)
    .sort(
      (a, b) =>
        a.seletor.localeCompare(b.seletor) ||
        a.x - b.x ||
        a.y - b.y ||
        a.largura - b.largura ||
        a.altura - b.altura,
    );
}

function hashCaixasVisuais(caixasCanon: readonly CaixaElemento[]): string {
  return createHash("sha256").update(JSON.stringify(caixasCanon)).digest("hex");
}

function caminhoLinhaBaseVisual(dirProjeto: string, fase: string): string {
  return join(dirProjeto, ".armes", "visual-baseline", `${sanitizarNomeFaseVisual(fase)}.json`);
}

/**
 * Grava a linha de base visual de uma fase aprovada em `.armes/visual-baseline/<fase-sanitizada>.json`
 * com hash SHA-256 canônico das caixas de elementos principais (VERI-12).
 */
export function salvarLinhaBaseVisual(
  dirProjeto: string,
  fase: string,
  caixas: CaixaElemento[],
): LinhaBaseVisual {
  const caixasCanon = canonizarCaixasVisuais(caixas);
  const base: LinhaBaseVisual = {
    fase: String(fase ?? "").trim() || sanitizarNomeFaseVisual(fase),
    hash: hashCaixasVisuais(caixasCanon),
    caixas: caixasCanon,
    capturadaEm: Date.now(),
  };
  const dir = join(dirProjeto, ".armes", "visual-baseline");
  mkdirSync(dir, { recursive: true });
  writeFileSync(caminhoLinhaBaseVisual(dirProjeto, fase), `${JSON.stringify(base, null, 2)}\n`, "utf8");
  return base;
}

/** Carrega a linha de base visual salva para `fase`, ou `null` quando inexistente ou inválida (VERI-12). */
export function carregarLinhaBaseVisual(dirProjeto: string, fase: string): LinhaBaseVisual | null {
  const arq = caminhoLinhaBaseVisual(dirProjeto, fase);
  if (!existsSync(arq)) return null;
  try {
    const raw = JSON.parse(readFileSync(arq, "utf8")) as Partial<LinhaBaseVisual> | null;
    if (!raw || typeof raw !== "object" || typeof raw.hash !== "string" || !Array.isArray(raw.caixas)) {
      return null;
    }
    const caixas = canonizarCaixasVisuais(raw.caixas as CaixaElemento[]);
    return {
      fase: typeof raw.fase === "string" && raw.fase.trim() ? raw.fase.trim() : sanitizarNomeFaseVisual(fase),
      hash: raw.hash,
      caixas,
      capturadaEm: typeof raw.capturadaEm === "number" ? raw.capturadaEm : 0,
    };
  } catch {
    return null;
  }
}

/**
 * Compara a captura atual contra a linha de base visual anterior (VERI-12):
 * - Sem `base`: retorna `{ status: "inconclusivo", achados: [], motivo: "sem linha de base visual anterior" }`.
 * - Se `faseAlteraLayout === true`: não acusa deslocamentos de layout (`status: "ok"`).
 * - Se `faseAlteraLayout !== true` (ex.: `animacoes-ui`, `detalhes`): acusa qualquer elemento cujo `x`, `y`,
 *   `largura` ou `altura` deslocou acima de `toleranciaPx` (padrão 4px).
 * - Mesma tela capturada duas vezes: `{ status: "ok", achados: [] }`.
 */
export function compararLinhaBaseVisual(
  base: LinhaBaseVisual | null,
  atual: CaixaElemento[],
  opts?: { faseAlteraLayout?: boolean; toleranciaPx?: number },
): ResultadoComparacaoVisual {
  if (!base) {
    return {
      status: "inconclusivo",
      achados: [],
      motivo: "sem linha de base visual anterior",
    };
  }

  const atualCanon = canonizarCaixasVisuais(atual);
  const hashAtual = hashCaixasVisuais(atualCanon);

  if (opts?.faseAlteraLayout === true) {
    return {
      status: "ok",
      achados: [],
      motivo: "fase altera layout; deslocamento não acusado",
      hashBase: base.hash,
      hashAtual,
    };
  }

  if (hashAtual === base.hash) {
    return {
      status: "ok",
      achados: [],
      hashBase: base.hash,
      hashAtual,
    };
  }

  const tolerancia =
    opts?.toleranciaPx !== undefined && Number.isFinite(opts.toleranciaPx) && opts.toleranciaPx >= 0
      ? opts.toleranciaPx
      : TOLERANCIA_VISUAL_PADRAO_PX;

  const porSeletorBase = new Map<string, CaixaElemento[]>();
  for (const c of canonizarCaixasVisuais(base.caixas)) {
    const lista = porSeletorBase.get(c.seletor);
    if (lista) lista.push(c);
    else porSeletorBase.set(c.seletor, [c]);
  }

  const porSeletorAtual = new Map<string, CaixaElemento[]>();
  for (const c of atualCanon) {
    const lista = porSeletorAtual.get(c.seletor);
    if (lista) lista.push(c);
    else porSeletorAtual.set(c.seletor, [c]);
  }

  const achados: AchadoDeslocamentoVisual[] = [];
  for (const [seletor, listaBase] of porSeletorBase) {
    const listaAtual = porSeletorAtual.get(seletor);
    if (!listaAtual?.length) continue;
    const pares = Math.min(listaBase.length, listaAtual.length);
    for (let i = 0; i < pares; i++) {
      const antes = listaBase[i];
      const depois = listaAtual[i];
      const dx = Math.abs(depois.x - antes.x);
      const dy = Math.abs(depois.y - antes.y);
      const dw = Math.abs(depois.largura - antes.largura);
      const dh = Math.abs(depois.altura - antes.altura);
      const eixos: Array<"x" | "y" | "largura" | "altura"> = [];
      if (dx > tolerancia) eixos.push("x");
      if (dy > tolerancia) eixos.push("y");
      if (dw > tolerancia) eixos.push("largura");
      if (dh > tolerancia) eixos.push("altura");
      if (eixos.length > 0) {
        const deltaPx = normalizarNumVisual(Math.max(dx, dy, dw, dh));
        achados.push({
          seletor,
          deltaPx,
          eixos,
          antes,
          depois,
          detalhe: `elemento ${seletor} deslocou ${deltaPx}px (${eixos.join(", ")}) além da tolerância de ${tolerancia}px`,
        });
      }
    }
  }

  if (achados.length > 0) {
    return {
      status: "falha",
      achados,
      motivo: `${achados.length} elemento(s) deslocado(s) acima de ${tolerancia}px`,
      hashBase: base.hash,
      hashAtual,
    };
  }

  return {
    status: "ok",
    achados: [],
    hashBase: base.hash,
    hashAtual,
  };
}
