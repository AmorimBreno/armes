/* Armes · botões da janela (minimizar, maximizar/restaurar, fechar) desenhados pelo app.
   Só existem no app de desktop (a janela não tem a barra do sistema); no navegador não aparece nada.
   A faixa do topo (.top) arrasta a janela; clique duplo nela maximiza. */
(function () {
  "use strict";
  const D = window.armesDesktop;
  if (!D || !D.win) return;
  document.documentElement.classList.add("has-wc");
  const svg = (d) => '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
  const I = {
    min: svg('<path d="M3.5 8h9"/>'),
    max: svg('<rect x="3.5" y="3.5" width="9" height="9" rx="1.6"/>'),
    rest: svg('<rect x="3.5" y="5.5" width="7" height="7" rx="1.4"/><path d="M5.5 3.5h5.6a1.4 1.4 0 0 1 1.4 1.4v5.6"/>'),
    close: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
  };
  const el = document.createElement("div");
  el.className = "wc";
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", "Janela");
  el.innerHTML =
    '<button type="button" class="wc__b" data-wc="minimize" aria-label="Minimizar" title="Minimizar">' + I.min + "</button>" +
    '<button type="button" class="wc__b" data-wc="maximize" aria-label="Maximizar" title="Maximizar">' + I.max + "</button>" +
    '<button type="button" class="wc__b wc__b--x" data-wc="close" aria-label="Fechar o Armes" title="Fechar">' + I.close + "</button>";
  document.body.appendChild(el);
  const mx = el.querySelector('[data-wc="maximize"]');
  const paint = (s) => {
    const m = !!(s && s.maximized);
    mx.innerHTML = m ? I.rest : I.max;
    mx.setAttribute("aria-label", m ? "Restaurar" : "Maximizar");
    mx.title = m ? "Restaurar" : "Maximizar";
    document.documentElement.classList.toggle("is-maximized", m);
  };
  el.addEventListener("click", (e) => { const b = e.target.closest("[data-wc]"); if (b) D.win.do(b.dataset.wc); });
  D.win.onChange(paint);
  D.win.state().then(paint).catch(() => {});
})();
