import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { ExtraTool } from "../core/session.js";
import { criarMapaCodigo, normalizarRel } from "./index.js";

/**
 * CONT-18: Ferramenta `mapa` (esboco | def | quem_usa | afetados) e resumo compacto `<mapa_projeto>`.
 *
 * Regras:
 * - Saída tersa `arquivo:linha rótulo`.
 * - Nome ambíguo devolve TODAS as candidatas.
 * - `quem_usa` inclui também linhas encontradas apenas pela busca textual (`[texto]`).
 * - Ausência de resultado SEMPRE retorna `"desconhecido"` (nunca `"nenhum uso"`).
 */

export type AcaoMapa = "esboco" | "def" | "quem_usa" | "afetados";

export const RESUMO_MAPA_MAX_CHARS = 1500;
const MAX_LINHAS_ESBOCO = 80;
const MAX_LINHAS_AST_REFS = 80;
const MAX_LINHAS_TEXTO_REFS = 40;
const MAX_LINHAS_AFETADOS = 80;

const asStr = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

function compararTexto(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Cria a ferramenta extra `mapa` (somente leitura) para agentes com ferramentas. */
export function ferramentaMapa(dirProjeto: string): ExtraTool {
  return {
    tool: {
      name: "mapa",
      description:
        "Consulta estrutural do código (TypeScript/JavaScript) combinada com busca textual. " +
        "Ações: `esboco` (declarações de topo de um arquivo/pasta ou do projeto), `def` (todas as definições candidatas de um símbolo), " +
        "`quem_usa` (referências AST + linhas achadas só por busca textual marcadas com `[texto]`), `afetados` (arquivos dependentes até N níveis). " +
        "Saída tersa no formato `arquivo:linha rótulo`. Quando nada é encontrado, retorna `desconhecido` (não conclua ausência de uso sem conferir).",
      parameters: {
        type: "object",
        properties: {
          acao: {
            type: "string",
            enum: ["esboco", "def", "quem_usa", "afetados"],
            description: "Operação estrutural a executar.",
          },
          alvo: {
            type: "string",
            description:
              "Nome do símbolo (para `def`/`quem_usa`), caminho relativo (opcional em `esboco`), ou arquivo/símbolo (ou lista separada por vírgula para `afetados`).",
          },
          arquivo: {
            type: "string",
            description:
              "Caminho relativo opcional para restringir ou desambiguar a consulta (ex.: arquivo em `esboco`, `def` ou `quem_usa`).",
          },
          profundidade: {
            type: "number",
            description: "Profundidade máxima da travessia reversa em `afetados` (padrão 2, máximo 5).",
          },
        },
        required: ["acao"],
      } as never,
    },
    run: async (args) => {
      const acao = asStr(args.acao) as AcaoMapa;
      const alvo = asStr(args.alvo);
      const arquivo = asStr(args.arquivo) || undefined;
      const mapa = criarMapaCodigo(dirProjeto);

      if (acao === "esboco") {
        const caminho = arquivo || alvo || undefined;
        const itens = mapa.esboco(caminho, { limite: MAX_LINHAS_ESBOCO + 1 });
        if (!itens.length) return "desconhecido";
        if (itens.length > MAX_LINHAS_ESBOCO) {
          return `${itens
            .slice(0, MAX_LINHAS_ESBOCO)
            .map((i) => i.terso)
            .join("\n")}\n… (+mais declarações; informe 'arquivo' para focar)`;
        }
        return itens.map((i) => i.terso).join("\n");
      }

      if (acao === "def") {
        if (!alvo) return "desconhecido";
        const defs = mapa.def(alvo, arquivo);
        if (!defs.length) return "desconhecido";
        return defs.map((d) => d.terso).join("\n");
      }

      if (acao === "quem_usa") {
        if (!alvo) return "desconhecido";
        const refs = mapa.quemUsa(alvo, arquivo);
        if (!refs.length) return "desconhecido";
        const ast = refs.filter((r) => !r.somenteTexto);
        const txt = refs.filter((r) => r.somenteTexto);
        const linhas: string[] = [];
        for (const r of ast.slice(0, MAX_LINHAS_AST_REFS)) linhas.push(r.terso);
        if (ast.length > MAX_LINHAS_AST_REFS) {
          linhas.push(`… (+${ast.length - MAX_LINHAS_AST_REFS} referências AST omitidas)`);
        }
        for (const r of txt.slice(0, MAX_LINHAS_TEXTO_REFS)) linhas.push(r.terso);
        if (txt.length > MAX_LINHAS_TEXTO_REFS) {
          linhas.push(`… (+${txt.length - MAX_LINHAS_TEXTO_REFS} referências textuais omitidas)`);
        }
        return linhas.join("\n");
      }

      if (acao === "afetados") {
        const brutos = [
          ...alvo.split(/[,\n]/),
          ...(arquivo ? arquivo.split(/[,\n]/) : []),
        ]
          .map((s) => s.trim())
          .filter(Boolean);
        if (!brutos.length) return "desconhecido";
        const prof =
          typeof args.profundidade === "number" && Number.isFinite(args.profundidade)
            ? Math.max(1, Math.min(5, Math.floor(args.profundidade)))
            : 2;
        const res = mapa.afetados(brutos, prof);
        if (!res.itens.length) return "desconhecido";
        const linhas = res.itens.slice(0, MAX_LINHAS_AFETADOS).map((i) => i.terso);
        if (res.itens.length > MAX_LINHAS_AFETADOS) {
          linhas.push(`… (+${res.itens.length - MAX_LINHAS_AFETADOS} arquivos afetados)`);
        }
        return linhas.join("\n");
      }

      return `erro: acao inválida "${String(args.acao ?? "")}" (use esboco, def, quem_usa ou afetados)`;
    },
  };
}

const NOMES_ENTRADA = new Set([
  "index.ts",
  "index.tsx",
  "index.js",
  "main.ts",
  "main.tsx",
  "main.js",
  "cli.ts",
  "cli.js",
  "server.ts",
  "server.js",
  "app.ts",
  "app.tsx",
  "app.js",
]);

function detectarEntradas(dirProjeto: string, arquivosCodigo: string[]): string[] {
  const codigoSet = new Set(arquivosCodigo);
  const encontradas: string[] = [];
  const add = (rel: string) => {
    const n = normalizarRel(rel);
    if (n && codigoSet.has(n) && !encontradas.includes(n)) encontradas.push(n);
  };

  // 1. Inspeciona package.json (main, bin, scripts com tsx/node)
  const pkgPath = join(dirProjeto, "package.json");
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
        main?: unknown;
        bin?: unknown;
        scripts?: Record<string, unknown>;
      };
      const tentarCaminho = (raw: string) => {
        const norm = normalizarRel(raw);
        if (codigoSet.has(norm)) return add(norm);
        // `dist/electron/main.js` -> `electron/main.ts`
        const semDist = norm.replace(/^(?:dist|build)\//, "");
        const stem = semDist.replace(/\.[cm]?js$/, "");
        for (const ext of [".ts", ".tsx", ".mts", ".js"]) {
          if (codigoSet.has(`${stem}${ext}`)) {
            add(`${stem}${ext}`);
            return;
          }
        }
      };
      if (typeof pkg.main === "string") tentarCaminho(pkg.main);
      if (typeof pkg.bin === "string") tentarCaminho(pkg.bin);
      else if (pkg.bin && typeof pkg.bin === "object") {
        for (const v of Object.values(pkg.bin as Record<string, unknown>)) {
          if (typeof v === "string") tentarCaminho(v);
        }
      }
      if (pkg.scripts && typeof pkg.scripts === "object") {
        for (const cmd of Object.values(pkg.scripts)) {
          if (typeof cmd !== "string") continue;
          for (const m of cmd.matchAll(/(?:^|\s)((?:src|electron|ui|app|bin)[\\/][\w./-]+\.(?:[cm]?[jt]sx?))/g)) {
            tentarCaminho(m[1]);
          }
        }
      }
    } catch {
      /* package.json ilegível */
    }
  }

  // 2. Pontos de entrada convencionais de topo ou 1º/2º nível
  for (const arq of arquivosCodigo) {
    const segs = arq.split("/");
    if (segs[0] === "test" || segs[0] === "tests" || segs[0] === "__tests__") continue;
    const base = basename(arq).toLowerCase();
    if (segs.length <= 3 && NOMES_ENTRADA.has(base)) {
      add(arq);
    }
  }

  return encontradas.sort(compararTexto);
}

