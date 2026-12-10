/* Armes · ModelPicker: troca o <select> de modelo por um menu com barra de pesquisa (cresce bem com muitos modelos).
   ModelPicker.enhance(raiz)  -> para cada select[data-nivel], select[data-papel] dentro de raiz.
   O <select> continua no DOM (escondido) e é ele que recebe o valor e o evento "change", então quem já escuta o select não muda.
   Teclado: setas movem, Enter escolhe, Esc fecha (só o menu), digitar filtra. Sem dependências. */
(function (g) {
  "use strict";
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let uid = 0;

  function one(sel) {
    if (sel.dataset.mp) return; sel.dataset.mp = "1";
    const id = "mp" + (++uid);
    const opts = [...sel.options].map((o) => ({ v: o.value, t: o.textContent }));
    const host = document.createElement("div"); host.className = "mp";
    host.innerHTML = `<button type="button" class="field mp__btn" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}"${sel.disabled ? " disabled" : ""}><span class="mp__cur"></span><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <div class="mp__pop" id="${id}" hidden><input class="field mp__q" type="search" placeholder="Pesquisar modelo (ex.: gemini, gpt, claude)" aria-label="Pesquisar modelo" autocomplete="off" spellcheck="false"><ul class="mp__list" role="listbox" tabindex="-1"></ul><p class="mp__none" hidden>Nenhum modelo com esse nome.</p></div>`;
    if (sel.getAttribute("aria-label")) host.querySelector(".mp__btn").setAttribute("aria-label", sel.getAttribute("aria-label"));
    else if (sel.labels && sel.labels[0]) host.querySelector(".mp__btn").setAttribute("aria-label", sel.labels[0].textContent.trim().split("\n")[0]);
    sel.hidden = true; sel.tabIndex = -1; sel.after(host);
    const btn = host.querySelector(".mp__btn"), cur = host.querySelector(".mp__cur"), pop = host.querySelector(".mp__pop"), q = host.querySelector(".mp__q"), list = host.querySelector(".mp__list"), none = host.querySelector(".mp__none");
    let shown = [], at = 0;
    const label = () => { const o = opts.find((x) => x.v === sel.value) || opts[0]; cur.textContent = o ? o.t : "—"; };
    const draw = () => {
      const f = norm(q.value).split(/\s+/).filter(Boolean);
      shown = opts.filter((o) => f.every((w) => norm(o.t + " " + o.v).includes(w)));
      at = Math.max(0, shown.findIndex((o) => o.v === sel.value));
      list.innerHTML = shown.map((o, i) => `<li role="option" id="${id}-${i}" data-i="${i}" aria-selected="${o.v === sel.value}">${esc(o.t)}</li>`).join("");
      none.hidden = shown.length > 0; mark(true);
    };
    const mark = (scroll) => {
      list.querySelectorAll("li").forEach((li, i) => li.classList.toggle("is-at", i === at));
      const li = list.children[at]; if (li) { q.setAttribute("aria-activedescendant", li.id); if (scroll) li.scrollIntoView({ block: "nearest" }); } else q.removeAttribute("aria-activedescendant");
    };
    const openIt = () => { pop.hidden = false; btn.setAttribute("aria-expanded", "true"); q.value = ""; draw(); q.focus(); };
    const closeIt = (back) => { pop.hidden = true; btn.setAttribute("aria-expanded", "false"); if (back) btn.focus(); };
    const pick = (i) => { const o = shown[i]; if (!o) return; closeIt(true); if (sel.value !== o.v) { sel.value = o.v; label(); sel.dispatchEvent(new Event("change", { bubbles: true })); } };
    btn.addEventListener("click", () => (pop.hidden ? openIt() : closeIt(true)));
    btn.addEventListener("keydown", (e) => { if ((e.key === "ArrowDown" || e.key === "ArrowUp") && pop.hidden) { e.preventDefault(); openIt(); } });
    q.addEventListener("input", draw);
    q.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); at = Math.min(shown.length - 1, at + 1); mark(true); }
      else if (e.key === "ArrowUp") { e.preventDefault(); at = Math.max(0, at - 1); mark(true); }
      else if (e.key === "Home" && !q.value) { e.preventDefault(); at = 0; mark(true); }
      else if (e.key === "End" && !q.value) { e.preventDefault(); at = Math.max(0, shown.length - 1); mark(true); }
      else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); pick(at); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeIt(true); }
      else if (e.key === "Tab") closeIt(false);
    });
    list.addEventListener("mousedown", (e) => e.preventDefault());
    list.addEventListener("click", (e) => { const li = e.target.closest("li"); if (li) pick(+li.dataset.i); });
    list.addEventListener("mousemove", (e) => { const li = e.target.closest("li"); if (li && +li.dataset.i !== at) { at = +li.dataset.i; mark(false); } });
    document.addEventListener("pointerdown", (e) => { if (!pop.hidden && !host.contains(e.target)) closeIt(false); }, true);
    label();
  }
  function enhance(root) { (root || document).querySelectorAll("select[data-nivel], select[data-papel]").forEach(one); }
  g.ModelPicker = { enhance };
})(window);
