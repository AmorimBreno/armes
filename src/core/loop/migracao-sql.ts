import { parseDiffUnificado } from "./escopo.js";

/**
 * Lint determinístico de migrações de banco de dados (VERI-21).
 * Roda no portão grátis G0 da bancada Banco de dados sem LLM (US$ 0).
 */

export interface AchadoMigracao {
  regra:
    | "not_null_sem_padrao"
    | "ddl_e_dml_misturados"
    | "migracao_existente_editada"
    | "drop_direto"
    | "indice_bloqueante_postgres";
  arquivo: string;
  linha?: number;
  mensagem: string;
}

export interface ResultadoLintMigracao {
  ok: boolean;
  achados: AchadoMigracao[];
}

const MIGRACAO_PATH_RE = /(?:^|\/)(?:migrations?|migrate|db\/migrations|prisma\/migrations|drizzle)\/[^/]+\.sql$/i;
const DDL_RE = /\b(CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE|CREATE\s+INDEX|DROP\s+INDEX)\b/i;
const DML_RE = /\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b/i;

/**
 * Analisa um diff unificado procurando riscos clássicos em migrações SQL (VERI-21):
 * 1. `ALTER TABLE ... ADD [COLUMN] ... NOT NULL` sem `DEFAULT`
 * 2. Mistura de DDL (estrutura) e DML (dados) no mesmo arquivo de migração
 * 3. Edição de arquivo de migração já existente (não é arquivo novo `/dev/null`)
 * 4. `DROP TABLE` ou `DROP COLUMN` direto sem etapa anterior comentada/declarada
 * 5. `CREATE [UNIQUE] INDEX` sem `CONCURRENTLY` quando `dialeto === "postgres"`
 */
export function lintMigracoesDiff(
  patch: string,
  opts: { dialeto?: "postgres" | "sqlite" | "mysql" | "generico" } = {},
): ResultadoLintMigracao {
  const achados: AchadoMigracao[] = [];
  const dialeto = opts.dialeto ?? "generico";
  const arquivos = parseDiffUnificado(patch);

  for (const arq of arquivos) {
    if (!MIGRACAO_PATH_RE.test(arq.caminho)) continue;

    // 3. Migração já aplicada editada (não criada do zero)
    if (!arq.adicionado && !arq.apagado) {
      achados.push({
        regra: "migracao_existente_editada",
        arquivo: arq.caminho,
        mensagem: `Migração já existente foi editada (${arq.caminho}): crie uma nova migração em vez de alterar histórico aplicado.`,
      });
    }

    const linhasAdd: { num: number; txt: string }[] = [];
    for (const h of arq.hunks) {
      for (const l of h.linhas) {
        if (l.tipo === "+") linhasAdd.push({ num: l.linhaNova ?? h.inicioNovo, txt: l.texto });
      }
    }

    const corpo = linhasAdd.map((x) => x.txt).join("\n");
    const semComentarios = corpo.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

    // 2. DDL + DML no mesmo arquivo
    if (DDL_RE.test(semComentarios) && DML_RE.test(semComentarios)) {
      achados.push({
        regra: "ddl_e_dml_misturados",
        arquivo: arq.caminho,
        mensagem: `Mudança de estrutura (DDL) e de dados (DML) misturadas em ${arq.caminho}: separe em migrações distintas.`,
      });
    }

    for (const { num, txt } of linhasAdd) {
      const limpo = txt.replace(/--.*$/, "").trim();
      if (!limpo) continue;

      // 1. ADD COLUMN ... NOT NULL sem DEFAULT
      if (/\bADD\s+(?:COLUMN\s+)?\S+.*\bNOT\s+NULL\b/i.test(limpo) && !/\bDEFAULT\b/i.test(limpo)) {
        achados.push({
          regra: "not_null_sem_padrao",
          arquivo: arq.caminho,
          linha: num,
          mensagem: `Coluna NOT NULL sem DEFAULT em ${arq.caminho}:${num} pode quebrar linhas existentes.`,
        });
      }

      // 4. DROP TABLE / DROP COLUMN direto
      if (/\bDROP\s+(?:TABLE|COLUMN)\b/i.test(limpo) && !/etapa\s+anterior|expand[- ]contract|deprecad/i.test(corpo)) {
        achados.push({
          regra: "drop_direto",
          arquivo: arq.caminho,
          linha: num,
          mensagem: `Remoção direta (${limpo.slice(0, 60)}) em ${arq.caminho}:${num} sem etapa anterior documentada.`,
        });
      }

      // 5. CREATE INDEX sem CONCURRENTLY em Postgres
      if (dialeto === "postgres" && /\bCREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(limpo) && !/\bCONCURRENTLY\b/i.test(limpo)) {
        achados.push({
          regra: "indice_bloqueante_postgres",
          arquivo: arq.caminho,
          linha: num,
          mensagem: `Índice sem CONCURRENTLY em Postgres (${arq.caminho}:${num}) bloqueia escritas na tabela.`,
        });
      }
    }
  }

  return { ok: achados.length === 0, achados };
}

/** Verifica se o plano de Banco/API declara ordem de implantação, janela de compatibilidade e reversão (VERI-21). */
export function verificarPlanoReversaoMigracao(planoTexto: string, exigeReversao: boolean): { ok: boolean; faltando: string[] } {
  if (!exigeReversao) return { ok: true, faltando: [] };
  const norm = planoTexto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const faltando: string[] = [];
  if (!/revers[aã]o|rollback|desfazer/.test(norm)) faltando.push("como reverter a migração");
  if (!/compatibilidade|janela/.test(norm)) faltando.push("janela de compatibilidade");
  if (!/ordem de implant|deploy/.test(norm)) faltando.push("ordem de implantação");
  return { ok: faltando.length === 0, faltando };
}
