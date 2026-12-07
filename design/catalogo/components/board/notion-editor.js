/* Armes · notion-editor.js: editor de blocos estilo Notion (script global, sem build).
   NotionEditor.mount(el, { doc, onChange(doc), readOnly, placeholder }) -> { el, getDoc, setDoc, focus, destroy, undo, redo }
   NotionEditor.emptyDoc() · NotionEditor.sampleDoc() · NotionEditor.preview(doc, maxBlocks) -> string HTML estática

   doc = { blocks: [ { id, type, html, checked?, open?, color?, indent?, lang?, children?: [blocks] } ] }
   Tipos: p, h1, h2, h3, ul (marcadores), ol (numerada), todo (checklist), toggle, quote, callout, divider, code, image.
     (aceita aliases na entrada: paragraph, heading1, bullet, numbered, checklist, dropdown, ...)
   html  = texto inline com HTML restrito (b, i, u, s, code, a, span[data-c], span[data-formula]).
           code: html é o TEXTO ESCAPADO (com \n). image: html é a URL (texto escapado).
   color = tokens separados por espaço: "blue" (texto) e/ou "bg-blue" (fundo). Cores: gray blue green orange red violet yellow.
   indent = nível de aninhamento (listas/checklist/toggle/qualquer bloco sob um toggle). Internamente a lista é plana;
            em getDoc() os blocos mais indentados que se seguem a um toggle saem em toggle.children (indent relativo).
   Eventos: dispara `ne:input` (bubbles) em .ne a cada edição. Depende de ArmesIcons (shared/icons.js). */
