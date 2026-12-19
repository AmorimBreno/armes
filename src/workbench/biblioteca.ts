import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse, stringify } from "yaml";
import {
  CAMPOS_AGENTE_CARREGADOR,
  CAMPOS_BANCADA_CARREGADOR,
  CAMPOS_FASE_CARREGADOR,
  ID_BANCADA,
  loadBancada,
  loadBancadas,
  PAPEIS_BANCADA,
  TIPOS_PROJETO,
  type BancadaDef,
  type BancadaIssue,
} from "./bancada.js";

export { CAMPOS_AGENTE_CARREGADOR, CAMPOS_BANCADA_CARREGADOR, CAMPOS_FASE_CARREGADOR };

/**
 * Biblioteca de bancadas com duas fontes (docs/BANCADAS.md, "Editor de bancadas"):
 *
 * - **embutidas**: `bancadas/` do repositório. Somente leitura: o app nunca grava ali.
 * - **do usuário**: `<dados>/bancadas/<id>/bancada.yaml`. Criadas, duplicadas e editadas pela API/tela.
 *
 * Regra de sobreposição: editar uma embutida grava uma CÓPIA do usuário com o mesmo id, que passa a valer no lugar
 * dela (`sobrepoe: true`). Apagar a cópia (pasta) volta à embutida. Uma cópia do usuário inválida não derruba nada:
 * a embutida continua valendo e o motivo vai para `issues`.
 *
 * Versões: `nova-versao` arquiva o YAML atual em `<dados>/bancadas/<id>/versoes/<n>/bancada.yaml` antes de gravar o
 * novo; projetos que já usavam a versão `n` ficam presos a ela (ver ProjectManager).
 */

export interface Biblioteca {
  bancadas: BancadaDef[];
  issues: BancadaIssue[];
  avisos: BancadaIssue[];
}

/** Campos aceitos no YAML de uma bancada (o editor recusa o resto, para não gravar lixo na biblioteca — DESC-21). */
export const CAMPOS_BANCADA = [
  "id",
  "nome",
  "nomeCurto",
  "icone",
  "versao",
  "descricao",
  "tipos",
  "etapas",
  "skills",
  "agentes",
  "tecnicas",
  "fases",
  "plano",
  "modeloPlano",
  "tipoEntrega",
  "verificacao",
  "fasesBase",
  "checklist",
  "produz",
  "consome",
  "aprovaPlano",
  "verificacaoRecomendada",
] as const;
export const CAMPOS_AGENTE = [
  "id",
  "papel",
  "principal",
  "tier",
  "modelo",
  "prompt",
  "skills",
  "ferramentas",
  "gravarEm",
  "tecnicas",
  "outroProvedorQue",
] as const;
export const CAMPOS_FASE = [
  "id",
  "nome",
  "agente",
  "tipo",
  "objetivo",
  "entrega",
  "criterios",
  "guias",
  "verificar",
  "verificador",
  "exige",
  "checar",
  "cartao",
  "leiaNoPlano",
  "nomeDoVerificador",
  "registraTarefas",
] as const;

export function carregarBiblioteca(embutidas: string, usuario?: string): Biblioteca {
  const emb = loadBancadas(embutidas);
  const out = new Map<string, BancadaDef>();
  for (const b of emb.bancadas) out.set(b.id, { ...b, origem: "embutida" });
  const issues = [...emb.issues];
  const avisos = [...emb.avisos];
  if (usuario && existsSync(usuario)) {
    const usr = loadBancadas(usuario, { raizes: [embutidas] });
    for (const i of usr.issues) issues.push({ bancada: i.bancada, message: `(sua cópia) ${i.message}${out.has(i.bancada) ? "; a embutida continua valendo" : ""}` });
    for (const a of usr.avisos) avisos.push({ bancada: a.bancada, message: `(sua cópia) ${a.message}` });
    for (const b of usr.bancadas) out.set(b.id, { ...b, origem: "usuario", ...(emb.bancadas.some((x) => x.id === b.id) ? { sobrepoe: true } : {}) });
  }
  return { bancadas: [...out.values()], issues, avisos };
}

/** Versão arquivada de uma bancada do usuário (`<usuario>/<id>/versoes/<n>`), se existir e for válida. */
export function versaoArquivada(embutidas: string, usuario: string | undefined, id: string, versao: number): BancadaDef | undefined {
  if (!usuario || !ID_BANCADA.test(id) || !Number.isInteger(versao)) return undefined;
  const dir = join(usuario, id, "versoes", String(versao));
  if (!existsSync(join(dir, "bancada.yaml"))) return undefined;
  const r = loadBancada(dir, usuario, { raizes: [embutidas], idEsperado: id });
  return r.bancada ? { ...r.bancada, origem: "usuario" } : undefined;
}

export class EditorError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "EditorError";
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Lê o YAML de uma definição como objeto (o formulário estruturado da tela edita isto). */
export function lerBancada(def: BancadaDef): { raw: Record<string, unknown>; yaml: string } {
  const yaml = readFileSync(join(def.pasta, "bancada.yaml"), "utf8");
  const raw = parse(yaml) as Record<string, unknown>;
  return { raw: limpar(raw, false), yaml };
}

