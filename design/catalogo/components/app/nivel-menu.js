/* Armes · NivelMenu: botão de nível na caixa de texto do chat simples ("Médio"), com um menu que abre por cima dele.
   As cinco paradas vêm do núcleo (project.niveis: NivelNaTela[]); em cada uma, para que serve e quanto gasta perto das outras. Quem
   faz, quem confere e os limites ficam em "Detalhes", fechado. A bloqueada pode ser lida, mas não escolhida, e diz o motivo. O visual
   é o do menu de modelo (.mm-btn e .mm-pop, em global-chat.css); o que é só daqui está em nivel-menu.css.
   Teclado: setas andam entre os níveis, Enter ou Espaço escolhe, Tab vai para a caixa e para Ajustar, Esc fecha.

   NivelMenu.create({ niveis, valor, onChange, onAjustar })
     → { el, value(): { nivel, soNesta, ultracode }, paint(p), enviada(), close(refocus), isOpen(), destroy() }
   onChange({ nivel, soNesta }): sem soNesta, quem hospeda grava o nível no projeto; com soNesta, ele só vai junto da próxima
   mensagem. enviada(): a mensagem saiu, e "Só nesta mensagem" volta sozinha para o nível do projeto.
   "Muitos itens iguais" (ultracode) só existe nos níveis que têm isso, vale por um envio e nunca é gravada no projeto. */
