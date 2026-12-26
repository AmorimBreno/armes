/* Armes · dialogo.js: a janela de confirmação do app, uma só. Global: ArmesDialogo.
   ArmesDialogo.abre({ titulo, texto, campo, botoes }) -> Promise<{ acao, valor } | null>   (null = Esc, clique fora ou Cancelar)
     campo  = { rotulo, valor, dica, exige }   exige: o botão principal só liga com este texto exato (excluir projeto)
     botoes = [{ acao, texto, forte, perigo }]   o "Cancelar" entra sozinho
   Usa <dialog>: foco preso, Esc e fundo por conta do navegador. Sem rede, sem dependências. */
(function (g) {
  "use strict";
  const mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  let n = 0;
  function abre(o) {
    const volta = document.activeElement, d = mk("dialog", "dlg"), f = mk("form", "dlg__f"), id = "dlg-" + (++n);
    d.setAttribute("aria-labelledby", id); f.method = "dialog"; f.noValidate = true;
    const h = mk("h2", "dlg__t", o.titulo); h.id = id; f.appendChild(h);
    if (o.texto) { const p = mk("p", "dlg__p", o.texto); p.id = id + "p"; d.setAttribute("aria-describedby", p.id); f.appendChild(p); }
    let inp = null;
    if (o.campo) {
      const l = mk("label", "dlg__c", o.campo.rotulo); inp = mk("input", "field"); inp.type = "text"; inp.autocomplete = "off"; inp.spellcheck = false;
      inp.value = o.campo.valor || ""; if (o.campo.dica) inp.placeholder = o.campo.dica; l.appendChild(inp); f.appendChild(l);
    }
    const acts = mk("div", "dlg__a"), nao = mk("button", "fpill", "Cancelar"); nao.type = "button"; acts.appendChild(nao);
    const botoes = (o.botoes || [{ acao: "ok", texto: "Confirmar", forte: true }]).map((b) => {
      const e = mk("button", "fpill" + (b.perigo ? " dlg__perigo" : b.forte ? " fpill--ink" : ""), b.texto); e.type = b.forte || b.perigo ? "submit" : "button"; e.dataset.acao = b.acao; acts.appendChild(e); return e;
    });
    f.appendChild(acts); d.appendChild(f); document.body.appendChild(d);
    const pronto = () => !inp || (o.campo.exige ? inp.value.trim() === o.campo.exige : !!inp.value.trim());
    const pinta = () => botoes.forEach((b) => { b.disabled = !pronto(); });
    if (inp) { inp.addEventListener("input", pinta); pinta(); }
    return new Promise((ok) => {
      let fim = false;
      const fecha = (r) => { if (fim) return; fim = true; if (d.open) d.close(); d.remove(); if (volta && volta.isConnected && volta.focus) volta.focus({ preventScroll: true }); ok(r); };
      nao.onclick = () => fecha(null);
      d.addEventListener("cancel", (e) => { e.preventDefault(); fecha(null); });
      d.addEventListener("keydown", (e) => e.stopPropagation());   // as teclas soltas do app (C, G) não valem aqui
      d.addEventListener("pointerdown", (e) => { if (e.target === d) fecha(null); });
      f.addEventListener("submit", (e) => { e.preventDefault(); const b = e.submitter && e.submitter.dataset.acao ? e.submitter : botoes.find((x) => x.type === "submit"); if (b && pronto()) fecha({ acao: b.dataset.acao, valor: inp ? inp.value.trim() : "" }); });
      botoes.forEach((b) => { if (b.type === "button") b.onclick = () => { if (pronto()) fecha({ acao: b.dataset.acao, valor: inp ? inp.value.trim() : "" }); }; });
      d.showModal();
      if (inp) { inp.focus(); inp.select(); } else (botoes.find((b) => !b.classList.contains("dlg__perigo")) || nao).focus();
    });
  }
  g.ArmesDialogo = { abre };
})(window);