/** Só os campos conhecidos (com `estrito`, campo desconhecido é erro 400). */
export function limpar(raw: unknown, estrito = true): Record<string, unknown> {
  if (!isObj(raw)) throw new EditorError("a bancada precisa ser um objeto");
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!(CAMPOS_BANCADA as readonly string[]).includes(k)) {
      if (estrito) throw new EditorError(`campo desconhecido na bancada: ${k} (use ${CAMPOS_BANCADA.join(", ")})`);
      continue;
    }
    if (v === null || v === undefined || (Array.isArray(v) && !v.length && (k === "tecnicas" || k === "checklist" || k === "produz" || k === "consome"))) continue;
    out[k] = v;
  }
  if (Array.isArray(out.agentes)) {
    out.agentes = (out.agentes as unknown[]).map((a, i) => {
      if (!isObj(a)) throw new EditorError(`agente #${i + 1} precisa ser um objeto`);
      const ag: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(a)) {
        if (!(CAMPOS_AGENTE as readonly string[]).includes(k)) {
          if (estrito) throw new EditorError(`campo desconhecido no agente ${String(a.id ?? i + 1)}: ${k} (use ${CAMPOS_AGENTE.join(", ")})`);
          continue;
        }
        if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length && (k === "tecnicas" || k === "skills"))) continue;
        ag[k] = v;
      }
      return ag;
    });
  }
  if (Array.isArray(out.fases)) {
    out.fases = (out.fases as unknown[]).map((f, i) => {
      if (!isObj(f)) throw new EditorError(`fase #${i + 1} precisa ser um objeto`);
      const fa: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(f)) {
        if (!(CAMPOS_FASE as readonly string[]).includes(k)) {
          if (estrito) throw new EditorError(`campo desconhecido na fase ${String(f.id ?? i + 1)}: ${k} (use ${CAMPOS_FASE.join(", ")})`);
          continue;
        }
        if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length && (k === "guias" || k === "criterios" || k === "leiaNoPlano"))) continue;
        fa[k] = v;
      }
      return fa;
    });
  }
  return out;
}

/** Bancada em branco: um agente principal (implementador) e três etapas. */
export function bancadaEmBranco(id: string, nome: string): Record<string, unknown> {
  return {
    id,
    nome,
    nomeCurto: nome,
    icone: "bench",
    versao: 1,
    descricao: "",
    tipos: [...TIPOS_PROJETO], // serve a todos os tipos até o usuário restringir (senão não dá para anexar)
    etapas: ["Entender o pedido", "Executar", "Conferir o resultado"],
    agentes: [
      {
        id: "implementador",
        papel: "implementador",
        principal: true,
        gravarEm: ["src/**", "test/**"],
        prompt: `Você trabalha na bancada ${nome}. Leia o pedido e o plano, faça o trabalho dentro dos caminhos permitidos e confira antes de encerrar.`,
      },
    ],
  };
}

export class EditorBancadas {
  constructor(
    readonly embutidas: string,
    readonly usuario: string,
  ) {}

  /**
   * Valida um YAML (objeto) com o carregador de verdade: grava numa pasta temporária dentro da biblioteca do usuário
   * (para `skills.dir` relativo resolver igual) e chama `loadBancada`. Nada da biblioteca muda.
   */
  validar(raw0: unknown): { bancada?: BancadaDef; issues: BancadaIssue[]; avisos: BancadaIssue[]; raw: Record<string, unknown> } {
    const raw = limpar(raw0);
    const id = typeof raw.id === "string" ? raw.id : "";
    if (!ID_BANCADA.test(id)) throw new EditorError(`id inválido: "${id}" (minúsculas, números e hífen, até 41)`);
    for (const a of (raw.agentes as Record<string, unknown>[] | undefined) ?? [])
      if (a.papel !== undefined && !(PAPEIS_BANCADA as readonly string[]).includes(String(a.papel)) && a.papel !== "chefe") throw new EditorError(`papel desconhecido: ${String(a.papel)} (use ${PAPEIS_BANCADA.join(", ")})`);
    mkdirSync(this.usuario, { recursive: true });
    const tmp = join(this.usuario, `.validar-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const dir = join(tmp, id);
    mkdirSync(dir, { recursive: true });
    try {
      writeFileSync(join(dir, "bancada.yaml"), stringify(raw));
      const r = loadBancada(dir, this.usuario, { raizes: [this.embutidas] });
      return { ...r, raw };
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  /** Grava `<usuario>/<id>/bancada.yaml` (arquivo temporário + rename). Com `arquivar`, guarda antes o YAML atual como versão `n`. */
  gravar(raw: Record<string, unknown>, opts: { arquivar?: { versao: number; yaml: string } } = {}) {
    const id = String(raw.id);
    const dir = join(this.usuario, id);
    mkdirSync(dir, { recursive: true });
    if (opts.arquivar) {
      const vdir = join(dir, "versoes", String(opts.arquivar.versao));
      mkdirSync(vdir, { recursive: true });
      atomico(join(vdir, "bancada.yaml"), opts.arquivar.yaml);
    }
    atomico(join(dir, "bancada.yaml"), `# Bancada editada no Armes (docs/BANCADAS.md, "Editor de bancadas").\n${stringify(raw)}`);
  }

  /** A bancada é do usuário (tem pasta na biblioteca dele)? */
  temCopia(id: string) {
    return ID_BANCADA.test(id) && existsSync(join(resolve(this.usuario), id, "bancada.yaml"));
  }
}

function atomico(file: string, text: string) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}
