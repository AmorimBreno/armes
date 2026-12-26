/* Armes · McpView: servidores MCP (ferramentas de fora) no chat simples. Só devolve HTML; quem liga na tela é o global-chat.js.
   CSS em mcp-view.css. Formas SituacaoMcp e CartaoMcp em src/conversa/tipos.ts.

   McpView.lista(situacoes, { especialistas })       → todos os servidores, primeiro os que precisam de você.
     botões [data-mcp-acao="pedir" | "desligar"][data-mcp="id do servidor"] (POST /api/projects/:id/mcp/:servidor)
   McpView.cartao(cartao, { respondido, acoes, prazoMin }) → o pedido de aprovação, com o comando e todas as ferramentas.
     botões [data-act="rótulo"], como os outros cartões; acoes: os rótulos que o app mandou (ask.opts), o primeiro é o principal
   McpView.marcados(el)                              → nomes das ferramentas marcadas no cartão; vão em `marcados` na decisão
   McpView.falta(el, recusar)                        → por que ainda não dá para ligar ("" = dá); recusar: o rótulo do botão que não liga */
(function (g) {
  "use strict";
  const ACOES = ["Ligar", "Não ligar"];
  /* nome, descrição e comando são texto de fora, e é por eles que a pessoa decide: caractere invisível ou que inverte a
     ordem das letras aparece como código, para o cartão não mostrar uma coisa e rodar outra */
  const OCULTOS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/gu;
  const attr = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));   // valor que volta para o app: igual ao que veio
  const esc = (s) => attr(String(s == null ? "" : s).replace(/\r\n/g, "\n").replace(OCULTOS, (c) => "\\u{" + c.codePointAt(0).toString(16) + "}"));
  const ico = (n, s) => (g.Hz && g.Hz.ico ? g.Hz.ico(n, s) : "");
  const lista = (x) => (Array.isArray(x) ? x.filter(Boolean) : []);
  const plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);
  const nomeDe = (id, esp) => {
    const e = lista(esp).find((x) => x.id === id); if (e && e.nome) return e.nome;
    const t = String(id || "").split(/[-_]+/).join(" ").trim(); return t ? t[0].toUpperCase() + t.slice(1) : "";
  };

  /* estado → [grupo, texto da etiqueta, tom, ícone, o que significa, botão, ação] */
  const PEDIR = "pedir", DESLIGAR = "desligar";
  const ESTADO = {
    mudou: ["voce", "Mudou depois do seu ok", "is-warn", "warning", () => "As ferramentas não são mais as que você aprovou. Nenhuma está em uso.", "Ver o que mudou", PEDIR],
    "falta-variavel": ["voce", "Falta configurar", "is-warn", "warning", (s) => { const v = lista(s.variaveis); return v.length ? "Precisa " + (v.length === 1 ? "desta variável" : "destas variáveis") + " no seu computador: " + v.join(", ") + "." : "Precisa de uma variável no seu computador."; }, "Tentar de novo", PEDIR],
    "falta-node": ["voce", "Falta o Node.js", "is-warn", "warning", () => "Instale o Node.js neste computador e abra o Armes de novo.", "Tentar de novo", PEDIR],
    erro: ["voce", "Não ligou", "is-err", "close", () => "O servidor não respondeu como devia.", "Tentar de novo", PEDIR],
    ligando: ["ligado", "Ligando", "is-hi", "clock", () => "Conferindo a lista de ferramentas.", "", ""],
    ligado: ["ligado", "Ligado", "is-ok", "check", null, "Desligar", DESLIGAR],
    desligado: ["desligado", "Desligado", "", "stop", null, "Ligar", PEDIR],
  };
  const GRUPO = [["voce", "Precisam de você"], ["ligado", "Ligados"], ["desligado", "Desligados"]];
  const comando = (c) => lista(c).map((a) => (/[\s"]/.test(a) ? JSON.stringify(a) : a)).join(" ");
  const selo = (f) => (f.soLeitura ? '<span class="gask__stag">' + ico("eye", 12) + "Só lê</span>" : '<span class="gask__stag is-warn">' + ico("pencil", 12) + "Pode alterar</span>");

  function servidorHtml(sit, o) {
    const s = sit.servidor || {}, e = ESTADO[sit.estado] || ["voce", "Situação desconhecida", "is-warn", "warning", null, "Tentar de novo", PEDIR];
    const fs = lista(s.ferramentas), lib = lista(sit.liberadas), para = lista(s.para).map((x) => nomeDe(x, o.especialistas));
    const diz = sit.estado === "ligado" ? plural(lib.length, "ferramenta liberada", "ferramentas liberadas") + (fs.length ? " de " + fs.length : "") + "." : e[4] ? e[4](s) : "";
    const repo = /^https:\/\//.test(s.repo || "") ? '<a href="' + esc(s.repo) + '" target="_blank" rel="noopener noreferrer">' + esc(s.repo) + "</a>" : esc(s.repo);
    const dados = [["Comando", s.comando && "<code>" + esc(comando(s.comando)) + "</code>"], ["Versão", esc(s.versao)], ["De quem é", esc(s.autor)], ["Endereço", repo], ["Licença", esc(s.licenca)], ["Quem usa", esc(para.join(", "))], ["Variáveis", esc(lista(s.variaveis).join(", "))]].filter((x) => x[1]);
    return '<li class="mcpv__it" data-estado="' + esc(sit.estado) + '"><div class="mcpv__hd"><div class="mcpv__tx"><p class="mcpv__n"><strong>' + esc(s.nome || s.id) + '</strong><span class="gask__stag ' + e[2] + '">' + ico(e[3], 12) + e[1] + "</span></p>" +
      (s.descricao ? "<p>" + esc(s.descricao) + "</p>" : "") + (diz ? '<p class="mcpv__diz">' + esc(diz) + "</p>" : "") + (sit.detalhe ? '<p class="mcpv__det">' + esc(sit.detalhe) + "</p>" : "") + "</div>" +
      (e[5] ? '<button class="mcpv__btn" type="button" data-mcp-acao="' + e[6] + '" data-mcp="' + attr(s.id) + '" aria-label="' + esc(e[5] + ": " + (s.nome || s.id)) + '">' + e[5] + "</button>" : "") + "</div>" +
      '<details class="mcpv__mais"><summary>' + ico("chevron-down", 12) + "<span>O que roda e " + plural(fs.length, "ferramenta", "ferramentas") + "</span></summary>" +
      "<dl>" + dados.map((d) => "<div><dt>" + d[0] + "</dt><dd>" + d[1] + "</dd></div>").join("") + "</dl>" +
      (fs.length ? '<ul class="mcpv__fs">' + fs.map((f) => "<li><p><code>" + esc(f.nome) + "</code>" + selo(f) + (sit.estado === "ligado" && !lib.includes(f.nome) ? '<span class="gask__stag">Não liberada</span>' : "") + "</p>" + (f.descricao ? "<p>" + esc(f.descricao) + "</p>" : "") + "</li>").join("") + "</ul>" : "") +
      "</details></li>";
  }

  function listaHtml(situacoes, o) {
    o = o || {};
    const ss = lista(situacoes), grupoDe = (s) => (ESTADO[s.estado] || ["voce"])[0];
    if (!ss.length) return '<section class="mcpv" aria-label="Servidores MCP"><p class="mcpv__lead">Nenhum servidor MCP no catálogo.</p></section>';
    return '<section class="mcpv" aria-label="Servidores MCP"><p class="mcpv__lead">São programas de fora que dão ferramentas novas aos agentes. Antes de ligar, um cartão no chat mostra o que vai rodar e espera o seu ok.</p>' +
      GRUPO.map((gr) => { const l = ss.filter((s) => grupoDe(s) === gr[0]); return l.length ? '<h4 class="mcpv__h">' + gr[1] + " (" + l.length + ')</h4><ul class="mcpv__l">' + l.map((s) => servidorHtml(s, o)).join("") + "</ul>" : ""; }).join("") + "</section>";
  }

  /* o texto da ferramenta é o do servidor, quase sempre em inglês: fica dobrado, menos o em português e o da que mudou, que é para ler */
  const emPortugues = (s) => /[ãõáéíóúâêôç]|\b(uma?|para|com|dos|das|pelo|pela)\b/i.test(String(s || ""));
  const aVista = (f) => !!f.nova || emPortugues(f.descricao);
  /* npx, uvx, docker run…: o programa não está no computador, vem da internet na hora */
  const baixa = (c) => /^\s*(?:\w+=(?:"[^"]*"|\S*)\s+)*"?(npx|bunx|uvx|pipx|pnpx|docker|podman)(\.cmd|\.exe)?"?\s|\b(pnpm|yarn)\s+dlx\s/i.test(String(c || ""));

  function cartaoHtml(cartao, o) {
    if (!cartao) return "";
    o = o || {};
    const feito = !!o.respondido, fs = lista(cartao.ferramentas), novas = fs.filter((f) => f.nova), acoes = lista(o.acoes).length ? lista(o.acoes) : ACOES, nome = esc(cartao.nome || cartao.servidor);
    /* respondido, a lista recolhe: a conversa segue e ela pode ser comprida */
    const dobrar = (h) => (feito ? '<details class="gask__rev mcpc__det"><summary>' + ico("chevron-down", 12) + "<span>Ver as ferramentas (" + fs.length + ")</span></summary>" + h + "</details>" : h);
    const linha = (f) => {
      const h = '<span class="mcpc__f"><span class="mcpc__n"><code>' + esc(f.nome) + "</code>" + selo(f) + (f.nova ? '<span class="gask__stag is-hi">' + ico("plus", 12) + "Nova ou mudou</span>" : "") + '</span>' + (f.descricao && aVista(f) ? '<span class="mcpc__d">' + esc(f.descricao) + "</span>" : "") + "</span>";
      return '<li class="mcpc__i' + (f.nova ? " is-nova" : "") + '">' + (feito ? h : '<label><input type="checkbox" data-ferramenta value="' + attr(f.nome) + '" checked>' + h + "</label>") + "</li>";
    };
    const deFora = fs.filter((f) => f.descricao && !aVista(f)), min = Math.round(+o.prazoMin || 0);
    const emIngles = deFora.length ? '<details class="gask__rev mcpc__det"><summary>' + ico("chevron-down", 12) + "<span>O que o programa diz de cada uma</span></summary><dl>" + deFora.map((f) => "<div><dt><code>" + esc(f.nome) + "</code></dt><dd>" + esc(f.descricao) + "</dd></div>").join("") + "</dl></details>" : "";
    return '<section class="gask is-phase mcpc" aria-label="Pedido para ligar ' + nome + '"><p class="mcpc__crumb">' + ico("server", 14) + "Ferramenta de fora (MCP)</p>" +
      '<h4 class="mcpc__q">Ligar o servidor ' + nome + "?</h4>" + (cartao.motivo ? "<p>" + esc(cartao.motivo) + "</p>" : "") +
      (baixa(cartao.comando) && !feito ? '<p class="gask__warn" role="status"><span class="gask__warn-i" aria-hidden="true">' + ico("warning", 14) + "</span><span>Isto baixa um programa da internet e roda no seu computador. Ligue só se você confia em quem fez.</span></p>" : "") +
      '<dl class="mcpc__box"><div><dt>Vai rodar no seu computador</dt><dd><pre>' + esc(cartao.comando) + "</pre></dd></div><div><dt>De quem é</dt><dd>" + esc(cartao.origem) + "</dd></div></dl>" +
      (novas.length && !feito ? '<p class="gask__warn" role="status"><span class="gask__warn-i" aria-hidden="true">' + ico("warning", 14) + "</span><span>" + plural(novas.length, "ferramenta é nova ou mudou", "ferramentas são novas ou mudaram") + " em relação ao que você tinha visto. Leia antes de ligar.</span></p>" : "") +
      (fs.length ? dobrar('<div role="group" aria-label="Ferramentas">' + (feito ? "" : '<p class="mcpc__h"><b>Ferramentas (' + fs.length + ")</b> Desmarque o que você não quer liberar.</p>") + '<ul class="mcpc__l">' + novas.concat(fs.filter((f) => !f.nova)).map(linha).join("") + "</ul>" + emIngles + "</div>") : '<p class="mcpc__h">O catálogo não diz que ferramentas ele tem.</p>') +
      (feito ? respondidoHtml(o.respondido)
        : (fs.some((f) => !f.soLeitura) ? '<p class="gask__hint">As que podem alterar pedem permissão a cada uso, menos no modo Autônomo.</p>' : "") +
          '<p class="gask__hint">Se você não ligar, o Chefe segue sem ele.' + (min > 0 ? " Sem resposta em " + plural(min, "minuto", "minutos") + ", ele não liga." : "") + "</p>" +
          '<div class="gask__opts" role="group" aria-label="Resposta">' + acoes.map((a, i) => '<button type="button" data-act="' + attr(a) + '"' + (i ? "" : ' class="is-pri"') + ">" + esc(a) + "</button>").join("") + "</div>") + "</section>";
  }
  const respondidoHtml = (r) => '<p class="gm__done">' + (r === "—" ? "Pedido encerrado sem resposta." : r === true ? "Já respondido." : "Você escolheu: <strong>" + esc(r) + "</strong>") + "</p>";
  const marcados = (el) => (el ? [...el.querySelectorAll("input[data-ferramenta]:checked")].map((i) => i.value) : []);

  function falta(el, recusar) {
    if (marcados(el).length) return "";
    return el && el.querySelector("input[data-ferramenta]") ? "Marque ao menos uma ferramenta para ligar" + (recusar ? ", ou escolha “" + recusar + "”" : "") + "." : "O catálogo não diz que ferramentas este servidor tem, então não há o que ligar.";
  }

  g.McpView = { lista: listaHtml, cartao: cartaoHtml, marcados, falta, ACOES };
})(window);
