import type { TipoProjeto } from "./bancada.js";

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

/**
 * Bancadas sugeridas `[nome, icone, definicao]` para o conjunto de plataformas escolhido.
 * - Começa com `["Produto", "compass", "produto"]` quando `incluirProduto` é true (padrão).
 * - Plataformas visuais incluem `Front-end` (ou `Interface` se a única plataforma visual for `mobile`, sempre mapeando
 *   para `front-end` com suporte a Design System compartilhado), `Banco de dados` e `API` (mais `Publicação` quando inclui `mobile`).
 * - `hardware` inclui `Esquemático`, `Placa` e `Firmware`.
 * - Lista vazia (criação "ideia primeiro"): sugere só `Produto` (ou `Produto` + `Front-end` se `incluirProduto === false`).
 */
export function bancadasParaPlataformas(
  plataformas: readonly PlataformaProjeto[],
  opts?: { incluirProduto?: boolean },
): [string, string, string][] {
  const unicas = normalizarPlataformas(plataformas);
  const incluirProduto = opts?.incluirProduto ?? true;

  if (unicas.length === 0) {
    return incluirProduto === false
      ? [
          ["Produto", "compass", "produto"],
          ["Front-end", "layout", "front-end"],
        ]
      : [["Produto", "compass", "produto"]];
  }

  const out: [string, string, string][] = [];
  if (incluirProduto) out.push(["Produto", "compass", "produto"]);

  const visuais = unicas.filter(ehPlataformaVisual);
  if (visuais.length > 0) {
    const soMobile = visuais.length === 1 && visuais[0] === "mobile";
    out.push([soMobile ? "Interface" : "Front-end", "layout", "front-end"]);
    out.push(["Banco de dados", "database", "banco-de-dados"]);
    out.push(["API", "api", "api"]);
    if (unicas.includes("mobile")) out.push(["Publicação", "cloud", "publicacao"]);
  }

  if (unicas.includes("hardware")) {
    out.push(["Esquemático", "file", "esquematico"]);
    out.push(["Placa", "server", "placa"]);
    out.push(["Firmware", "code", "firmware"]);
  }

  return out;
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

/**
 * Texto claro para os prompts das fases visuais (Front-end / Produto): informa quais plataformas o produto tem,
 * quais viewports capturar/validar, se precisa de layout responsivo e se o Design System é compartilhado.
 */
export function regraPlataformasTexto(plataformas: readonly PlataformaProjeto[]): string {
  const unicas = normalizarPlataformas(plataformas);
  if (unicas.length === 0) {
    return "Plataformas: ainda não definidas. Descubra e confirme com o usuário em quais plataformas o produto vai rodar (Web para computador, Web responsivo, Celular, Desktop instalável ou Hardware) antes de fixar layout e tamanhos de tela.";
  }

  const nomes = unicas.map((p) => PLATAFORMAS_META[p].rotulo);
  const visuais = unicas.filter(ehPlataformaVisual);
  const temHardware = unicas.includes("hardware");

  if (visuais.length === 0 && temHardware) {
    return "Plataforma: Hardware. O produto não possui interface web ou mobile declarada; não gere telas nem capturas visuais, salvo se o usuário adicionar uma plataforma com interface.";
  }

  const vps = viewportsDasPlataformas(unicas);
  const vpTxt = vps.map((v) => `${v.nome} (${v.largura}×${v.altura})`).join(", ");
  const resp = requerResponsivo(unicas);
  const dsCompartilhado = temDesignSystemCompartilhado(unicas);

  const partes: string[] = [];
  partes.push(`Plataformas do produto: ${nomes.join(", ")}.`);

  if (vpTxt) {
    partes.push(`Viewports de referência para desenho e captura: ${vpTxt}.`);
  }

  if (dsCompartilhado) {
    partes.push(
      "Design System compartilhado: use o mesmo plano de Design System (`plano/design-system.md` e tokens de cor, tipografia, espaçamento, raios e componentes) em todas as plataformas visuais, adaptando apenas navegação, densidade e ergonomia a cada tela.",
    );
  }

  if (resp) {
    partes.push(
      "Responsividade obrigatória: o layout e os componentes precisam se adaptar bem entre telas grandes e telas de celular, sem quebra nem rolagem horizontal; capture e valide os tamanhos de referência.",
    );
  } else if (visuais.length === 1 && visuais[0] === "mobile") {
    partes.push(
      "Foco em celular: desenhe os artefatos e capture as telas em tamanho de celular; não crie versão de computador, a menos que o usuário adicione outra plataforma.",
    );
  } else if (visuais.length === 1 && visuais[0] === "web-desktop") {
    partes.push(
      "Plataforma: WEB, para a tela de computador. Desenhe os artefatos e capture as telas só em desktop. Não faça versão, amostra nem captura de celular, a menos que o usuário peça ou mude para web responsivo/multiplataforma.",
    );
  } else if (visuais.length === 1 && visuais[0] === "desktop") {
    partes.push(
      "Foco em aplicativo desktop: desenhe os artefatos e capture as telas só em desktop; não crie versão de celular, a menos que o usuário adicione outra plataforma.",
    );
  }

  if (temHardware) {
    partes.push("O produto também inclui componente de hardware; considere estados de conexão, leitura ou controle do dispositivo onde o plano pedir.");
  }

  return partes.join(" ");
}
