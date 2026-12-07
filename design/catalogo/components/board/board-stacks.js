/* Armes · board-stacks.js: pilhas/pastas que espiam, abrem em leque e (opcional) arrastam.
   API: window.WStacks
     stack({ titulo, subtitulo, codigo, contagem, capa, itens:[{titulo,tipo:'imagem'|'nota'|'doc',arte:0..5}],
             arrastavel, canto, id, escala }) → elemento DOM (.ws-stack) com .wsOpen(), .wsClose(), .wsData,
             .wsUpdate({itens,contagem,subtitulo}) (contagem sobe com pulso) e .wsDrop(on, n) (alvo de soltar: abre, realça, aviso)
     fan(itens, { dir:-1|1, raio, estatico }) → elemento .ws-fan (para compor em páginas de estudo)
     art(n) → elemento de arte gerada · closeAll()
   Eventos (bubbles, no elemento da pilha): 'ws-open' {id,titulo,itens,contagem,modo:'leque',el},
     'ws-close' {id,el}, 'ws-enter' (botão "Abrir como whiteboard"), 'ws-item' (clique num item do leque),
     'ws-move' {id,x,y} (ao soltar após arrastar). Esc fecha. */
(function (g) {
  'use strict';
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const icon = (n, s) => (g.ArmesIcons ? g.ArmesIcons.svg(n, { size: s || 14 }) : '');
  const DUR = 300;
  let uid = 0, current = null;

  function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function art(n) { return h('div', 'ws-art ws-art--' + ((((n | 0) % 6) + 6) % 6)); }
  const plural = (n) => n + (n === 1 ? ' item' : ' itens');

  /* ── item do leque ── */
  function itemEl(it, i) {
    const tipo = it.tipo || 'imagem';
    const b = h('button', 'ws-fanitem ws-fanitem--' + tipo); b.type = 'button';
    b.setAttribute('aria-label', (it.titulo || 'Item ' + (i + 1)));
    const a = h('div', 'ws-fanitem__art');
    if (tipo === 'imagem') a.appendChild(art(it.arte != null ? it.arte : i));
    if (tipo === 'nota') { a.appendChild(h('span', 'ws-line')); a.appendChild(h('span', 'ws-line')); a.appendChild(h('span', 'ws-line')); }
    b.appendChild(a); b.appendChild(h('span', 'ws-fanitem__cap', it.titulo || ''));
    b.addEventListener('click', (e) => { e.stopPropagation(); b.dispatchEvent(new CustomEvent('ws-item', { bubbles: true, detail: { item: it, index: i } })); });
    return b;
  }

  /* posições em arco (até 130°); mais de 6 itens ganha uma segunda linha */
  function layout(n, dir, R) {
    const row = (cnt, rx, ry, off) => {
      const span = Math.min(130, 26 * (cnt - 1)), out = [];
      for (let i = 0; i < cnt; i++) {
        const a = cnt === 1 ? 0 : (-span / 2 + span * i / (cnt - 1)) * Math.PI / 180;
        out.push({ x: rx * Math.sin(a), y: dir * (off + ry * Math.cos(a)), r: a * 180 / Math.PI * 0.4 });
      }
      return out;
    };
    if (n <= 6) return row(n, R * 1.55 + n * 12, R, 0);
    const m = Math.ceil(n / 2);
    return row(m, R * 1.9, R, 0).concat(row(n - m, R * 2.1, R, R * 1.05));
  }

  function fan(itens, o) {
    o = Object.assign({ dir: -1, raio: 190, estatico: false }, o || {});
    const el = h('div', 'ws-fan' + (o.estatico ? ' ws-fan--static is-in' : ''));
    const pos = layout(itens.length, o.dir, o.raio), mid = (itens.length - 1) / 2;
    itens.forEach((it, i) => {
      const b = itemEl(it, i);
      b.style.setProperty('--tx', pos[i].x.toFixed(1) + 'px'); b.style.setProperty('--ty', pos[i].y.toFixed(1) + 'px');
      b.style.setProperty('--rot', pos[i].r.toFixed(1) + 'deg'); b.style.setProperty('--d', Math.round(Math.abs(i - mid) * 40) + 'ms'); b.style.setProperty('--dc', Math.round((mid - Math.abs(i - mid)) * 40) + 'ms');   /* abrir: do centro para fora; fechar: o mesmo caminho de volta */
      el.appendChild(b);
    });
    return el;
  }

  /* ── pilha ── */
  function stack(o) {
    o = Object.assign({ titulo: 'Sem título', subtitulo: '', codigo: '', itens: [], arrastavel: false, canto: false, capa: 0, id: 'ws-' + (++uid) }, o || {});
    let itens = o.itens || [], n = o.contagem != null ? o.contagem : itens.length;
    const el = h('div', 'ws-stack' + (o.canto ? ' ws-stack--curl' : ''));
    el.setAttribute('role', 'button'); el.tabIndex = 0; el.setAttribute('aria-haspopup', 'dialog'); el.setAttribute('aria-expanded', 'false');
    el.setAttribute('aria-label', o.titulo + ', ' + plural(n) + (o.arrastavel ? '. Setas movem.' : ''));
    if (o.arrastavel) el.dataset.drag = '1';
    el.dataset.id = o.id; el.wsData = { id: o.id, titulo: o.titulo, itens, contagem: n };

    const peeks = h('div', 'ws-peeks'); peeks.setAttribute('aria-hidden', 'true');
    /* sempre 3 fatias; as que não têm item ficam vazias e só aparecem quando a pilha é alvo de soltar */
    function buildPeeks() {
      peeks.textContent = '';
      for (let i = 2; i >= 0; i--) {
        const p = h('div', 'ws-peek' + (i < n ? '' : ' ws-peek--empty')); p.style.setProperty('--i', i);
        if (i < n) p.appendChild(art(itens[i] && itens[i].arte != null ? itens[i].arte : (o.capa | 0) + i));
        peeks.appendChild(p);
      }
    }
    buildPeeks(); el.appendChild(peeks);

    const face = h('div', 'ws-face');
    const tab = h('span', 'ws-tab'); tab.insertAdjacentHTML('beforeend', icon('folder', 14)); const tabN = document.createTextNode(String(n)); tab.appendChild(tabN);
    face.appendChild(tab);
    const lab = h('div', 'ws-labels');
    const codeEl = h('span', 'ws-code', o.codigo || ''); if (!o.codigo) codeEl.hidden = true; lab.appendChild(codeEl);
    const titleEl = h('span', 'ws-title', o.titulo); lab.appendChild(titleEl);
    const subEl = h('span', 'ws-sub', o.subtitulo || ''); if (!o.subtitulo) subEl.hidden = true;
    lab.appendChild(subEl);
    face.appendChild(lab); el.appendChild(face);
    el.appendChild(h('span', 'ws-curl'));

    /* atualiza contagem e conteúdo sem recriar a pilha: wsUpdate({ itens, contagem, subtitulo }) */
    el.wsParts = { title: titleEl, code: codeEl };
    el.wsUpdate = function (u) {
      u = u || {};
      if (u.itens) itens = u.itens;
      n = u.contagem != null ? u.contagem : itens.length;
      el.wsData.itens = itens; el.wsData.contagem = n;
      tabN.nodeValue = String(n);
      if (u.titulo != null) { o.titulo = u.titulo; titleEl.textContent = u.titulo; el.wsData.titulo = u.titulo; }
      if (u.codigo != null) { o.codigo = u.codigo; codeEl.textContent = u.codigo; codeEl.hidden = !u.codigo; }
      if (u.subtitulo != null) { subEl.textContent = u.subtitulo; subEl.hidden = !u.subtitulo; }
      el.setAttribute('aria-label', o.titulo + ', ' + plural(n) + (o.arrastavel ? '. Setas movem.' : ''));
      buildPeeks();
      if (!reduce() && u.bump !== false) { tab.classList.remove('is-bump'); void tab.offsetWidth; tab.classList.add('is-bump'); }
    };

    /* alvo de soltar: abre mais (espia), realça e mostra o aviso. wsDrop(true, N) / wsDrop(false) */
    let dropEl = null;
    el.wsDrop = function (on, count) {
      el.classList.toggle('is-drop-target', !!on);
      if (!on) { if (dropEl) { dropEl.remove(); dropEl = null; } return; }
      if (!dropEl) { dropEl = h('span', 'ws-drop'); dropEl.setAttribute('aria-hidden', 'true'); el.appendChild(dropEl); }
      dropEl.textContent = 'Soltar para adicionar ' + plural(count || 1);
    };

    /* abrir / fechar */
    let layer = null, moved = false;
    const detail = (extra) => Object.assign({ id: o.id, titulo: o.titulo, itens, contagem: n, el }, extra);

    function open() {
      if (layer) return; if (current && current !== el) current.wsClose(true);
      const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const up = cy > innerHeight * 0.48, dir = up ? -1 : 1;
      layer = h('div', 'ws-layer'); layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true'); layer.setAttribute('aria-label', o.titulo + ': ' + plural(n));
      const scrim = h('div', 'ws-scrim'); scrim.addEventListener('click', () => close()); layer.appendChild(scrim);

      const f = fan(itens, { dir, raio: Math.max(150, Math.min(220, innerHeight * 0.26)) });
      f.style.left = cx + 'px'; f.style.top = cy + 'px'; layer.appendChild(f);
      /* mantém cada item dentro da tela */
      Array.prototype.forEach.call(f.children, (b) => {
        const w = 116 / 2 + 16, hh = 148 / 2 + 16;
        const tx = parseFloat(b.style.getPropertyValue('--tx')), ty = parseFloat(b.style.getPropertyValue('--ty'));
        b.style.setProperty('--tx', Math.max(w - cx, Math.min(innerWidth - w - cx, tx)) + 'px');
        b.style.setProperty('--ty', Math.max(hh - cy, Math.min(innerHeight - hh - cy, ty)) + 'px');
      });

      const ghost = el.cloneNode(true); ghost.removeAttribute('role'); ghost.removeAttribute('tabindex'); ghost.removeAttribute('aria-label');
      ghost.setAttribute('aria-hidden', 'true'); ghost.classList.add('ws-ghost', 'is-open'); ghost.style.translate = 'none';
      /* a pilha do quadro vive dentro do mundo com zoom: o fantasma usa o tamanho de origem e a mesma escala (senão o texto "pula" de tamanho ao abrir) */
      const k = el.offsetWidth ? r.width / el.offsetWidth : 1;
      ghost.style.left = r.left + 'px'; ghost.style.top = r.top + 'px'; ghost.style.width = (el.offsetWidth || r.width) + 'px'; ghost.style.transformOrigin = '0 0'; ghost.style.scale = k === 1 ? 'none' : String(k); ghost.style.pointerEvents = 'none';
      layer.appendChild(ghost);

      const acts = h('div', 'ws-actions');
      if (n === 0) acts.appendChild(h('span', 'ws-hint', 'Pasta vazia. Arraste itens para dentro dela.'));
      else {
        const btn = h('button', 'btn btn--primary'); btn.type = 'button'; btn.insertAdjacentHTML('beforeend', icon('expand', 18)); btn.appendChild(document.createTextNode('Abrir como whiteboard'));
        btn.addEventListener('click', () => { el.dispatchEvent(new CustomEvent('ws-enter', { bubbles: true, detail: detail({ modo: 'whiteboard' }) })); close(true); });
        acts.appendChild(btn);
      }
      layer.appendChild(acts);
      document.body.appendChild(layer);
      const aw = acts.offsetWidth, ah = acts.offsetHeight;
      let ax = cx - aw / 2, ay = up ? r.bottom + 14 : r.top - ah - 14;
      if (ay < 16 || ay + ah > innerHeight - 16) { ax = r.right + 14; ay = cy - ah / 2; if (ax + aw > innerWidth - 16) ax = r.left - aw - 14; }
      acts.style.left = Math.max(16, Math.min(innerWidth - aw - 16, ax)) + 'px';
      acts.style.top = Math.max(16, Math.min(innerHeight - ah - 16, ay)) + 'px';

      el.classList.add('is-hidden', 'is-open'); el.setAttribute('aria-expanded', 'true'); current = el;
      void layer.offsetWidth;
      layer.classList.add('is-in'); f.classList.add('is-in');
      const first = layer.querySelector('button'); if (first) first.focus({ preventScroll: true });
      layer.addEventListener('keydown', trap);
      document.addEventListener('keydown', onKey, true);
      el.dispatchEvent(new CustomEvent('ws-open', { bubbles: true, detail: detail({ modo: 'leque' }) }));
    }
    function trap(e) {
      const nav = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
      if (e.key !== 'Tab' && !(e.key in nav) && e.key !== 'Home' && e.key !== 'End') return;
      const fs = Array.from(layer.querySelectorAll('button')); if (!fs.length) { e.preventDefault(); return; }
      const a = fs[0], z = fs[fs.length - 1];
      if (e.key === 'Tab') {
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
        return;
      }
      /* setas percorrem os itens do leque (e o botão de abrir), Home/End vão às pontas */
      e.preventDefault();
      const i = fs.indexOf(document.activeElement);
      const j = e.key === 'Home' ? 0 : e.key === 'End' ? fs.length - 1 : (i + nav[e.key] + fs.length) % fs.length;
      fs[j].focus({ preventScroll: true });
    }
    function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }
    function close(quick) {
      if (!layer) return; const L = layer; layer = null; current = null;
      document.removeEventListener('keydown', onKey, true);
      L.classList.add('is-out');   /* durante a saída ninguém clica em item que já está indo embora (o véu continua engolindo o clique) */
      L.classList.remove('is-in'); L.querySelector('.ws-fan').classList.remove('is-in');
      const done = () => { L.remove(); el.classList.remove('is-hidden', 'is-open'); el.setAttribute('aria-expanded', 'false'); if (quick !== true) el.focus({ preventScroll: true }); el.dispatchEvent(new CustomEvent('ws-close', { bubbles: true, detail: { id: o.id, el } })); };
      const fanN = L.querySelectorAll('.ws-fanitem').length;
      if (reduce() || quick === true) done(); else setTimeout(done, DUR + Math.max(0, ((fanN - 1) / 2) * 40));
    }
    el.wsOpen = open; el.wsClose = close;

    el.addEventListener('click', () => { if (moved) { moved = false; return; } layer ? close() : open(); });
    el.addEventListener('keydown', (e) => {
      if (e.target !== el) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); return; }
      if (o.arrastavel && e.key.indexOf('Arrow') === 0) {
        e.preventDefault(); const s = e.shiftKey ? 32 : 8, p = pos();
        const d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
        setPos(p.x + d[0], p.y + d[1]); el.dispatchEvent(new CustomEvent('ws-move', { bubbles: true, detail: { id: o.id, x: p.x + d[0], y: p.y + d[1] } }));
      }
    });

    /* arrastar (opcional) */
    let ox = 0, oy = 0;
    const pos = () => ({ x: ox, y: oy });
    function setPos(x, y) { ox = x; oy = y; el.style.translate = x + 'px ' + y + 'px'; }
    if (o.arrastavel) {
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const sx = e.clientX, sy = e.clientY, bx = ox, by = oy; let on = false;
        const mv = (m) => {
          const dx = m.clientX - sx, dy = m.clientY - sy;
          if (!on && Math.hypot(dx, dy) < 4) return;
          if (!on) { on = true; el.classList.add('is-drag'); try { el.setPointerCapture(e.pointerId); } catch (x) {} }
          const k = o.escala ? o.escala() : 1; setPos(bx + dx / k, by + dy / k);
        };
        const up = () => {
          el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
          if (on) { moved = true; el.classList.remove('is-drag'); setTimeout(() => { moved = false; }, 0); el.dispatchEvent(new CustomEvent('ws-move', { bubbles: true, detail: { id: o.id, x: ox, y: oy } })); }
        };
        el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      });
    }
    return el;
  }

  g.WStacks = { stack, fan, art, closeAll() { if (current) current.wsClose(true); }, version: 2 };
})(window);