(function (g) {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ico = (n, s) => (g.ArmesIcons ? g.ArmesIcons.svg(n, { size: s }) : "");
  const NOMES = { baixo: "Baixo", medio: "Médio", alto: "Alto", extra: "Extra", maximo: "Máximo" };
  const nome = (id, niveis) => { const n = (niveis || []).find((x) => x.id === id); return (n && n.nome) || NOMES[id] || "Médio"; };
  const agentes = (n) => (!n.delegacoes ? "nenhum" : "até " + n.delegacoes + " por pedido" + (n.simultaneos > 1 && n.simultaneos < n.delegacoes ? ", " + n.simultaneos + " ao mesmo tempo" : ""));
  /* só a comparação entre os níveis: quanto um pedido custa depende do pedido */
  const GASTA = { baixo: "gasta pouco", medio: "gasta o normal", alto: "gasta mais", extra: "gasta bem mais", maximo: "é o que mais gasta" };
  const barras = (i, total) => '<span class="mm-bars" aria-hidden="true">' + Array.from({ length: total }, (_, k) => "<i" + (k <= i ? ' class="on"' : "") + "></i>").join("") + "</span>";

  /* uma parada da lista; a bloqueada continua no caminho das setas, para o motivo poder ser lido */
  function opcaoHtml(n, i, total, marcado, id) {
    return '<button type="button" role="radio" class="nm-op' + (n.disponivel ? "" : " is-off") + '" data-n="' + esc(n.id) + '" aria-checked="' + marcado + '" aria-describedby="' + id + "-d" + i + '" tabindex="' + (marcado ? 0 : -1) + '"' + (n.disponivel ? "" : ' aria-disabled="true"') + ">" +
      '<span class="nm-op__n">' + esc(n.nome) + "</span>" + (!n.disponivel ? '<span class="nm-op__b">' + ico("lock", 12) + "Bloqueado</span>" : GASTA[n.id] ? '<span class="nm-op__b">' + GASTA[n.id] + "</span>" : "") + barras(i, total) + '<span class="nm-op__c" aria-hidden="true">' + ico("check", 14) + "</span></button>";
  }
  function detalheHtml(n, i, id) {
    const linha = (k, v) => "<div><dt>" + k + "</dt><dd>" + esc(v) + "</dd></div>";
    return '<div class="nm-det" id="' + id + "-d" + i + '"><p class="nm-det__p">' + esc(n.paraQue) + "</p>" +
      (n.disponivel ? "" : '<p class="nm-det__b">' + ico("lock", 14) + "<span>" + esc(n.motivo || "Ainda não está pronto nesta versão.") + "</span></p>") +
      '<details class="nm-det__m"><summary>' + ico("chevron-down", 12) + "Detalhes</summary><dl>" + linha("Quem faz", n.quemFaz) + linha("Quem confere", n.quemConfere) + linha("Especialistas", agentes(n)) + linha("Para e pergunta", "depois de " + n.turnos + " passos ou " + n.minutos + " min") + "</dl></details></div>";
  }
  function menuHtml(niveis, atual, id) {
    return '<div class="nm-ops" role="radiogroup" aria-label="Nível do trabalho">' + niveis.map((n, i) => opcaoHtml(n, i, niveis.length, n.id === atual, id)).join("") + "</div>" +
      '<div class="nm-dets">' + niveis.map((n, i) => detalheHtml(n, i, id)).join("") + "</div>";
  }

  let uid = 0;
  function create(o) {
    const id = "nm" + (++uid), el = document.createElement("span");
    el.className = "mm nm";
    el.innerHTML = '<button class="mm-btn" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="' + id + '"><span class="mm-btn__m"></span><span class="mm-btn__e" hidden>só nesta</span>' + ico("chevron-down", 12) + "</button>" +
      '<div class="mm-pop nm-pop" id="' + id + '" role="dialog" aria-label="Nível do trabalho" hidden><div data-lista></div>' +
      '<label class="nm-so" data-ultra-l hidden><input type="checkbox" data-ultra><span><b>Muitos itens iguais</b><small>Um agente por item, só leitura. Testo poucos, mostro o custo e pergunto se sigo. Vale por um envio.</small></span></label>' +
      '<label class="nm-so"><input type="checkbox" data-so><span><b>Só nesta mensagem</b><small></small></span></label>' +
      '<div class="nm-pe"><span>Vale a partir da próxima mensagem.</span><button type="button" class="nm-aj" data-aj>' + ico("settings", 14) + "Ajustar</button></div></div>";
    const btn = el.querySelector(".mm-btn"), pop = el.querySelector(".mm-pop"), lista = pop.querySelector("[data-lista]"), caixa = pop.querySelector("[data-so]"), caixaUltra = pop.querySelector("[data-ultra]"), ajustar = pop.querySelector("[data-aj]");
    let niveis = o.niveis || [], projeto = o.valor || "medio", so = false, ultra = false, escolha = null, antes = null, desfeito = null, desenhado = "", vigia = 0;
    const atual = () => (so && escolha ? escolha : projeto);
    const livre = (n) => { const x = niveis.find((k) => k.id === n); return !!(x && x.disponivel); };
    const comUltra = () => { const x = niveis.find((k) => k.id === atual()); return !!(x && x.disponivel && x.ultracode); };
    const ops = () => [...lista.querySelectorAll(".nm-op")];

    function paintBtn() {
      const n = niveis.find((x) => x.id === atual()), nm = nome(atual(), niveis);
      if (!comUltra()) ultra = false;   // trocou para um nível sem isso: não volta marcada quando você voltar para o de cima
      btn.querySelector(".mm-btn__m").textContent = nm; btn.querySelector(".mm-btn__e").textContent = [so ? "só nesta" : "", ultra ? "muitos itens" : ""].filter(Boolean).join(", "); btn.querySelector(".mm-btn__e").hidden = !so && !ultra;
      btn.setAttribute("aria-label", "Nível do trabalho: " + nm + (so ? ", só nesta mensagem" : "") + (ultra ? ", com muitos itens iguais" : "") + ". Trocar");
      btn.title = n ? n.nome + ": " + n.paraQue : nm;
    }
    /* refaz a lista só quando os níveis mudam: com o menu aberto, um aviso do núcleo não pode levar o foco embora */
    function draw() {
      const s = JSON.stringify(niveis);
      if (s !== desenhado) { desenhado = s; lista.innerHTML = menuHtml(niveis, atual(), id); }
      ops().forEach((b) => b.setAttribute("aria-checked", String(b.dataset.n === atual())));
      caixa.checked = so; caixaUltra.checked = ultra; caixaUltra.closest("[data-ultra-l]").hidden = !comUltra();
      caixa.nextElementSibling.querySelector("small").textContent = "Depois de enviar, volta para o nível " + (so ? nome(projeto, niveis) : "do projeto") + ".";
    }
    /* parada em destaque: o detalhe dela aparece (os outros guardam o lugar, e o menu não muda de altura) */
    function marcar(i, foco) {
      const l = ops(); if (!l[i]) return;
      l.forEach((b, k) => { b.classList.toggle("is-at", k === i); b.tabIndex = k === i ? 0 : -1; });
      lista.querySelectorAll(".nm-det").forEach((d, k) => d.classList.toggle("is-on", k === i));
      if (foco) l[i].focus({ preventScroll: true });
    }
    const marcarAtual = (foco) => marcar(Math.max(0, niveis.findIndex((n) => n.id === atual())), foco);

    /* preso à janela, como o menu de modelo: o chat flutuante corta o que sai dele */
    const M = 8;
    function place() {
      if (pop.hidden) return;
      const b = btn.getBoundingClientRect(); if (!b.width && !b.height) { close(false); return; }
      const de = document.documentElement, vw = de.clientWidth, vh = de.clientHeight, w = Math.min(400, vw - 2 * M);
      pop.style.width = w + "px"; pop.style.maxHeight = "";
      const h = pop.offsetHeight, cima = b.top - 2 * M, baixo = vh - b.bottom - 2 * M, acima = h <= cima || cima >= baixo, cabe = Math.max(120, acima ? cima : baixo);
      if (h > cabe) pop.style.maxHeight = cabe + "px";
      pop.style.left = Math.round(Math.max(M, Math.min(b.left, vw - M - w))) + "px";
      pop.style.top = Math.round(acima ? b.top - M - Math.min(h, cabe) : b.bottom + M) + "px";
      pop.classList.toggle("is-below", !acima);
    }
    const rolou = (e) => { if (!pop.contains(e.target)) place(); };
    const fora = (e) => { if (!pop.hidden && !el.contains(e.target) && !pop.contains(e.target)) close(false); };
    function open() {
      draw(); document.body.appendChild(pop);
      pop.hidden = false; btn.setAttribute("aria-expanded", "true"); el.classList.add("is-open");
      g.addEventListener("resize", place); document.addEventListener("scroll", rolou, true); document.addEventListener("focusin", fora, true); document.addEventListener("pointerdown", fora, true);
      clearInterval(vigia); vigia = setInterval(() => { if (!btn.isConnected || !btn.getClientRects().length) close(false); }, 300);   // a tela trocou com o menu aberto
      place(); marcarAtual(true);
    }
    function close(refocus) {
      if (pop.hidden) return;
      pop.hidden = true; btn.setAttribute("aria-expanded", "false"); el.classList.remove("is-open");
      g.removeEventListener("resize", place); document.removeEventListener("scroll", rolou, true); document.removeEventListener("focusin", fora, true); document.removeEventListener("pointerdown", fora, true); clearInterval(vigia);
      el.appendChild(pop);
      if (refocus) btn.focus({ preventScroll: true });
    }
    const avisar = (nivel, soNesta) => { if (o.onChange) o.onChange({ nivel, soNesta }); };
    function escolher(n) {
      if (!livre(n)) return;
      if (so) {
        /* outro nível, e não o que ele tinha acabado de dar ao projeto: aquele era mesmo para o projeto, e volta a valer */
        if (desfeito && n !== desfeito) { projeto = desfeito; avisar(projeto, false); }
        desfeito = null; escolha = n; close(true); paintBtn(); avisar(n, true); return;
      }
      const mudou = n !== projeto;
      if (mudou) { if (antes === null) antes = projeto; projeto = n; }
      close(true); paintBtn(); if (mudou) avisar(n, false);
    }
    /* a caixa vale para a escolha à vista, mesmo marcada depois dela: o projeto volta ao nível que tinha */
    function soNesta(on) {
      const n = atual(); so = on; escolha = on ? n : null; desfeito = null;
      if (on && antes !== null && antes !== projeto && livre(antes)) { desfeito = projeto; projeto = antes; avisar(projeto, false); }
      else if (!on && n !== projeto) { antes = projeto; projeto = n; avisar(n, false); }
      if (on) antes = null;
      draw(); paintBtn();
    }

    btn.addEventListener("click", () => (pop.hidden ? open() : close(true)));
    btn.addEventListener("keydown", (e) => { if ((e.key === "ArrowUp" || e.key === "ArrowDown") && pop.hidden) { e.preventDefault(); open(); } });
    lista.addEventListener("click", (e) => { const b = e.target.closest(".nm-op"); if (!b) return; marcar(ops().indexOf(b), true); escolher(b.dataset.n); });
    lista.addEventListener("mousemove", (e) => { const b = e.target.closest(".nm-op"); if (b && !b.classList.contains("is-at")) marcar(ops().indexOf(b), lista.contains(document.activeElement)); });
    caixa.addEventListener("change", () => soNesta(caixa.checked));
    caixaUltra.addEventListener("change", () => { ultra = caixaUltra.checked; paintBtn(); });
    /* aberto num nível, aberto em todos: dá para comparar andando pela lista */
    lista.addEventListener("toggle", (e) => {
      const on = e.target.open; if (!e.target.matches(".nm-det.is-on > .nm-det__m")) return;
      lista.querySelectorAll(".nm-det__m").forEach((d) => { d.open = on; }); place();
    }, true);
    ajustar.addEventListener("click", () => { close(false); if (o.onAjustar) o.onAjustar(); });
    pop.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); return; }
      const l = ops(), i = l.indexOf(document.activeElement), t = l.length;
      /* o menu mora no fim do body: Tab depois do último (ou antes do primeiro) volta ao botão, e não some da tela */
      if (e.key === "Tab" && (e.shiftKey ? i >= 0 : document.activeElement === ajustar)) { e.preventDefault(); close(true); return; }
      if (i < 0) return;
      const vai = { ArrowDown: (i + 1) % t, ArrowRight: (i + 1) % t, ArrowUp: (i + t - 1) % t, ArrowLeft: (i + t - 1) % t, Home: 0, End: t - 1 }[e.key];
      if (vai !== undefined) { e.preventDefault(); marcar(vai, true); }
    });
    paintBtn();
    return {
      el, close, isOpen: () => !pop.hidden,
      value: () => ({ nivel: atual(), soNesta: so, ultracode: ultra }),
      paint(p) {
        if (p && Array.isArray(p.niveis)) niveis = p.niveis;
        if (p && p.nivel) projeto = p.nivel;
        paintBtn(); if (!pop.hidden) { const i = ops().findIndex((b) => b.classList.contains("is-at")), foco = lista.contains(document.activeElement); draw(); marcar(Math.max(0, i), foco); place(); }
      },
      enviada() { so = false; ultra = false; escolha = null; antes = null; desfeito = null; caixa.checked = false; caixaUltra.checked = false; paintBtn(); },
      destroy() { close(false); el.remove(); },
    };
  }
  g.NivelMenu = { create, nome, menuHtml };
})(window);
