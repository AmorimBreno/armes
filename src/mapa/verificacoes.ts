import { dirname, extname, relative, resolve } from "node:path";
import { matchWritePath } from "../agent/permissions.js";
import { parseDiffUnificado, type ArquivoDiff } from "../core/loop/escopo.js";
import {
  criarMapaCodigo,
  EXTENSOES_CODIGO,
  normalizarRel,
  type ArestaImport,
  type GrafoImports,
  type MapaCodigo,
} from "./index.js";

/**
 * CONT-19: Verificações estáticas do mapa do código no diff e escalada entre bancadas.
 *
 * Detecta:
 * 1. `import_nao_resolvido`: import local em arquivo alterado que não resolve para arquivo existente;
 * 2. `export_ausente_no_alvo`: import nomeado `{ X }` cujo alvo não exporta `X` (nem via `export *`);
 * 3. `ciclo_novo`: ciclo de imports envolvendo algum arquivo alterado;
 * 4. `export_removido_usado`: símbolo exportado removido nas linhas `-` do `diffTexto` ainda usado em outro arquivo;
 * 5. `afetados_outra_bancada`: travessia reversa até 2 níveis para identificar bancadas donas fora do `gravarEmAtual`.
 *
 * Padrão (PLANO-FLUXO-DESENVOLVIMENTO.md): aviso direto (`bloqueante: false`); bloquear é `[MEDIR]`.
 */

export type TipoAchadoMapa =
  | "import_nao_resolvido"
  | "export_ausente_no_alvo"
  | "ciclo_novo"
  | "export_removido_usado"
  | "afetados_outra_bancada";

export interface AchadoMapa {
  tipo: TipoAchadoMapa;
  severidade: "aviso" | "erro";
  bloqueante: boolean;
  arquivo: string;
  linha?: number;
  simbolo?: string;
  alvo?: string;
  bancadaAfetada?: string;
  arquivosRelacionados?: string[];
  detalhe: string;
}

export interface EscaladaBancada {
  bancada: string;
  arquivosAfetados: string[];
  motivo: string;
}

export interface RelatorioMapa {
  /** `true` quando não há nenhum achado. */
  ok: boolean;
  /** `true` apenas quando há achado marcado como bloqueante. */
  bloqueante: boolean;
  achados: AchadoMapa[];
  /** IDs ordenados das outras bancadas que precisam ser marcadas como desatualizadas. */
  bancadasDesatualizadas: string[];
  escaladas: EscaladaBancada[];
  resumo: string;
}

export interface BancadaEscopoMapa {
  id: string;
  gravarEm: string[];
}

export interface OpcoesVerificacaoMapa {
  dirProjeto: string;
  arquivosAlterados: string[];
  diffTexto?: string;
  bancadaAtual?: string;
  gravarEmAtual?: string[];
  bancadas?: BancadaEscopoMapa[];
  profundidadeAfetados?: number;
  /** Padrão `false` (CONT-19: aviso direto; bloquear é [MEDIR]). */
  bloquear?: boolean;
}

function compararTexto(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function ehCodigoRel(rel: string): boolean {
  return EXTENSOES_CODIGO.has(extname(rel).toLowerCase());
}

function extrairNomesDeChavesExport(conteudo: string): string[] {
  const nomes: string[] = [];
  for (const parte of conteudo.split(",")) {
    const limpa = parte.replace(/\/\*.*?\*\//g, "").replace(/^\s*type\s+/, "").trim();
    if (!limpa) continue;
    const mAs = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(limpa);
    if (mAs) {
      if (mAs[2] !== "default") nomes.push(mAs[2]);
    } else if (/^[A-Za-z_$][\w$]*$/.test(limpa)) {
      if (limpa !== "default") nomes.push(limpa);
    }
  }
  return nomes;
}

/** Extrai nomes de símbolos exportados presentes nas linhas `-` de um arquivo no diff. */
function extrairExportsRemovidosNoDiff(arq: ArquivoDiff): string[] {
  const nomes = new Set<string>();
  const reDecl =
    /^\s*export\s+(?:declare\s+)?(?:(?:async\s+)?function|abstract\s+class|class|interface|type|(?:const\s+)?enum|namespace|module|const|let|var)\s+([A-Za-z_$][\w$]*)/;
  const reDestruct = /^\s*export\s+(?:const|let|var)\s*\{([^}]+)\}/;
  const reNamed = /^\s*export\s+(?:type\s+)?\{([^}]+)\}/;

  for (const hunk of arq.hunks) {
    for (const l of hunk.linhas) {
      if (l.tipo !== "-") continue;
      const t = l.texto;
      const m1 = reDecl.exec(t);
      if (m1) {
        nomes.add(m1[1]);
        continue;
      }
      const m2 = reDestruct.exec(t);
      if (m2) {
        for (const item of m2[1].split(",")) {
          const limpo = item.trim();
          const mAlias = /^[A-Za-z_$][\w$]*\s*:\s*([A-Za-z_$][\w$]*)/.exec(limpo);
          const mSimples = /^([A-Za-z_$][\w$]*)/.exec(limpo);
          if (mAlias) nomes.add(mAlias[1]);
          else if (mSimples) nomes.add(mSimples[1]);
        }
        continue;
      }
      const m3 = reNamed.exec(t);
      if (m3) {
        for (const n of extrairNomesDeChavesExport(m3[1])) nomes.add(n);
      }
    }
  }
  return [...nomes].sort(compararTexto);
}

