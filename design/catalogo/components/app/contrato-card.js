/* Armes · ContratoCard: o contrato do Extra e do Máximo dentro do chat: o que vai ser entregue, como cada item vai ser
   conferido, o que fica de fora e quem ajuda. Só devolve HTML; quem liga no chat é o global-chat.js. CSS em contrato-card.css.

   ContratoCard.html(contrato, { podeMudar, especialistas, versao }) → HTML   (contrato: forma Contrato de src/conversa/tipos.ts)
     podeMudar      mostra o botão [data-contrato-mudar]; o clique põe ContratoCard.MUDAR na caixa de texto
     versao         a conta que a pessoa vê (o 2º contrato da conversa é a versão 2)
     especialistas  project.especialistas ([{ id, nome }]): troca o id de quem ajuda pelo nome */
(function (g) {
  "use strict";
  const MUDAR = "Mudar o contrato: ";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ico = (n, s) => (g.Hz && g.Hz.ico ? g.Hz.ico(n, s) : "");
  const lista = (x) => (Array.isArray(x) ? x.filter(Boolean) : []);
  const nomeDe = (id, esp) => {
    const e = lista(esp).find((x) => x.id === id); if (e && e.nome) return e.nome;
    const t = String(id || "").split(/[-_]+/).join(" ").trim(); return t ? t[0].toUpperCase() + t.slice(1) : "Especialista";
  };
  /* tipo da prova → [ícone, rótulo do item, rótulo na contagem] */
  const PROVA = { comando: ["code", "Prova por comando", "por comando"], tela: ["monitor", "Prova na tela", "na tela"], manual: ["user", "Prova à mão, fora do app", "à mão"] };
  /* situação → [tom, ícone]; o texto da situação aparece sempre, a cor só reforça */
  const SIT = {
    "conferido por comando": ["is-ok", "check"], "conferido na tela": ["is-ok", "check"], revisado: ["is-ok", "check"],
    "não conferido": ["is-warn", "info"], "não revisado": ["is-warn", "info"], "não concluído": ["is-err", "warning"], "já falhava antes": ["", "clock"],
  };
  const frase = (s) => { s = String(s || ""); return s ? s[0].toUpperCase() + s.slice(1) : ""; };

  function provaHtml(p) {
    const t = p && PROVA[p.tipo];
    if (!t) return '<p class="ctr__prova">' + ico("warning", 14) + "<span>Sem prova definida</span></p>";
    const como = p.tipo === "comando" ? "<code>" + esc(p.comando) + "</code>" : p.tipo === "tela" ? esc(p.passos) + (p.url ? " <code>" + esc(p.url) + "</code>" : "") : esc(p.como);
    return '<p class="ctr__prova">' + ico(t[0], 14) + "<span><b>" + t[1] + "</b>" + (como.trim() ? ": " + como : "") + "</span></p>";
  }
  function itemHtml(i, conferiu) {
    /* à mão, o app nunca confere: depois de conferidos os outros, o item diz isso em vez de parecer esquecido */
    const sit = i.situacao || (conferiu && i.prova && i.prova.tipo === "manual" ? "não conferido" : "");
    const s = sit && (SIT[sit] || ["", "info"]);
    /* conferido por comando, o detalhe só repete o comando que a linha da prova já mostra */
    const repete = i.situacao === "conferido por comando" && i.prova && i.prova.tipo === "comando" && /^Comando: /.test(i.detalhe || "");
    return '<li class="ctr__item"><span class="ctr__id">' + esc(i.id) + '</span><div class="ctr__c"><p class="ctr__t">' + esc(i.comportamento) + "</p>" + provaHtml(i.prova) +
      (s ? '<p class="ctr__sit"><span class="gask__stag ' + s[0] + '">' + ico(s[1], 12) + esc(frase(sit)) + "</span>" + (i.detalhe && !repete ? "<span>" + esc(i.detalhe) + "</span>" : "") + "</p>" : "") + "</div></li>";
  }

  function html(contrato, o) {
    if (!contrato) return "";
    o = o || {};
    const itens = lista(contrato.itens), fora = lista(contrato.fora), equipe = lista(contrato.equipe), v = +o.versao || +contrato.versao || 1;
    const conta = Object.keys(PROVA).map((k) => [itens.filter((i) => i.prova && i.prova.tipo === k).length, PROVA[k][2]]).filter((x) => x[0]).map((x) => x[0] + " " + x[1]).join(", ");
    return '<section class="gask ctr" aria-label="Contrato do trabalho, versão ' + v + '">' +
      '<div class="ctr__top"><h4 class="ctr__h">' + ico("list", 16) + "O que vai ser entregue</h4>" + (v > 1 ? '<span class="gask__stag">versão ' + v + "</span>" : "") + "</div>" +
      (itens.length ? '<ol class="ctr__itens">' + itens.map((i) => itemHtml(i, itens.some((x) => x.situacao))).join("") + "</ol>" : '<p class="ctr__nada">O contrato ainda não tem itens.</p>') +
      (conta ? '<p class="ctr__nada">Como vai ser conferido: ' + conta + ".</p>" : "") +
      '<div class="ctr__par"><div><h5 class="ctr__sub">Fica de fora</h5>' + (fora.length ? '<ul class="ctr__lst">' + fora.map((f) => "<li>" + esc(f) + "</li>").join("") + "</ul>" : '<p class="ctr__nada">Nada foi deixado de fora.</p>') + "</div>" +
      '<div><h5 class="ctr__sub">Quem ajuda o Chefe</h5>' + (equipe.length ? '<ul class="ctr__lst">' + equipe.map((e) => "<li><b>" + esc(nomeDe(e.agente, o.especialistas)) + "</b>" + (e.motivo ? ": " + esc(e.motivo) : "") + "</li>").join("") + "</ul>" : '<p class="ctr__nada">Ninguém. O Chefe faz sozinho.</p>') + "</div></div>" +
      (o.podeMudar ? '<div class="gask__opts"><button type="button" data-contrato-mudar>Mudar</button></div>' : "") + "</section>";
  }
  g.ContratoCard = { html, MUDAR };
})(window);
