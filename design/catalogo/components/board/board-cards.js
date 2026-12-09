/* Armes · board-cards.js: fábrica de cartões do whiteboard (window.WCards).
   Funções devolvem elementos DOM. Sem dependências além de (opcional) ArmesIcons. Texto sempre via textContent. */
(function (global) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const reduce = () => global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let zTop = 10;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function icon(name) {
    const s = el('span'); s.style.display = 'contents';
    if (global.ArmesIcons) s.innerHTML = global.ArmesIcons.svg(name, { size: 20 });
    return s;
  }
  /* Marca-texto: aceita string, ou {t, hl:true}. Em strings, trechos entre [[ ]] ficam destacados. */
  function rich(parent, v) {
    if (v && typeof v === 'object') { if (v.hl) { parent.appendChild(el('span', 'wc-hl', v.t)); return parent; } v = v.t; }
    String(v == null ? '' : v).split(/(\[\[[^\]]*\]\])/).forEach((part) => {
      if (!part) return;
      if (part.startsWith('[[')) parent.appendChild(el('span', 'wc-hl', part.slice(2, -2)));
      else parent.appendChild(document.createTextNode(part));
    });
    return parent;
  }
  function base(cls, o) {
    const c = el('div', 'wc-card ' + cls);
    c.tabIndex = 0; c.setAttribute('role', 'button'); c.setAttribute('aria-pressed', 'false');
    if (o && o.label) c.setAttribute('aria-label', o.label);
    if (o && o.w) c.style.setProperty('--wc-w', o.w + 'px');
    if (o && o.rot != null) c.style.setProperty('--wc-rot', o.rot + 'deg');
    return c;
  }

  /* doc({title, sub, lines:[...], footer, tag, label}) → cartão de documento (miniatura de página) */
  function doc(o) {
    o = o || {};
    const c = base('wc-sheet wc-doc' + (o.small ? ' wc-doc--label' : ''), Object.assign({ label: 'Documento: ' + (o.title || 'sem título') }, o));
    if (o.title != null) { const t = el('h3', 'wc-doc__title'); rich(t, o.title); c.appendChild(t); }
    if (o.sub) c.appendChild(rich(el('p', 'wc-doc__sub'), o.sub));
    if (o.lines && o.lines.length) {
      const b = el('div', 'wc-doc__body');
      o.lines.forEach((l) => b.appendChild(rich(el('p'), l)));
      c.appendChild(b);
    }
    if (o.footer || o.tag) {
      const f = el('div', 'wc-doc__foot');
      if (o.footer) f.appendChild(el('b', '', o.footer));
      if (o.tag) f.appendChild(el('span', 'wc-doc__tag', o.tag));
      c.appendChild(f);
    }
    return c;
  }

  /* note({color:'green'|'pink'|'yellow', title, lines:[string | {t, hl, done}], tag}) → post-it com checklist */
  function note(o) {
    o = o || {};
    const std = ['green', 'pink', 'yellow'].includes(o.color), acc = ['blue', 'orange', 'red', 'violet', 'ink'].includes(o.color);
    const color = std ? o.color : acc ? 'custom' : 'yellow';
    const c = base('wc-sheet wc-note wc-note--' + color, Object.assign({ label: 'Post-it: ' + (o.title || 'sem título') }, o));
    if (acc) c.style.setProperty('--wc-n', o.color === 'ink' ? 'var(--ink)' : 'var(--a-' + o.color + ')');
    if (o.title) c.appendChild(rich(el('h3', 'wc-note__title'), o.title));
    const ul = el('ul', 'wc-note__list');
    (o.lines || []).forEach((l) => {
      const li = el('li', l && l.done ? 'is-done' : '');
      li.appendChild(el('i', 'wc-bullet'));
      const sp = el('span'); rich(sp, l); li.appendChild(sp);
      ul.appendChild(li);
    });
    c.appendChild(ul);
    if (o.tag) c.appendChild(el('span', 'wc-note__foot', o.tag));
    return c;
  }

  /* Ilustrações geradas (sem imagem externa). kind: 'helmet' | 'meadow' | 'mono' | 'cat' */
  const ART = {
    helmet: '<rect width="400" height="500" fill="#c9dbe0"/><rect y="330" width="400" height="170" fill="#b4c9cf"/><ellipse cx="200" cy="400" rx="92" ry="14" fill="#8aa3aa" opacity=".5"/>' +
      '<path d="M120 380V250a85 85 0 0 1 170 0v130z" fill="#f6f7f7"/><path d="M210 230a95 95 0 0 1 80 20v130h-60z" fill="#e3e8e9"/>' +
      '<path d="M138 232h116a30 30 0 0 1 0 60h-62a54 54 0 0 1-54-40z" fill="#17222a"/><path d="M150 242h70" stroke="#5c7480" stroke-width="5" stroke-linecap="round" opacity=".6"/>' +
      '<rect x="280" y="290" width="46" height="18" rx="9" fill="#e1c34a"/><path d="M296 308q30 40 8 80" stroke="#1d242a" stroke-width="14" fill="none" stroke-linecap="round"/>',
    meadow: '<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9c5d6"/><stop offset=".6" stop-color="#f1ddd0"/></linearGradient></defs><rect width="400" height="500" fill="url(#sk)"/>' +
      '<path d="M0 270q90-40 200-18t200-10v260H0z" fill="#4f7a3a"/><path d="M0 330q140-30 400 6v170H0z" fill="#6b9549"/>' +
      '<circle cx="86" cy="250" r="44" fill="#3f6a33" opacity=".7"/><circle cx="330" cy="240" r="52" fill="#3a5f30" opacity=".7"/>' +
      '<ellipse cx="206" cy="372" rx="62" ry="86" fill="#2c3338"/><ellipse cx="206" cy="414" rx="46" ry="52" fill="#3c454b"/><circle cx="208" cy="236" r="30" fill="#f1cdb6"/><path d="M178 226q30-34 60 0q-30-12-60 0z" fill="#e9c9a4"/>' +
      '<rect x="180" y="262" width="58" height="62" rx="26" fill="#e9eef1"/>',
    mono: '<rect width="400" height="500" fill="#0b0b0c"/><path d="M110 380V110h60l30 100 30-100h60v270h-48V210l-26 90h-32l-26-90v170z" fill="#fff"/>',
    cat: '<rect width="400" height="500" fill="#e9c9a0"/><circle cx="200" cy="240" r="140" fill="#e9a35e"/><path d="M96 150l20-90 70 50zM304 150l-20-90-70 50z" fill="#d9894a"/><rect x="108" y="206" width="84" height="58" rx="26" fill="#f08a6e"/><rect x="208" y="206" width="84" height="58" rx="26" fill="#f08a6e"/><circle cx="200" cy="300" r="14" fill="#7a3f2b"/>'
  };
  function art(kind) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 400 500'); s.setAttribute('preserveAspectRatio', 'xMidYMid slice'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ART[kind] || ART.helmet;
    return s;
  }

  /* photo({kind | src | gradient, alt, label, wide}) → foto sem moldura, cantos --r-card */
  function photo(o) {
    o = o || {};
    const c = base('wc-photo' + (o.wide ? ' wc-photo--wide' : ''), Object.assign({ label: 'Foto: ' + (o.alt || o.kind || 'imagem') }, o));
    if (o.src) {
      const i = el('img'); i.alt = o.alt || ''; i.draggable = false; i.decoding = 'async';   // decodifica fora do quadro: abrir um quadro com muitas fotos não trava o primeiro desenho
      /* imagem que não carrega: no lugar do ícone quebrado do navegador, um aviso na própria foto */
      i.addEventListener('error', () => {
        if (!i.isConnected) return;
        const off = el('div', 'wc-photo__off'); off.setAttribute('role', 'img'); off.setAttribute('aria-label', 'Imagem indisponível' + (o.alt ? ': ' + o.alt : ''));
        const ic = el('span'); ic.style.display = 'contents'; if (global.ArmesIcons) ic.innerHTML = global.ArmesIcons.svg('image', { size: 20 }); off.appendChild(ic);
        off.appendChild(el('span', '', 'Imagem indisponível'));
        c.classList.add('is-broken'); i.replaceWith(off);
      }, { once: true });
      i.src = o.src; c.appendChild(i);
    }
    else if (o.gradient) c.style.background = o.gradient;
    else c.appendChild(art(o.kind || 'helmet'));
    return c;
  }

  /* text({text | paragraphs:[...], items:[{t, done}]}) → cartão de texto simples com checklist */
  function text(o) {
    o = o || {};
    const c = base('wc-sheet wc-text', Object.assign({ label: 'Texto' }, o));
    (o.paragraphs || (o.text ? [o.text] : [])).forEach((p) => c.appendChild(rich(el('p'), p)));
    if (o.items && o.items.length) {
      const ul = el('ul', 'wc-checks');
      o.items.forEach((it) => {
        const li = el('li', it.done ? 'is-done' : '');
        const b = el('i', 'wc-box'); if (global.ArmesIcons) b.innerHTML = global.ArmesIcons.svg('check', { size: 12 });
        li.appendChild(b);
        const sp = el('span'); rich(sp, it); li.appendChild(sp); ul.appendChild(li);
      });
      c.appendChild(ul);
    }
    return c;
  }

  /* copy({label, sub}) → "A Copy": papel branco com canto levantado e brilho */
  function copy(o) {
    o = o || {};
    const c = base('wc-copy', Object.assign({ label: 'Cópia: ' + (o.label || 'A Copy') }, o));
    const p = el('div', 'wc-copy__paper');
    const ic = el('span', 'wc-copy__ic'); ic.setAttribute('aria-hidden', 'true'); ic.appendChild(icon('copy'));
    p.appendChild(ic);
    p.appendChild(rich(el('h3', 'wc-copy__label'), o.label || 'A Copy'));
    if (o.sub) p.appendChild(rich(el('p', 'wc-copy__sub'), o.sub));
    c.appendChild(p); c.appendChild(el('i', 'wc-copy__curl'));
    return c;
  }

  /* page({title, doc, label}) → cartão de anotação: título + miniatura estática de NotionEditor.preview(doc, 6).
     Sem título explícito, o 1º bloco do doc faz o papel de título e a miniatura mostra o resto. */
  const PAGE_ICON = '<svg class="armes-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M7.2 3h9.6A3.2 3.2 0 0 1 20 6.2v11.6a3.2 3.2 0 0 1-3.2 3.2H7.2A3.2 3.2 0 0 1 4 17.8V6.2A3.2 3.2 0 0 1 7.2 3Z"/><rect x="7.4" y="7.2" width="9.2" height="2.2" rx="1.1" fill="var(--wc-paper, var(--surface))"/><rect x="7.4" y="11.1" width="9.2" height="1.8" rx=".9" fill="var(--wc-paper, var(--surface))"/><rect x="7.4" y="14.6" width="5.6" height="1.8" rx=".9" fill="var(--wc-paper, var(--surface))"/></svg>';
  /* template: o HTML fica inerte (um <img> de arquivo adulterado não carrega nem dispara onerror só por estar aqui) */
  const plainOf = (html) => { const t = document.createElement('template'); t.innerHTML = String(html || ''); return (t.content.textContent || '').replace(/\s+/g, ' ').trim(); };
  function pageTitle(o) {
    o = o || {};
    if (o.title && String(o.title).trim()) return String(o.title).trim();
    const b = o.doc && o.doc.blocks && o.doc.blocks[0];
    return (b && plainOf(b.html)) || '';
  }
  /* preenche (ou reatualiza) título e miniatura de um cartão de anotação */
  function pageFill(c, o) {
    o = o || {};
    const own = !!(o.title && String(o.title).trim()), t = pageTitle(o);
    c.textContent = '';
    const h = el('div', 'wc-page__head'), ic = el('span', 'wc-page__ic'); ic.setAttribute('aria-hidden', 'true'); ic.innerHTML = PAGE_ICON;
    h.appendChild(ic); h.appendChild(el('h3', 'wc-page__title' + (t ? '' : ' is-empty'), t || 'Anotação sem título'));
    c.appendChild(h);
    const blocks = (o.doc && o.doc.blocks) || [], rest = own ? blocks : blocks.slice(1);
    const body = el('div', 'wc-page__body'); body.setAttribute('aria-hidden', 'true');
    if (global.NotionEditor && global.NotionEditor.preview) {
      body.innerHTML = global.NotionEditor.preview({ blocks: rest }, 6);
      if (global.NotionFormat && body.querySelector('[data-formula]')) global.NotionFormat.renderFormulas(body);
    } else rest.slice(0, 6).forEach((b) => { const p = plainOf(b.html); if (p) body.appendChild(el('p', 'wc-page__p', p)); });
    /* a miniatura só mostra: os links dela não entram no Tab, não recebem clique nem rolam a prévia ao ganhar foco */
    body.inert = true; body.querySelectorAll('a[href]').forEach((n) => { n.tabIndex = -1; });
    c.appendChild(body);
    c.setAttribute('aria-label', 'Anotação: ' + (t || 'sem título') + '. Duplo clique ou Enter abre o editor.');
    return c;
  }
  function page(o) {
    o = o || {};
    const c = base('wc-sheet wc-page', o);
    pageFill(c, o);
    return c;
  }

  /* ── Calendário: o mês de hoje, como o do Windows (miniatura do cartão e grade do modal) ── */
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const calDia = (d) => DIAS[d.getDay()] + ', ' + d.getDate() + ' de ' + MESES[d.getMonth()];
  const calMes = (y, m) => MESES[m] + ' de ' + y;
  /* grade de 6 semanas (42 dias), começando no domingo; dias de fora do mês ficam apagados */
  function calGrid(y, m, today) {
    const g = el('div', 'wc-cal__grid'); g.setAttribute('role', 'grid');
    ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].forEach((l, i) => { const h = el('span', 'wc-cal__wd', l); h.setAttribute('aria-hidden', 'true'); h.title = DIAS[i]; g.appendChild(h); });
    const first = new Date(y, m, 1), start = new Date(y, m, 1 - first.getDay());
    for (let i = 0; i < 42; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const isT = !!today && d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
      const c = el('span', 'wc-cal__d' + (d.getMonth() !== m ? ' is-out' : '') + (isT ? ' is-today' : ''), String(d.getDate()));
      c.setAttribute('role', 'gridcell'); if (isT) c.setAttribute('aria-current', 'date');
      g.appendChild(c);
    }
    return g;
  }
  function calFill(c) {
    const now = new Date();
    c.textContent = '';
    c.appendChild(el('div', 'wc-cal__day', calDia(now)));
    c.appendChild(el('div', 'wc-cal__month', calMes(now.getFullYear(), now.getMonth())));
    const g = calGrid(now.getFullYear(), now.getMonth(), now); g.setAttribute('aria-hidden', 'true'); c.appendChild(g);
    c.setAttribute('aria-label', 'Calendário: hoje é ' + calDia(now) + '. Duplo clique ou Enter abre o calendário.');
    return c;
  }
  function cal(o) {
    const c = base('wc-sheet wc-cal', o);
    return calFill(c);
  }

  /* ── seleção ── */
  function select(c, on) {
    on = on !== false;
    c.classList.toggle('is-selected', on);
    c.setAttribute('aria-pressed', String(on));
    if (on) c.style.zIndex = ++zTop;
  }

  /* draggable(card, {container, tilt, onSelect, onMove, onDrop, step})
     Arrastar: limiar 4 px, sombra sobe (.is-dragging), rotação até 4° na direção do movimento e volta 90 ms após parar.
     Ganchos opcionais: onDragStart(c, e) (devolver true assume o movimento), onDragMove(c, e, dx, dy), onDrop(c, e), scale() (zoom do quadro: o arrasto divide o deslocamento por ele).
     Teclado: Enter/Espaço seleciona; setas movem 8 px (Shift 32); Esc desmarca. Posição em left/top. */
  function draggable(c, o) {
    o = o || {};
    const host = () => o.container || c.parentElement;
    const pos = () => ({ x: parseFloat(c.style.left) || 0, y: parseFloat(c.style.top) || 0 });
    const put = (x, y) => {
      const h = host(), r = h && h.getBoundingClientRect();
      if (r && o.clamp !== false) { x = Math.max(0, Math.min(x, r.width - c.offsetWidth)); y = Math.max(0, Math.min(y, r.height - c.offsetHeight)); }
      c.style.left = x + 'px'; c.style.top = y + 'px';
    };
    let st = null, calm = 0;
    c.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      const p = pos(); st = { sx: e.clientX, sy: e.clientY, x: p.x, y: p.y, on: false, lx: e.clientX };
      c.setPointerCapture(e.pointerId);
      if (!c.classList.contains('is-selected') && !e.shiftKey) (o.deselectOthers || (() => {}))(c);
      c.style.zIndex = ++zTop;
    });
    c.addEventListener('pointermove', (e) => {
      if (!st) return;
      const dx = e.clientX - st.sx, dy = e.clientY - st.sy, k = o.scale ? o.scale() : 1;
      if (!st.on) {
        if (Math.hypot(dx, dy) < 4) return; st.on = true; c.classList.add('is-dragging');
        if (o.onDragStart && o.onDragStart(c, e) === true) st.manual = true;   /* true = quem chamou move (ex.: baralho) */
      }
      if (st.manual) { st.lx = e.clientX; if (o.onDragMove) o.onDragMove(c, e, dx, dy); return; }
      put(st.x + dx / k, st.y + dy / k);
      if (o.tilt !== false && !reduce()) {
        const v = Math.max(-1, Math.min(1, (e.clientX - st.lx) / 14));
        c.style.setProperty('--wc-tilt', (v * 4).toFixed(2) + 'deg');
        clearTimeout(calm); calm = setTimeout(() => c.style.setProperty('--wc-tilt', '0deg'), 90);
      }
      st.lx = e.clientX;
      if (o.onMove) o.onMove(c);
      if (o.onDragMove) o.onDragMove(c, e, dx, dy);
    });
    const end = (e) => {
      if (!st) return;
      const was = st; st = null;
      clearTimeout(calm); c.style.setProperty('--wc-tilt', '0deg'); c.classList.remove('is-dragging');
      if (!was.on) { select(c, !c.classList.contains('is-selected')); if (o.onSelect) o.onSelect(c); }
      else if (o.onDrop) o.onDrop(c, e);
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(c, !c.classList.contains('is-selected')); if (o.onSelect) o.onSelect(c); }
      else if (e.key === 'Escape') select(c, false);
      else if (e.key.startsWith('Arrow') && c.classList.contains('is-selected')) {
        e.preventDefault(); const d = e.shiftKey ? 32 : 8, p = pos();
        put(p.x + (e.key === 'ArrowRight' ? d : e.key === 'ArrowLeft' ? -d : 0), p.y + (e.key === 'ArrowDown' ? d : e.key === 'ArrowUp' ? -d : 0));
        if (o.onMove) o.onMove(c);
      }
    });
    return c;
  }

  /* board(container, [{card, x, y, rot}]) → torna o container um quadro; seleção única; clique no vazio desmarca */
  function board(container, items, o) {
    container.classList.add('wc-board', 'is-draggable');
    const all = [];
    const clearAll = (except) => all.forEach((c) => { if (c !== except) select(c, false); });
    (items || []).forEach((it) => {
      const c = it.card; if (it.rot != null) c.style.setProperty('--wc-rot', it.rot + 'deg');
      c.style.left = it.x + 'px'; c.style.top = it.y + 'px'; c.style.zIndex = it.z || ++zTop;
      container.appendChild(c); all.push(c);
      draggable(c, Object.assign({ container, deselectOthers: clearAll, onSelect: (cc) => clearAll(cc.classList.contains('is-selected') ? cc : null) }, o));
    });
    container.addEventListener('pointerdown', (e) => { if (e.target === container) clearAll(); });
    return { cards: all, clear: () => clearAll() };
  }

  global.WCards = { doc, note, photo, text, copy, page, pageFill, pageTitle, cal, calFill, calGrid, calDia, calMes, art, select, draggable, board };
})(window);
