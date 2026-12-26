/**
 * Artefatos do modo demonstração (sem chave, sem modelo): um pedido de "dashboard", "painel", "tabela", "gráfico" ou
 * "artefato" no chat global devolve uma página de exemplo com o estado e o custo reais dos projetos. O HTML usa as
 * bibliotecas embutidas (armes:lib/estilo.css e armes:lib/graficos.js).
 */

import { emDolares } from "../core/dinheiro.js";

/** Pedido de artefato no modo demo (e não um pedido de construir código ou mexer no banco). */
export const PEDIDO_ARTEFATO = /\b(dashboard|painel|tabela|gr[aá]fico|artefato)\b/i;
const NAO_E_ARTEFATO = /\b(implement\w*|corrij\w*|corrig\w*|programe|codifi\w*|migra\w*|sql|schema|banco de dados)\b/i;

export const pedeArtefato = (msg: string) => PEDIDO_ARTEFATO.test(msg) && !NAO_E_ARTEFATO.test(msg);

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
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

/** Painel do chat global: projetos (tabela) e custo por projeto (gráfico). */
export function htmlDemoGlobal(projetos: { nome: string; estado: string; ocupado: boolean; pendencias: number; custo: number; arquivado: boolean }[]): string {
  const ativos = projetos.filter((p) => !p.arquivado);
  const total = ativos.reduce((s, p) => s + p.custo, 0);
  const linhas = ativos
    .map((p) => `<tr><td>${esc(p.nome)}</td><td><span class="etq ${p.ocupado || p.pendencias ? "warn" : ""}">${esc(p.estado)}</span></td><td class="num">${p.pendencias}</td><td class="num">${esc(emDolares(p.custo))}</td></tr>`)
    .join("");
  const corpo = `<div class="cartoes">
<div class="cartao"><small>Projetos</small><strong>${ativos.length}</strong></div>
<div class="cartao"><small>Rodando agora</small><strong>${ativos.reduce((s, p) => s + (p.ocupado ? 1 : 0), 0)}</strong></div>
<div class="cartao"><small>Custo real</small><strong>${esc(emDolares(total))}</strong></div>
</div>
<table><thead><tr><th>Projeto</th><th>Estado</th><th class="num">Pendências</th><th class="num">Custo</th></tr></thead><tbody>${linhas || '<tr><td colspan="4">Nenhum projeto ainda.</td></tr>'}</tbody></table>`;
  return pagina("Painel dos projetos", corpo, { titulo: "Custo por projeto", rotulos: ativos.map((p) => p.nome), valores: ativos.map((p) => p.custo) });
}