function moduloDoArquivo(rel: string): string {
  const dir = dirname(rel);
  if (dir === ".") return ".";
  const segs = dir.split("/");
  return segs.length >= 2 ? `${segs[0]}/${segs[1]}` : segs[0];
}

/**
 * Gera bloco compacto `<mapa_projeto>...</mapa_projeto>` respeitando estritamente `<= maxChars`
 * (padrão 1.500 caracteres), listando pontos de entrada, principais pastas/módulos e hubs.
 */
export function resumoMapaProjeto(dirProjeto: string, maxChars = RESUMO_MAPA_MAX_CHARS): string {
  const limite = Math.max(0, Math.floor(maxChars));
  if (limite === 0) return "";

  const abre = "<mapa_projeto>\n";
  const fecha = "\n</mapa_projeto>";
  const overhead = abre.length + fecha.length;
  if (limite <= overhead) {
    return `${abre.trimEnd()}${fecha.trimStart()}`.slice(0, limite);
  }

  const mapa = criarMapaCodigo(dirProjeto);
  const todos = mapa.arquivosCodigo();
  const semTestes = todos.filter((f) => !/(?:^|\/)(?:test|tests|__tests__|spec|specs)(?:\/|$)|\.(?:test|spec)\.[^/]+$/i.test(f));
  const arqs = semTestes.length ? semTestes : todos;

  if (!arqs.length) {
    const vazio = `${abre}desconhecido${fecha}`;
    return vazio.length <= limite ? vazio : vazio.slice(0, limite);
  }

  const grafo = mapa.grafoImports();
  const entradas = detectarEntradas(dirProjeto, arqs);

  // Agrupa por pasta/módulo principal
  const porModulo = new Map<string, string[]>();
  for (const arq of arqs) {
    const mod = moduloDoArquivo(arq);
    const list = porModulo.get(mod) ?? [];
    list.push(arq);
    porModulo.set(mod, list);
  }

  const modulosOrdenados = [...porModulo.entries()].sort(
    (a, b) => b[1].length - a[1].length || compararTexto(a[0], b[0]),
  );

  // Hubs mais importados
  const hubs = arqs
    .map((f) => ({ arquivo: f, usos: (grafo.porDestino.get(f) ?? []).length }))
    .filter((h) => h.usos > 0)
    .sort((a, b) => b.usos - a.usos || compararTexto(a.arquivo, b.arquivo))
    .slice(0, 6);

  const linhasCandidatas: string[] = [];
  linhasCandidatas.push(
    `arquivos: ${arqs.length} código${todos.length > arqs.length ? ` (+${todos.length - arqs.length} teste)` : ""}`,
  );
  if (entradas.length) {
    linhasCandidatas.push(`entradas: ${entradas.slice(0, 8).join(", ")}`);
  }
  if (hubs.length) {
    linhasCandidatas.push(`hubs: ${hubs.map((h) => `${h.arquivo}(${h.usos})`).join(", ")}`);
  }
  if (modulosOrdenados.length) {
    linhasCandidatas.push("modulos:");
    for (const [mod, lista] of modulosOrdenados) {
      // Principais símbolos exportados representativos do módulo (até 3)
      const simbolos: string[] = [];
      for (const arq of lista.slice(0, 4)) {
        for (const it of mapa.esboco(arq, { limite: 4 })) {
          if (it.exportado && it.nome !== "default" && !simbolos.includes(it.nome)) {
            simbolos.push(it.nome);
            if (simbolos.length >= 3) break;
          }
        }
        if (simbolos.length >= 3) break;
      }
      const suf = simbolos.length ? ` — ${simbolos.join(", ")}` : "";
      linhasCandidatas.push(`- ${mod} (${lista.length})${suf}`);
    }
  }

  const orcamentoCorpo = limite - overhead;
  const aceitas: string[] = [];
  let usado = 0;

  for (const linha of linhasCandidatas) {
    const extra = (aceitas.length ? 1 : 0) + linha.length;
    if (usado + extra <= orcamentoCorpo) {
      aceitas.push(linha);
      usado += extra;
    } else if (!aceitas.length) {
      // Nem a primeira linha coube inteira: recorta preservando as tags
      aceitas.push(linha.slice(0, Math.max(0, orcamentoCorpo)));
      break;
    } else {
      break;
    }
  }

  const resultado = `${abre}${aceitas.join("\n")}${fecha}`;
  return resultado.length <= limite ? resultado : resultado.slice(0, limite);
}
