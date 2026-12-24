/* Armes · UltracodeCard: muitos itens iguais, um agente por item (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, 5.9). Mostra o que já rodou,
   quanto custou e o que o próximo ok libera. Só devolve HTML; quem liga no chat é o global-chat.js. CSS em ultracode-card.css.

   UltracodeCard.html(cartao, estado, { respondido, acoes }) → HTML   (formas CartaoUltracode e EstadoUltracode de src/conversa/tipos.ts)
     estado      sem ele, só os números do cartão. Os botões [data-act="rótulo"] só aparecem na fase "esperando-ok" (ou sem estado)
     respondido  a escolha feita (ask.picked) ou true: sem botões
     acoes       os rótulos que o app mandou (ask.opts); o primeiro é o principal */
(function (g) {
  "use strict";
  const ACOES = ["Continuar", "Parar"];
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ico = (n, s) => (g.Hz && g.Hz.ico ? g.Hz.ico(n, s) : "");
  const lista = (x) => (Array.isArray(x) ? x.filter(Boolean) : []);
  const usd = (v) => "US$ " + (v > 0 && v < 0.01 ? v.toFixed(4) : (+v || 0).toFixed(2)).replace(".", ",");
  const n0 = (v) => Math.max(0, Math.round(+v || 0));
  const plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);
  const clip = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
  const ITEM = { feito: ["Pronto", "is-ok", "check"], falhou: ["Falhou", "is-err", "close"], falta: ["Falta", "", "clock"] };

  function titulo(fase, total, feitos, falharam, pede) {
    if (fase === "piloto") return "Testando com os primeiros itens";
    if (fase === "ondas") return "Rodando os itens";
    if (fase === "fim") return falharam ? "Terminou, com " + plural(falharam, "item que falhou", "itens que falharam") : "Todos os itens ficaram prontos";
    if (fase === "parado") return "Parou antes de terminar";
    return "Rodei " + plural(feitos + falharam, "item", "itens") + " de " + total + (pede ? ". Sigo com os outros?" : "");
  }
  function itemHtml(i) {
    const e = ITEM[i.estado] || ITEM.falta, tx = i.estado === "falhou" ? i.motivo : i.estado === "feito" ? i.resultado : "";
    return '<li><p class="ulc__in"><span class="gask__stag ' + e[1] + '">' + ico(e[2], 12) + e[0] + "</span><b>" + esc(i.alvo) + "</b></p>" + (tx ? "<p>" + esc(clip(tx, 280)) + "</p>" : "") + "</li>";
  }

  function html(c, estado, o) {
    if (!c) return "";
    o = o || {};
    const fase = (estado && estado.fase) || "esperando-ok", pede = fase === "esperando-ok" && !o.respondido;
    const total = n0(c.total), feitos = n0(c.feitos), falharam = n0(c.falharam), falta = Math.max(0, total - feitos - falharam), prox = Math.min(n0(c.proximos), falta || n0(c.proximos));
    const itens = lista(estado && estado.itens), ruins = itens.filter((i) => i.estado === "falhou"), acoes = lista(o.acoes).length ? lista(o.acoes) : ACOES;
    const pct = (v) => (total ? Math.min(100, v / total * 100) : 0).toFixed(1) + "%";
    /* depois do teste, o que conta é o gasto dos itens, não só o do teste */
    const gasto = itens.reduce((s, i) => s + (+i.custoUsd || 0), 0), alem = gasto > (+c.custoPiloto || 0) + 1e-9;
    const fatos = [alem ? ["Gasto até aqui", usd(gasto)] : ["Custo do teste", usd(c.custoPiloto)]].concat(fase === "fim" || fase === "parado" ? [] : [["Custo estimado do que falta", usd(c.projecaoUsd)]]);
    return '<section class="gask is-phase ulc" aria-label="Muitos itens iguais"><p class="ulc__crumb">' + ico("list", 14) + "Muitos itens iguais, só leitura</p>" +
      '<h4 class="ulc__q">' + titulo(fase, total, feitos, falharam, pede) + "</h4>" +
      '<div class="ulc__box"><span class="ulc__bar" aria-hidden="true"><i class="is-ok" style="width:' + pct(feitos) + '"></i><i class="is-err" style="width:' + pct(falharam) + '"></i></span>' +
      '<p class="ulc__num">' + plural(feitos, "pronto", "prontos") + ", " + plural(falharam, "falhou", "falharam") + ", " + plural(falta, "falta", "faltam") + "</p>" +
      "<dl>" + fatos.map((f) => "<div><dt>" + f[0] + "</dt><dd>" + f[1] + "</dd></div>").join("") + "</dl>" +
      (pede ? '<p class="ulc__mudo">A estimativa vem do custo do teste. O gasto de verdade pode ser menor ou maior.</p>' : "") + "</div>" +
      (estado && estado.criterio ? '<p><b>Um item está pronto quando:</b> ' + esc(estado.criterio) + "</p>" : "") +
      (pede && falharam && falharam >= feitos ? '<p class="gask__warn" role="status"><span class="gask__warn-i" aria-hidden="true">' + ico("warning", 14) + "</span><span>Metade do que rodou, ou mais, falhou. Veja o motivo antes de seguir.</span></p>" : "") +
      (ruins.length ? '<div><h5 class="ulc__sub">O que falhou</h5><ul class="ulc__l">' + ruins.map(itemHtml).join("") + "</ul></div>" : "") +
      (itens.length ? '<details class="ulc__det"><summary>' + ico("chevron-down", 12) + "<span>Ver " + plural(itens.length, "item", "itens") + '</span></summary><ul class="ulc__l">' + itens.map(itemHtml).join("") + "</ul></details>" : "") +
      (o.respondido ? '<p class="gm__done">' + (o.respondido === "—" ? "Pedido encerrado sem resposta." : o.respondido === true ? "Já respondido." : "Você escolheu: <strong>" + esc(o.respondido) + "</strong>") + "</p>" : "") +
      (pede ? '<p class="ulc__mudo">Este ok libera mais ' + plural(prox, "agente", "agentes") + ", até 4 ao mesmo tempo." + (falta > prox ? " Depois deles, pergunto de novo." : "") + '</p><div class="gask__opts" role="group" aria-label="Resposta">' +
        acoes.map((a, i) => '<button type="button" data-act="' + esc(a) + '"' + (i ? "" : ' class="is-pri"') + ">" + esc(a) + "</button>").join("") + "</div>" : "") + "</section>";
  }
  g.UltracodeCard = { html, ACOES };
})(window);
