/* Armes · PlanoCard: o cartão que o Máximo mostra antes de gravar qualquer código: resumo, custo estimado, etapas e partes, o que o
   crítico achou e TODOS os especialistas, com caixa de marcar e o motivo. Só devolve HTML; quem liga no chat é o global-chat.js.
   CSS em plano-card.css.

   PlanoCard.html(plano, { respondido, restanteUsd, substituido, especialistas, texto, acoes, versao }) → HTML   (plano: forma PlanoMaximo)
     respondido     a escolha feita (ask.picked) ou true: sem botões nem caixas, e o plano inteiro fica recolhido
     restanteUsd    o que resta no mês (usoMes.restanteUsd)
     substituido    já existe uma versão mais nova: sem botões, com o aviso; a escolha feita, se houve, continua à vista
     especialistas  project.especialistas: diz quem está indisponível ({ id, disponivel, motivo }); sem ela, ninguém aparece assim
     versao         a conta que a pessoa vê (o 2º plano da conversa é a versão 2); o primeiro não leva número
     texto          o recado que a pessoa escreveu (ask.texto); na falta dele, vale plano.aprovacao.nota
     acoes          os rótulos que o app mandou (ask.opts); o primeiro é o principal
   Botões [data-act="rótulo"] e recado em [data-txt], como nos outros cartões.
   PlanoCard.marcados(cartao) → ids marcados, na ordem em que aparecem na tela
   PlanoCard.quemFaz(cartao): refaz "Quem faz" de cada parte com o que está marcado agora
   PlanoCard.saldo(cartao, plano, restanteUsd): o gasto do mês mudou com o cartão aberto; troca só o custo, sem mexer no recado */
