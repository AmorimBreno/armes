export const TIPOS_PROJETO = ["web", "mobile", "hardware"] as const;
export type TipoProjeto = (typeof TIPOS_PROJETO)[number];

/**
 * Plataformas evolutivas de um projeto (Onda 1 — Projetos Multiplataforma + Design System compartilhado).
 *
 * Um projeto pode nascer "ideia primeiro" (sem plataformas definidas ainda: `[]`), escolher uma plataforma
 * específica ou combinar várias (ex.: `web-desktop` + `mobile`, `desktop` + `mobile`, `web-responsivo` + `hardware`).
 * Quando há 2 ou mais plataformas visuais, o mesmo Design System (`plano/design-system.md` e tokens) atende todas.
 */

export const PLATAFORMAS_PROJETO = ["web-desktop", "web-responsivo", "mobile", "desktop", "hardware"] as const;
export type PlataformaProjeto = (typeof PLATAFORMAS_PROJETO)[number];

export const PLATAFORMAS_VISUAIS: readonly PlataformaProjeto[] = [
  "web-desktop",
  "web-responsivo",
  "mobile",
  "desktop",
] as const;

export type TamanhoCapturaRef = "desktop" | "tablet" | "celular";

export interface ViewportReferencia {
  nome: string;
  largura: number;
  altura: number;
  tamanhoCaptura: TamanhoCapturaRef;
}

export interface PlataformaMeta {
  id: PlataformaProjeto;
  rotulo: string;
  descricao: string;
  icone: string;
  viewports: ViewportReferencia[];
  responsivo: boolean;
  visual: boolean;
}

export const PLATAFORMAS_META: Record<PlataformaProjeto, PlataformaMeta> = {
  "web-desktop": {
    id: "web-desktop",
    rotulo: "Web (computador)",
    descricao: "Aplicação web voltada para telas de computador.",
    icone: "monitor",
    viewports: [{ nome: "Desktop", largura: 1440, altura: 900, tamanhoCaptura: "desktop" }],
    responsivo: false,
    visual: true,
  },
  "web-responsivo": {
    id: "web-responsivo",
    rotulo: "Web responsivo",
    descricao: "Aplicação web adaptada para computador, tablet e celular.",
    icone: "layout",
    viewports: [
      { nome: "Desktop", largura: 1440, altura: 900, tamanhoCaptura: "desktop" },
      { nome: "Tablet", largura: 834, altura: 1112, tamanhoCaptura: "tablet" },
      { nome: "Celular", largura: 390, altura: 844, tamanhoCaptura: "celular" },
    ],
    responsivo: true,
    visual: true,
  },
  mobile: {
    id: "mobile",
    rotulo: "Celular (mobile)",
    descricao: "Aplicativo para celular (iOS e Android).",
    icone: "smartphone",
    viewports: [{ nome: "Celular", largura: 390, altura: 844, tamanhoCaptura: "celular" }],
    responsivo: false,
    visual: true,
  },
  desktop: {
    id: "desktop",
    rotulo: "Desktop (instalável)",
    descricao: "Aplicativo instalado em computador (Windows, macOS ou Linux).",
    icone: "laptop",
    viewports: [{ nome: "Desktop", largura: 1440, altura: 900, tamanhoCaptura: "desktop" }],
    responsivo: false,
    visual: true,
  },
  hardware: {
    id: "hardware",
    rotulo: "Hardware",
    descricao: "Projeto eletrônico com esquemático, placa (PCB) e firmware.",
    icone: "cpu",
    viewports: [],
    responsivo: false,
    visual: false,
  },
};

const SET_PLATAFORMAS = new Set<string>(PLATAFORMAS_PROJETO);
const SET_VISUAIS = new Set<PlataformaProjeto>(PLATAFORMAS_VISUAIS);

export function ehPlataformaProjeto(v: unknown): v is PlataformaProjeto {
  return typeof v === "string" && SET_PLATAFORMAS.has(v);
}

export function ehPlataformaVisual(p: PlataformaProjeto): boolean {
  return SET_VISUAIS.has(p);
}

/** Converte um `TipoProjeto` legado/primário para a lista inicial de plataformas. */
export function plataformasDoTipo(kind: TipoProjeto): PlataformaProjeto[] {
  if (kind === "mobile") return ["mobile"];
  if (kind === "hardware") return ["hardware"];
  return ["web-desktop"];
}

/** Deriva o `TipoProjeto` primário para compatibilidade com o campo `kind`. */
export function tipoPrimarioDasPlataformas(plataformas: readonly PlataformaProjeto[]): TipoProjeto {
  const unicas = normalizarPlataformas(plataformas);
  if (unicas.length > 0 && unicas.every((p) => p === "hardware")) return "hardware";
  if (unicas.length > 0 && unicas.every((p) => p === "mobile")) return "mobile";
  return "web";
}

/**
 * Normaliza entrada de plataformas:
 * - aceita `[]` explícito (criação "ideia primeiro" sem plataforma escolhida ainda);
 * - valida cada valor contra `PLATAFORMAS_PROJETO`;
 * - remove duplicados preservando a ordem;
 * - aplica `fallbackKind` quando `input` é ausente (`undefined`/`null`) ou contém apenas valores inválidos.
 */
export function normalizarPlataformas(input: unknown, fallbackKind?: TipoProjeto): PlataformaProjeto[] {
  if (Array.isArray(input)) {
    if (input.length === 0) return [];
    const out: PlataformaProjeto[] = [];
    const seen = new Set<PlataformaProjeto>();
    for (const item of input) {
      if (typeof item !== "string") continue;
      const norm = item.trim().toLowerCase();
      if (!ehPlataformaProjeto(norm) || seen.has(norm)) continue;
      seen.add(norm);
      out.push(norm);
    }
    if (out.length > 0) return out;
    return fallbackKind ? plataformasDoTipo(fallbackKind) : [];
  }
  if (typeof input === "string") {
    const norm = input.trim().toLowerCase();
    if (ehPlataformaProjeto(norm)) return [norm];
  }
  return fallbackKind ? plataformasDoTipo(fallbackKind) : [];
}

/** Indica se o produto exige adaptação responsiva (por ser `web-responsivo` ou combinar tela grande com `mobile`). */
export function requerResponsivo(plataformas: readonly PlataformaProjeto[]): boolean {
  const unicas = normalizarPlataformas(plataformas);
  if (unicas.includes("web-responsivo")) return true;
  const temGrande = unicas.includes("web-desktop") || unicas.includes("desktop");
  return temGrande && unicas.includes("mobile");
}

/** Indica se 2 ou mais plataformas visuais compartilham o mesmo Design System (`plano/design-system.md` / tokens). */
export function temDesignSystemCompartilhado(plataformas: readonly PlataformaProjeto[]): boolean {
  const visuais = normalizarPlataformas(plataformas).filter(ehPlataformaVisual);
  return visuais.length >= 2;
}

/** Lista viewports únicos de referência para captura/auditoria das plataformas informadas. */
export function viewportsDasPlataformas(plataformas: readonly PlataformaProjeto[]): ViewportReferencia[] {
  const unicas = normalizarPlataformas(plataformas);
  const seen = new Set<string>();
  const out: ViewportReferencia[] = [];
  for (const p of unicas) {
    for (const vp of PLATAFORMAS_META[p].viewports) {
      const key = `${vp.largura}x${vp.altura}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(vp);
    }
  }
  return out;
}
