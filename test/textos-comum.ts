/**
 * O que todo texto de especialista precisa cumprir (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T2.5, T3.7, T3.8 e T5.3). Usado por
 * textos-alto, textos-extra e textos-maximo. Não é arquivo de teste.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { carregarEspecialistas, FERRAMENTAS_ESPECIALISTA, type Especialista } from "../src/conversa/especialistas.js";
import * as descricoes from "../src/conversa/ferramentas/descricoes.js";
import { catalogoDeSkills } from "../src/conversa/skills.js";
import { ROOT } from "../src/core/config.js";

const AGENTES = join(ROOT, "agentes");
export const GUIAS = join(AGENTES, "skills");
const EXTERNAS = join(AGENTES, "skills-externas");
const ler = (caminho: string) => readFileSync(caminho, "utf8").replace(/\r\n/g, "\n");

export const carga = carregarEspecialistas([{ dir: AGENTES, origem: "armes" }]);
export const servidores = (parseYaml(ler(join(AGENTES, "mcp", "catalogo.yaml"))) as { servidores: { id: string; para: string[] }[] }).servidores;
export const externas = (JSON.parse(ler(join(EXTERNAS, "manifesto.json"))) as { repositorios: { skills?: { id: string; especialistas: string[] }[] }[] }).repositorios.flatMap((r) => r.skills ?? []);
export const nomesDeGuias = readdirSync(GUIAS).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));

export function especialista(id: string): Especialista {
  const e = carga.lista.find((x) => x.id === id);
  assert.ok(e, `falta agentes/${id}.md: ${carga.erros.join("; ")}`);
  return e;
}

/** Nomes de ferramentas e de campos que o modelo vê, tirados de descricoes.ts. */
function nomesDoArmes(): Set<string> {
  const nomes = new Set<string>(FERRAMENTAS_ESPECIALISTA);
  const juntar = (v: unknown): void => {
    if (!v || typeof v !== "object") return;
    const o = v as { name?: unknown; properties?: Record<string, unknown> };
    if (typeof o.name === "string") nomes.add(o.name);
    for (const k of Object.keys(o.properties ?? {})) nomes.add(k);
    Object.values(v).forEach(juntar);
  };
  for (const v of Object.values(descricoes)) juntar(typeof v === "function" ? (v as (l: never[]) => unknown)([]) : v);
  return nomes;
}
const DO_ARMES = nomesDoArmes();
/** aparecem entre crases nos exemplos e são do código do projeto, não do Armes */
const DE_CODIGO = new Set(["node_modules", "nome_completo", "lock_timeout"]);
/** ferramentas de outros apps e do fluxo antigo, que o chat não tem */
const DE_FORA = /`(Read|Write|Edit|MultiEdit|Bash|Grep|Glob|Task|TodoWrite|WebSearch|WebFetch|AskUserQuestion|ver_imagem|concluir_fase|concluir_tarefa|definir_tarefas|definir_infraestrutura|definir_plataformas|apresentar_artefato)`/;

const SECOES = ["Como trabalhar", "Régua", "Escolhas", "Exemplo", "Vícios", "Entrega"];
const citados = (texto: string, padrao: RegExp) => [...new Set([...texto.matchAll(padrao)].map((m) => m[1]!))];
const GUIA_CITADO = /`((?:guia|modelo)-[a-z0-9-]+)`/g;
const EXTERNA_CITADA = /(?:skill\s+externa|[Aa]bra\s+a)\s+`([a-z0-9-]+)`/g;