(function (g) {
  "use strict";
  const ACOES = ["Aprovar", "Pedir mudança", "Parar"];
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ico = (n, s) => (g.Hz && g.Hz.ico ? g.Hz.ico(n, s) : "");
  const lista = (x) => (Array.isArray(x) ? x.filter(Boolean) : []);
  const usd = (v) => "US$ " + (v > 0 && v < 0.01 ? v.toFixed(4) : (+v || 0).toFixed(2)).replace(".", ",");
  const num = (v) => typeof v === "number" && isFinite(v);
  const plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);
  const frase = (s) => { s = String(s || ""); return s ? s[0].toUpperCase() + s.slice(1) : ""; };
  const FAZ = { ler: "lê", planejar: "planeja", construir: "constrói", revisar: "revisa" };
  const GRAVE = { grave: ["Grave", "is-err"], importante: ["Importante", "is-warn"], menor: ["Menor", ""] };
  const PROVA = { comando: "prova por comando", tela: "prova na tela", manual: "prova à mão, fora do app" };
  const nomeDe = (id, p) => {
    if (id === "chefe") return "Chefe";
    const e = lista(p.equipe).find((x) => x.id === id); if (e && e.nome) return e.nome;
    const t = String(id || "").split(/[-_]+/).join(" ").trim(); return t ? t[0].toUpperCase() + t.slice(1) : "Chefe";
  };
  const aviso = (t) => '<p class="gask__warn" role="status"><span class="gask__warn-i" aria-hidden="true">' + ico("warning", 14) + "</span><span>" + t + "</span></p>";
  const selo = (t, tom, i) => '<span class="gask__stag ' + (tom || "") + '">' + (i ? ico(i, 12) : "") + t + "</span>";

  function custoHtml(p, restante) {
    const e = p.estimativa, tem = e && num(e.usdDe) && num(e.usdAte);
    const faixa = !tem ? "Sem estimativa" : usd(e.usdDe) === usd(e.usdAte) ? "Cerca de " + usd(e.usdAte) : usd(e.usdDe) + " a " + usd(e.usdAte);
    const passa = tem && num(restante) && e.usdAte > restante;
    return '<div class="plc__custo"><dl><div><dt>Custo estimado</dt><dd>' + faixa + "</dd></div>" + (num(restante) ? "<div><dt>Resta no mês</dt><dd>" + usd(restante) + "</dd></div>" : "") + "</dl>" +
      (tem ? '<p class="plc__mudo">É uma estimativa. O gasto de verdade pode ser menor ou maior.</p>' : "") + "</div>" +
      (passa ? aviso(e.usdDe > restante ? "A estimativa é maior do que resta no mês. O trabalho deve parar no meio." : "A estimativa pode passar do que resta no mês. O trabalho pode parar no meio.") : "");
  }

  /* quem revisa sempre não é escolha: o app chama no fim de cada etapa, com a caixa marcada ou não */
  const sempre = (e) => !!e.sempre || e.id === "revisor-codigo";
  const fora = (id, o) => { const i = lista(o.especialistas).find((x) => x.id === id); return i && i.disponivel === false ? i : null; };
  /* depois do ok, vale o que foi aprovado; antes, o que está marcado no plano */
  const entra = (e, p, o) => !fora(e.id, o) && (p.aprovacao ? lista(p.aprovacao.marcados).includes(e.id) : !!e.marcado);
  /* a parte de quem não entra fica com o Chefe */
  function autorHtml(x, p, o) {
    const e = lista(p.equipe).find((y) => y.id === x.autor);
    return '<span data-autor="' + esc(x.autor) + '" data-nome="' + esc(nomeDe(x.autor, p)) + '">' + esc(!e || sempre(e) || entra(e, p, o) ? nomeDe(x.autor, p) : "Chefe") + "</span>";
  }

  function parteHtml(x, p, o) {
    const dep = lista(x.depende).map((id) => { const d = lista(p.partes).find((y) => y.id === id); return d ? "“" + esc(d.titulo) + "”" : esc(id); });
    const mais = [["Como testa", esc(x.teste)], ["Mexe em", lista(x.arquivos).map((a) => "<code>" + esc(a) + "</code>").join(" ")], ["Combinado com as outras partes", esc(x.interface)]].filter((d) => d[1]);
    return '<li class="plc__parte"><p class="plc__pt"><b>' + esc(x.titulo) + "</b></p>" + '<p class="plc__mudo">Quem faz: ' + autorHtml(x, p, o) + (dep.length ? ", depois de " + dep.join(" e ") : "") + ".</p>" +
      (mais.length ? '<details class="plc__det"><summary>' + ico("chevron-down", 12) + "<span>Teste e arquivos</span></summary><dl>" + mais.map((d) => "<div><dt>" + d[0] + "</dt><dd>" + d[1] + "</dd></div>").join("") + "</dl></details>" : "") + "</li>";
  }
  function etapasHtml(p, o) {
    const marcos = lista(p.marcos), partes = lista(p.partes), soltas = partes.filter((x) => !marcos.some((m) => m.n === x.marco));
    const um = (n, titulo, funciona, ps) => '<li class="plc__marco"><span class="plc__n" aria-hidden="true">' + n + '</span><div class="plc__mc"><p class="plc__mt">' + titulo + "</p>" + (funciona ? "<p>No fim, já funciona: " + funciona + "</p>" : "") + (ps.length ? '<ul class="plc__partes">' + ps.map((x) => parteHtml(x, p, o)).join("") + "</ul>" : "") + "</div></li>";
    if (!marcos.length && !partes.length) return "";
    return '<div class="plc__bl"><h4 class="plc__h">' + (marcos.length > 1 ? "Em " + marcos.length + " etapas" : "O que vai ser feito") + '</h4><ol class="plc__marcos">' +
      marcos.map((m) => um(esc(m.n), esc(m.titulo), esc(m.funciona), partes.filter((x) => x.marco === m.n))).join("") + (soltas.length ? um("–", "Partes sem etapa", "", soltas) : "") + "</ol></div>";
  }

  function criticaHtml(p) {
    const c = p.critica, cab = '<div class="plc__bl"><h4 class="plc__h">O que o crítico achou</h4>';
    if (!c) return cab + '<p class="plc__mudo">Nenhum crítico leu este plano.</p></div>';
    if (c.semCritico) return cab + aviso("O crítico não conseguiu ler este plano: " + esc(c.semCritico)) + "</div>";
    const as = lista(c.achados), rs = lista(c.respostas);
    if (!as.length) return cab + '<p class="plc__mudo">Outro agente leu o plano sem ver a conversa e não apontou problema.</p></div>';
    return cab + '<ul class="plc__achados">' + as.map((a) => {
      const gr = GRAVE[a.gravidade] || ["Achado", ""], r = rs.find((x) => x.id === a.id);
      return "<li><p>" + selo(gr[0], gr[1]) + " " + esc(a.problema) + "</p>" + (a.sugestao ? '<p class="plc__mudo">Sugestão: ' + esc(a.sugestao) + "</p>" : "") +
        '<p class="plc__resp">' + (r ? "<b>O Chefe " + (r.decisao === "aceito" ? "aceitou" : "recusou") + (r.motivo ? ":</b> " + esc(r.motivo) : ".</b>") : "<b>O Chefe não respondeu a este ponto.</b>") + "</p></li>";
    }).join("") + "</ul></div>";
  }

  function pessoaHtml(e, p, o, travado) {
    const info = fora(e.id, o), rev = sempre(e), on = entra(e, p, o), partes = lista(p.partes).filter((x) => x.autor === e.id);
    const faz = e.serve ? e.tarefa || partes.map((x) => x.titulo).join("; ") : rev && !info ? "Confere o que for construído, no fim de cada etapa." : "";
    const tx = '<span class="plc__ec"><span class="plc__en"><b>' + esc(e.nome || nomeDe(e.id, p)) + '</b><span class="plc__faz">' + (FAZ[e.grupo] || "") + "</span>" + (info ? selo("Indisponível", "", "lock") : "") + (e.semMotivo && !rev ? selo("O Chefe não explicou", "is-warn", "warning") : "") + (p.aprovacao && !info && !rev ? selo(on ? "Entrou" : "Não entrou", on ? "is-ok" : "", on ? "check" : "") : "") + "</span>" +
      (faz ? "<span>" + esc(faz) + "</span>" : "") + (info ? "<span>" + esc(info.motivo || "Não pode ser chamado agora.") + "</span>" : "") + (e.semMotivo || ((rev || info) && !e.serve) ? "" : '<span class="plc__mot">' + (faz ? "Por quê: " + esc(e.motivo) : esc(frase(e.motivo))) + "</span>") + "</span>";
    if (info || rev || travado) return '<li class="plc__e' + (info && !rev && !travado ? " is-fora" : "") + '">' + tx + "</li>";
    return '<li class="plc__e"><label><input type="checkbox" data-especialista value="' + esc(e.id) + '"' + (on ? " checked" : "") + ">" + tx + "</label></li>";
  }
  /* à vista, quem o Chefe quer e quem revisa; o resto, que costuma ser a maioria, fica atrás de um clique e ainda pode ser marcado */
  function equipeHtml(p, o, travado) {
    const eq = lista(p.equipe), rev = eq.filter(sempre), livres = eq.filter((e) => !sempre(e)), sim = livres.filter((e) => e.serve), nao = livres.filter((e) => !e.serve);
    const gente = (l) => '<ul class="plc__eq">' + l.map((e) => pessoaHtml(e, p, o, travado)).join("") + "</ul>";
    const grupo = (t, l) => (l.length ? '<div role="group" aria-label="' + t + '"><h5 class="plc__sub">' + t + "</h5>" + gente(l) + "</div>" : "");
    if (!eq.length) return "";
    return '<div class="plc__bl"><h4 class="plc__h">Quem trabalha</h4>' + (travado || !sim.length ? "" : '<p class="plc__mudo">Se você tirar quem faz uma parte, o Chefe faz no lugar.</p>') + grupo("O Chefe indica", sim) + grupo("Revisam sempre", rev) +
      (nao.length ? '<details class="plc__det plc__nao"' + (nao.some((e) => entra(e, p, o)) ? " open" : "") + "><summary>" + ico("chevron-down", 12) + "<span>" + nao.length + " que o Chefe acha que não precisa</span></summary>" + gente(nao) + "</details>" : "") + "</div>";
  }
  function contratoHtml(p) {
    const c = p.contrato || {}, itens = lista(c.itens), fora = lista(c.fora);
    if (!itens.length) return "";
    return '<div class="plc__bl"><h4 class="plc__h">Como você vai saber que ficou pronto</h4><ol class="plc__prontos">' + itens.map((i) => "<li>" + esc(i.comportamento) + ' <span class="plc__mudo">(' + ((i.prova && PROVA[i.prova.tipo]) || "sem prova definida") + ")</span></li>").join("") + "</ol>" + (fora.length ? '<p class="plc__mudo">Fica de fora: ' + fora.map(esc).join("; ") + ".</p>" : "") + "</div>";
  }

  let n = 0;
  function html(p, o) {
    if (!p) return "";
    o = o || {};
    const travado = !!(o.respondido || o.substituido), v = +o.versao || +p.versao || 1, id = "plc-" + (++n), acoes = lista(o.acoes).length ? lista(o.acoes) : ACOES, nota = o.texto || (p.aprovacao && p.aprovacao.nota) || "";
    const fim = o.substituido && !o.respondido ? "" : o.respondido ? '<p class="gm__done">' + (o.respondido === "—" ? "Plano encerrado sem resposta." : o.respondido === true ? "Já respondido." : "Você escolheu: <strong>" + esc(o.respondido) + "</strong>") + "</p>" + (nota ? '<p class="plc__nota">' + (o.respondido === "—" ? esc(frase(nota)) : "“" + esc(nota) + "”") + "</p>" : "")
      : '<label class="plc__rec" for="' + id + '-t">Recado para o Chefe<small>Para pedir mudança, escreva aqui o que mudar.</small></label><textarea class="gask__txt" id="' + id + '-t" data-txt rows="2" maxlength="2000"></textarea>' +
        '<div class="gask__opts" role="group" aria-label="Resposta ao plano">' + acoes.map((a, i) => '<button type="button" data-act="' + esc(a) + '"' + (i ? "" : ' class="is-pri"') + ">" + esc(a) + "</button>").join("") + "</div>";
    const corpo = '<div class="plc__bl" data-plc-custo>' + custoHtml(p, travado ? undefined : o.restanteUsd) + "</div>" + etapasHtml(p, o) + contratoHtml(p) + criticaHtml(p) + equipeHtml(p, o, travado);
    return '<section class="gask is-phase plc" aria-labelledby="' + id + '" data-versao="' + (+p.versao || 1) + '"><div class="plc__top"><h4 class="plc__tit" id="' + id + '">' + (travado ? "Plano" : "Este é o plano. Posso começar?") + "</h4>" + (v > 1 ? selo("versão " + v) : "") + "</div>" +
      (o.substituido ? aviso("Este plano foi trocado por uma versão mais nova, que está mais abaixo na conversa.") : "") +
      '<p class="plc__res">' + esc(p.resumo) + "</p>" + (travado ? '<details class="plc__det plc__tudo"><summary>' + ico("chevron-down", 12) + "<span>Ver o plano inteiro</span></summary>" + corpo + "</details>" : '<p class="plc__mudo">Nenhum código é gravado antes do seu ok.</p>' + corpo) + fim + "</section>";
  }
  const marcados = (el) => (el ? [...el.querySelectorAll("input[data-especialista]:checked")].map((i) => i.value) : []);
  function quemFaz(el) {
    const cx = new Map([...el.querySelectorAll("input[data-especialista]")].map((i) => [i.value, i.checked]));
    el.querySelectorAll("[data-autor]").forEach((s) => { if (cx.has(s.dataset.autor)) s.textContent = cx.get(s.dataset.autor) ? s.dataset.nome : "Chefe"; });
  }

  function saldo(el, p, restante) { const c = el && el.querySelector("[data-plc-custo]"); if (c && p) c.innerHTML = custoHtml(p, restante); }

  g.PlanoCard = { html, marcados, quemFaz, saldo, ACOES };
})(window);
