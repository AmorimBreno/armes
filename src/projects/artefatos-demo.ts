/**
 * Artefatos do modo demonstração (sem chave, sem modelo): um pedido de "dashboard", "painel", "tabela", "gráfico" ou
 * "artefato" no chat de um projeto ou no chat global devolve um artefato HTML de exemplo, montado com o estado real que o
 * núcleo já tem (bancadas e custo do projeto; projetos e custos no global). Serve para o front e os testes funcionarem
 * sem chave. O HTML usa as bibliotecas embutidas (armes:lib/estilo.css e armes:lib/graficos.js).
 */

import { emDolares } from "../core/dinheiro.js";

/** Pedido de artefato no modo demo (e não um pedido de construir código ou mexer no banco). */
export const PEDIDO_ARTEFATO = /\b(dashboard|painel|tabela|gr[aá]fico|artefato)\b/i;
const NAO_E_ARTEFATO = /\b(implement\w*|corrij\w*|corrig\w*|programe|codifi\w*|migra\w*|sql|schema|banco de dados)\b/i;

export const pedeArtefato = (msg: string) => PEDIDO_ARTEFATO.test(msg) && !NAO_E_ARTEFATO.test(msg);

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const ESTADO: Record<string, [string, string]> = {
  idle: ["parada", ""],
  parada: ["parada", ""],
  running: ["rodando", "warn"],
  rodando: ["rodando", "warn"],
  waiting: ["esperando você", "warn"],
  done: ["concluída", "ok"],
  "concluída": ["concluída", "ok"],
  draft: ["rascunho", ""],
  archived: ["arquivado", ""],
};
const etq = (s: string) => {
  const [t, c] = ESTADO[s] ?? [s, ""];
  return `<span class="etq ${c}">${esc(t)}</span>`;
};

function pagina(titulo: string, corpo: string, grafico: { rotulos: string[]; valores: number[]; titulo: string }) {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>${esc(titulo)}</title>
<link rel="stylesheet" href="armes:lib/estilo.css">
</head>
<body>
<h1>${esc(titulo)}</h1>
${corpo}
<div class="grafico"><div id="grafico"></div></div>
<p class="sub">Gerado pelo Armes (modo demonstração). Dados do estado atual, sem rede.</p>
<script src="armes:lib/graficos.js"></script>
<script>
ArmesGraficos.barras("#grafico", ${JSON.stringify({ titulo: grafico.titulo, rotulos: grafico.rotulos, series: [{ nome: "Custo (US$)", valores: grafico.valores }] }).replace(/</g, "\\u003c")});
</script>
</body>
</html>
`;
}

export interface DadosProjetoDemo {
  nome: string;
  bancadas: { nome: string; estado: string }[];
  custo: { total: number; parts: [string, number][] };
}

const valor = (s = "0") => Number(s.replace(",", "."));

/** Lê nome, bancadas e custo do contexto que o gerente de projetos monta para o chefe (src/projects/manager.ts). */
export function dadosDoContexto(context: string): DadosProjetoDemo {
  const nome = context.match(/^Projeto: (.+?) \(/m)?.[1] ?? "o projeto";
  const linha = context.match(/^Bancadas: (.+?)\.?$/m)?.[1] ?? "";
  const bancadas = linha
    .split(/,\s*/)
    .map((x) => x.match(/^(.+?) \((\w+)\)$/))
    .filter((x): x is RegExpMatchArray => !!x)
    .map((x) => ({ nome: x[1], estado: x[2] }));
  const cl = context.match(/^Custo real até agora: US\$ (\d+(?:[.,]\d+)?)(?: \((.*)\))?\.?$/m);
  const parts: [string, number][] = (cl?.[2] ?? "")
    // com espaço: a vírgula sem ele é a dos centavos
    .split(/,\s+/)
    .map((p) => p.match(/^(.+?) US\$ (\d+(?:[.,]\d+)?)$/))
    .filter((x): x is RegExpMatchArray => !!x)
    .map((x) => [x[1], valor(x[2])]);
  return { nome, bancadas, custo: { total: valor(cl?.[1]), parts } };
}

/** Painel de um projeto: estado das bancadas (tabela) e custo por parte (gráfico). */
export function htmlDemoProjeto(d: DadosProjetoDemo): string {
  const linhas = d.bancadas.map((b) => `<tr><td>${esc(b.nome)}</td><td>${etq(b.estado)}</td></tr>`).join("");
  const feitas = d.bancadas.filter((b) => b.estado === "done").length;
  const parts = d.custo.parts.length ? d.custo.parts : ([["Chat", d.custo.total]] as [string, number][]);
  const corpo = `<div class="cartoes">
<div class="cartao"><small>Bancadas</small><strong>${d.bancadas.length}</strong></div>
<div class="cartao"><small>Concluídas</small><strong>${feitas}</strong></div>
<div class="cartao"><small>Custo real</small><strong>${esc(emDolares(d.custo.total))}</strong></div>
</div>
<table><thead><tr><th>Bancada</th><th>Estado</th></tr></thead><tbody>${linhas || '<tr><td colspan="2">Nenhuma bancada.</td></tr>'}</tbody></table>`;
  return pagina(`Painel de ${d.nome}`, corpo, { titulo: "Custo por parte", rotulos: parts.map((p) => p[0]), valores: parts.map((p) => p[1]) });
}

/** Resposta do chefe no modo demo para um pedido de painel: frase + bloco ```artefato. */
export function demoArtefatoReply(msg: string, context: string): string | undefined {
  // a própria mensagem traz um bloco ```artefato: apresenta como veio (testar o renderizador sem chave; só no modo demo)
  const i = msg.indexOf("```artefato");
  if (i >= 0) return `Apresento o artefato que você mandou.\n\n${msg.slice(i)}`;
  if (!pedeArtefato(msg)) return undefined;
  const d = dadosDoContexto(context);
  return `Montei um painel com o estado das bancadas e o custo do projeto. Ele abre como aba e como peça no whiteboard.\n\n\`\`\`artefato Painel de ${d.nome}\n${htmlDemoProjeto(d)}\`\`\``;
}

/** Painel do chat global: projetos (tabela) e custo por projeto (gráfico). */
export function htmlDemoGlobal(projetos: { nome: string; status: string; bancadas: number; rodando: number; pendencias: number; custo: number; arquivado: boolean }[]): string {
  const ativos = projetos.filter((p) => !p.arquivado);
  const total = ativos.reduce((s, p) => s + p.custo, 0);
  const linhas = ativos
    .map((p) => `<tr><td>${esc(p.nome)}</td><td>${etq(p.status)}</td><td class="num">${p.bancadas}</td><td class="num">${p.pendencias}</td><td class="num">${esc(emDolares(p.custo))}</td></tr>`)
    .join("");
  const corpo = `<div class="cartoes">
<div class="cartao"><small>Projetos</small><strong>${ativos.length}</strong></div>
<div class="cartao"><small>Rodando agora</small><strong>${ativos.reduce((s, p) => s + p.rodando, 0)}</strong></div>
<div class="cartao"><small>Custo real</small><strong>${esc(emDolares(total))}</strong></div>
</div>
<table><thead><tr><th>Projeto</th><th>Estado</th><th class="num">Bancadas</th><th class="num">Pendências</th><th class="num">Custo</th></tr></thead><tbody>${linhas || '<tr><td colspan="5">Nenhum projeto ainda.</td></tr>'}</tbody></table>`;
  return pagina("Painel dos projetos", corpo, { titulo: "Custo por projeto", rotulos: ativos.map((p) => p.nome), valores: ativos.map((p) => p.custo) });
}