(function (global) {
  'use strict';

  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ico = (n, s) => (global.ArmesIcons ? global.ArmesIcons.svg(n, { size: s || 20 }) : '');
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let UID = 0;
  const uid = () => 'b' + Date.now().toString(36).slice(-4) + (++UID).toString(36) + Math.random().toString(36).slice(2, 5);
  const MAX_INDENT = 6;
  const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  /* ───────── tipos ───────── */
  const TYPES = [
    { t: 'p', label: 'Texto', hint: '', ic: 'text', kw: 'texto paragrafo normal' },
    { t: 'h1', label: 'Título 1', hint: '#', g: 'H1', kw: 'titulo heading h1 grande' },
    { t: 'h2', label: 'Título 2', hint: '##', g: 'H2', kw: 'titulo heading h2 medio' },
    { t: 'h3', label: 'Título 3', hint: '###', g: 'H3', kw: 'titulo heading h3 pequeno' },
    { t: 'ul', label: 'Lista com marcadores', hint: '-', ic: 'list', kw: 'lista marcadores bullet topicos' },
    { t: 'ol', label: 'Lista numerada', hint: '1.', g: '1.', kw: 'lista numerada numeros ordenada' },
    { t: 'todo', label: 'Lista de tarefas', hint: '[]', ic: 'check', kw: 'tarefas checklist todo caixa' },
    { t: 'toggle', label: 'Alternância', hint: '', ic: 'chevron-right', kw: 'toggle dropdown recolher expandir alternancia' },
    { t: 'quote', label: 'Citação', hint: '>', g: '“', kw: 'citacao quote' },
    { t: 'callout', label: 'Chamada', hint: '', ic: 'info', kw: 'chamada callout destaque aviso' },
    { t: 'divider', label: 'Divisor', hint: '---', ic: 'minus', kw: 'divisor linha separador' },
    { t: 'code', label: 'Código', hint: '```', ic: 'code', kw: 'codigo code bloco' },
    { t: 'image', label: 'Imagem', hint: '', ic: 'image', kw: 'imagem foto figura url' },
  ];
  const TMAP = {}; TYPES.forEach((x) => { TMAP[x.t] = x; });
  const ALIAS = {
    paragraph: 'p', text: 'p', texto: 'p', heading1: 'h1', heading_1: 'h1', title: 'h1', heading2: 'h2', heading_2: 'h2', heading3: 'h3', heading_3: 'h3',
    bullet: 'ul', bulleted: 'ul', bulleted_list: 'ul', bullets: 'ul', list: 'ul', li: 'ul', number: 'ol', numbered: 'ol', numbered_list: 'ol', ordered: 'ol',
    check: 'todo', checklist: 'todo', checkbox: 'todo', task: 'todo', to_do: 'todo', dropdown: 'toggle', blockquote: 'quote', hr: 'divider', separator: 'divider',
    pre: 'code', img: 'image', picture: 'image', alert: 'callout',
  };
  const normType = (t) => { t = String(t || 'p').toLowerCase(); t = ALIAS[t] || t; return TMAP[t] ? t : 'p'; };
  const TEXTY = (t) => t !== 'divider' && t !== 'image';
  const CONTAINER = (t) => t === 'ul' || t === 'ol' || t === 'todo' || t === 'toggle';
  const PH = { p: 'Digite “/” para ver os blocos', h1: 'Título 1', h2: 'Título 2', h3: 'Título 3', ul: 'Item da lista', ol: 'Item da lista', todo: 'Tarefa', toggle: 'Alternância', quote: 'Citação', callout: 'Escreva na chamada', code: 'Código' };
  const COLORS = [['', 'Padrão'], ['gray', 'Cinza'], ['blue', 'Azul'], ['green', 'Verde'], ['orange', 'Laranja'], ['red', 'Vermelho'], ['violet', 'Violeta'], ['yellow', 'Amarelo']];
  const CNAMES = COLORS.map((c) => c[0]).filter(Boolean);

  /* ───────── sanitização do HTML inline ───────── */
  const TAGMAP = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', ins: 'u', s: 's', strike: 's', del: 's', code: 'code', a: 'a', span: 'span', br: 'br', sub: 'sub', sup: 'sup' };
  /* cores inline: "blue" / "bg-blue" (editor) e "texto:blue" / "fundo:blue" (barra de formatação) */
  const COLOR_RE = /^(?:(?:texto|fundo):)?[\w-]{1,24}$/;
  const safeHref = (u) => {
    u = String(u || '').trim();
    if (/^(https?:|mailto:|tel:|#|\/|\.\/|\.\.\/)/i.test(u)) return u;
    if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return '';
    return u;
  };
  const safeImg = (u) => {
    u = String(u || '').trim();
    if (!u) return '';
    if (/^https?:\/\//i.test(u) || /^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i.test(u)) return u;
    if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return '';
    return /^[\w./%~-][^\s]*$/.test(u) ? u : '';
  };
  /* Fórmula é uma unidade atômica: guardamos só o LaTeX (o miolo renderizado é refeito por NotionFormat.renderFormulas).
     Âncoras de cursor (U+200B) criadas pela barra de formatação não entram no documento. */
  function walk(src, dst) {
    src.childNodes.forEach((n) => {
      if (n.nodeType === 3) { const v = n.nodeValue.replace(/​/g, ''); if (v) dst.appendChild(document.createTextNode(v)); return; }
      if (n.nodeType !== 1) return;
      const tag = n.nodeName.toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'template') return;
      const m = TAGMAP[tag];
      if (!m) { walk(n, dst); return; }
      if (m === 'br') { dst.appendChild(document.createElement('br')); return; }
      if (m === 'span') {
        const f = n.getAttribute('data-formula');
        const c = n.getAttribute('data-c');
        if (f != null) {
          const o = document.createElement('span');
          o.setAttribute('data-formula', f); o.setAttribute('contenteditable', 'false');
          dst.appendChild(o); return;
        }
        if (c && COLOR_RE.test(c)) { const o = document.createElement('span'); o.setAttribute('data-c', c); walk(n, o); dst.appendChild(o); return; }
        walk(n, dst); return;
      }
      const o = document.createElement(m);
      if (m === 'a') {
        const h = safeHref(n.getAttribute('href'));
        if (!h) { walk(n, dst); return; }
        o.setAttribute('href', h); o.setAttribute('rel', 'noopener noreferrer'); o.setAttribute('target', '_blank');
      }
      walk(n, o); dst.appendChild(o);
    });
  }
  function prune(el) {
    Array.from(el.children).forEach((c) => {
      prune(c);
      if (c.nodeName !== 'BR' && !c.hasAttribute('data-formula') && !c.textContent && !c.querySelector('br,[data-formula]')) c.remove();
    });
  }
  function sanitize(html) {
    const tpl = document.createElement('template'); tpl.innerHTML = String(html == null ? '' : html);
    const out = document.createElement('div'); walk(tpl.content, out); prune(out);
    if (!out.textContent && !out.querySelector('[data-formula]')) return '';
    return out.innerHTML;
  }
  function fragText(n) {
    let s = '';
    n.childNodes.forEach((c) => { if (c.nodeType === 3) s += c.nodeValue; else if (c.nodeName === 'BR') s += '\n'; else s += fragText(c); });
    return s;
  }
  const plainOf = (html) => { const t = document.createElement('template'); t.innerHTML = String(html || ''); return fragText(t.content); };
  const fragHtml = (frag) => { const d = document.createElement('div'); d.appendChild(frag); return d.innerHTML; };

  /* ───────── modelo: doc <-> lista plana ───────── */
  function normBlock(raw, ind, seen) {
    const type = normType(raw && raw.type);
    let id = String((raw && raw.id) || uid()); if (seen[id]) id = uid(); seen[id] = 1;
    const b = { id, type, html: '', indent: clamp(ind, 0, MAX_INDENT) };
    const h = raw && raw.html != null ? raw.html : '';
    if (type === 'code') b.html = esc(plainOf(h));
    else if (type === 'image') b.html = esc(plainOf(h).trim());
    else if (type !== 'divider') b.html = sanitize(h);
    if (type === 'todo') b.checked = !!(raw && raw.checked);
    if (type === 'toggle') b.open = !(raw && raw.open === false);
    if (type === 'code' && raw && raw.lang) b.lang = String(raw.lang).slice(0, 16);
    if (raw && raw.color) { const c = cleanColor(raw.color); if (c) b.color = c; }
    return b;
  }
  function cleanColor(s) {
    const out = String(s).split(/\s+/).filter((t) => CNAMES.indexOf(t.replace(/^bg-/, '')) >= 0);
    return out.join(' ');
  }
  function flatten(blocks, base, out, seen) {
    (blocks || []).forEach((raw) => {
      const ind = base + ((raw && raw.indent) | 0);
      const b = normBlock(raw, ind, seen); out.push(b);
      if (raw && raw.children && raw.children.length) flatten(raw.children, b.indent + 1, out, seen);
    });
    return out;
  }
  const loadDoc = (doc) => flatten(doc && doc.blocks, 0, [], {});
  function fixIndents(bl) {
    bl.forEach((b, i) => { b.indent = i === 0 ? 0 : clamp(b.indent | 0, 0, Math.min(MAX_INDENT, bl[i - 1].indent + 1)); });
  }
  function pub(b, ind) {
    const o = { id: b.id, type: b.type, html: b.html };
    if (b.type === 'todo') o.checked = !!b.checked;
    if (b.type === 'toggle') o.open = !!b.open;
    if (b.color) o.color = b.color;
    if (ind > 0) o.indent = ind;
    if (b.type === 'code' && b.lang) o.lang = b.lang;
    return o;
  }
  function toDoc(flat) {
    let i = 0;
    function take(min, base) {
      const arr = [];
      while (i < flat.length && flat[i].indent >= min) {
        const b = flat[i++]; const o = pub(b, b.indent - base);
        if (b.type === 'toggle') o.children = take(b.indent + 1, b.indent + 1);
        arr.push(o);
      }
      return arr;
    }
    return { blocks: take(0, 0) };
  }

  /* ───────── DOM de seleção/cursor ───────── */
  function offsetAt(el, node, off) {
    const r = document.createRange(); r.selectNodeContents(el);
    try { r.setEnd(node, off); } catch (e) { return 0; }
    return fragText(r.cloneContents()).length;
  }
  function setCaret(el, n) {
    const s = getSelection(); const r = document.createRange(); let rem = n; let done = false;
    (function w(node) {
      const kids = Array.from(node.childNodes);
      for (let k = 0; k < kids.length && !done; k++) {
        const c = kids[k];
        if (c.nodeType === 3) { if (rem <= c.length) { r.setStart(c, rem); done = true; } else rem -= c.length; }
        else if (c.nodeName === 'BR') { if (rem <= 0) { r.setStartBefore(c); done = true; } else rem -= 1; }
        else if (c.getAttribute && c.getAttribute('contenteditable') === 'false') {
          const l = c.textContent.length;
          if (rem <= l) { if (rem <= 0) r.setStartBefore(c); else r.setStartAfter(c); done = true; } else rem -= l;
        } else w(c);
      }
    })(el);
    if (!done) { r.selectNodeContents(el); r.collapse(false); } else r.collapse(true);
    s.removeAllRanges(); s.addRange(r);
  }
  function rangeOffsets(el, a, b) {
    const r = document.createRange(); let ra = a, rb = b; let sn = null, so = 0, en = null, eo = 0;
    (function w(node) {
      Array.from(node.childNodes).forEach((c) => {
        if (c.nodeType === 3) {
          if (!sn && ra <= c.length) { sn = c; so = ra; }
          if (!en && rb <= c.length) { en = c; eo = rb; }
          ra -= c.length; rb -= c.length;
        } else if (c.nodeName === 'BR') { ra -= 1; rb -= 1; } else w(c);
      });
    })(el);
    if (!sn || !en) return null;
    r.setStart(sn, so); r.setEnd(en, eo); return r;
  }

  /* ───────── numeração ───────── */
  const roman = (n) => { const m = [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]; let s = ''; m.forEach(([v, r]) => { while (n >= v) { s += r; n -= v; } }); return s; };
  const letters = (n) => { let s = ''; while (n > 0) { n--; s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } return s; };
  const numLabel = (n, lvl) => (lvl % 3 === 0 ? String(n) : lvl % 3 === 1 ? letters(n) : roman(n)) + '.';

  /* ───────── mount ───────── */
  function mount(host, opts) {
    opts = opts || {};
    const readOnly = !!opts.readOnly;
    const hintText = opts.placeholder || 'Escreva algo ou digite “/” para inserir um bloco';
    host.textContent = '';
    const root = mk('div', 'ne');
    root.setAttribute('role', 'group'); root.setAttribute('aria-label', 'Editor de blocos'); root.tabIndex = -1;
    root.setAttribute('data-paste', 'blocks');   /* o editor trata o colar (em blocos); NotionFormat não duplica */
    if (readOnly) root.classList.add('is-ro');
    const list = mk('div', 'ne-blocks');
    const tail = mk('div', 'ne-tail'); tail.setAttribute('aria-hidden', 'true');
    root.append(list, tail);
    host.appendChild(root);

    let blocks = loadDoc(opts.doc); if (!blocks.length) blocks = [mkBlock('p')];
    fixIndents(blocks);
    const els = new Map();
    const sel = new Set(); let anchorId = null;
    let menu = null; let slash = null;
    let chgT = 0; let destroyed = false;
    const cleanups = [];
    const idx = (id) => blocks.findIndex((b) => b.id === id);
    const listen = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); cleanups.push(() => t.removeEventListener(ev, fn, o)); };

    function mkBlock(type, html, extra) {
      const b = { id: uid(), type, html: html || '', indent: 0 };
      if (type === 'todo') b.checked = false;
      if (type === 'toggle') b.open = true;
      return Object.assign(b, extra || {});
    }

    /* ── histórico ── */
    let hist = [{ s: JSON.stringify(blocks), c: null }]; let hi = 0; let lastKind = ''; let lastT = 0;
    function caretInfo() {
      const s = getSelection(); if (!s.rangeCount) return null;
      const r = s.getRangeAt(0); const n = r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer;
      const t = n && n.closest && n.closest('.ne-t'); if (!t || !root.contains(t)) return null;
      const bl = t.closest('.ne-block');
      const a = offsetAt(t, r.startContainer, r.startOffset); const b = offsetAt(t, r.endContainer, r.endOffset);
      return { id: bl.dataset.id, el: t, start: a, end: b, collapsed: r.collapsed };
    }
    function changed() {
      root.dispatchEvent(new CustomEvent('ne:input', { bubbles: true }));
      if (opts.onChange) { clearTimeout(chgT); chgT = setTimeout(() => { chgT = 0; opts.onChange(getDoc()); }, 250); }
    }
    function commit(kind) {
      fixIndents(blocks);
      const s = JSON.stringify(blocks); const now = Date.now(); const ci = caretInfo();
      const c = ci ? { id: ci.id, pos: ci.end } : null;
      if (hist[hi].s === s) { changed(); return; }
      if (kind === 'type' && lastKind === 'type' && now - lastT < 1000 && hi === hist.length - 1 && hi > 0) hist[hi] = { s, c };
      else { hist.length = hi + 1; hist.push({ s, c }); hi++; if (hist.length > 200) { hist.shift(); hi--; } }
      lastKind = kind; lastT = now; changed();
    }
    function restore(h) {
      const ci = caretInfo(); const had = !!ci || root.contains(document.activeElement);
      blocks = JSON.parse(h.s); clearSel();
      let spec = h.c && idx(h.c.id) >= 0 ? { id: h.c.id, pos: h.c.pos } : null;
      if (!spec && had) {   /* o foco não pode sumir ao desfazer até o estado inicial */
        if (ci && idx(ci.id) >= 0) spec = { id: ci.id, pos: ci.end };
        else { const f = blocks.find((b) => TEXTY(b.type)) || blocks[0]; if (f) spec = { id: f.id, pos: 'end' }; }
      }
      render(spec); changed();
    }
    function undo() { if (hi > 0) { lastKind = ''; hi--; restore(hist[hi]); } }
    function redo() { if (hi < hist.length - 1) { lastKind = ''; hi++; restore(hist[hi]); } }

    /* ── render ── */
    function getDoc() { return JSON.parse(JSON.stringify(toDoc(blocks))); }
    function setDoc(doc) {
      closeMenu(); blocks = loadDoc(doc); if (!blocks.length) blocks = [mkBlock('p')]; fixIndents(blocks);
      clearSel(); hist = [{ s: JSON.stringify(blocks), c: null }]; hi = 0; lastKind = ''; list.textContent = ''; els.clear(); render();
    }
    /* assinatura do que está desenhado num bloco: só o que mudou é refeito (documentos de 200+ blocos continuam fluidos) */
    const sigOf = (b) => [b.type, b.indent, b.color || '', b.checked ? 1 : 0, b.open ? 1 : 0, b.lang || '', b.html].join('\u0001');
    const resig = (id) => { const e = els.get(id), b = blocks[idx(id)]; if (e && b) e.sig = sigOf(b); };
    function render(spec) {
      closeMenu();
      const counters = []; const keep = new Set(); const order = [];
      blocks.forEach((b) => {
        let label = '';
        if (b.type === 'ol') { counters.length = b.indent + 1; counters[b.indent] = (counters[b.indent] || 0) + 1; label = numLabel(counters[b.indent], b.indent); }
        else counters.length = Math.min(counters.length, b.indent);
        let e = els.get(b.id);
        if (e && e.sig === sigOf(b)) {
          if (b.type === 'ol') { const m = e.block.querySelector('.ne-num'); if (m && m.dataset.n !== label) m.dataset.n = label; }
        } else { if (e) e.block.remove(); buildBlock(b, label); e = els.get(b.id); }
        keep.add(b.id); order.push(e.block);
      });
      els.forEach((e, id) => { if (!keep.has(id)) { e.block.remove(); els.delete(id); } });
      let ref = list.firstChild;
      order.forEach((n) => { if (n === ref) ref = ref.nextSibling; else list.insertBefore(n, ref); });
      applyVis(false); updateHint(); updateSelUI();
      if (spec) focusBlock(spec.id, spec.pos, spec.input);
    }
    function updateHint() {
      const only = blocks.length === 1 && blocks[0].type === 'p' && !blocks[0].html;
      els.forEach((e) => { if (e.t) { e.block.removeAttribute('data-hint'); } });
      if (only) { const e = els.get(blocks[0].id); if (e && e.t) { e.block.setAttribute('data-hint', ''); e.t.setAttribute('data-ph', hintText); } }
    }
    let ctlTpl = null;
    function buildBlock(b, label) {
      const el = mk('div', 'ne-block'); el.dataset.id = b.id; el.dataset.type = b.type;
      el.style.setProperty('--ind', b.indent);
      if (b.color) el.dataset.c = b.color;
      const row = mk('div', 'ne-row');
      const ent = { block: el, row, t: null, nt: null, input: null };
      if (!readOnly) {
        if (!ctlTpl) {   /* os controles (+ e alça) são idênticos em todo bloco e os eventos são delegados: monta uma vez e clona (260 blocos = 520 parses de SVG a menos) */
          ctlTpl = mk('div', 'ne-ctl');
          const add = mk('button', 'ne-add'); add.type = 'button'; add.tabIndex = -1; add.setAttribute('aria-label', 'Inserir bloco abaixo'); add.innerHTML = ico('plus', 16);
          const grip = mk('button', 'ne-grip'); grip.type = 'button'; grip.tabIndex = -1; grip.setAttribute('aria-label', 'Arrastar para mover ou abrir o menu do bloco'); grip.setAttribute('aria-haspopup', 'menu');
          grip.innerHTML = '<svg class="armes-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.9"/><circle cx="15" cy="6" r="1.9"/><circle cx="9" cy="12" r="1.9"/><circle cx="15" cy="12" r="1.9"/><circle cx="9" cy="18" r="1.9"/><circle cx="15" cy="18" r="1.9"/></svg>';
          ctlTpl.append(add, grip);
        }
        el.appendChild(ctlTpl.cloneNode(true));
      }
      el.appendChild(row);
      const ty = b.type;
      if (ty === 'ul') { const m = mk('span', 'ne-mk ne-bul'); m.dataset.lvl = b.indent % 3; m.setAttribute('aria-hidden', 'true'); row.appendChild(m); }
      if (ty === 'ol') { const m = mk('span', 'ne-mk ne-num'); m.dataset.n = label; m.setAttribute('aria-hidden', 'true'); row.appendChild(m); }
      if (ty === 'todo') {
        const c = mk('button', 'ne-mk ne-cb'); c.type = 'button'; c.tabIndex = -1; c.setAttribute('role', 'checkbox'); c.setAttribute('aria-checked', String(!!b.checked));
        c.setAttribute('aria-label', 'Concluir tarefa'); c.setAttribute('aria-keyshortcuts', 'Control+Enter'); c.innerHTML = ico('check', 14); if (readOnly) c.disabled = true; row.appendChild(c);
        if (b.checked) el.classList.add('is-done');
      }
      if (ty === 'toggle') {
        const c = mk('button', 'ne-mk ne-tg'); c.type = 'button'; c.tabIndex = -1; c.setAttribute('aria-label', 'Recolher ou expandir'); c.setAttribute('aria-expanded', String(!!b.open));
        c.setAttribute('aria-keyshortcuts', 'Control+Enter'); c.innerHTML = ico('chevron-right', 18); row.appendChild(c);
        if (b.open) el.classList.add('is-open');
      }
      if (ty === 'quote') { const m = mk('span', 'ne-mk ne-bar'); m.setAttribute('aria-hidden', 'true'); row.appendChild(m); }
      if (ty === 'callout') { const m = mk('span', 'ne-mk ne-ci'); m.setAttribute('aria-hidden', 'true'); m.innerHTML = ico('info', 20); row.appendChild(m); }
      if (ty === 'divider') {
        const nt = mk('div', 'ne-nt ne-hr'); nt.tabIndex = 0; nt.setAttribute('role', 'separator'); nt.setAttribute('aria-label', 'Divisor');
        nt.appendChild(mk('span', 'ne-hr-l')); row.appendChild(nt); ent.nt = nt;
      } else if (ty === 'image') {
        const nt = mk('div', 'ne-nt ne-img'); nt.tabIndex = 0; row.appendChild(nt); ent.nt = nt; buildImage(b, nt, ent);
      } else {
        const t = mk('div', 'ne-t'); t.dataset.ph = PH[ty];
        if (!readOnly) t.contentEditable = 'true'; else t.setAttribute('aria-readonly', 'true');
        t.setAttribute('role', 'textbox'); t.setAttribute('aria-multiline', 'true'); t.setAttribute('aria-label', TMAP[ty].label); t.spellcheck = ty !== 'code';
        t.innerHTML = ty === 'code' ? b.html + '\n' : b.html; ent.t = t;
        if (ty !== 'code' && global.NotionFormat && b.html.indexOf('data-formula') >= 0) global.NotionFormat.renderFormulas(t);
        if (ty === 'code') {
          const wrap = mk('div', 'ne-codew'); wrap.appendChild(t);
          const lg = mk('input', 'ne-lang'); lg.type = 'text'; lg.maxLength = 16; lg.placeholder = 'texto'; lg.value = b.lang || ''; lg.setAttribute('aria-label', 'Linguagem do código'); lg.spellcheck = false;
          if (readOnly) lg.disabled = true;
          lg.addEventListener('input', () => { const cb = blocks[idx(b.id)]; if (!cb) return; cb.lang = lg.value.trim(); resig(cb.id); commit('lang'); });
          lg.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); focusBlock(b.id, 'end'); } });
          wrap.appendChild(lg); row.appendChild(wrap);
        } else row.appendChild(t);
      }
      ent.sig = sigOf(b);
      els.set(b.id, ent);
      return el;
    }
    function buildImage(b, nt, ent) {
      b = blocks[idx(b.id)] || b;   /* o bloco é reaproveitado entre renders (e o histórico troca os objetos): sempre o atual */
      nt.textContent = '';
      const url = safeImg(plainOf(b.html).trim()); const raw = plainOf(b.html).trim();
      nt.setAttribute('role', 'group');
      if (url && !ent.editUrl) {
        nt.setAttribute('aria-label', 'Imagem');
        const fig = mk('figure', 'ne-fig'); const im = document.createElement('img'); im.alt = 'Imagem do documento'; im.draggable = false; im.src = url;
        im.addEventListener('error', () => { fig.classList.add('is-err'); fig.textContent = ''; fig.append(mk('span', 'ne-err', 'Não foi possível carregar a imagem.')); });
        fig.appendChild(im); nt.appendChild(fig);
        if (!readOnly) {
          const sw = mk('button', 'ne-btn ne-swap', 'Trocar'); sw.type = 'button'; sw.tabIndex = -1;
          sw.addEventListener('click', () => { ent.editUrl = true; buildImage(b, nt, ent); const i = ent.input; if (i) i.focus(); });
          nt.appendChild(sw);
        }
        return;
      }
      nt.setAttribute('aria-label', 'Imagem por endereço');
      const ph = mk('div', 'ne-imgph'); const ic = mk('span', 'ne-imgph-i'); ic.innerHTML = ico('image', 20); ic.setAttribute('aria-hidden', 'true');
      const inp = mk('input', 'ne-input'); inp.type = 'url'; inp.placeholder = 'Cole o endereço da imagem (https://…)'; inp.setAttribute('aria-label', 'Endereço da imagem'); inp.value = raw; inp.spellcheck = false;
      const ok = mk('button', 'ne-btn ne-btn--p', 'Inserir'); ok.type = 'button';
      const msg = mk('span', 'ne-msg'); msg.setAttribute('role', 'status');
      if (readOnly) { inp.disabled = true; ok.disabled = true; }
      const go = () => {
        const u = safeImg(inp.value);
        if (!u) { msg.textContent = 'Endereço inválido. Use http, https ou uma imagem embutida.'; inp.focus(); return; }
        const cb = blocks[idx(b.id)]; if (!cb) return;
        cb.html = esc(u); ent.editUrl = false; ent.sig = sigOf(cb); buildImage(cb, nt, ent); commit('image');
        nt.focus();
      };
      ok.addEventListener('click', go);
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (ent.editUrl) { ent.editUrl = false; buildImage(b, nt, ent); } nt.focus(); }
      });
      ph.append(ic, inp, ok); nt.append(ph, msg); ent.input = inp;
    }

    /* ── visibilidade (toggles recolhidos) ── */
    function applyVis(anim) {
      let hideAbove = null;
      blocks.forEach((b) => {
        const e = els.get(b.id); if (!e) return;
        let hid = false;
        if (hideAbove !== null && b.indent > hideAbove) hid = true;
        else { hideAbove = null; if (b.type === 'toggle' && !b.open) hideAbove = b.indent; }
        const was = e.block.hidden; e.block.hidden = hid;
        if (anim && was && !hid && !reduce()) { e.block.classList.add('ne-in'); setTimeout(() => e.block.classList.remove('ne-in'), 220); }
      });
    }
    const isVis = (i) => { const e = els.get(blocks[i].id); return e && !e.block.hidden; };
    function neighbor(i, d) { for (let j = i + d; j >= 0 && j < blocks.length; j += d) if (isVis(j)) return j; return -1; }
    function subtreeEnd(i) { let j = i + 1; while (j < blocks.length && blocks[j].indent > blocks[i].indent) j++; return j; }

    /* ── foco ── */
    function focusBlock(id, pos, input) {
      const e = els.get(id); if (!e) return;
      if (e.t) { e.t.focus(); const code = e.block.dataset.type === 'code'; setCaret(e.t, pos === 'start' ? 0 : pos == null || pos === 'end' ? (code ? fragText(e.t).length - 1 : Infinity) : pos); }
      else if (input && e.input) e.input.focus(); else if (e.nt) e.nt.focus();
    }
    function focusNeighbor(i, d, x) {
      const j = neighbor(i, d); if (j < 0) return false;
      const e = els.get(blocks[j].id);
      if (e.t) {
        e.t.focus();
        if (x != null && document.caretRangeFromPoint) {
          const r = e.t.getBoundingClientRect(); const cs = getComputedStyle(e.t);
          const lh = parseFloat(cs.lineHeight) || 24; const y = d < 0 ? r.bottom - (parseFloat(cs.paddingBottom) || 0) - lh / 2 : r.top + (parseFloat(cs.paddingTop) || 0) + lh / 2;
          const rg = document.caretRangeFromPoint(clamp(x, r.left + 1, r.right - 1), y);
          if (rg && e.t.contains(rg.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(rg); return true; }
        }
        setCaret(e.t, d < 0 ? Infinity : 0);
      } else e.nt.focus();
      return true;
    }
    function caretRect(el) {
      const s = getSelection(); if (!s.rangeCount) return null;
      const r = s.getRangeAt(0).cloneRange(); r.collapse(true);
      let rc = r.getClientRects()[0];
      if (!rc || (!rc.width && !rc.height)) { const n = s.focusNode && (s.focusNode.nodeType === 3 ? s.focusNode.parentElement : s.focusNode); rc = (n || el).getBoundingClientRect(); }
      return rc;
    }
    function lineEdge(el) {
      if (!el.textContent && !el.querySelector('br')) return { first: true, last: true, x: null };
      const rc = caretRect(el); if (!rc) return { first: true, last: true, x: null };
      const er = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      const lh = parseFloat(cs.lineHeight) || rc.height || 20;
      return { first: rc.top - (er.top + (parseFloat(cs.paddingTop) || 0)) < lh * 0.5, last: (er.bottom - (parseFloat(cs.paddingBottom) || 0)) - rc.bottom < lh * 0.5, x: rc.left };
    }

    /* ── seleção de blocos ── */
    function updateSelUI() {
      els.forEach((e, id) => { e.block.classList.toggle('is-sel', sel.has(id)); });
      root.classList.toggle('has-sel', sel.size > 0);
    }
    function selectIds(ids, keepFocus) {
      sel.clear(); ids.forEach((i) => sel.add(i)); updateSelUI();
      if (sel.size && !keepFocus) { root.focus({ preventScroll: true }); getSelection().removeAllRanges(); }
    }
    function clearSel() { if (!sel.size) return; sel.clear(); updateSelUI(); }
    function selectRange(a, b) {
      const lo = Math.min(a, b), hi2 = Math.max(a, b); const ids = [];
      for (let i = lo; i <= hi2; i++) if (isVis(i)) ids.push(blocks[i].id);
      selectIds(ids);
    }
    function selIdx() { return blocks.map((b, i) => (sel.has(b.id) ? i : -1)).filter((i) => i >= 0); }
    function groupIdx(ids) { /* índices ordenados + subárvores */
      const set = new Set();
      ids.forEach((i) => { set.add(i); const e = subtreeEnd(i); for (let j = i + 1; j < e; j++) set.add(j); });
      return Array.from(set).sort((a, b) => a - b);
    }
    function deleteIdxs(ids, focusAfter) {
      const g = groupIdx(ids); if (!g.length) return;
      const first = g[0]; const gs = new Set(g);
      blocks = blocks.filter((_, i) => !gs.has(i));
      if (!blocks.length) blocks = [mkBlock('p')];
      sel.clear();
      const f = clamp(first, 0, blocks.length - 1);
      commit('delete'); render(focusAfter === false ? null : { id: blocks[f].id, pos: 'start' });
      if (focusAfter === false) root.focus({ preventScroll: true });
    }
    function dupIdxs(ids) {
      const g = groupIdx(ids); if (!g.length) return;
      const copies = g.map((i) => Object.assign({}, blocks[i], { id: uid() }));
      blocks.splice(g[g.length - 1] + 1, 0, ...copies);
      commit('dup'); render(); selectIds(copies.map((c) => c.id));
    }
    function moveIdxs(ids, d) {
      const g = groupIdx(ids); if (!g.length) return false;
      const gs = new Set(g); const moved = g.map((i) => blocks[i]); let at;
      if (d < 0) { let j = g[0] - 1; while (j >= 0 && (gs.has(j) || !isVis(j))) j--; if (j < 0) return false; at = j; }
      else { let j = g[g.length - 1] + 1; while (j < blocks.length && (gs.has(j) || !isVis(j))) j++; if (j >= blocks.length) return false; at = subtreeEnd(j); }
      const before = blocks.slice(0, at).filter((_, i) => !gs.has(i)); const after = blocks.slice(at).filter((_, i) => !gs.has(i + at));
      const ci = caretInfo(); blocks = before.concat(moved, after);
      commit('move'); render(ci ? { id: ci.id, pos: ci.end } : null);
      if (!ci) { selectIds(moved.map((b) => b.id)); }
      return true;
    }

    /* ── transformações ── */
    function transform(b, type) {
      if (b.type === type) return;
      const wasCode = b.type === 'code'; const wasImg = b.type === 'image';
      if (type === 'code') { b.html = esc(plainOf(b.html)); }
      else if (wasCode) { /* html já é texto escapado */ }
      else if (wasImg) { b.html = esc(plainOf(b.html)); }
      if (type === 'divider') b.html = '';
      if (type === 'image') { const u = safeImg(plainOf(b.html).trim()); b.html = u ? esc(u) : ''; }
      if (b.type === 'divider') b.html = '';
      b.type = type;
      if (type === 'todo') b.checked = !!b.checked; else delete b.checked;
      if (type === 'toggle') b.open = b.open !== false; else delete b.open;
      if (type !== 'code') delete b.lang;
      if (type === 'divider' || type === 'image') { /* sem texto */ }
    }
    function focusAfterTransform(b) {
      const i = idx(b.id);
      if (b.type === 'divider') {
        if (i === blocks.length - 1 || blocks[i + 1].type === 'divider') { const nb = mkBlock('p'); nb.indent = b.indent; blocks.splice(i + 1, 0, nb); render({ id: nb.id, pos: 'start' }); } else render({ id: blocks[i + 1].id, pos: 'start' });
      } else if (b.type === 'image') render({ id: b.id, input: true });
      else render({ id: b.id, pos: 'end' });
    }
    function applyChoice(i, type) {
      const b = blocks[i]; const empty = !plainOf(b.html).trim();
      if (empty || !TEXTY(b.type)) {
        if (!TEXTY(b.type)) { const nb = mkBlock(type); nb.indent = b.indent; blocks.splice(i + 1, 0, nb); transform(nb, nb.type); commit('turn'); focusAfterTransform(nb); return; }
        transform(b, type); commit('turn'); focusAfterTransform(b);
      } else {
        const nb = mkBlock(type); nb.indent = b.indent; blocks.splice(subtreeEnd(i), 0, nb); commit('turn'); focusAfterTransform(nb);
      }
    }

    /* ── menus ── */
    let menuSeq = 0;
    function closeMenu() {
      if (!menu) return;
      const m = menu; menu = null; slash = null;
      m.el.remove(); document.removeEventListener('pointerdown', m.out, true); window.removeEventListener('resize', m.rp); window.removeEventListener('scroll', m.rp, true);
      if (m.ariaEl) { m.ariaEl.removeAttribute('aria-activedescendant'); m.ariaEl.removeAttribute('aria-controls'); }
      if (m.cfg.onClose) m.cfg.onClose(m);
      if (m.cfg.trap && !destroyed) { const f = m.prevFocus; if (f && document.contains(f) && f.focus) f.focus({ preventScroll: true }); else root.focus({ preventScroll: true }); }
    }
    function openMenu(cfg) {
      closeMenu();
      const el = mk('div', 'ne-menu'); el.setAttribute('role', 'menu'); el.setAttribute('aria-label', cfg.label || 'Blocos'); el.id = 'nem' + (++menuSeq);
      const m = { el, cfg, list: [], act: -1, prevFocus: document.activeElement, ariaEl: null };
      if (cfg.trap) el.tabIndex = -1; else if (cfg.ariaEl) { m.ariaEl = cfg.ariaEl; cfg.ariaEl.setAttribute('aria-controls', el.id); }
      m.set = (items, act) => {
        el.textContent = ''; m.list = [];
        items.forEach((it) => {
          if (it.heading) { const h = mk('div', 'ne-mh', it.heading); h.setAttribute('role', 'presentation'); el.appendChild(h); return; }
          const b = mk('button', 'ne-mi'); b.type = 'button'; b.tabIndex = -1; b.setAttribute('role', 'menuitem'); b.id = el.id + '-' + m.list.length;
          if (it.disabled) { b.setAttribute('aria-disabled', 'true'); b.classList.add('is-dis'); }
          const ic = mk('span', 'ne-mi-i'); ic.setAttribute('aria-hidden', 'true');
          if (it.sw) { ic.classList.add('is-sw'); ic.innerHTML = it.sw; } else if (it.g) { ic.textContent = it.g; ic.classList.add('is-g'); } else if (it.ic) ic.innerHTML = ico(it.ic, 20); else ic.classList.add('is-none');
          const lb = mk('span', 'ne-mi-l', it.label); b.append(ic, lb);
          if (it.hint) b.appendChild(mk('span', 'ne-mi-h', it.hint));
          if (it.on) { const c = mk('span', 'ne-mi-on'); c.innerHTML = ico('check', 16); b.appendChild(c); }
          if (it.danger) b.classList.add('is-danger');
          b.addEventListener('mousemove', () => { if (!it.disabled) m.setAct(m.list.findIndex((x) => x.btn === b), true); });
          b.addEventListener('click', () => { if (!it.disabled) m.pick(it); });
          el.appendChild(b); m.list.push({ it, btn: b });
        });
        m.setAct(clamp(act == null ? firstEnabled(m, 0, 1) : act, -1, m.list.length - 1));
      };
      const firstEnabled = (mm, from, d) => { for (let i = from; i >= 0 && i < mm.list.length; i += d) if (!mm.list[i].it.disabled) return i; return -1; };
      m.setAct = (i, nos) => {
        m.act = i; m.list.forEach((x, k) => x.btn.classList.toggle('is-act', k === i));
        const cur = i >= 0 ? m.list[i].btn : null;
        if (cur) { if (!nos) cur.scrollIntoView({ block: 'nearest' }); if (cfg.trap) el.setAttribute('aria-activedescendant', cur.id); else if (m.ariaEl) m.ariaEl.setAttribute('aria-activedescendant', cur.id); }
        else { el.removeAttribute('aria-activedescendant'); if (m.ariaEl) m.ariaEl.removeAttribute('aria-activedescendant'); }
      };
      m.move = (d) => {
        if (!m.list.length) return; let i = m.act;
        for (let n = 0; n < m.list.length; n++) { i = (i + d + m.list.length) % m.list.length; if (!m.list[i].it.disabled) break; }
        m.setAct(i);
      };
      m.pick = (it) => { it = it || (m.act >= 0 && m.list[m.act].it); if (!it || it.disabled) return; if (!it.keep) { closeMenu(); } cfg.onPick(it, m); };
      m.key = (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); m.move(1); return true; }
        if (e.key === 'ArrowUp') { e.preventDefault(); m.move(-1); return true; }
        if (e.key === 'Home') { e.preventDefault(); m.setAct(firstEnabled(m, 0, 1)); return true; }
        if (e.key === 'End') { e.preventDefault(); m.setAct(firstEnabled(m, m.list.length - 1, -1)); return true; }
        if (e.key === 'Enter' || (e.key === ' ' && cfg.trap)) { if (m.act < 0) return false; e.preventDefault(); m.pick(); return true; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (cfg.onEsc && cfg.onEsc(m)) return true; closeMenu(); return true; }
        if (cfg.onKey && cfg.onKey(e, m)) return true;
        return false;
      };
      el.addEventListener('pointerdown', (e) => e.preventDefault());
      if (cfg.trap) el.addEventListener('keydown', (e) => { if (m.key(e)) e.stopPropagation(); else if (e.key === 'Tab') { e.preventDefault(); closeMenu(); } });
      document.body.appendChild(el);
      /* o menu fica na janela (nunca sai dela) e, dentro de um diálogo (a anotação do quadro), nunca passa da caixa dele:
         assim não sobe por cima da barra do topo do app. Sem espaço dos dois lados, usa o maior e encurta (rolagem interna). */
      const bounds = () => {
        const d = root.closest && root.closest('[role="dialog"]'), r = d && d.getBoundingClientRect();
        return { top: Math.max(8, r ? r.top + 8 : 8), bottom: Math.min(innerHeight - 8, r ? r.bottom - 8 : innerHeight - 8) };
      };
      m.place = () => {
        const rc = cfg.anchor(); el.style.maxHeight = ''; const w = el.offsetWidth; const h = el.offsetHeight; const vw = innerWidth; const bd = bounds();
        const left = clamp(rc.left, 8, Math.max(8, vw - w - 8));
        const below = bd.bottom - (rc.bottom + 6), above = rc.top - 6 - bd.top; let top, mh = h;
        if (h <= below) top = rc.bottom + 6;
        else if (h <= above) top = rc.top - 6 - h;
        else if (below >= above) { mh = Math.max(96, below); top = rc.bottom + 6; }
        else { mh = Math.max(96, above); top = rc.top - 6 - mh; }
        if (mh < h) el.style.maxHeight = mh + 'px';
        top = clamp(top, bd.top, Math.max(bd.top, innerHeight - 8 - Math.min(h, mh)));
        el.style.left = left + 'px'; el.style.top = top + 'px';
      };
      m.rp = () => { if (menu === m) m.place(); };
      m.out = (e) => { if (!el.contains(e.target)) closeMenu(); };
      menu = m; m.set(cfg.items, cfg.act); m.place();
      document.addEventListener('pointerdown', m.out, true); window.addEventListener('resize', m.rp); window.addEventListener('scroll', m.rp, true);
      if (cfg.trap) el.focus({ preventScroll: true });
      return m;
    }
    cleanups.push(() => closeMenu());

    /* menu "/" */
    const typeItem = (x, extra) => Object.assign({ t: x.t, label: x.label, hint: x.hint, ic: x.ic, g: x.g, kw: x.kw }, extra || {});
    function slashItems(q) {
      const n = norm(q);
      let its = TYPES.map((x) => typeItem(x));
      if (n) {
        its = its.filter((x) => norm(x.label).includes(n) || x.kw.includes(n));
        its.sort((a, b) => (norm(b.label).startsWith(n) ? 1 : 0) - (norm(a.label).startsWith(n) ? 1 : 0));
      }
      if (!its.length) its = [{ label: 'Nenhum resultado', disabled: true }];
      return its;
    }
    function checkSlash() {
      if (readOnly) return;
      const ci = caretInfo();
      if (!ci || !ci.collapsed) { if (slash) closeMenu(); return; }
      const b = blocks[idx(ci.id)];
      if (!b || b.type === 'code') { if (slash) closeMenu(); return; }
      const r = rangeOffsets(ci.el, 0, ci.end); const before = r ? fragText(r.cloneContents()) : '';
      const m = /(?:^|\s)\/([^\s/]{0,24})$/.exec(before);
      if (!m) { if (slash) closeMenu(); return; }
      const q = m[1]; const start = before.length - q.length - 1;
      if (slash && slash.id === ci.id && slash.start === start && menu) {
        slash.query = q; menu.set(slashItems(q)); menu.place(); return;
      }
      const id = ci.id;
      const mm = openMenu({
        label: 'Inserir bloco', items: slashItems(q), ariaEl: ci.el,
        anchor: () => { const e = els.get(id); return (e && e.t && caretRect(e.t)) || { left: 8, top: 8, bottom: 8 }; },
        onPick: (it) => slashPick(it),
      });
      slash = { id, start, query: q }; mm.cfg.slash = true;
    }
    let lastSlash = null;
    function slashPick(it) {
      if (!it.t || !lastSlash) return;
      const st = lastSlash;
      const i = idx(st.id); if (i < 0) return;
      const e = els.get(st.id); const b = blocks[i];
      const r = rangeOffsets(e.t, st.start, st.start + 1 + st.query.length);
      if (r) { r.deleteContents(); if (!e.t.textContent) e.t.innerHTML = ''; }
      b.html = sanitize(e.t.innerHTML);
      applyChoice(i, it.t);
    }
    function checkSlashWrap() { checkSlash(); if (slash) lastSlash = { id: slash.id, start: slash.start, query: slash.query }; }

    /* menu da alça */
    function openBlockMenu(id, anchorFn) {
      const i = idx(id); if (i < 0) return;
      const had = sel.has(id); if (!had) selectIds([id], true);
      const ids = () => { const x = selIdx(); return x.length ? x : [idx(id)]; };
      const root0 = () => [
        { key: 'del', label: 'Apagar', ic: 'trash', hint: 'Del', danger: true },
        { key: 'dup', label: 'Duplicar', ic: 'copy', hint: 'Ctrl+D' },
        { key: 'tr', label: 'Transformar em…', ic: 'chevron-right', keep: true },
        { key: 'col', label: 'Cor…', ic: 'color', keep: true },
      ];
      let level = 'root';
      const cur = blocks[i];
      const typeItems = () => [{ key: 'back', label: 'Voltar', ic: 'chevron-left', keep: true }, { heading: 'Transformar em' }].concat(TYPES.map((x) => typeItem(x, { key: 'type', on: x.t === cur.type, hint: x.t === cur.type ? '' : x.hint })));
      const colorItems = () => {
        const toks = (cur.color || '').split(/\s+/).filter(Boolean);
        const tc = toks.find((t) => t.indexOf('bg-') !== 0) || ''; const bc = (toks.find((t) => t.indexOf('bg-') === 0) || '').slice(3);
        return [{ key: 'back', label: 'Voltar', ic: 'chevron-left', keep: true }, { heading: 'Cor do texto' }]
          .concat(COLORS.map((c) => ({ key: 'tc', v: c[0], label: c[1], on: tc === c[0], sw: '<span class="ne-sw-a" data-sw="' + c[0] + '">A</span>' })))
          .concat([{ heading: 'Cor do fundo' }])
          .concat(COLORS.map((c) => ({ key: 'bc', v: c[0], label: c[1], on: bc === c[0], sw: '<span class="ne-sw-b" data-sw="' + c[0] + '"></span>' })));
      };
      const m = openMenu({
        label: 'Menu do bloco', items: root0(), trap: true, anchor: anchorFn,
        onClose: () => { if (!had) { sel.delete(id); updateSelUI(); } },
        onEsc: () => { if (level !== 'root') { level = 'root'; m.set(root0(), 0); return true; } return false; },
        onKey: (e) => { if ((e.key === 'ArrowLeft' || e.key === 'Backspace') && level !== 'root') { e.preventDefault(); level = 'root'; m.set(root0(), 0); return true; } if (e.key === 'ArrowRight' && level === 'root') { const it = m.list[m.act] && m.list[m.act].it; if (it && it.keep) { e.preventDefault(); m.pick(); return true; } } return false; },
        onPick: (it, mm) => {
          const k = it.key;
          if (k === 'back') { level = 'root'; mm.set(root0(), 0); return; }
          if (k === 'tr') { level = 'types'; mm.set(typeItems(), 1 + Math.max(0, TYPES.findIndex((x) => x.t === cur.type))); return; }
          if (k === 'col') { level = 'color'; const tc0 = ((cur.color || '').split(/\s+/).find((t) => t && t.indexOf('bg-') !== 0)) || ''; mm.set(colorItems(), 1 + Math.max(0, COLORS.findIndex((c) => c[0] === tc0))); return; }
          const idxs = ids();
          if (k === 'del') { sel.clear(); deleteIdxs(idxs); return; }
          if (k === 'dup') { dupIdxs(idxs); return; }
          if (k === 'type') { idxs.forEach((j) => transform(blocks[j], it.t)); commit('turn'); const f = blocks[idxs[0]]; sel.clear(); focusAfterTransform(f); return; }
          if (k === 'tc' || k === 'bc') {
            idxs.forEach((j) => {
              const b = blocks[j]; const toks = (b.color || '').split(/\s+/).filter(Boolean);
              let tc = toks.find((t) => t.indexOf('bg-') !== 0) || ''; let bc = toks.find((t) => t.indexOf('bg-') === 0) || '';
              if (k === 'tc') tc = it.v; else bc = it.v ? 'bg-' + it.v : '';
              const c = [tc, bc].filter(Boolean).join(' '); if (c) b.color = c; else delete b.color;
            });
            commit('color'); const keepSel = sel.size ? Array.from(sel) : [id]; render(); selectIds(keepSel);
          }
        },
      });
      // descritivos do submenu: reaplicar o pick sem fechar para 'keep'
      return m;
    }

    /* ── operações de edição ── */
    function syncFromDOM(id) {
      const e = els.get(id); const b = blocks[idx(id)]; if (!e || !e.t || !b) return;
      if (b.type === 'code') b.html = esc(e.t.textContent.replace(/\n$/, '')); else b.html = sanitize(e.t.innerHTML);
      e.sig = sigOf(b);
    }
    function insertPlain(el, text) {
      const s = getSelection(); if (!s.rangeCount) return;
      const r = s.getRangeAt(0); r.deleteContents();
      const tn = document.createTextNode(text); r.insertNode(tn); r.setStart(tn, tn.length); r.collapse(true);
      s.removeAllRanges(); s.addRange(r);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function enter(b, el, i) {
      const ci = caretInfo(); if (!ci) return;
      if (!ci.collapsed) { document.execCommand('delete'); syncFromDOM(b.id); }
      const s = getSelection(); const r = s.getRangeAt(0);
      const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset);
      const post = document.createRange(); post.selectNodeContents(el); post.setStart(r.endContainer, r.endOffset);
      const head = sanitize(fragHtml(pre.cloneContents())); const tailH = sanitize(fragHtml(post.cloneContents()));
      const wholeEmpty = !head && !tailH;
      if (wholeEmpty && b.type !== 'p') {
        if (b.indent > 0 && CONTAINER(b.type)) { b.indent--; commit('indent'); render({ id: b.id, pos: 0 }); return; }
        transform(b, 'p'); commit('turn'); render({ id: b.id, pos: 0 }); return;
      }
      if (!head && tailH && b.type !== 'p') { /* cursor no início: abre linha acima */
        const nb = mkBlock(CONTAINER(b.type) ? (b.type === 'toggle' ? 'p' : b.type) : 'p'); nb.indent = b.indent;
        blocks.splice(i, 0, nb); commit('enter'); render({ id: b.id, pos: 0 }); return;
      }
      let type = 'p'; let ind = b.indent;
      if (b.type === 'ul' || b.type === 'ol' || b.type === 'todo') type = b.type;
      if (b.type === 'toggle') { b.open = true; type = 'p'; ind = b.indent + 1; }
      else if (!tailH && CONTAINER(b.type) && i + 1 < blocks.length && blocks[i + 1].indent > b.indent) ind = b.indent + 1;
      const nb = mkBlock(type, tailH); nb.indent = ind;
      if (b.type === 'toggle') { /* filhos do toggle ficam depois */ }
      b.html = head; blocks.splice(i + 1, 0, nb); commit('enter'); render({ id: nb.id, pos: 0 });
    }
    function mergePrev(b, i) {
      const j = i - 1;
      if (j < 0) return;
      let p = j; while (p > 0 && !isVis(p)) p--;
      const pb = blocks[p]; const pe = els.get(pb.id);
      if (!TEXTY(pb.type)) { blocks.splice(p, 1); commit('delete'); render({ id: b.id, pos: 0 }); return; }
      if (pb.type === 'code' && b.type !== 'code') { focusNeighbor(i, -1); return; }
      const len = pe.t ? fragText(pe.t).length : 0;
      if (b.type === 'code') pb.html = pb.html + (pb.html ? ' ' : '') + b.html; else pb.html = pb.html + b.html;
      blocks.splice(i, 1); commit('merge'); render({ id: pb.id, pos: len });
    }
    function mergeNext(b, i) {
      let n = i + 1; while (n < blocks.length && !isVis(n)) n++;
      if (n >= blocks.length) return;
      const nbk = blocks[n];
      if (!TEXTY(nbk.type)) { blocks.splice(n, 1); commit('delete'); render({ id: b.id, pos: 'end' }); return; }
      if (nbk.type === 'code' || b.type === 'code') return;
      const e = els.get(b.id); const len = fragText(e.t).length;
      b.html += nbk.html; blocks.splice(n, 1); commit('merge'); render({ id: b.id, pos: len });
    }
    function canIndent(i) {
      if (i === 0) return false; const p = blocks[i - 1]; const b = blocks[i];
      if (b.indent > p.indent) return false;
      return b.indent < p.indent || CONTAINER(p.type);
    }
    function indentBlock(b, i, d) {
      if (d > 0) { if (!canIndent(i)) return false; const e = subtreeEnd(i); for (let j = i; j < e; j++) blocks[j].indent++; }
      else { if (b.indent === 0) return false; const e = subtreeEnd(i); for (let j = i; j < e; j++) blocks[j].indent--; }
      const ci = caretInfo(); commit('indent'); render(ci ? { id: ci.id, pos: ci.end } : { id: b.id, pos: 'end' }); return true;
    }
    function mdShortcut(b, el) {
      if (b.type !== 'p') return false;
      const tx = el.textContent.replace(/ /g, ' ');
      let t = null;
      const MD = { '# ': 'h1', '## ': 'h2', '### ': 'h3', '- ': 'ul', '* ': 'ul', '[] ': 'todo', '[ ] ': 'todo', '> ': 'quote', '```': 'code', '---': 'divider' };
      if (MD[tx]) t = MD[tx]; else if (/^\d+\. $/.test(tx)) t = 'ol';
      if (!t) return false;
      b.html = ''; transform(b, t); commit('md'); focusAfterTransform(b); return true;
    }

    /* ── eventos de texto ── */
    listen(root, 'input', (e) => {
      const t = e.target; if (!t.classList || !t.classList.contains('ne-t')) return;
      const id = t.closest('.ne-block').dataset.id; const b = blocks[idx(id)]; if (!b) return;
      if (b.type === 'code') { if (!/\n$/.test(t.textContent)) { const c0 = caretInfo(); t.appendChild(document.createTextNode('\n')); if (c0) setCaret(t, c0.end); } }
      else if (!t.textContent && t.innerHTML !== '' && !t.querySelector('[data-formula]')) { t.innerHTML = ''; setCaret(t, 0); }
      syncFromDOM(id);
      if (mdShortcut(b, t)) return;
      checkSlashWrap();
      updateHint();
      commit('type');
    });
    listen(root, 'beforeinput', (e) => { if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') e.preventDefault(); });
    listen(document, 'selectionchange', () => { if (slash) checkSlashWrap(); });

    /* NotionFormat altera o DOM do bloco por conta própria e avisa com `ne:input` {source:'format'}: o modelo, o histórico e o onChange acompanham.
       Vários blocos formatados de uma vez viram um único passo de desfazer. */
    let fmtIds = null;
    function flushFmt() { const ids = fmtIds; fmtIds = null; if (!ids || destroyed) return; ids.forEach((id) => syncFromDOM(id)); updateHint(); commit('format'); }
    listen(root, 'ne:input', (e) => {
      const d = e.detail; if (readOnly || !d || d.source !== 'format') return;
      const bl = d.el && d.el.closest && d.el.closest('.ne-block'); if (!bl) return;
      if (!fmtIds) { fmtIds = new Set(); Promise.resolve().then(flushFmt); }
      fmtIds.add(bl.dataset.id);
    });
    /* "Transformar em…" da barra de formatação */
    listen(root, 'ne:turninto', (e) => {
      const d = e.detail || {}; if (readOnly || !d.type) return;
      const ixs = (d.blocks || []).map((b) => idx(b && b.dataset ? b.dataset.id : '')).filter((i) => i >= 0);
      if (!ixs.length) return;
      const type = normType(d.type);
      ixs.forEach((j) => { syncFromDOM(blocks[j].id); transform(blocks[j], type); });
      sel.clear(); commit('turn'); focusAfterTransform(blocks[ixs[0]]);
    });

    /* imagem colada/arrastada: vira bloco de imagem (embutida, reduzida se for grande) */
    function readImage(file) {
      return new Promise((res) => {
        const fr = new FileReader();
        fr.onerror = () => res('');
        fr.onload = () => {
          const src = String(fr.result);
          if (/svg/i.test(file.type)) { res(safeImg(src)); return; }
          const im = new Image();
          im.onerror = () => res(safeImg(src));
          im.onload = () => {
            const w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, 1600 / Math.max(w, h, 1));
            if (k === 1 && file.size < 1500000) { res(safeImg(src)); return; }
            const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
            try { c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res(safeImg(c.toDataURL('image/webp', 0.86))); } catch (err) { res(safeImg(src)); }
          };
          im.src = src;
        };
        fr.readAsDataURL(file);
      });
    }
    function insertImages(files, id) {
      Promise.all(files.map(readImage)).then((urls) => {
        urls = urls.filter(Boolean); if (destroyed || !urls.length) return;
        const i = idx(id); if (i < 0) return;
        const b = blocks[i]; let at = subtreeEnd(i); let first = null;
        urls.forEach((u, k) => {
          if (k === 0 && b.type === 'p' && !plainOf(b.html).trim()) { transform(b, 'image'); b.html = esc(u); first = first || b; at = i + 1; }
          else { const nb = mkBlock('image', esc(u)); nb.indent = b.indent; blocks.splice(at++, 0, nb); first = first || nb; }
        });
        const lastIdx = at - 1;
        if (!TEXTY(blocks[lastIdx].type) && (lastIdx === blocks.length - 1 || !TEXTY(blocks[lastIdx + 1].type))) { const np = mkBlock('p'); np.indent = b.indent; blocks.splice(lastIdx + 1, 0, np); }
        commit('paste');
        const nx = blocks[lastIdx + 1];
        render(nx && TEXTY(nx.type) ? { id: nx.id, pos: 0 } : { id: blocks[lastIdx].id });
      });
    }
    listen(root, 'drop', (e) => {
      const fs = Array.from((e.dataTransfer && e.dataTransfer.files) || []).filter((f) => /^image\//.test(f.type));
      if (readOnly || !fs.length) return;
      e.preventDefault();
      const tb = e.target.closest && e.target.closest('.ne-block'); const last = blocks[blocks.length - 1];
      insertImages(fs, tb ? tb.dataset.id : last.id);
    });
    listen(root, 'dragover', (e) => { if (!readOnly && e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0) e.preventDefault(); });

    listen(root, 'paste', (e) => {
      const t = e.target; if (!t.classList || !t.classList.contains('ne-t') || readOnly) return;
      e.preventDefault();
      const cd = e.clipboardData;
      const imgs = Array.from(cd.files || []).filter((f) => /^image\//.test(f.type));
      if (imgs.length) { insertImages(imgs, t.closest('.ne-block').dataset.id); return; }
      const text = (cd.getData('text/plain') || '').replace(/\r\n?/g, '\n'); const html = cd.getData('text/html');
      const id = t.closest('.ne-block').dataset.id; const i = idx(id); const b = blocks[i];
      if (b.type === 'code') { insertPlain(t, text); return; }
      if (text.indexOf('\n') < 0) {
        const clean = html ? sanitize(html.replace(/<!--[\s\S]*?-->/g, '')) : '';
        if (clean && plainOf(clean).replace(/\s+/g, ' ').trim() === text.replace(/\s+/g, ' ').trim()) document.execCommand('insertHTML', false, clean);
        else document.execCommand('insertText', false, text);
        return;
      }
      const ci = caretInfo(); if (ci && !ci.collapsed) { document.execCommand('delete'); }
      const s = getSelection(); const r = s.getRangeAt(0);
      const post = document.createRange(); post.selectNodeContents(t); post.setStart(r.endContainer, r.endOffset);
      const pre = document.createRange(); pre.selectNodeContents(t); pre.setEnd(r.startContainer, r.startOffset);
      const head = sanitize(fragHtml(pre.cloneContents())); const tailH = sanitize(fragHtml(post.cloneContents()));
      const lines = text.split('\n'); if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
      b.html = head + esc(lines[0]);
      const nbs = lines.slice(1).map((ln, k) => { const nb = mkBlock('p', esc(ln) + (k === lines.length - 2 ? tailH : '')); nb.indent = b.indent; return nb; });
      if (!nbs.length) b.html += tailH;
      blocks.splice(i + 1, 0, ...nbs); commit('paste');
      const last = nbs.length ? nbs[nbs.length - 1] : b;
      render({ id: last.id, pos: last === b ? fragText((() => { const d = document.createElement('div'); d.innerHTML = b.html; return d; })()).length - plainOf(tailH).length : plainOf(esc(lines[lines.length - 1])).length });
    });
    listen(root, 'copy', (e) => {
      if (e.target !== root || !sel.size) return;
      e.preventDefault(); e.clipboardData.setData('text/plain', blocks.filter((b) => sel.has(b.id)).map((b) => (b.type === 'divider' ? '---' : plainOf(b.html))).join('\n'));
    });
    listen(root, 'cut', (e) => {
      if (e.target !== root || !sel.size || readOnly) return;
      e.preventDefault(); e.clipboardData.setData('text/plain', blocks.filter((b) => sel.has(b.id)).map((b) => (b.type === 'divider' ? '---' : plainOf(b.html))).join('\n'));
      deleteIdxs(selIdx(), false);
    });

    /* ── teclado ── */
    listen(root, 'keydown', (e) => {
      if (readOnly) return;
      const t = e.target;
      if (menu && !menu.cfg.trap && menu.key(e)) { e.stopPropagation(); return; }
      const inEd = t === root || (t.classList && (t.classList.contains('ne-t') || t.classList.contains('ne-nt')));
      if (inEd && (e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
        if (k === 'y') { e.preventDefault(); redo(); return; }
        if (k === 'd' && (t === root && sel.size)) { e.preventDefault(); dupIdxs(selIdx()); return; }
        if (k === '/' || e.code === 'Slash') {
          const id = t === root ? Array.from(sel)[0] : t.closest('.ne-block').dataset.id;
          if (id) { e.preventDefault(); openBlockMenu(id, () => { const en = els.get(id); const rc = en.block.getBoundingClientRect(); return { left: rc.left, top: rc.top, bottom: rc.top + 24 }; }); }
          return;
        }
      }
      if (t === root) return rootKey(e);
      if (t.classList && t.classList.contains('ne-t')) return textKey(e, t);
      if (t.classList && t.classList.contains('ne-nt')) return ntKey(e, t);
    });
    function rootKey(e) {
      if (!sel.size) return;
      const ix = selIdx();
      if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); deleteIdxs(ix); return; }
      if (e.key === 'Escape') { e.preventDefault(); const id = blocks[ix[0]].id; clearSel(); focusBlock(id, 'end'); return; }
      if (e.key === 'Enter') { e.preventDefault(); const id = blocks[ix[0]].id; clearSel(); focusBlock(id, 'end', true); return; }
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const ids = Array.from(sel); if (moveIdxs(ix, e.key === 'ArrowUp' ? -1 : 1)) selectIds(ids); return; }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault(); const d = e.key === 'ArrowUp' ? -1 : 1;
        const edge = d < 0 ? ix[0] : ix[ix.length - 1]; const n = neighbor(edge, d);
        const a = idx(anchorId); if (n < 0) return;
        if (e.shiftKey) selectRange(a >= 0 ? a : ix[0], n); else { anchorId = blocks[n].id; selectIds([blocks[n].id]); }
        els.get(blocks[n].id).block.scrollIntoView({ block: 'nearest' });
      }
    }
    function ntKey(e, nt) {
      const id = nt.closest('.ne-block').dataset.id; const i = idx(id); const b = blocks[i];
      if (e.target !== nt) return;
      if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); const p = neighbor(i, -1); blocks.splice(i, 1); if (!blocks.length) blocks.push(mkBlock('p')); commit('delete'); const f = blocks[clamp(p >= 0 ? p : 0, 0, blocks.length - 1)]; render({ id: f.id, pos: 'end' }); return; }
      if (e.key === 'Enter') { e.preventDefault(); const nb = mkBlock('p'); nb.indent = b.indent; blocks.splice(i + 1, 0, nb); commit('enter'); render({ id: nb.id, pos: 0 }); return; }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { if (focusNeighbor(i, -1)) e.preventDefault(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { if (focusNeighbor(i, 1)) e.preventDefault(); return; }
      if (e.key === 'Escape') { e.preventDefault(); selectIds([id]); anchorId = id; return; }
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); moveIdxs([i], e.key === 'ArrowUp' ? -1 : 1); }
    }
    function textKey(e, el) {
      if (e.isComposing) return;
      const id = el.closest('.ne-block').dataset.id; const i = idx(id); const b = blocks[i]; if (!b) return;
      const ci = caretInfo(); const k = e.key;
      if (k === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (b.type === 'todo') toggleCheck(id); else if (b.type === 'toggle') toggleOpen(id);
        return;
      }
      if (k === 'Enter' && e.shiftKey && b.type !== 'code') return; /* quebra de linha nativa */
      if (k === 'Enter') {
        e.preventDefault();
        if (b.type === 'code') {
          if (ci && !ci.collapsed) document.execCommand('delete');
          const c2 = caretInfo(); const tx = el.textContent;
          if (c2 && c2.end === tx.length - 1 && /\n\n$/.test(tx) && !e.shiftKey) { /* linha vazia no fim: sai do bloco */
            el.textContent = tx.replace(/\n\n$/, '\n'); syncFromDOM(id);
            const nb = mkBlock('p'); nb.indent = b.indent; blocks.splice(i + 1, 0, nb); commit('enter'); render({ id: nb.id, pos: 0 }); return;
          }
          insertPlain(el, '\n'); return;
        }
        enter(b, el, i); return;
      }
      if (k === 'Backspace' && ci && ci.collapsed && ci.end === 0) {
        e.preventDefault();
        if (b.type !== 'p') { if (b.indent > 0 && CONTAINER(b.type)) { indentBlock(b, i, -1); return; } transform(b, 'p'); commit('turn'); render({ id: b.id, pos: 0 }); return; }
        if (b.indent > 0) { indentBlock(b, i, -1); return; }
        mergePrev(b, i); return;
      }
      if (k === 'Delete' && b.type !== 'code' && ci && ci.collapsed && ci.end === fragText(el).length) { e.preventDefault(); mergeNext(b, i); return; }
      if (k === 'Tab') {
        if (b.type === 'code') { e.preventDefault(); insertPlain(el, '  '); return; }
        if (e.shiftKey) { if (b.indent > 0) { e.preventDefault(); indentBlock(b, i, -1); } return; }
        if (canIndent(i)) { e.preventDefault(); indentBlock(b, i, 1); }
        else if (CONTAINER(b.type)) e.preventDefault();
        return;
      }
      if (k === 'Escape') { e.preventDefault(); anchorId = id; selectIds([id]); return; }
      if (e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); moveIdxs([i], k === 'ArrowUp' ? -1 : 1); return; }
      if ((k === 'ArrowUp' || k === 'ArrowDown') && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const le = lineEdge(el);
        if ((k === 'ArrowUp' && le.first) || (k === 'ArrowDown' && le.last)) { if (focusNeighbor(i, k === 'ArrowUp' ? -1 : 1, le.x)) e.preventDefault(); }
        return;
      }
      if (k === 'ArrowLeft' && ci && ci.collapsed && ci.end === 0 && !e.shiftKey && !e.ctrlKey && !e.altKey) { if (focusNeighbor(i, -1)) e.preventDefault(); return; }
      if (k === 'ArrowRight' && ci && ci.collapsed && ci.end >= fragText(el).length - (b.type === 'code' ? 1 : 0) && !e.shiftKey && !e.ctrlKey && !e.altKey) { if (focusNeighbor(i, 1, null)) { e.preventDefault(); const n = getSelection(); if (n.rangeCount) { const cc = caretInfo(); if (cc) setCaret(cc.el, 0); } } }
    }
    function toggleCheck(id) {
      const b = blocks[idx(id)]; if (!b || readOnly) return; b.checked = !b.checked;
      const e = els.get(id); e.block.classList.toggle('is-done', b.checked); e.block.querySelector('.ne-cb').setAttribute('aria-checked', String(b.checked)); e.sig = sigOf(b); commit('check');
    }
    function toggleOpen(id) {
      const b = blocks[idx(id)]; if (!b) return; b.open = !b.open;
      const e = els.get(id); e.block.classList.toggle('is-open', b.open); e.block.querySelector('.ne-tg').setAttribute('aria-expanded', String(b.open)); e.sig = sigOf(b);
      applyVis(true); if (!readOnly) commit('toggle');
    }

    /* ── ponteiro: botões, alça (arrasto), seleção por área ── */
    let drag = null; let marq = null; let marqOff = null;
    cleanups.push(() => { if (marqOff) marqOff(); });   /* destruir no meio de uma seleção por área não deixa ouvintes no window */
    function addBelow(id) {
      const i = idx(id); const b = blocks[i];
      if (b.type === 'p' && !b.html) { focusBlock(id, 0); document.execCommand('insertText', false, '/'); return; }
      const nb = mkBlock('p'); nb.indent = b.indent; blocks.splice(subtreeEnd(i), 0, nb); commit('add'); render({ id: nb.id, pos: 0 });
      document.execCommand('insertText', false, '/');
    }
    listen(root, 'click', (e) => {
      const tg = e.target;
      const bl = tg.closest && tg.closest('.ne-block'); if (!bl) return;
      const id = bl.dataset.id;
      if (tg.closest('.ne-add')) { if (!readOnly) addBelow(id); }
      else if (tg.closest('.ne-cb')) toggleCheck(id);
      else if (tg.closest('.ne-tg')) toggleOpen(id);
    });
    listen(root, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      const tg = e.target;
      if (tg.closest('.ne-add,.ne-cb,.ne-tg')) { e.preventDefault(); return; }
      const grip = tg.closest('.ne-grip');
      if (grip) { if (readOnly) return; e.preventDefault(); startGrip(e, grip); return; }
      if (readOnly) return;
      const bl = tg.closest('.ne-block');
      if (e.shiftKey && bl && !tg.closest('input,button')) {
        const cid = caretInfo(); const from = idx(cid ? cid.id : anchorId); const to = idx(bl.dataset.id);
        if (from >= 0 && from !== to) { e.preventDefault(); anchorId = blocks[from].id; selectRange(from, to); return; }
        if (from < 0) { e.preventDefault(); anchorId = bl.dataset.id; selectIds([anchorId]); return; }
        return;
      }
      if (tg === root || tg === list || tg === tail) { e.preventDefault(); startMarquee(e, tg); return; }
      if (!(tg.closest('.ne-menu'))) clearSel();
      const b2 = bl && bl.dataset.id; if (b2) anchorId = b2;
    });
    listen(document, 'pointerdown', (e) => { if (!root.contains(e.target) && !(e.target.closest && e.target.closest('.ne-menu'))) clearSel(); });

    function startMarquee(e, tg) {
      marq = { x: e.clientX, y: e.clientY, moved: false, tg, box: null, id: e.pointerId };
      const mv = (ev) => {
        const dx = ev.clientX - marq.x, dy = ev.clientY - marq.y;
        if (!marq.moved && Math.hypot(dx, dy) < 5) return;
        if (!marq.moved) { marq.moved = true; marq.box = mk('div', 'ne-marquee'); root.appendChild(marq.box); getSelection().removeAllRanges(); }
        const rr = root.getBoundingClientRect();
        const x1 = Math.min(marq.x, ev.clientX), x2 = Math.max(marq.x, ev.clientX), y1 = Math.min(marq.y, ev.clientY), y2 = Math.max(marq.y, ev.clientY);
        Object.assign(marq.box.style, { left: x1 - rr.left + 'px', top: y1 - rr.top + 'px', width: x2 - x1 + 'px', height: y2 - y1 + 'px' });
        const ids = [];
        blocks.forEach((b, i) => { if (!isVis(i)) return; const r = els.get(b.id).block.getBoundingClientRect(); if (r.bottom >= y1 && r.top <= y2 && r.right >= x1 && r.left <= x2) ids.push(b.id); });
        selectIds(ids);
        if (ev.clientY > innerHeight - 40) scrollBy(0, 14); else if (ev.clientY < 40) scrollBy(0, -14);
      };
      const up = () => {
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); marqOff = null;
        if (marq.box) marq.box.remove();
        if (!marq.moved) {
          clearSel();
          if (marq.tg === tail) {
            const last = blocks[blocks.length - 1];
            if (last.type === 'p' && !last.html) focusBlock(last.id, 0);
            else { const nb = mkBlock('p'); blocks.push(nb); commit('add'); render({ id: nb.id, pos: 0 }); }
          } else root.focus({ preventScroll: true });
        } else if (sel.size) anchorId = Array.from(sel)[0];
        marq = null;
      };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      marqOff = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); if (marq && marq.box) marq.box.remove(); marqOff = null; };
    }

    function startGrip(e, grip) {
      const id = grip.closest('.ne-block').dataset.id;
      const st = { x: e.clientX, y: e.clientY, active: false, id, ghost: null, ind: null, ids: null, drop: null };
      const mv = (ev) => {
        if (!st.active) {
          if (Math.hypot(ev.clientX - st.x, ev.clientY - st.y) < 5) return;
          st.active = true; closeMenu();
          const base = sel.has(id) ? selIdx() : [idx(id)];
          st.ids = new Set(groupIdx(base));
          st.ghost = mk('div', 'ne-ghost'); const txt = plainOf(blocks[idx(id)].html).trim() || TMAP[blocks[idx(id)].type].label;
          st.ghost.textContent = (st.ids.size > 1 ? st.ids.size + ' blocos · ' : '') + txt.slice(0, 48); document.body.appendChild(st.ghost);
          st.ind = mk('div', 'ne-drop'); root.appendChild(st.ind); root.classList.add('is-dragging');
          st.ids.forEach((i) => els.get(blocks[i].id).block.classList.add('is-drag'));
        }
        st.ghost.style.left = ev.clientX + 14 + 'px'; st.ghost.style.top = ev.clientY + 10 + 'px';
        const rr = root.getBoundingClientRect(); let before = -1; let top = null;
        for (let i = 0; i < blocks.length; i++) {
          if (st.ids.has(i) || !isVis(i)) continue;
          const r = els.get(blocks[i].id).block.getBoundingClientRect();
          if (ev.clientY < r.top + r.height / 2) { before = i; top = r.top; break; }
          top = r.bottom;
        }
        if (top == null) { st.drop = null; st.ind.style.display = 'none'; return; }
        st.drop = before < 0 ? blocks.length : before;
        const lr = list.getBoundingClientRect();
        Object.assign(st.ind.style, { display: '', top: top - rr.top - 1 + 'px', left: lr.left - rr.left + 'px', width: lr.width + 'px' });
        if (ev.clientY > innerHeight - 48) scrollBy(0, 14); else if (ev.clientY < 48) scrollBy(0, -14);
      };
      const end = (ev) => {
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end);
        if (!st.active) { if (ev.type === 'pointerup') openBlockMenu(id, () => grip.getBoundingClientRect()); return; }
        st.ghost.remove(); st.ind.remove(); root.classList.remove('is-dragging');
        els.forEach((x) => x.block.classList.remove('is-drag'));
        if (ev.type === 'pointercancel' || st.drop == null) return;
        const g = Array.from(st.ids).sort((a, b) => a - b); const moved = g.map((i) => blocks[i]);
        const rest = blocks.filter((_, i) => !st.ids.has(i));
        let at = st.drop - g.filter((i) => i < st.drop).length;
        const prev = rest[at - 1]; const want = moved[0].indent;
        const maxI = prev ? (CONTAINER(prev.type) ? prev.indent + 1 : prev.indent) : 0;
        const delta = Math.min(want, maxI) - want;
        moved.forEach((b) => { b.indent = Math.max(0, b.indent + delta); });
        const ids = moved.map((b) => b.id);
        blocks = rest.slice(0, at).concat(moved, rest.slice(at));
        commit('move'); render(); selectIds(ids); anchorId = ids[0];
      };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    }

    render();
    return {
      el: root, getDoc, setDoc, undo, redo,
      focus() { if (readOnly) return; const l = blocks[blocks.length - 1]; const f = blocks.find((b) => TEXTY(b.type)); if (f) focusBlock(f.id, 'end'); else if (l) focusBlock(l.id); },
      destroy() {
        if (destroyed) return; destroyed = true; closeMenu(); root.dispatchEvent(new CustomEvent('ne:destroy')); if (chgT) { clearTimeout(chgT); if (opts.onChange) opts.onChange(getDoc()); }
        cleanups.forEach((f) => f()); root.remove();
      },
    };
  }

  /* ───────── doc de exemplo / vazio ───────── */
  const emptyDoc = () => ({ blocks: [{ id: uid(), type: 'p', html: '' }] });
  function sampleDoc() {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="220" viewBox="0 0 640 220"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cfd3da"/><stop offset="1" stop-color="#8f96a3"/></linearGradient></defs><rect width="640" height="220" fill="url(#g)"/><circle cx="470" cy="70" r="34" fill="#f7f7f7" opacity=".85"/><path d="M0 220 L190 110 L320 176 L450 100 L640 220Z" fill="#4a4f5a" opacity=".7"/></svg>';
    const D = (type, html, x) => Object.assign({ id: uid(), type, html }, x || {});
    return {
      blocks: [
        D('h1', 'Notas do projeto'),
        D('p', 'Este é um texto com <b>negrito</b>, <i>itálico</i>, <u>sublinhado</u>, <s>riscado</s>, <code>código inline</code>, um <a href="https://example.com">link</a> e <span data-c="blue">texto colorido</span>.'),
        D('callout', 'Dica: digite <code>/</code> para abrir o menu de blocos ou arraste a alça à esquerda para reordenar.', { color: 'bg-yellow' }),
        D('h2', 'Para fazer'),
        D('todo', 'Definir o escopo da primeira etapa', { checked: true }),
        D('todo', 'Revisar o plano com a equipe', { checked: false }),
        D('todo', 'Publicar o protótipo', { checked: false, indent: 1 }),
        D('h3', 'Passos'),
        D('ol', 'Reunir as referências'),
        D('ol', 'Montar o quadro'),
        D('ul', 'Fotos e anotações', { indent: 1 }),
        D('ul', 'Links e diagramas', { indent: 1 }),
        D('ol', 'Validar com o cliente'),
        D('toggle', 'Detalhes técnicos', { open: true, children: [D('p', 'O editor guarda o documento como uma lista de blocos.'), D('ul', 'Sem build e sem dependências'), D('ul', 'Histórico próprio com Ctrl+Z')] }),
        D('toggle', 'Bloco recolhido', { open: false, children: [D('p', 'Este texto estava escondido.')] }),
        D('quote', 'Simples é melhor do que complexo.'),
        D('divider', ''),
        D('code', esc('function soma(a, b) {\n  return a + b;\n}'), { lang: 'js' }),
        D('image', esc('data:image/svg+xml;utf8,' + encodeURIComponent(svg))),
        D('p', ''),
      ],
    };
  }

  /* ───────── prévia estática ───────── */
  function preview(doc, maxBlocks) {
    const bl = loadDoc(doc); const max = maxBlocks > 0 ? maxBlocks : 6; const out = []; const counters = [];
    let n = 0;
    for (let i = 0; i < bl.length && n < max; i++) {
      const b = bl[i]; let lab = '';
      if (b.type === 'ol') { counters.length = b.indent + 1; counters[b.indent] = (counters[b.indent] || 0) + 1; lab = numLabel(counters[b.indent], b.indent); } else counters.length = Math.min(counters.length, b.indent);
      let hide = false; for (let j = i - 1; j >= 0; j--) { if (bl[j].indent < b.indent && bl[j].type === 'toggle' && !bl[j].open) { hide = true; break; } if (bl[j].indent === 0) break; }
      if (hide) continue;
      const st = ' style="--ind:' + b.indent + '"'; const cc = b.color ? ' data-c="' + esc(b.color) + '"' : '';
      const txt = '<span class="nep-x">' + b.html + '</span>'; let h = '';
      if (b.type === 'divider') h = '<div class="nep-l nep-hr"' + st + '><span></span></div>';
      else if (b.type === 'image') h = '<div class="nep-l nep-im"' + st + '><span class="nep-imb">' + ico('image', 14) + '</span></div>';
      else if (b.type === 'code') h = '<div class="nep-l nep-code"' + st + '><span class="nep-x">' + b.html.split('\n').slice(0, 2).join(' ') + '</span></div>';
      else {
        const mk2 = b.type === 'ul' ? '<span class="nep-mk nep-bul"></span>' : b.type === 'ol' ? '<span class="nep-mk nep-n">' + lab + '</span>' : b.type === 'todo' ? '<span class="nep-mk nep-cb' + (b.checked ? ' is-on' : '') + '">' + (b.checked ? ico('check', 10) : '') + '</span>'
          : b.type === 'toggle' ? '<span class="nep-mk nep-tg">' + ico('chevron-right', 12) + '</span>' : b.type === 'callout' ? '<span class="nep-mk nep-ci">' + ico('info', 14) + '</span>' : '';
        h = '<div class="nep-l nep-' + b.type + (b.checked ? ' is-done' : '') + '"' + st + cc + '>' + mk2 + txt + '</div>';
      }
      out.push(h); n++;
    }
    return '<div class="nep">' + out.join('') + '</div>';
  }

  global.NotionEditor = { mount, emptyDoc, sampleDoc, preview, TYPES: TYPES.map((x) => ({ type: x.t, label: x.label })) };
})(window);