/** Verifica se um especificador relativo não-resolvido apontaria para um arquivo (inclusive apagado). */
function especificadorApontaPara(dirProjeto: string, origemRel: string, spec: string, alvoRel: string): boolean {
  const clean = spec.split(/[?#]/)[0];
  if (!(clean === "." || clean === ".." || clean.startsWith("./") || clean.startsWith("../"))) return false;
  const alvoNorm = normalizarRel(alvoRel);
  const alvoSemExt = alvoNorm.replace(/\.[^/.]+$/, "");
  const absAlvo = resolve(dirname(resolve(dirProjeto, origemRel)), clean);
  const relAlvo = normalizarRel(relative(resolve(dirProjeto), absAlvo));
  if (!relAlvo || relAlvo.startsWith("..")) return false;
  if (relAlvo === alvoNorm) return true;
  const relSemExt = relAlvo.replace(/\.[^/.]+$/, "");
  if (relSemExt === alvoSemExt) return true;
  if (`${relAlvo}/index` === alvoSemExt) return true;
  return false;
}

/** Encontra o menor ciclo em `porOrigemRuntime` que passa por `inicio`. */
function encontrarCicloDesde(inicio: string, porOrigemRuntime: Map<string, string[]>): string[] | null {
  const visitados = new Set<string>();
  const fila: Array<{ no: string; caminho: string[] }> = [];

  for (const prox of porOrigemRuntime.get(inicio) ?? []) {
    if (prox === inicio) return [inicio, inicio];
    if (!visitados.has(prox)) {
      visitados.add(prox);
      fila.push({ no: prox, caminho: [inicio, prox] });
    }
  }

  let idx = 0;
  while (idx < fila.length) {
    const { no, caminho } = fila[idx++];
    for (const prox of porOrigemRuntime.get(no) ?? []) {
      if (prox === inicio) {
        return [...caminho, inicio];
      }
      if (!visitados.has(prox)) {
        visitados.add(prox);
        fila.push({ no: prox, caminho: [...caminho, prox] });
      }
    }
  }
  return null;
}

function chaveCanonicaCiclo(ciclo: string[]): string {
  const nos = ciclo.length > 1 && ciclo[0] === ciclo[ciclo.length - 1] ? ciclo.slice(0, -1) : ciclo;
  if (!nos.length) return "";
  let minIdx = 0;
  for (let i = 1; i < nos.length; i++) {
    if (compararTexto(nos[i], nos[minIdx]) < 0) minIdx = i;
  }
  const rot = [...nos.slice(minIdx), ...nos.slice(0, minIdx)];
  return rot.join(" -> ");
}

/** Calcula o conjunto de módulos que são `alvo` ou o reexportam via `export * from`. */
function modulosQueReexportam(alvo: string, grafo: GrafoImports): Set<string> {
  const res = new Set<string>([alvo]);
  const fila = [alvo];
  let idx = 0;
  while (idx < fila.length) {
    const cur = fila[idx++];
    for (const a of grafo.arestas) {
      if (a.tipo !== "export-from" || a.destino !== cur) continue;
      if (a.nomesImportados.some((n) => n.importado === "*" && n.local === "*")) {
        if (!res.has(a.origem)) {
          res.add(a.origem);
          fila.push(a.origem);
        }
      }
    }
  }
  return res;
}

function buscarUsosExportRemovido(
  mapa: MapaCodigo,
  grafo: GrafoImports,
  arqOrigem: string,
  arqApagado: boolean,
  simbolo: string,
): Array<{ arquivo: string; linha: number }> {
  const encontrados = new Map<string, { arquivo: string; linha: number }>();
  const add = (arquivo: string, linha: number) => {
    if (arquivo === arqOrigem) return;
    const k = `${arquivo}:${linha}`;
    if (!encontrados.has(k)) encontrados.set(k, { arquivo, linha });
  };

  const reexportadores = modulosQueReexportam(arqOrigem, grafo);
  const arquivosComOutroImport = new Set<string>();
  const arquivosQueImportamOrigem = new Set<string>();

  for (const a of grafo.arestas) {
    if (a.origem === arqOrigem) continue;
    const apontaOrigem =
      (a.destino !== undefined && reexportadores.has(a.destino)) ||
      (arqApagado && a.local && !a.destino && especificadorApontaPara(mapa.dirProjeto, a.origem, a.especificador, arqOrigem));

    if (apontaOrigem) {
      arquivosQueImportamOrigem.add(a.origem);
      for (const n of a.nomesImportados) {
        if (n.importado === simbolo) {
          add(a.origem, a.linha);
        } else if (n.importado === "*" && n.local !== "*") {
          // Uso por namespace `ns.simbolo`
          const txt = mapa.lerTexto(a.origem);
          if (txt) {
            const reNs = new RegExp(`\\b${escapeRegex(n.local)}\\s*\\.\\s*${escapeRegex(simbolo)}(?![\\w$])`);
            const linhas = txt.split(/\r?\n/);
            for (let i = 0; i < linhas.length; i++) {
              if (reNs.test(linhas[i])) add(a.origem, i + 1);
            }
          }
        }
      }
    } else if (a.nomesImportados.some((n) => n.local === simbolo || n.importado === simbolo)) {
      arquivosComOutroImport.add(a.origem);
    }
  }

  // Se não achou via import direto, confere também referências textuais/AST quando nenhum outro módulo define o símbolo
  if (!encontrados.size) {
    const outrasDefs = mapa.def(simbolo).filter((d) => d.arquivo !== arqOrigem);
    if (!outrasDefs.length) {
      for (const ref of mapa.quemUsa(simbolo)) {
        if (ref.arquivo === arqOrigem) continue;
        if (arquivosComOutroImport.has(ref.arquivo)) continue;
        if (arquivosQueImportamOrigem.has(ref.arquivo) || !ref.somenteTexto || ehCodigoRel(ref.arquivo)) {
          add(ref.arquivo, ref.linha);
        }
      }
    }
  }

  return [...encontrados.values()].sort((a, b) => compararTexto(a.arquivo, b.arquivo) || a.linha - b.linha);
}

/**
 * Executa todas as verificações estáticas de `CONT-19` sobre os arquivos alterados e/ou diff.
 */
export function verificarMapaNoDiff(o: OpcoesVerificacaoMapa): RelatorioMapa {
  const mapa = criarMapaCodigo(o.dirProjeto);
  const grafo = mapa.grafoImports();
  const arquivosDiff = o.diffTexto ? parseDiffUnificado(o.diffTexto) : [];

  const alteradosSet = new Set<string>();
  for (const f of o.arquivosAlterados) {
    const n = normalizarRel(f);
    if (n) alteradosSet.add(n);
  }
  for (const a of arquivosDiff) {
    const n = normalizarRel(a.caminho);
    if (n) alteradosSet.add(n);
  }
  const alterados = [...alteradosSet].sort(compararTexto);
  const bloqueantePadrao = o.bloquear === true;
  const severidadePadrao: "aviso" | "erro" = bloqueantePadrao ? "erro" : "aviso";

  const achados: AchadoMapa[] = [];
  const codigoExistente = new Set(mapa.arquivosCodigo());

  // 1) import_nao_resolvido e 2) export_ausente_no_alvo nos arquivos alterados existentes
  const arestasPorOrigem = new Map<string, ArestaImport[]>();
  for (const a of grafo.arestas) {
    if (!alteradosSet.has(a.origem)) continue;
    const list = arestasPorOrigem.get(a.origem) ?? [];
    list.push(a);
    arestasPorOrigem.set(a.origem, list);
  }

  for (const arq of alterados) {
    if (!codigoExistente.has(arq)) continue;
    const arestas = arestasPorOrigem.get(arq) ?? [];
    for (const a of arestas) {
      if (!a.local) continue;

      if (!a.destino) {
        if (!a.ambiguo) {
          achados.push({
            tipo: "import_nao_resolvido",
            severidade: severidadePadrao,
            bloqueante: bloqueantePadrao,
            arquivo: arq,
            linha: a.linha,
            alvo: a.especificador,
            detalhe: `import local não resolvido em ${arq}:${a.linha}: "${a.especificador}"`,
          });
        }
        continue;
      }

      if (a.asset) continue;

      // Confere imports nomeados `{ X }` contra exportações do alvo (inclusive via `export *`)
      const exp = mapa.exportacoesDoArquivo(a.destino);
      if (exp.temExportStarDesconhecido || exp.dinamico) continue;

      for (const n of a.nomesImportados) {
        if (n.importado === "*" || n.importado === "default") continue;
        if (!exp.nomes.has(n.importado)) {
          achados.push({
            tipo: "export_ausente_no_alvo",
            severidade: severidadePadrao,
            bloqueante: bloqueantePadrao,
            arquivo: arq,
            linha: a.linha,
            simbolo: n.importado,
            alvo: a.destino,
            detalhe: `nome "${n.importado}" importado em ${arq}:${a.linha} não é exportado por ${a.destino}`,
          });
        }
      }
    }
  }

  // 3) ciclo_novo envolvendo algum arquivo alterado (somente arestas de runtime, ignorando `import type`)
  const ciclosVistos = new Set<string>();
  for (const arq of alterados) {
    if (!codigoExistente.has(arq)) continue;
    // Auto-import direto
    const autoImport = (arestasPorOrigem.get(arq) ?? []).find(
      (a) => a.local && a.destino === arq && !a.somenteTipo && !a.asset,
    );
    if (autoImport) {
      const chave = `${arq} -> ${arq}`;
      if (!ciclosVistos.has(chave)) {
        ciclosVistos.add(chave);
        achados.push({
          tipo: "ciclo_novo",
          severidade: severidadePadrao,
          bloqueante: bloqueantePadrao,
          arquivo: arq,
          linha: autoImport.linha,
          arquivosRelacionados: [arq, arq],
          detalhe: `ciclo de imports detectado: ${arq} -> ${arq}`,
        });
      }
      continue;
    }

    const ciclo = encontrarCicloDesde(arq, grafo.porOrigemRuntime);
    if (ciclo) {
      const chave = chaveCanonicaCiclo(ciclo);
      if (!ciclosVistos.has(chave)) {
        ciclosVistos.add(chave);
        const primeiroImport = (arestasPorOrigem.get(arq) ?? []).find((a) => a.destino === ciclo[1] && !a.somenteTipo);
        achados.push({
          tipo: "ciclo_novo",
          severidade: severidadePadrao,
          bloqueante: bloqueantePadrao,
          arquivo: arq,
          linha: primeiroImport?.linha,
          arquivosRelacionados: ciclo,
          detalhe: `ciclo de imports detectado: ${ciclo.join(" -> ")}`,
        });
      }
    }
  }

  // 4) export_removido_usado nas linhas `-` do diffTexto
  for (const arqDiff of arquivosDiff) {
    if (arqDiff.binario) continue;
    const arqNorm = normalizarRel(arqDiff.caminho);
    if (!arqNorm || !ehCodigoRel(arqNorm)) continue;
    const removidos = extrairExportsRemovidosNoDiff(arqDiff);
    if (!removidos.length) continue;

    const atuais = codigoExistente.has(arqNorm) ? mapa.exportacoesDoArquivo(arqNorm).nomes : new Set<string>();
    for (const sym of removidos) {
      if (atuais.has(sym)) continue; // ainda é exportado (ex.: apenas assinatura alterada)
      const usos = buscarUsosExportRemovido(mapa, grafo, arqNorm, arqDiff.apagado, sym);
      for (const uso of usos) {
        achados.push({
          tipo: "export_removido_usado",
          severidade: severidadePadrao,
          bloqueante: bloqueantePadrao,
          arquivo: uso.arquivo,
          linha: uso.linha,
          simbolo: sym,
          alvo: arqNorm,
          detalhe: `export "${sym}" removido de ${arqNorm} ainda é usado em ${uso.arquivo}:${uso.linha}`,
        });
      }
    }
  }

  // 5) afetados_outra_bancada (travessia reversa até 2 níveis, cruzando com gravarEm)
  const gravarEmAtual =
    o.gravarEmAtual ??
    (o.bancadaAtual ? o.bancadas?.find((b) => b.id === o.bancadaAtual)?.gravarEm : undefined);
  const bancadasDesatualizadasSet = new Set<string>();
  const escaladas: EscaladaBancada[] = [];

  if (gravarEmAtual?.length && o.bancadas?.length && alterados.length) {
    const prof = o.profundidadeAfetados ?? 2;
    const resAf = mapa.afetados(alterados, prof);
    const itensAfetados = new Map<string, { arquivo: string; linha: number; caminho: string[] }>();
    for (const it of resAf.itens) {
      itensAfetados.set(it.arquivo, { arquivo: it.arquivo, linha: it.linha, caminho: it.caminho });
    }

    // Inclui dependentes diretos de arquivos alterados que foram apagados
    const apagados = alterados.filter((f) => !codigoExistente.has(f));
    if (apagados.length) {
      const diretosApagados: string[] = [];
      for (const a of grafo.arestas) {
        if (!a.local || a.destino) continue;
        for (const ap of apagados) {
          if (especificadorApontaPara(mapa.dirProjeto, a.origem, a.especificador, ap)) {
            if (!itensAfetados.has(a.origem)) {
              itensAfetados.set(a.origem, { arquivo: a.origem, linha: a.linha, caminho: [ap, a.origem] });
              diretosApagados.push(a.origem);
            }
          }
        }
      }
      if (diretosApagados.length && prof >= 2) {
        for (const it of mapa.afetados(diretosApagados, prof - 1).itens) {
          if (!itensAfetados.has(it.arquivo)) {
            itensAfetados.set(it.arquivo, { arquivo: it.arquivo, linha: it.linha, caminho: it.caminho });
          }
        }
      }
    }

    const porBancada = new Map<string, Array<{ arquivo: string; linha: number }>>();
    for (const item of itensAfetados.values()) {
      if (matchWritePath(item.arquivo, gravarEmAtual)) continue;
      for (const b of o.bancadas) {
        if (b.id === o.bancadaAtual || !b.gravarEm.length) continue;
        if (matchWritePath(item.arquivo, b.gravarEm)) {
          const list = porBancada.get(b.id) ?? [];
          list.push({ arquivo: item.arquivo, linha: item.linha });
          porBancada.set(b.id, list);
        }
      }
    }

    for (const bid of [...porBancada.keys()].sort(compararTexto)) {
      const lista = porBancada.get(bid)!.sort((a, b) => compararTexto(a.arquivo, b.arquivo) || a.linha - b.linha);
      const arquivosAfetados = lista.map((x) => x.arquivo);
      bancadasDesatualizadasSet.add(bid);
      const motivo = `dependentes fora de gravarEm da bancada atual (${arquivosAfetados.join(", ")})`;
      escaladas.push({ bancada: bid, arquivosAfetados, motivo });
      achados.push({
        tipo: "afetados_outra_bancada",
        severidade: "aviso",
        bloqueante: false,
        arquivo: lista[0].arquivo,
        linha: lista[0].linha,
        bancadaAfetada: bid,
        arquivosRelacionados: arquivosAfetados,
        detalhe: `bancada "${bid}" precisa ser marcada como desatualizada: ${motivo}`,
      });
    }
  }

  const bancadasDesatualizadas = [...bancadasDesatualizadasSet].sort(compararTexto);
  const bloqueante = achados.some((a) => a.bloqueante);
  const resumo = achados.length
    ? achados.map((a) => `[${a.tipo}] ${a.detalhe}`).join("\n")
    : "nenhum aviso estrutural no diff";

  return {
    ok: achados.length === 0,
    bloqueante,
    achados,
    bancadasDesatualizadas,
    escaladas,
    resumo,
  };
}