export function conferirEspecialista(id: string): Especialista {
  const e = especialista(id);
  const corpo = e.instrucao.replace(/\r\n/g, "\n");
  const linhas = corpo.split("\n").length;
  assert.ok(linhas >= 40 && linhas <= 90, `${id}: corpo com ${linhas} linhas`);
  assert.ok(e.quandoUsar.length <= 300, `${id}: quando_usar com ${e.quandoUsar.length} caracteres`);
  assert.deepEqual(citados(corpo, /^## (.+)$/gm), SECOES, `${id}: seções`);

  // ferramentas
  assert.doesNotMatch(corpo, DE_FORA, id);
  for (const nome of citados(corpo, /`([a-z]+(?:_[a-z]+)+)`/g)) assert.ok(DO_ARMES.has(nome) || DE_CODIGO.has(nome), `${id}: \`${nome}\` não existe em descricoes.ts`);
  for (const f of FERRAMENTAS_ESPECIALISTA) if (corpo.includes(`\`${f}\``)) assert.ok(e.ferramentas.includes(f), `${id}: cita ${f}, que não está em ferramentas`);

  // guias: declarado existe e é citado; citado é declarado
  const guias = [...e.skills, ...e.guias];
  const noCorpo = citados(corpo, GUIA_CITADO);
  for (const g of noCorpo) assert.ok(guias.includes(g), `${id}: cita ${g}, que não está nos guias dele`);
  for (const g of guias) {
    assert.ok(existsSync(join(GUIAS, `${g}.md`)), `${id}: o guia ${g} não existe`);
    assert.ok(noCorpo.includes(g), `${id}: declara ${g} e não diz quando abrir`);
  }

  // skills de terceiros: a citada existe e o manifesto a dá a este especialista
  const porNome = externas.filter((s) => corpo.includes(`\`${s.id}\``) && !servidores.some((m) => m.id === s.id));
  for (const nome of citados(corpo, EXTERNA_CITADA)) assert.ok(externas.some((s) => s.id === nome), `${id}: a skill externa ${nome} não existe`);
  for (const s of porNome) assert.ok(s.especialistas.includes(id), `${id}: a skill externa ${s.id} não é dele`);

  // e o `usar_skill` dele abre tudo o que o texto manda abrir
  const catalogo = catalogoDeSkills({ pastas: [{ dir: GUIAS, origem: "armes" }], externas: EXTERNAS, para: { id, guias: e.guias } });
  for (const nome of [...e.guias, ...porNome.map((s) => s.id)]) assert.ok(catalogo.carregar(nome).length > 0, `${id}: ${nome} não abre`);
  if (e.guias.length || porNome.length) assert.ok(e.ferramentas.includes("usar_skill"), `${id}: sem usar_skill`);

  // MCP: o cabeçalho e o `para` do catálogo dizem o mesmo, e o texto diz o que é de cada um
  const oferecidos = servidores.filter((s) => s.para.includes(id)).map((s) => s.id);
  assert.deepEqual([...e.mcp].sort(), oferecidos.sort(), `${id}: campo mcp e \`para\` do catálogo`);
  for (const m of e.mcp) assert.ok(corpo.includes(`\`${m}\``), `${id}: não cita o servidor ${m}`);
  for (const m of citados(corpo, /servidor\s+`([a-z0-9-]+)`/g)) assert.ok(e.mcp.includes(m), `${id}: cita o servidor ${m} sem declarar`);
  if (e.mcp.length) assert.match(corpo, /[Ss]em\s+(elas?|nenhum)/, `${id}: não diz o que fazer sem o servidor`);
  return e;
}

/** Quem revisa só lê, e a reserva dele nunca é um modelo mais fraco. */
export function conferirRevisor(e: Especialista): void {
  const forca = ["leve", "medio", "pesado"];
  assert.equal(e.grupo, "revisar", e.id);
  assert.deepEqual(e.escrita, [], e.id);
  for (const f of ["write_file", "edit_file"] as const) assert.ok(!e.ferramentas.includes(f), `${e.id} tem ${f}`);
  if (e.modeloReserva) assert.ok(forca.indexOf(e.modeloReserva) >= forca.indexOf(e.modelo), `${e.id}: reserva mais fraca`);
}

export const lerGuia = (nome: string) => ler(join(GUIAS, `${nome}.md`));
