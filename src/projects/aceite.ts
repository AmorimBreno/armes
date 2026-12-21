import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Critérios de aceite AC-NNN e Gate de conclusão de fase (`exige`) (DESC-06 + DESC-08).
 * Módulo 100% puro e determinístico (US$ 0).
 */

export type PrioridadeAceite = "P0" | "P1" | "P2";

export type TipoVerificacaoAceite = "test" | "cmd" | "files" | "reconciliacao" | "manual";

export interface CriterioExecutavel {
  id: string;
  prioridade: PrioridadeAceite;
  tipo: TipoVerificacaoAceite;
  /** Comando ou caminho de teste/arquivo esperado (obrigatório em test/cmd/files). */
  comando?: string;
  arquivos?: string[];
  /** Para `reconciliacao`: fonte externa e valor/regra esperada (evita afirmação circular). */
  reconciliacao?: { fonte: string; esperado: string };
  motivoManual?: string;
}

export interface CriterioAceite {
  id: string;
  prioridade: PrioridadeAceite;
  revisao?: number;
  titulo: string;
  cenario: string;
  acao: string;
  esperado: string;
  naoPode: string;
  verificacao: string;
  executavel?: CriterioExecutavel;
  linha: number;
}

export interface ProblemaAceite {
  id?: string;
  linha?: number;
  tipo: "id_repetido" | "campo_faltando" | "verbo_vago" | "revisao_invalida" | "verificacao_vazia";
  mensagem: string;
}

export interface LeituraAceites {
  ok: boolean;
  criterios: CriterioAceite[];
  erros: ProblemaAceite[];
}

