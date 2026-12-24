/* Armes · ModelMenu: botão de modelo na caixa de texto do chat simples, com um menu que abre por cima dele.
   Lista os modelos do catálogo (GET /api/settings → modelos.catalogo) com o esforço de cada um em barrinhas,
   um controle deslizante de esforço e os preços do modelo em destaque (entrada, cache e saída por 1M tokens).
   Teclado no campo de pesquisa: setas para cima e para baixo escolhem, esquerda e direita mudam o esforço
   (com a pesquisa vazia), Enter confirma, Esc fecha.

   ModelMenu.create({ key, catalog: () => Promise<[{id,nome,entrada,saida,cache,nivelSugerido}]>, fallback: () => "id", onChange })
     → { el, value(): { modelo, esforco } | null, paint(), close(refocus), isOpen(), destroy() }
   A escolha fica no aparelho, por projeto (localStorage[key]): { modelo, esforcos: { [modelo]: nível } }. */
(function (g) {
  "use strict";
  const LEVELS = [["minimal", "Mínimo"], ["low", "Baixo"], ["medium", "Médio"], ["high", "Alto"]];
  /* faixa do modelo (preço e capacidade); "Equilibrado" e não "Médio", para não confundir com o esforço da mesma linha */
  const TIER = { light: ["Leve", "var(--a-green)", "Mais rápido e barato"], medium: ["Equilibrado", "var(--a-blue)", "Equilíbrio entre preço e capacidade"], heavy: ["Pesado", "var(--a-violet)", "Mais capaz, mais caro"] };
  /* nome de cada modelo, guardado no aparelho: o botão já nasce com o nome certo, antes de o catálogo chegar */
  const NOMES_KEY = "armes.modelos.nomes";
  let nomes = (() => { try { const v = JSON.parse(localStorage.getItem(NOMES_KEY) || "null"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } })();
  function lembrar(cat) {
    if (!Array.isArray(cat) || !cat.length) return;
    let mudou = false;
    cat.forEach((m) => { if (m && m.id && m.nome && nomes[m.id] !== m.nome) { nomes[m.id] = m.nome; mudou = true; } });
    if (mudou) { try { localStorage.setItem(NOMES_KEY, JSON.stringify(nomes)); } catch (e) {} }
  }
  /* sem o nome no catálogo: o mesmo formato do núcleo (nomeDoModelo em src/ajustes/config.ts), nunca o id cru */
  const nomeDe = (id) => { id = String(id || ""); if (nomes[id]) return nomes[id]; const w = (id.split("/").pop() || id).split(/[-_ ]+/).filter(Boolean); return w.map((x) => x[0].toUpperCase() + x.slice(1)).join(" ").replace(/(\d) (\d)/g, "$1.$2") || id; };
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ico = (n, s) => (g.Hz && g.Hz.ico ? g.Hz.ico(n, s) : "");
  const usd = (v) => (v == null ? "—" : "US$ " + (Math.round(v * 100) / 100).toString().replace(".", ","));
  const lvlIdx = (v) => Math.max(0, LEVELS.findIndex((l) => l[0] === v));
  const bars = (i) => '<span class="mm-bars" aria-hidden="true">' + LEVELS.map((_, k) => "<i" + (k <= i ? ' class="on"' : "") + "></i>").join("") + "</span>";
  let uid = 0;

  function create(o) {
    const id = "mm" + (++uid);
    const el = document.createElement("span");
    el.className = "mm";
    el.innerHTML = '<button class="mm-btn" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="' + id + '"><span class="mm-btn__m"></span><span class="mm-btn__e"></span>' + ico("chevron-down", 12) + "</button>" +
      '<div class="mm-pop" id="' + id + '" role="dialog" aria-label="Modelo e esforço do chefe" hidden>' +
      '<label class="mm-q">' + ico("search", 16) + '<input type="search" placeholder="Pesquisar modelo" aria-label="Pesquisar modelo" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="' + id + '-l"></label>' +
      '<ul class="mm-list" id="' + id + '-l" role="listbox" aria-label="Modelos"></ul><p class="mm-none" hidden>Nenhum modelo com esse nome.</p>' +
      '<div class="mm-eff"><span class="mm-eff__k" id="' + id + '-ek">Esforço</span><input class="mm-eff__r" type="range" min="0" max="' + (LEVELS.length - 1) + '" step="1" aria-labelledby="' + id + '-ek"><b class="mm-eff__v"></b></div>' +
      '<dl class="mm-price"><div><dt>Entrada</dt><dd data-p="in"></dd></div><div><dt>Cache</dt><dd data-p="cache"></dd></div><div><dt>Saída</dt><dd data-p="out"></dd></div></dl>' +
      '<p class="mm-keys"></p></div>';
    const btn = el.querySelector(".mm-btn"), pop = el.querySelector(".mm-pop");
    const $ = (s) => btn.querySelector(s) || pop.querySelector(s);   // aberto, o menu mora no body
    const q = $(".mm-q input"), list = $(".mm-list"), none = $(".mm-none"), range = $(".mm-eff__r");
    let cat = [], shown = [], at = 0, loading = null, dead = false;

    const read = () => { try { const v = JSON.parse(localStorage.getItem(o.key) || "null"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } };
    const write = (v) => { try { localStorage.setItem(o.key, JSON.stringify(v)); } catch (e) {} };
    const known = (m) => cat.some((x) => x.id === m);
    const current = () => { const s = read(), fb = o.fallback && o.fallback(); return s.modelo && (!cat.length || known(s.modelo)) ? s.modelo : fb || (cat[0] && cat[0].id) || ""; };
    const effortOf = (m) => { const s = read(); return (s.esforcos && s.esforcos[m]) || "medium"; };
    /* esforço de cada modelo enquanto o menu está aberto (só grava ao confirmar) */
    let draft = {};
    const draftEffort = (m) => draft[m] || effortOf(m);
    const nameOf = (m) => { const x = cat.find((c) => c.id === m); return x ? x.nome : nomeDe(m); };

    function paint() {
      const m = current();
      $(".mm-btn__m").textContent = m ? nameOf(m) : "Modelo";
      $(".mm-btn__e").textContent = LEVELS[lvlIdx(effortOf(m))][1];
      btn.setAttribute("aria-label", "Modelo do chefe: " + (m ? nameOf(m) : "padrão") + ", esforço " + LEVELS[lvlIdx(effortOf(m))][1].toLowerCase() + ". Trocar");
      btn.title = m || "";
    }
    function load() {
      if (cat.length || loading) return loading || Promise.resolve();
      loading = Promise.resolve(o.catalog ? o.catalog() : []).then((c) => { cat = Array.isArray(c) ? c : []; lembrar(cat); loading = null; if (!dead) paint(); }, () => { loading = null; });
      return loading;
    }
    function draw() {
      const f = norm(q.value).split(/\s+/).filter(Boolean), cur = current();
      shown = cat.filter((m) => f.every((w) => norm(m.nome + " " + m.id).includes(w)));
      if (at >= shown.length) at = Math.max(0, shown.length - 1);
      list.innerHTML = shown.map((m, i) => {
        const e = lvlIdx(draftEffort(m.id)), t = TIER[m.nivelSugerido] || TIER.medium;
        return '<li role="option" id="' + id + "-" + i + '" data-i="' + i + '" aria-selected="' + (m.id === cur) + '">' +
          '<span class="mm-row__n">' + esc(m.nome) + "</span>" + bars(e) + '<span class="mm-row__e">' + LEVELS[e][1] + "</span>" +
          '<span class="mm-row__t" title="Faixa do modelo: ' + t[0] + " · " + esc(t[2]) + '"><i style="background:' + t[1] + '"></i><span class="mm-row__tl">' + t[0] + "</span></span>" + (m.id === cur ? ico("check", 14) : '<span class="mm-row__x"></span>') + "</li>";
      }).join("");
      none.hidden = shown.length > 0;
      keys();
      mark(true);
    }
    /* a dica das teclas acompanha o campo: com texto na pesquisa, ←→ andam no texto e o esforço fica no Tab */
    let keysSig = "";
    function keys() {
      const kp = $(".mm-keys"), sig = q.value ? "q" : ""; if (sig === keysSig && kp.firstChild) return; keysSig = sig;
      kp.innerHTML ="<kbd>↑↓</kbd> escolher · " + (q.value ? "<kbd>Tab</kbd> esforço" : "<kbd>←→</kbd> esforço") + " · <kbd>Enter</kbd> confirmar · <kbd>Esc</kbd> cancelar";
    }
    function mark(scroll) {
      [...list.children].forEach((li, i) => li.classList.toggle("is-at", i === at));
      const li = list.children[at], m = shown[at];
      if (li) { q.setAttribute("aria-activedescendant", li.id); if (scroll) toView(li); } else q.removeAttribute("aria-activedescendant");
      const e = m ? lvlIdx(draftEffort(m.id)) : 2;
      range.value = String(e); range.disabled = !m;
      range.style.setProperty("--pct", (e / (LEVELS.length - 1) * 100) + "%");
      range.setAttribute("aria-valuetext", LEVELS[e][1]);
      $(".mm-eff__v").textContent = LEVELS[e][1];
      $('[data-p="in"]').textContent = m ? usd(m.entrada) + " / 1M" : "—";
      $('[data-p="cache"]').textContent = m ? usd(m.cache) + " / 1M" : "—";
      $('[data-p="out"]').textContent = m ? usd(m.saida) + " / 1M" : "—";
    }
    /* rola só a lista (scrollIntoView rolaria também os pais com overflow hidden: o chat ia de lado) */
    function toView(li) {
      const top = li.offsetTop - list.offsetTop, bot = top + li.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top; else if (bot > list.scrollTop + list.clientHeight) list.scrollTop = bot - list.clientHeight;
    }
    /* aberto, o menu vai para o body (position fixed): fica preso à janela, não ao cartão do chat, e por cima da barra de cima e do
       avatar do chefe. Cabe no chat do whiteboard (400 px) e com o painel aberto. Largura até 560 px, sem passar da janela; abre para
       cima ou para baixo, onde houver mais espaço; sem espaço, a lista rola dentro. Fechado, volta para dentro do componente. */
    const M = 8, GAP = 8;
    function place() {
      if (pop.hidden) return;
      const b = btn.getBoundingClientRect();
      if (!b.width && !b.height) { close(false); return; }   // o botão sumiu (aba trocada, chat fechado)
      const de = document.documentElement, vw = de.clientWidth, vh = de.clientHeight, w = Math.min(560, vw - 2 * M);
      pop.style.width = w + "px"; pop.style.maxHeight = "";
      pop.classList.toggle("is-narrow", w < 480);
      const h = pop.offsetHeight, up = b.top - GAP - M, down = vh - b.bottom - GAP - M;
      const above = h <= up || up >= down, room = Math.max(120, above ? up : down), hh = Math.min(h, room);
      if (h > room) pop.style.maxHeight = room + "px";
      const x = Math.max(M, Math.min(b.left, vw - M - w)), y = above ? b.top - GAP - hh : b.bottom + GAP;
      pop.style.left = Math.round(x) + "px"; pop.style.top = Math.round(y) + "px";
      pop.classList.toggle("is-below", !above);
      const li = list.children[at]; if (li) toView(li);   // a lista encolheu (janela menor): a linha marcada continua à vista
    }
    function setEffort(i) {
      const m = shown[at]; if (!m) return;
      draft[m.id] = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, i))][0];
      const li = list.children[at];
      if (li) { const e = lvlIdx(draft[m.id]); li.querySelector(".mm-bars").outerHTML = bars(e); li.querySelector(".mm-row__e").textContent = LEVELS[e][1]; }
      mark(false);
    }
    function open() {
      draft = {}; q.value = "";
      document.body.appendChild(pop);
      pop.hidden = false; btn.setAttribute("aria-expanded", "true"); el.classList.add("is-open");
      g.addEventListener("resize", place); document.addEventListener("scroll", onScroll, true); document.addEventListener("focusin", away, true);
      clearInterval(watch); watch = setInterval(() => { if (!btn.isConnected || !btn.getClientRects().length) close(false); }, 300);   // a tela trocou com o menu aberto: ele não fica solto no body
      const go = () => {
        if (pop.hidden) return;
        if (!cat.length) { list.innerHTML = '<li class="mm-load">Não consegui ler a lista de modelos. Feche e abra de novo.</li>'; place(); return; }   // o catálogo falhou ou veio vazio
        at = Math.max(0, cat.findIndex((m) => m.id === current())); draw(); place(); mark(true); q.focus({ preventScroll: true });   // de novo depois de place: a lista pode ter encolhido
      };
      if (cat.length) go();
      else {   // ainda lendo: sem esforço nem preços de nenhum modelo até a lista chegar
        list.innerHTML = '<li class="mm-load">Lendo os modelos…</li>'; shown = []; mark(false);
        place(); q.focus({ preventScroll: true }); load().then(go);
      }
    }
    /* rolou algo fora do menu (o chat, a página): o botão pode ter andado, o menu vai junto */
    const onScroll = (e) => { if (!pop.contains(e.target)) place(); };
    /* o foco saiu do menu e do botão (Tab, clique em outro lugar): fecha */
    let watch = 0;
    const away = (e) => { if (!pop.contains(e.target) && !el.contains(e.target)) close(false); };
    function close(refocus) {
      if (pop.hidden) return;
      pop.hidden = true; btn.setAttribute("aria-expanded", "false"); el.classList.remove("is-open");
      g.removeEventListener("resize", place); document.removeEventListener("scroll", onScroll, true); document.removeEventListener("focusin", away, true); clearInterval(watch);
      el.appendChild(pop);
      if (refocus) btn.focus({ preventScroll: true });
    }
    function confirm(i) {
      const m = shown[i == null ? at : i]; if (!m) return;
      const s = read(); s.modelo = m.id; s.esforcos = Object.assign({}, s.esforcos || {}, draft); write(s);
      close(true); paint(); if (o.onChange) o.onChange({ modelo: m.id, esforco: effortOf(m.id) });
    }
    btn.addEventListener("click", () => (pop.hidden ? open() : close(true)));
    btn.addEventListener("keydown", (e) => { if ((e.key === "ArrowUp" || e.key === "ArrowDown") && pop.hidden) { e.preventDefault(); open(); } });
    q.addEventListener("input", () => { at = 0; draw(); place(); });   // a lista filtrada encolhe: o menu continua colado no botão
    q.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); at = Math.min(shown.length - 1, at + 1); mark(true); }
      else if (e.key === "ArrowUp") { e.preventDefault(); at = Math.max(0, at - 1); mark(true); }
      else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !q.value) { e.preventDefault(); setEffort(+range.value + (e.key === "ArrowRight" ? 1 : -1)); }
      else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); confirm(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); range.focus({ preventScroll: true }); }
    });
    range.addEventListener("input", () => setEffort(+range.value));
    range.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); confirm(); } else if (e.key === "Escape" || (e.key === "Tab" && !e.shiftKey)) { e.preventDefault(); e.stopPropagation(); close(true); } });   // Tab depois do esforço: fim do menu, volta ao botão
    list.addEventListener("mousedown", (e) => e.preventDefault());
    list.addEventListener("click", (e) => { const li = e.target.closest("li[data-i]"); if (li) confirm(+li.dataset.i); });
    list.addEventListener("mousemove", (e) => { const li = e.target.closest("li[data-i]"); if (li && +li.dataset.i !== at) { at = +li.dataset.i; mark(false); } });
    const outside = (e) => { if (!pop.hidden && !el.contains(e.target) && !pop.contains(e.target)) close(false); };
    document.addEventListener("pointerdown", outside, true);
    paint(); load();
    return {
      el, paint, close, isOpen: () => !pop.hidden,
      value() { const m = current(); return m ? { modelo: m, esforco: effortOf(m) } : null; },
      name() { const m = current(); return m ? nameOf(m) : ""; },
      destroy() { dead = true; close(false); document.removeEventListener("pointerdown", outside, true); el.remove(); },
    };
  }
  g.ModelMenu = { create, LEVELS, nome: nomeDe, lembrar };
})(window);
