import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { verificarRotasFrontApi } from "./pacote-revisao.js";
import type { RegistroDecisao } from "./decisoes.js";

/**
 * Contratos / artefatos de passagem versionados entre bancadas (CONT-06),
 * checagens cruzadas determinísticas (VERI-14b) e zona de exclusão (CONT-10).
 * Tudo determinístico, custo US$ 0.
 */

export interface ArtefatoPassagem {
  id: string;
  projeto: string;
  caminho: string;
  hash: string;
  versao: number;
  produtor: string;
  consumidoPor: string[];
  desatualizadas: string[];
  at: number;
}

export interface ResultadoRegistroProducao {
  registro: ArtefatoPassagem;
  mudou: boolean;
  /** Bancadas consumidoras que precisam ser notificadas/revalidadas porque o contrato mudou depois do consumo. */
  afetadas: string[];
}

export function sha256Texto(s: string): string {
  return createHash("sha256").update(s, "utf8").digest("hex");
}

export function hashArquivoOuVazio(dir: string, rel: string): { existe: boolean; hash: string; tamanho: number } {
  const full = join(dir, rel);
  if (!existsSync(full)) return { existe: false, hash: "", tamanho: 0 };
  try {
    const st = statSync(full);
    if (!st.isFile()) return { existe: false, hash: "", tamanho: 0 };
    const buf = readFileSync(full);
    return { existe: true, hash: createHash("sha256").update(buf).digest("hex"), tamanho: buf.length };
  } catch {
    return { existe: false, hash: "", tamanho: 0 };
  }
}

export class ContratosStore {
  private now: () => number;

  constructor(private db: DatabaseSync, opts: { now?: () => number } = {}) {
    this.now = opts.now ?? Date.now;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS artefatos_passagem (
        project_id TEXT NOT NULL,
        id TEXT NOT NULL,
        produtor TEXT NOT NULL,
        caminho TEXT NOT NULL,
        hash TEXT NOT NULL,
        versao INTEGER NOT NULL,
        at INTEGER NOT NULL,
        payload TEXT NOT NULL,
        PRIMARY KEY (project_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_artefatos_passagem_proj ON artefatos_passagem (project_id);
    `);
  }

  obter(pid: string, id: string): ArtefatoPassagem | undefined {
    const r = this.db
      .prepare("SELECT payload FROM artefatos_passagem WHERE project_id = ? AND id = ?")
      .get(pid, id) as { payload: string } | undefined;
    return r ? (JSON.parse(r.payload) as ArtefatoPassagem) : undefined;
  }

  listar(pid: string): ArtefatoPassagem[] {
    const rows = this.db
      .prepare("SELECT payload FROM artefatos_passagem WHERE project_id = ? ORDER BY id ASC")
      .all(pid) as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as ArtefatoPassagem);
  }

  /** Registra ou atualiza um artefato de passagem produzido por uma bancada; marca consumidoras se o hash mudou. */
  registrarProducao(
    pid: string,
    produtor: string,
    spec: { id: string; caminho: string },
    hash: string,
  ): ResultadoRegistroProducao {
    const anterior = this.obter(pid, spec.id);
    const mudou = !!anterior && anterior.hash !== hash;
    const versao = anterior ? (mudou ? anterior.versao + 1 : anterior.versao) : 1;
    const consumidoPor = anterior ? [...anterior.consumidoPor] : [];
    const afetadas = mudou ? consumidoPor.filter((b) => b !== produtor) : [];
    const desatualizadas = [...new Set([...(anterior?.desatualizadas ?? []), ...afetadas])];
    const registro: ArtefatoPassagem = {
      id: spec.id,
      projeto: pid,
      caminho: spec.caminho.replace(/\\/g, "/"),
      hash,
      versao,
      produtor,
      consumidoPor,
      desatualizadas,
      at: this.now(),
    };
    this.db
      .prepare(
        `INSERT INTO artefatos_passagem (project_id, id, produtor, caminho, hash, versao, at, payload)
         VALUES (?,?,?,?,?,?,?,?)
         ON CONFLICT(project_id, id) DO UPDATE SET
           produtor = excluded.produtor,
           caminho = excluded.caminho,
           hash = excluded.hash,
           versao = excluded.versao,
           at = excluded.at,
           payload = excluded.payload`,
      )
      .run(pid, registro.id, registro.produtor, registro.caminho, registro.hash, registro.versao, registro.at, JSON.stringify(registro));

    return { registro, mudou, afetadas };
  }

  /** Registra que `consumidora` leu/consumiu o contrato `id` (limpando eventual marca de desatualizada). */
  registrarConsumo(pid: string, contratoId: string, consumidora: string): ArtefatoPassagem | undefined {
    const cur = this.obter(pid, contratoId);
    if (!cur) return undefined;
    const consumidoPor = cur.consumidoPor.includes(consumidora) ? cur.consumidoPor : [...cur.consumidoPor, consumidora];
    const desatualizadas = cur.desatualizadas.filter((x) => x !== consumidora);
    const atualizado: ArtefatoPassagem = { ...cur, consumidoPor, desatualizadas };
    this.db
      .prepare("UPDATE artefatos_passagem SET payload = ? WHERE project_id = ? AND id = ?")
      .run(JSON.stringify(atualizado), pid, contratoId);
    return atualizado;
  }

  removerProjeto(pid: string): void {
    this.db.prepare("DELETE FROM artefatos_passagem WHERE project_id = ?").run(pid);
  }
}

// ---------------------------------------------------------------- VERI-14b: Checagens cruzadas sem LLM

export interface DivergenciaCruzada {
  tipo: "rota_front_api" | "openapi_ausente" | "tabela_api_banco" | "arquivo_tarefa_ausente";
  bancadaDona: string;
  severidade: "bloqueante" | "aviso";
  arquivo?: string;
  linha?: number;
  mensagem: string;
}

export interface RelatorioCruzado {
  ok: boolean;
  divergencias: DivergenciaCruzada[];
}

function listarArquivosPorExt(dir: string, exts: Set<string>, ign = new Set(["node_modules", ".git", ".armes", ".scratch", "dist"])): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    let entries: string[];
    try {
      entries = readdirSync(d);
    } catch {
      return;
    }
    for (const name of entries) {
      if (ign.has(name)) continue;
      const full = join(d, name);
      try {
        const st = statSync(full);
        if (st.isDirectory()) walk(full);
        else if (st.isFile()) {
          const ext = name.includes(".") ? "." + name.split(".").pop()!.toLowerCase() : "";
          if (exts.has(ext)) out.push(full);
        }
      } catch {
        /* ignora */
      }
    }
  };
  walk(dir);
  return out;
}

/** Extrai tabelas declaradas via `CREATE TABLE` nas migrações SQL do projeto. */
function tabelasDasMigracoes(dir: string): Set<string> {
  const tabelas = new Set<string>();
  const sqls = listarArquivosPorExt(dir, new Set([".sql"]));
  for (const full of sqls) {
    let txt = "";
    try {
      txt = readFileSync(full, "utf8");
    } catch {
      continue;
    }
    for (const m of txt.matchAll(/\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:["`[]?\w+["`\]]?\.)?["`[]?([a-zA-Z_][a-zA-Z0-9_]*)["`\]]?/gi)) {
      tabelas.add(m[1].toLowerCase());
    }
  }
  return tabelas;
}