const VERBOS_VAGOS_RE = /\b(corretamente|adequadamente|devidamente|seguro|segura|r[áa]pido|r[áa]pida|funcionar|funciona bem|boa experi[êe]ncia|intuitivo|intuitiva|bonito|bonita|perform[áa]tico|eficiente|escal[áa]vel)\b/i;
const PROVA_OBJETIVA_RE = /(\b\d+\s*(ms|s|px|%|kb|mb|itens|linhas|registros)\b|`[^`]+`|\bhttp\s*\d{3}\b|\bstatus\s*\d{3}\b|\b(retorna|exibe|mostra|grava|cria|remove|bloqueia|redireciona|salva|emite|renderiza)\b)/i;

const AC_HEAD_RE = /^(?:#{1,6}\s*|[-*]\s*|\*\*)?(AC-\d{3})\s*\[(P[012])\](?:\s*\[revis[aã]o(?:\s+(\d+))?\])?(?:\s*[:—–-]\s*(.*)|\s+(.*))?$/i;

/**
 * Lê critérios `AC-NNN [P0|P1|P2]` de um plano Markdown (DESC-06).
 * Acusa: campo obrigatório faltando, verbo vago sem prova observável, id repetido e revisão sem número.
 */
export function lerAceites(texto: string): LeituraAceites {
  const linhas = String(texto ?? "").split(/\r?\n/);
  const criterios: CriterioAceite[] = [];
  const erros: ProblemaAceite[] = [];
  const vistos = new Set<string>();

  type Bloco = {
    id: string;
    prioridade: PrioridadeAceite;
    revisao?: number;
    revisaoSemNumero: boolean;
    titulo: string;
    linha: number;
    campos: Record<string, string>;
  };

  const blocos: Bloco[] = [];
  let atual: Bloco | null = null;

  for (let i = 0; i < linhas.length; i++) {
    const raw = linhas[i];
    const trim = raw.trim();
    const hm = AC_HEAD_RE.exec(trim);
    if (hm) {
      const id = hm[1].toUpperCase();
      const prioridade = hm[2].toUpperCase() as PrioridadeAceite;
      const temTagRev = /\[revis[aã]o\b/i.test(trim);
      const revNum = hm[3] ? Number(hm[3]) : undefined;
      atual = {
        id,
        prioridade,
        ...(revNum !== undefined ? { revisao: revNum } : {}),
        revisaoSemNumero: temTagRev && revNum === undefined,
        titulo: (hm[4] ?? hm[5] ?? "").replace(/\*\*$/g, "").trim(),
        linha: i + 1,
        campos: {},
      };
      blocos.push(atual);
      continue;
    }

    // Nova seção principal encerra o bloco de AC atual
    if (/^#{1,3}\s+/.test(trim) && !/^#{1,6}\s*AC-\d{3}/i.test(trim)) {
      atual = null;
      continue;
    }

    if (!atual) continue;

    // Campos estruturados: `- **Cenário**: ...` ou `Cenário: ...`
    const cm = /^(?:[-*]\s*)?(?:\*\*)?(cen[aá]rio|a[çc][aã]o|esperado(?:\s+observ[aá]vel)?|n[aã]o\s+pode|verifica[çc][aã]o)(?:\*\*)?\s*:\s*(.*)$/i.exec(trim);
    if (cm) {
      const kRaw = cm[1]
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/\s+/g, " ");
      const key = kRaw.startsWith("cenario")
        ? "cenario"
        : kRaw.startsWith("acao")
          ? "acao"
          : kRaw.startsWith("esperado")
            ? "esperado"
            : kRaw.startsWith("nao pode")
              ? "naoPode"
              : "verificacao";
      atual.campos[key] = cm[2].trim();
    }
  }

  for (const b of blocos) {
    if (vistos.has(b.id)) {
      erros.push({ id: b.id, linha: b.linha, tipo: "id_repetido", mensagem: `${b.id} aparece duplicado (linha ${b.linha}).` });
    }
    vistos.add(b.id);

    if (b.revisaoSemNumero) {
      erros.push({ id: b.id, linha: b.linha, tipo: "revisao_invalida", mensagem: `${b.id} usa [revisão] sem número (use [revisão 2]).` });
    }

    const cenario = b.campos.cenario ?? "";
    const acao = b.campos.acao ?? "";
    const esperado = b.campos.esperado ?? "";
    const naoPode = b.campos.naoPode ?? "";
    const verificacao = b.campos.verificacao ?? "";

    const faltando: string[] = [];
    if (!cenario) faltando.push("Cenário");
    if (!acao) faltando.push("Ação");
    if (!esperado) faltando.push("Esperado observável");
    if (!naoPode) faltando.push("Não pode");
    if (!verificacao) faltando.push("Verificação");

    if (faltando.length) {
      erros.push({
        id: b.id,
        linha: b.linha,
        tipo: "campo_faltando",
        mensagem: `${b.id} sem campo(s) obrigatório(s): ${faltando.join(", ")}.`,
      });
    }

    if (esperado && VERBOS_VAGOS_RE.test(esperado) && !PROVA_OBJETIVA_RE.test(esperado)) {
      const match = VERBOS_VAGOS_RE.exec(esperado)?.[0] ?? "termo vago";
      erros.push({
        id: b.id,
        linha: b.linha,
        tipo: "verbo_vago",
        mensagem: `${b.id} usa expressão vaga (“${match}”) em Esperado sem prova observável.`,
      });
    }

    if (verificacao && /^a\s+definir\b/i.test(verificacao)) {
      erros.push({
        id: b.id,
        linha: b.linha,
        tipo: "verificacao_vazia",
        mensagem: `${b.id} deixou Verificação como “a definir”.`,
      });
    }

    const executavel = inferirExecutavel(b.id, b.prioridade, verificacao);
    criterios.push({
      id: b.id,
      prioridade: b.prioridade,
      ...(b.revisao !== undefined ? { revisao: b.revisao } : {}),
      titulo: b.titulo,
      cenario,
      acao,
      esperado,
      naoPode,
      verificacao,
      ...(executavel ? { executavel } : {}),
      linha: b.linha,
    });
  }

  return { ok: erros.length === 0, criterios, erros };
}

function inferirExecutavel(id: string, prioridade: PrioridadeAceite, verificacao: string): CriterioExecutavel | undefined {
  const v = verificacao.trim();
  if (!v) return undefined;
  const cmdMatch = /`([^`]+)`/.exec(v);
  if (/^manual\b/i.test(v)) {
    return { id, prioridade, tipo: "manual", motivoManual: v.replace(/^manual\s*[:—–-]?\s*/i, "").trim() || "conferência visual/manual" };
  }
  if (/reconcilia[çc][aã]o/i.test(v)) {
    return { id, prioridade, tipo: "reconciliacao", reconciliacao: { fonte: v, esperado: v } };
  }
  if (/^(test|teste|npm test|npx|vitest|jest|node --test|pytest)/i.test(v) || (cmdMatch && /\b(test|vitest|jest|pytest|tsx --test)\b/i.test(cmdMatch[1]))) {
    return { id, prioridade, tipo: "test", comando: cmdMatch ? cmdMatch[1] : v };
  }
  if (/^(cmd|comando)\b/i.test(v) || cmdMatch) {
    return { id, prioridade, tipo: "cmd", comando: cmdMatch ? cmdMatch[1] : v.replace(/^(cmd|comando)\s*[:—–-]?\s*/i, "") };
  }
  if (/^(arquivo|files?)\b/i.test(v)) {
    const arqs = v.replace(/^(arquivo|files?)\s*[:—–-]?\s*/i, "").split(/[,;\s]+/).map((x) => x.replace(/`/g, "").trim()).filter(Boolean);
    return { id, prioridade, tipo: "files", arquivos: arqs };
  }
  return { id, prioridade, tipo: "manual", motivoManual: v };
}

/** Formata até `limite` (padrão 7) critérios P0 como frases simples para o cartão do usuário (DESC-06). */
export function resumoAceitesP0ParaCartao(criterios: readonly CriterioAceite[], limite = 7): { frases: string[]; totalP0: number } {
  const p0 = criterios.filter((c) => c.prioridade === "P0");
  const frases = p0.slice(0, limite).map((c) => {
    const base = c.titulo || c.esperado || c.acao;
    const rev = c.revisao && c.revisao > 1 ? ` (atualizado v${c.revisao})` : "";
    return `${base}${rev}`;
  });
  return { frases, totalP0: p0.length };
}

// ---------------------------------------------------------------- DESC-08: Gate de conclusão de fase (`exige`)

export const ESTADOS_TELA_OBRIGATORIOS = [
  "carregando",
  "vazio",
  "erro",
  "parcial",
  "sucesso",
  "sem permissao",
] as const;

export interface ExigeFaseSpec {
  secoes?: string[];
  aceite?: boolean;
  contratos?: boolean;
  tarefas?: string[];
  estados?: boolean;
}

export interface ResultadoGateFase {
  ok: boolean;
  faltando: string[];
}

function normTxt(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Extrai seções H2 (incluindo subseções H3 dentro do corpo) e H3 do Markdown com seu corpo textual. */
function extrairSecoesMarkdown(md: string): { titulo: string; tituloNorm: string; corpo: string }[] {
  const linhas = md.split(/\r?\n/);
  const out: { titulo: string; tituloNorm: string; corpo: string }[] = [];
  let curH2: { titulo: string; tituloNorm: string; linhas: string[] } | null = null;
  let curH3: { titulo: string; tituloNorm: string; linhas: string[] } | null = null;
  const flushH3 = () => {
    if (curH3) {
      out.push({ titulo: curH3.titulo, tituloNorm: curH3.tituloNorm, corpo: curH3.linhas.join("\n").trim() });
      curH3 = null;
    }
  };
  const flushH2 = () => {
    flushH3();
    if (curH2) {
      out.push({ titulo: curH2.titulo, tituloNorm: curH2.tituloNorm, corpo: curH2.linhas.join("\n").trim() });
      curH2 = null;
    }
  };
  for (const l of linhas) {
    const m2 = /^##\s+(.+)$/.exec(l.trim());
    if (m2) {
      flushH2();
      const limpo = m2[1].replace(/\s*[—–-]\s*`[^`]+`\s*$/, "").trim();
      curH2 = { titulo: limpo, tituloNorm: normTxt(limpo), linhas: [] };
      continue;
    }
    const m3 = /^###\s+(.+)$/.exec(l.trim());
    if (m3) {
      flushH3();
      const limpo = m3[1].replace(/\s*[—–-]\s*`[^`]+`\s*$/, "").trim();
      curH3 = { titulo: limpo, tituloNorm: normTxt(limpo), linhas: [] };
      if (curH2) curH2.linhas.push(l);
      continue;
    }
    if (curH2) curH2.linhas.push(l);
    if (curH3) curH3.linhas.push(l);
  }
  flushH2();
  return out;
}

/**
 * Verifica se uma seção ainda está marcada como "a definir" (sem "a validar: <método>").
 */
function contemADefinirSemValidacao(texto: string): boolean {
  const linhas = texto.split(/\r?\n/);
  for (const l of linhas) {
    if (/\ba\s+definir\b/i.test(l) && !/\ba\s+validar\s*:\s*\S/i.test(l)) {
      return true;
    }
  }
  return false;
}

/**
 * Valida o bloco `exige` de uma fase antes de permitir `concluir_fase` (DESC-08).
 * - `secoes`: cada seção exigida precisa existir no plano, ter conteúdo e não conter "a definir" (salvo "a validar: <método>").
 * - `aceite`: precisa existir pelo menos um AC válido (sem erros de `lerAceites`).
 * - `contratos`: seção de contratos externos / regras preenchida sem item sem estado.
 * - `tarefas`: cada fase listada precisa ter pelo menos uma tarefa registrada em `tarefasPorFase`.
 * - `estados`: os 6 estados de tela (carregando, vazio, erro, parcial, sucesso, sem permissão) presentes sem "não testado".
 */
export function validarGateFase(o: {
  exige?: ExigeFaseSpec;
  planoTexto: string;
  tarefasPorFase?: Record<string, number>;
  dirProjeto?: string;
}): ResultadoGateFase {
  const ex = o.exige;
  if (!ex) return { ok: true, faltando: [] };

  const faltando: string[] = [];
  const plano = String(o.planoTexto ?? "");
  const secoes = extrairSecoesMarkdown(plano);

  if (ex.secoes?.length) {
    for (const req of ex.secoes) {
      const alvo = normTxt(req);
      const sec = secoes.find((s) => s.tituloNorm === alvo || s.tituloNorm.includes(alvo));
      if (!sec) {
        faltando.push(`Seção “${req}” ausente no plano.`);
        continue;
      }
      if (!sec.corpo || sec.corpo.replace(/[-*•\s]/g, "").length < 8) {
        faltando.push(`Seção “${req}” está vazia no plano.`);
        continue;
      }
      if (contemADefinirSemValidacao(sec.corpo) || /\ba\s+definir\b/i.test(sec.titulo)) {
        faltando.push(`Seção “${req}” ainda contém “a definir” (preencha ou indique “a validar: <método>”).`);
      }
    }
  }

  if (ex.aceite) {
    const leitura = lerAceites(plano);
    if (!leitura.criterios.length) {
      faltando.push("Nenhum critério de aceite (AC-001 [P0] ...) encontrado no plano.");
    } else if (!leitura.ok) {
      for (const err of leitura.erros.slice(0, 5)) {
        faltando.push(`Critério inválido: ${err.mensagem}`);
      }
    }
  }

  if (ex.contratos) {
    const secContratos = secoes.find((s) => /contrato|externo|integrac|regras/.test(s.tituloNorm));
    if (!secContratos || !secContratos.corpo) {
      faltando.push("Seção de contratos externos/regras de negócio ausente ou vazia no plano.");
    } else if (contemADefinirSemValidacao(secContratos.corpo)) {
      faltando.push("Contratos externos contêm item ainda “a definir” (feche como decisão, suposição ou “a validar: <método>”).");
    }
  }

  if (ex.tarefas?.length) {
    const mapa = o.tarefasPorFase ?? {};
    for (const faseId of ex.tarefas) {
      if ((mapa[faseId] ?? 0) <= 0) {
        faltando.push(`Nenhuma tarefa registrada para a fase “${faseId}” (use definir_tarefas).`);
      }
    }
  }

  if (ex.estados) {
    const planoNorm = normTxt(plano);
    if (/\bnao testado\b/.test(planoNorm)) {
      faltando.push("“não testado” não conta como estado coberto ou não aplicável na fase de detalhes.");
    }
    const faltamEstados = ESTADOS_TELA_OBRIGATORIOS.filter((est) => !planoNorm.includes(est));
    if (faltamEstados.length) {
      faltando.push(`Estados de tela sem resposta: ${faltamEstados.join(", ")}. Diga no resumo de concluir_fase como cada um ficou nas telas, ou por que não se aplica.`);
    }
  }

  return { ok: faltando.length === 0, faltando };
}

/** Lê um arquivo do projeto se existir (helper para o gate de fase). */
export function lerPlanoSeguro(dir: string, rel: string): string {
  const full = join(dir, rel);
  if (!existsSync(full)) return "";
  try {
    return readFileSync(full, "utf8");
  } catch {
    return "";
  }
}
