/* Armes · UsoMes: quanto do limite do mês já foi (UsoDoMes, src/core/conta-mes.ts; GET /api/usage/mes e o evento "uso-mes").
   UsoMes.html(uso) → gasto, limite, reservado e quando reinicia, com aviso em 80% e no limite ("" sem dados: núcleo antigo).
   UsoMes.linha(uso) → a versão de uma linha, para embaixo da caixa de texto. No modo demo, os dois dizem "simulado". CSS: uso-mes.css. */
(function (g) {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ico = (n, s) => (g.ArmesIcons ? g.ArmesIcons.svg(n, { size: s }) : "");
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const usd = (v) => "US$ " + (v > 0 && v < 0.01 ? v.toFixed(4) : (+v || 0).toFixed(2)).replace(".", ",");
  const pct = (v, u) => (u.limiteUsd > 0 ? Math.max(0, Math.min(100, (v / u.limiteUsd) * 100)) : 100);
  const mesDe = (u) => MESES[+String(u.mes || "").slice(5, 7) - 1] || "este mês";
  /* "1º de janeiro" */
  function reinicio(u) { const d = new Date(u.reiniciaEm); return isNaN(d) ? "o mês que vem" : (d.getDate() === 1 ? "1º" : d.getDate()) + " de " + MESES[d.getMonth()]; }
  /* atingido: não sobrou nada, ou o que sobrou não paga nem mais um passo */
  const acabou = (u) => (u.restanteUsd > 0 ? "O que resta do limite do mês (" + usd(u.restanteUsd) + ") não cobre mais um passo." : "O limite do mês acabou.");
  function aviso(u) {
    if (u.atingido) return acabou(u) + " Nada novo começa até " + reinicio(u) + ", ou até você aumentar o limite.";
    return u.aviso80 ? "Você já usou mais de 80% do limite do mês." : "";
  }
  function html(u) {
    if (!u) return "";
    const av = aviso(u), g1 = pct(u.gastoUsd, u), res = Math.min(100 - g1, pct(u.reservadoUsd, u));
    return '<div class="um" data-um="' + (u.atingido ? "cheio" : u.aviso80 ? "aviso" : "ok") + '"><p class="um__v"><b class="num">' + usd(u.gastoUsd) + "</b> de " + usd(u.limiteUsd) + " em " + esc(mesDe(u)) + (u.simulado ? ' <span class="tag">Simulado</span>' : "") + "</p>" +
      '<div class="um__b" aria-hidden="true"><i style="width:' + g1.toFixed(1) + '%"></i><i class="is-res" style="width:' + res.toFixed(1) + '%"></i></div>' +
      '<p class="um__s">' + (u.reservadoUsd > 0 ? usd(u.reservadoUsd) + " reservados para quem está trabalhando agora. " : "") + (u.atingido ? "" : "Ainda dá para gastar " + usd(u.restanteUsd) + ". ") + "Recomeça do zero em " + reinicio(u) + "." + (u.simulado ? " No modo de demonstração nada é cobrado." : "") + "</p>" +
      (av ? '<p class="um__av">' + ico("warning", 14) + "<span>" + esc(av) + "</span></p>" : "") + "</div>";
  }
  function linha(u) {
    if (!u) return "";
    const av = aviso(u), txt = usd(u.gastoUsd) + " de " + usd(u.limiteUsd) + " em " + mesDe(u) + (u.simulado ? " (simulado)" : "") + ". " + (av || "Recomeça em " + reinicio(u) + ".");
    return '<a class="um-l" data-um="' + (u.atingido ? "cheio" : u.aviso80 ? "aviso" : "ok") + '" href="#/settings/modelos?limite" title="' + esc(txt) + '" aria-label="Gasto do mês: ' + esc(txt) + ' Abrir o limite">' + (av ? ico("warning", 12) : "") + 'Mês <span class="num">' + usd(u.gastoUsd) + '</span><span class="gc-usage__lg"> de ' + usd(u.limiteUsd) + "</span>" + (u.simulado ? " simulado" : "") + (u.atingido ? " · no limite" : "") + "</a>";
  }
  g.UsoMes = { html, linha, aviso, usd };
})(window);
