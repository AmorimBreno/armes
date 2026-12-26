/* Armes · Recibo: o que ficou de um trabalho do chat simples, na resposta final (formas em src/conversa/tipos.ts: Recibo e BotaoTrabalho).
   Fechado, uma linha: "Conferido: 3. Não conferido: 1. US$ 0,42". Aberto, item por item, quem trabalhou e quanto custou.
   Só monta HTML: quem ouve os cliques é o chat (global-chat.js), por [data-tr-acao]. CSS: recibo.css.

   Recibo.html(recibo, acoes, { semSaldo }) → HTML ("" sem nada a mostrar). `recibo` pode faltar: mensagem que só tem botões.
   Recibo.saldo(raiz, semSaldo): liga e desliga, sem redesenhar, os botões que precisam de saldo no mês. */
(function (g) {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ico = (n, s) => (g.ArmesIcons ? g.ArmesIcons.svg(n, { size: s }) : "");
  const plural = (n, a, b) => n + " " + (n === 1 ? a : b);
  const usd = (v) => "US$ " + (v > 0 && v < 0.01 ? v.toFixed(4) : (+v || 0).toFixed(2)).replace(".", ",");
  const tempo = (ms) => { const s = Math.round((+ms || 0) / 1000); return s >= 60 ? Math.round(s / 60) + " min" : s + " s"; };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const ESTADO = { concluido: ["ok", "check", "Concluído"], nao_concluido: ["erro", "warning", "Não concluído"], parado: ["neutro", "pause", "Parado"] }, EM_PARTE = ["neutro", "info", "Concluído em parte"];
  /* grupo de cada situação: [grupo da contagem, ícone]. Uma situação que esta tela não conhece conta como não conferida */
  const SIT = {
    "conferido por comando": ["ok", "check"], "conferido na tela": ["ok", "check"], "revisado": ["ok", "check"],
    "não conferido": ["falta", "info"], "não revisado": ["falta", "info"], "não concluído": ["erro", "warning"], "já falhava antes": ["antes", "clock"],
  };
  const sitDe = (i) => SIT[i.situacao] || SIT["não conferido"];
  const CONTA = [["ok", "Conferido"], ["falta", "Não conferido"], ["erro", "Não concluído"], ["antes", "Já falhava antes"]];
  const lista = (v) => (Array.isArray(v) ? v : []);

  function linha(r) {
    const itens = lista(r.itens), n = {}, custo = " " + usd(r.custoUsd) + (r.simulado ? " (simulado)" : "");
    /* um item só, e ele ficou para trás: a linha diz qual, em vez de "Não conferido: 1" */
    if (itens.length === 1 && itens[0].texto && (r.emParte || r.estado === "nao_concluido") && sitDe(itens[0])[0] !== "ok") { const x = String(itens[0].texto).replace(/\s+/g, " ").trim(); return (x.length > 90 ? x.slice(0, 89).trimEnd() + "…" : /[.!?]$/.test(x) ? x : x + ".") + custo; } itens.forEach((i) => { const k = sitDe(i)[0]; n[k] = (n[k] || 0) + 1; });
    const partes = CONTA.filter((c) => n[c[0]]).map((c) => c[1] + ": " + n[c[0]] + ".");
    if (!itens.length) partes.push(r.semItens || (r.arquivos ? "Nada foi conferido." : "Nenhum arquivo mudou."));
    return partes.join(" ") + custo;
  }
  function itemHtml(i) {
    const s = sitDe(i);
    return '<li data-g="' + s[0] + '"><span class="rc__ii">' + ico(s[1], 14) + '</span><div><span>' + esc(i.texto) + '</span><small class="rc__s">' + esc(cap(String(i.situacao || "não conferido"))) + "</small>" + (i.detalhe ? '<small class="rc__dt">' + esc(i.detalhe) + "</small>" : "") + "</div></li>";
  }
  function agenteHtml(a) {
    const modelo = g.ModelMenu && g.ModelMenu.nome ? g.ModelMenu.nome(a.modelo) : String(a.modelo || "").split("/").pop();
    return "<li><b>" + esc(a.nome || a.agente) + "</b><span>" + esc(modelo) + "</span><span>" + plural(+a.turnos || 0, "turno", "turnos") + '</span><span class="num">' + usd(a.custoUsd) + "</span></li>";
  }
  function reciboHtml(r) {
    const e = r.estado === "concluido" && r.emParte ? EM_PARTE : ESTADO[r.estado] || ESTADO.parado, itens = lista(r.itens), ag = lista(r.agentes), nivel = g.NivelMenu ? g.NivelMenu.nome(r.nivel) : "";
    const pe = [nivel && "Nível " + nivel, tempo(r.tempoAtivoMs) + " de trabalho", r.arquivos ? plural(r.arquivos, "arquivo mudado", "arquivos mudados") : "nenhum arquivo mudado", r.simulado && "valores simulados"].filter(Boolean);
    return '<details class="rc__d"><summary><span class="rc__e" data-g="' + e[0] + '">' + ico(e[1], 14) + e[2] + '</span><span class="rc__l">' + esc(linha(r)).replace(/US\$ /g, () => "US$\u00a0") + '</span><span class="rc__v">' + ico("chevron-down", 14) + "</span></summary>" +
      '<div class="rc__b">' + (itens.length ? '<ul class="rc__i">' + itens.map(itemHtml).join("") + "</ul>" : "") +
      (ag.length ? '<h4>Quem trabalhou</h4><ul class="rc__ag">' + ag.map(agenteHtml).join("") + "</ul>" : "") +
      '<p class="rc__pe">' + esc(pe.join(" · ")) + "</p></div></details>" +
      (r.motivo && r.estado !== "concluido" ? '<p class="rc__m">' + esc(r.motivo) + "</p>" : "");
  }
  function acoesHtml(acoes, semSaldo) {
    return '<div class="rc__a" role="group" aria-label="O que fazer com este trabalho">' +
      acoes.map((a) => '<button type="button" data-tr-acao="' + esc(a.acao) + '"' + (a.precisaDeSaldo ? " data-saldo" + (semSaldo ? " disabled" : "") : "") + (a.explica ? ' title="' + esc(a.explica) + '"' : "") + ">" + esc(a.rotulo) + "</button>").join("") + "</div>";   // sem saldo, o porquê e o "Mudar o limite" estão no aviso acima da caixa de texto, uma vez só
  }
  function html(recibo, acoes, o) {
    const bs = lista(acoes).filter((a) => a && a.acao && a.rotulo);
    if (!recibo && !bs.length) return "";
    return '<div class="rc">' + (recibo ? reciboHtml(recibo) : "") + (bs.length ? acoesHtml(bs, !!(o && o.semSaldo)) : "") + "</div>";
  }
  function saldo(raiz, semSaldo) {
    raiz.querySelectorAll("[data-saldo]").forEach((b) => { b.disabled = !!semSaldo || b.hasAttribute("aria-busy"); });
  }
  g.Recibo = { html, linha, saldo };
})(window);