/**
 * Executa checagens cruzadas determinísticas entre bancadas (VERI-14b, US$ 0):
 * 1. Rotas chamadas no front × OpenAPI (se exigeOpenApi e não existe, acusa lacuna)
 * 2. Tabelas referenciadas em SQL na API × tabelas criadas nas migrações do Banco
 * 3. Arquivos declarados em tarefas aprovadas existem no disco
 */
export function verificarContratosCruzados(
  dirProjeto: string,
  opts: {
    temApi?: boolean;
    temBanco?: boolean;
    temFront?: boolean;
    arquivosEsperados?: { bancada: string; caminho: string }[];
  } = {},
): RelatorioCruzado {
  const divergencias: DivergenciaCruzada[] = [];

  // 1. Front × OpenAPI
  if (opts.temFront && opts.temApi) {
    const rotas = verificarRotasFrontApi(dirProjeto);
    if (!rotas.aplicavel) {
      divergencias.push({
        tipo: "openapi_ausente",
        bancadaDona: "api",
        severidade: "aviso",
        mensagem: "Contrato OpenAPI (openapi/**) ausente para conferência com as chamadas do front-end.",
      });
    } else {
      for (const d of rotas.divergencias) {
        divergencias.push({
          tipo: "rota_front_api",
          bancadaDona: "front-end",
          severidade: "bloqueante",
          arquivo: d.arquivo,
          linha: d.linha,
          mensagem: `Rota ${d.metodo} ${d.caminho} chamada em ${d.arquivo}:${d.linha} não existe no contrato OpenAPI.`,
        });
      }
    }
  }

  // 2. API × Migrações SQL (quando há migrações SQL no projeto)
  if (opts.temApi && opts.temBanco) {
    const tabelas = tabelasDasMigracoes(dirProjeto);
    if (tabelas.size > 0) {
      const codigos = listarArquivosPorExt(dirProjeto, new Set([".ts", ".js", ".mjs", ".cjs"])).filter((f) => {
        const rel = relative(dirProjeto, f).replace(/\\/g, "/");
        return /^(src|api|server|backend)\//i.test(rel) && !/\.(test|spec)\./i.test(rel);
      });
      const IGN_TABELAS = new Set(["sqlite_master", "information_schema", "pg_catalog", "dual"]);
      for (const full of codigos) {
        let txt = "";
        try {
          txt = readFileSync(full, "utf8");
        } catch {
          continue;
        }
        const rel = relative(dirProjeto, full).replace(/\\/g, "/");
        const linhas = txt.split(/\r?\n/);
        for (let i = 0; i < linhas.length; i++) {
          const l = linhas[i];
          if (!/(SELECT|INSERT|UPDATE|DELETE)\b/i.test(l)) continue;
          for (const m of l.matchAll(/\b(?:FROM|INTO|UPDATE)\s+["`[]?([a-zA-Z_][a-zA-Z0-9_]*)["`\]]?/gi)) {
            const tb = m[1].toLowerCase();
            if (IGN_TABELAS.has(tb)) continue;
            if (!tabelas.has(tb)) {
              divergencias.push({
                tipo: "tabela_api_banco",
                bancadaDona: "api",
                severidade: "bloqueante",
                arquivo: rel,
                linha: i + 1,
                mensagem: `Tabela “${tb}” usada em ${rel}:${i + 1} não foi encontrada nas migrações SQL.`,
              });
            }
          }
        }
      }
    }
  }

  // 3. Arquivos declarados em tarefas aprovadas
  for (const esp of opts.arquivosEsperados ?? []) {
    if (esp.caminho.includes("*")) continue;
    const norm = esp.caminho.replace(/\\/g, "/").replace(/^\.\//, "");
    if (!existsSync(join(dirProjeto, norm))) {
      divergencias.push({
        tipo: "arquivo_tarefa_ausente",
        bancadaDona: esp.bancada,
        severidade: "aviso",
        arquivo: norm,
        mensagem: `Arquivo declarado na tarefa (${norm}) não foi encontrado no projeto.`,
      });
    }
  }

  return {
    ok: divergencias.every((d) => d.severidade !== "bloqueante"),
    divergencias,
  };
}

// ---------------------------------------------------------------- CONT-10: Zona de exclusão

export interface RegraExclusao {
  id: string;
  alvo: string;
  motivo: string;
  substituto?: string;
}

/** Extrai regras de zona de exclusão a partir dos registros ativos `tipo: "exclusao"` do projeto. */
export function extrairZonaExclusao(registros: readonly RegistroDecisao[]): RegraExclusao[] {
  const out: RegraExclusao[] = [];
  for (const r of registros) {
    if (r.tipo !== "exclusao" || r.status !== "ativa") continue;
    const alvoRaw =
      r.ondeVale?.trim() ||
      extrairAlvoDoTexto(r.texto) ||
      (/[/*]/.test(r.tema) ? r.tema.trim() : "");
    if (!alvoRaw) continue;
    out.push({
      id: r.id,
      alvo: alvoRaw.replace(/\\/g, "/").replace(/^\.\//, ""),
      motivo: r.porque || r.texto,
    });
  }
  return out;
}

function extrairAlvoDoTexto(texto: string): string {
  const mBacktick = /`([^`]+)`/.exec(texto);
  if (mBacktick) return mBacktick[1].trim();
  const mPath = /\b((?:src|app|lib|packages|components|pages|api|db|plano)\/[\w./*-]+)/i.exec(texto);
  if (mPath) return mPath[1].trim();
  return "";
}

/** Verifica se `caminho` viola alguma regra ativa da zona de exclusão (CONT-10). */
export function verificarZonaExclusao(caminho: string, regras: readonly RegraExclusao[]): RegraExclusao | null {
  if (!regras.length) return null;
  const norm = caminho.replace(/\\/g, "/").replace(/^\.\//, "");
  for (const r of regras) {
    const alvo = r.alvo.replace(/\/+$/, "");
    if (!alvo) continue;
    if (alvo.includes("*")) {
      const re = alvo
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*\*/g, "__DS__")
        .replace(/\*/g, "[^/]*")
        .replace(/__DS__/g, ".*");
      if (new RegExp(`^${re}$`, "i").test(norm)) return r;
    } else if (norm.toLowerCase() === alvo.toLowerCase() || norm.toLowerCase().startsWith(alvo.toLowerCase() + "/")) {
      return r;
    }
  }
  return null;
}
