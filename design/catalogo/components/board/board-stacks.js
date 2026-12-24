/* Armes · board-stacks.js: pilhas/pastas que espiam, abrem em leque e (opcional) arrastam.
   API: window.WStacks
     stack({ titulo, subtitulo, codigo, contagem, capa, itens:[{titulo,tipo:'imagem'|'nota'|'doc',arte:0..5, src?, alt?, legenda?}],
             arrastavel, canto, id, escala, area?:()=>({l,t,r,b}), tirar?, acoes?:[{id,rotulo,icone}] | ()=>[...] }) → elemento DOM (.ws-stack) com .wsOpen(), .wsClose(), .wsData,
             .wsUpdate({itens,contagem,subtitulo}) (contagem sobe com pulso) e .wsDrop(on, n) (alvo de soltar: abre, realça, aviso)
     fan(itens, { dir:-1|1, raio, estatico }) → elemento .ws-fan (para compor em páginas de estudo)
     art(n) → elemento de arte gerada · closeAll()
   Eventos (bubbles, no elemento da pilha): 'ws-open' {id,titulo,itens,contagem,modo:'leque',el},
     'ws-close' {id,el}, 'ws-enter' (botão "Abrir como whiteboard"), 'ws-item' (clique num item do leque),
     'ws-out' {item,el,x,y} (com tirar: o item foi arrastado do leque e solto em x,y da janela; sem x,y veio do botão "Tirar da pasta" do teclado),
     'ws-out-move' {x,y} ou {} (arrastando um item para fora; vazio ao terminar), 'ws-act' {id,acao} (botão de acoes),
     'ws-drag' (começou a arrastar),
     'ws-move' {id,x,y} (ao soltar após arrastar). Esc fecha. */
(function (g) {
  'use strict';
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const icon = (n, s) => (g.ArmesIcons ? g.ArmesIcons.svg(n, { size: s || 14 }) : '');
  const DUR = 300;
  let uid = 0, current = null;

  function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function art(n) { return h('div', 'ws-art ws-art--' + ((((n | 0) % 6) + 6) % 6)); }
  /* foto do item: com src vira <img> que cobre a área (carrega e decodifica sem travar); sem src, ou se a imagem falhar, fica a arte gerada */
  function pic(it, n) {
    if (!it || !it.src) return art(n);
    const i = document.createElement('img');
    i.className = 'ws-img' + (it.ratio > 0 && (it.ratio > 1.6 || it.ratio < 0.8) ? ' ws-img--fit' : ''); i.alt = it.alt || '';   /* bem mais larga ou mais alta que a célula (celular, panorama): aparece inteira (contain), não cortada */ i.loading = 'lazy'; i.decoding = 'async'; i.draggable = false;
    i.addEventListener('error', () => { if (i.parentNode) i.replaceWith(art(n)); }, { once: true });
    i.src = it.src;
    return i;
  }
  const plural = (n) => n + (n === 1 ? ' item' : ' itens');

  /* ── item do leque ── */
  function itemEl(it, i, tirar) {
    const tipo = it.tipo || 'imagem', nome = it.titulo || 'Item ' + (i + 1);
    /* com "tirar", o cartão vira uma caixa com dois botões irmãos (abrir e tirar): botão dentro de botão não é válido */
    const b = h(tirar ? 'div' : 'button', 'ws-fanitem ws-fanitem--' + tipo); if (!tirar) b.type = 'button';
    if (!tirar) b.setAttribute('aria-label', nome);
    const a = h('div', 'ws-fanitem__art');
    if (tipo === 'imagem') a.appendChild(pic(it, it.arte != null ? it.arte : i));
    if (tipo === 'nota') { a.appendChild(h('span', 'ws-line')); a.appendChild(h('span', 'ws-line')); a.appendChild(h('span', 'ws-line')); }
    b.appendChild(a); b.appendChild(h('span', 'ws-fanitem__cap', it.legenda || it.titulo || ''));
    const abrir = (e) => { e.stopPropagation(); b.dispatchEvent(new CustomEvent('ws-item', { bubbles: true, detail: { item: it, index: i } })); };
    if (!tirar) { b.addEventListener('click', abrir); return b; }
    const ab = h('button', 'ws-fanitem__open'); ab.type = 'button'; ab.setAttribute('aria-label', nome); ab.addEventListener('click', abrir); b.appendChild(ab);
    const out = h('button', 'ws-fanitem__out'); out.type = 'button'; out.title = 'Tirar da pasta'; out.setAttribute('aria-label', 'Tirar da pasta: ' + nome); out.insertAdjacentHTML('beforeend', icon('arrow-up-right', 14));
    out.addEventListener('click', (e) => { e.stopPropagation(); b.dispatchEvent(new CustomEvent('ws-out', { bubbles: true, detail: { item: it, el: b } })); });
    b.appendChild(out);
    /* arrastar para fora: uma cópia segue o cursor por cima de tudo; soltar em cima da própria pasta, ou sem sair do lugar, desiste */
    let foi = false;
    ab.addEventListener('click', (e) => { if (foi) { foi = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    ab.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      foi = false;
      const lay = b.closest('.ws-layer'), sx = e.clientX, sy = e.clientY, r0 = b.getBoundingClientRect(); if (!lay) return;
      /* captura já no início: num arrasto rápido o primeiro movimento cai fora do cartão */
      try { ab.setPointerCapture(e.pointerId); } catch (x) { /* ignora */ }
      let voo = null;
      const manda = (d) => b.dispatchEvent(new CustomEvent('ws-out-move', { bubbles: true, detail: d }));
      const dentro = (r, m) => m.clientX >= r.left && m.clientX <= r.right && m.clientY >= r.top && m.clientY <= r.bottom;
      const mv = (m) => {
        if (!voo) {
          if (Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
          voo = b.cloneNode(true); voo.className += ' ws-fanitem--voo'; voo.setAttribute('aria-hidden', 'true'); voo.style.width = b.offsetWidth + 'px'; voo.style.height = b.offsetHeight + 'px';
          lay.appendChild(voo); b.classList.add('is-lifted'); lay.classList.add('is-taking'); foi = true;
        }
        voo.style.left = m.clientX + 'px'; voo.style.top = m.clientY + 'px';
        manda({ x: m.clientX, y: m.clientY });
      };
      const fim = (m, larga) => {
        ab.removeEventListener('pointermove', mv); ab.removeEventListener('pointerup', up); ab.removeEventListener('pointercancel', cancela); document.removeEventListener('keydown', esc, true);
        if (!voo) return; voo.remove(); b.classList.remove('is-lifted'); lay.classList.remove('is-taking'); manda({});
        const pasta = lay.querySelector('.ws-ghost');
        if (larga && lay.isConnected && !dentro(r0, m) && !(pasta && dentro(pasta.getBoundingClientRect(), m))) b.dispatchEvent(new CustomEvent('ws-out', { bubbles: true, detail: { item: it, el: b, x: m.clientX, y: m.clientY } }));
      };
      const up = (m) => fim(m, true), cancela = (m) => fim(m, false);
      const esc = (k) => { if (k.key === 'Escape' && voo) { k.preventDefault(); k.stopImmediatePropagation(); fim(null, false); } };
      ab.addEventListener('pointermove', mv); ab.addEventListener('pointerup', up); ab.addEventListener('pointercancel', cancela); document.addEventListener('keydown', esc, true);
    });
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
    const step = Math.min(40, 240 / Math.max(1, mid));   /* até ~13 itens: 40 ms entre um e outro; com mais, a onda toda cabe em ~240 ms */
    el.wsMaxD = Math.round(mid * step);
    itens.forEach((it, i) => {
      const b = itemEl(it, i, o.tirar);
      b.style.setProperty('--tx', pos[i].x.toFixed(1) + 'px'); b.style.setProperty('--ty', pos[i].y.toFixed(1) + 'px');
      b.style.setProperty('--rot', pos[i].r.toFixed(1) + 'deg'); b.style.setProperty('--d', Math.round(Math.abs(i - mid) * step) + 'ms'); b.style.setProperty('--dc', Math.round((mid - Math.abs(i - mid)) * step) + 'ms');   /* abrir: do centro para fora; fechar: o mesmo caminho de volta */
      el.appendChild(b);
    });
    return el;
  }

  /* ── leiaute dentro da área livre ──
     Até 8 itens ficam em arco, como sempre, presos à área livre (janela menos barra do topo, dock e chat aberto).
     Com mais itens, ou se o arco se amontoa nas bordas, vira grade: o maior cartão (até 168 px) cujas fileiras cabem na área;
     se nem assim couber, colunas confortáveis e a grade rola. Legenda de até 2 linhas, sem sobrepor cartões. */
  const CW = 116, CH = 148, GAP = 12, PAD = 12, RES = 62;   /* RES: faixa do botão "Abrir como whiteboard" abaixo da grade */
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  function gridGeo(n, W, H) {
    const MAXW = 168, MINW = 104, ch = (w) => Math.round(w * 0.82) + 48;
    let best = null;
    for (let c = 2; c <= n; c++) {
      const w = Math.min(MAXW, Math.floor((W - (c - 1) * GAP) / c)); if (w < MINW) break;
      const r = Math.ceil(n / c), hh = r * ch(w) + (r - 1) * GAP; if (hh > H) continue;
      if (!best || w > best.w || (w === best.w && (r < best.r || (r === best.r && c * r < best.c * best.r)))) best = { c, r, w, h: ch(w), H: hh, scroll: false };
    }
    if (best) return best;
    const c = Math.max(2, Math.min(n, Math.floor((W + GAP) / (112 + GAP)))), w = clampN(Math.floor((W - (c - 1) * GAP) / c), 72, MAXW), r = Math.ceil(n / c), hh = r * ch(w) + (r - 1) * GAP;
    return { c, r, w, h: ch(w), H: hh, scroll: hh > H };
  }
  function toGrid(f, items, cx, cy, area) {
    const AW = Math.max(120, area.r - area.l - 2 * PAD), AH = Math.max(150, area.b - area.t - RES - 2 * PAD);
    const geo = gridGeo(items.length, AW, AH);
    const gw = geo.c * geo.w + (geo.c - 1) * GAP + 2 * PAD + (geo.scroll ? 12 : 0), gh = (geo.scroll ? AH : geo.H) + 2 * PAD;
    const gx = area.l + (area.r - area.l - gw) / 2, gy = Math.max(area.t, area.t + (area.b - area.t - RES - gh) / 2);
    const grid = h('div', 'ws-grid' + (geo.scroll ? ' is-scroll' : ''));
    grid.style.left = (gx - cx).toFixed(1) + 'px'; grid.style.top = (gy - cy).toFixed(1) + 'px'; grid.style.width = gw + 'px'; grid.style.height = gh + 'px';
    grid.style.setProperty('--gw', geo.w + 'px'); grid.style.setProperty('--gh', geo.h + 'px');
    items.forEach((b) => grid.appendChild(b));
    f.appendChild(grid); f.classList.add('ws-fan--grid');
    /* de onde cada cartão sai (e para onde volta): o centro da pilha, medido pela posição de layout (ignora a animação e conta a rolagem) */
    f.wsFlip = () => {
      const gr = grid.getBoundingClientRect();
      const pts = items.map((b) => [gr.left + b.offsetLeft - grid.scrollLeft + b.offsetWidth / 2, gr.top + b.offsetTop - grid.scrollTop + b.offsetHeight / 2]);
      items.forEach((b, i) => { b.style.setProperty('--fx', (cx - pts[i][0]).toFixed(1) + 'px'); b.style.setProperty('--fy', (cy - pts[i][1]).toFixed(1) + 'px'); });
    };
    return { el: grid, x: gx, y: gy, w: gw, h: gh, scroll: geo.scroll };
  }
  function arrange(f, cx, cy, area) {
    const items = Array.from(f.children), n = items.length;
    let crowded = n > 8, p = null;
    if (!crowded) {
      p = items.map((b) => ({ x: clampN(parseFloat(b.style.getPropertyValue('--tx')), area.l + CW / 2 - cx, area.r - CW / 2 - cx), y: clampN(parseFloat(b.style.getPropertyValue('--ty')), area.t + CH / 2 - cy, area.b - CH / 2 - cy) }));
      for (let i = 0; i < n && !crowded; i++) for (let j = i + 1; j < n; j++) if (Math.abs(p[i].x - p[j].x) < CW * 0.5 && Math.abs(p[i].y - p[j].y) < CH * 0.5) { crowded = true; break; }
    }
    if (crowded) return toGrid(f, items, cx, cy, area);
    items.forEach((b, i) => { b.style.setProperty('--tx', p[i].x.toFixed(1) + 'px'); b.style.setProperty('--ty', p[i].y.toFixed(1) + 'px'); });
    return null;
  }

  /* ── pilha ── */
  function stack(o) {
    o = Object.assign({ titulo: 'Sem título', subtitulo: '', codigo: '', itens: [], arrastavel: false, canto: false, capa: 0, id: 'ws-' + (++uid) }, o || {});
    let itens = o.itens || [], n = o.contagem != null ? o.contagem : itens.length;
    const el = h('div', 'ws-stack' + (o.canto ? ' ws-stack--curl' : ''));
    el.setAttribute('role', 'button'); el.tabIndex = 0; el.setAttribute('aria-haspopup', 'dialog'); el.setAttribute('aria-expanded', 'false');
    const rotulo = () => el.setAttribute('aria-label', o.titulo + ', ' + plural(n) + (o.arrastavel ? '. Setas movem.' : ''));
    rotulo();
    if (o.arrastavel) el.dataset.drag = '1';
    el.dataset.id = o.id; el.wsData = { id: o.id, titulo: o.titulo, itens, contagem: n };

    const peeks = h('div', 'ws-peeks'); peeks.setAttribute('aria-hidden', 'true');
    /* sempre 3 fatias; as que não têm item ficam vazias e só aparecem quando a pilha é alvo de soltar */
    function buildPeeks() {
      peeks.textContent = '';
      for (let i = 2; i >= 0; i--) {
        const p = h('div', 'ws-peek' + (i < n ? '' : ' ws-peek--empty')); p.style.setProperty('--i', i);
        if (i < n) p.appendChild(pic(itens[i], itens[i] && itens[i].arte != null ? itens[i].arte : (o.capa | 0) + i));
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
      rotulo();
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
      /* o segundo clique de um duplo clique na pasta cai no véu ou num cartão que ainda está saindo dela: não conta */
      const t0 = Date.now(); layer.addEventListener('click', (e) => { const d = Date.now() - t0; if (e.detail > 0 && (d < 400 || (e.detail > 1 && d < 1000))) { e.stopPropagation(); e.preventDefault(); } }, true);
      const scrim = h('div', 'ws-scrim'); scrim.addEventListener('click', () => close()); layer.appendChild(scrim);

      const f = fan(itens, { dir, raio: Math.max(150, Math.min(220, innerHeight * 0.26)), tirar: !!o.tirar });
      f.style.left = cx + 'px'; f.style.top = cy + 'px'; layer.appendChild(f);
      /* mantém os itens dentro da área livre (sem barra do topo, dock e chat aberto); muitos itens viram grade */
      const area = (typeof o.area === 'function' && o.area()) || { l: 16, t: 16, r: innerWidth - 16, b: innerHeight - 16 };
      const grid = arrange(f, cx, cy, area);

      const ghost = el.cloneNode(true); ghost.removeAttribute('role'); ghost.removeAttribute('tabindex'); ghost.removeAttribute('aria-label');
      ghost.setAttribute('aria-hidden', 'true'); ghost.classList.add('ws-ghost', 'is-open'); ghost.style.translate = 'none';
      /* a pilha do quadro vive dentro do mundo com zoom: o fantasma usa o tamanho de origem e a mesma escala (senão o texto "pula" de tamanho ao abrir) */
      const k = el.offsetWidth ? r.width / el.offsetWidth : 1;
      ghost.style.left = r.left + 'px'; ghost.style.top = r.top + 'px'; ghost.style.width = (el.offsetWidth || r.width) + 'px'; ghost.style.transformOrigin = '0 0'; ghost.style.scale = k === 1 ? 'none' : String(k); ghost.style.pointerEvents = 'none';
      layer.appendChild(ghost);

      const acts = h('div', 'ws-actions');
      const extras = (typeof o.acoes === 'function' ? o.acoes() : o.acoes) || [];
      if (n === 0) acts.appendChild(h('span', 'ws-hint', 'Pasta vazia. Arraste itens para dentro dela.'));
      if (n > 0 || extras.length) {
        const btn = h('button', 'btn btn--primary'); btn.type = 'button'; btn.insertAdjacentHTML('beforeend', icon('expand', 18)); btn.appendChild(document.createTextNode('Abrir como whiteboard'));
        btn.addEventListener('click', () => { el.dispatchEvent(new CustomEvent('ws-enter', { bubbles: true, detail: detail({ modo: 'whiteboard' }) })); close(true); });
        acts.appendChild(btn);
      }
      if (extras.length) {
        const grupo = h('div', 'ws-acts'); grupo.setAttribute('role', 'group'); grupo.setAttribute('aria-label', 'Ações da pasta');
        extras.forEach((a) => {
          const x = h('button', 'ws-act' + (a.perigo ? ' ws-act--danger' : '')); x.type = 'button'; x.title = a.rotulo; x.setAttribute('aria-label', a.rotulo); x.insertAdjacentHTML('beforeend', icon(a.icone, 18));
          x.addEventListener('click', () => { close(true); el.dispatchEvent(new CustomEvent('ws-act', { bubbles: true, detail: { id: o.id, acao: a.id } })); });
          grupo.appendChild(x);
        });
        acts.appendChild(grupo);
      }
      layer.appendChild(acts);
      document.body.appendChild(layer);
      const aw = acts.offsetWidth, ah = acts.offsetHeight;
      let ax = cx - aw / 2, ay = up ? r.bottom + 14 : r.top - ah - 14;
      if (ay < 16 || ay + ah > innerHeight - 16) { ax = r.right + 14; ay = cy - ah / 2; if (ax + aw > innerWidth - 16) ax = r.left - aw - 14; }
      if (grid) { ax = grid.x + grid.w / 2 - aw / 2; ay = grid.y + grid.h + 14; }   /* o botão fica logo abaixo da grade, fora dos cartões */
      acts.style.left = Math.max(16, Math.min(innerWidth - aw - 16, ax)) + 'px';
      acts.style.top = Math.max(16, Math.min(innerHeight - ah - 16, ay)) + 'px';
      if (grid) {
        f.wsFlip();
        if (grid.scroll) {   /* rola: clicar no vazio fecha e o foco por teclado traz o cartão para a vista */
          grid.el.addEventListener('click', (e) => { if (e.target === grid.el) close(); });
          grid.el.addEventListener('focusin', (e) => { if (e.target.scrollIntoView) e.target.scrollIntoView({ block: 'nearest' }); });
        }
      }

      el.classList.add('is-hidden', 'is-open'); el.setAttribute('aria-expanded', 'true'); current = el;
      void layer.offsetWidth;
      layer.classList.add('is-in'); f.classList.add('is-in');
      const first = layer.querySelector('button'); if (first) first.focus({ preventScroll: true });
      layer.addEventListener('keydown', trap);
      document.addEventListener('keydown', onKey, true);
      el.dispatchEvent(new CustomEvent('ws-open', { bubbles: true, detail: detail({ modo: 'leque' }) }));
    }
    function trap(e) {
      if (!layer) return;   /* já está fechando */
      const nav = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
      if (e.key !== 'Tab' && !(e.key in nav) && e.key !== 'Home' && e.key !== 'End') return;
      const fs = Array.from(layer.querySelectorAll(e.key === 'Tab' ? 'button' : 'button:not(.ws-fanitem__out)')); if (!fs.length) { e.preventDefault(); return; }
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
    function onKey(e) { if (e.key === 'Escape' && !(layer && layer.classList.contains('is-taking'))) { e.preventDefault(); e.stopPropagation(); close(); } }
    function close(quick) {
      if (!layer) return; const L = layer; layer = null; current = null;
      document.removeEventListener('keydown', onKey, true);
      L.classList.add('is-out');   /* durante a saída ninguém clica em item que já está indo embora (o véu continua engolindo o clique) */
      const FN = L.querySelector('.ws-fan'); if (FN.wsFlip && quick !== true) FN.wsFlip();   /* grade rolada: cada cartão volta ao centro da pilha de onde está agora */
      L.classList.remove('is-in'); FN.classList.remove('is-in');
      const done = () => { L.remove(); el.classList.remove('is-hidden', 'is-open'); el.setAttribute('aria-expanded', 'false'); if (quick !== true) el.focus({ preventScroll: true }); el.dispatchEvent(new CustomEvent('ws-close', { bubbles: true, detail: { id: o.id, el } })); };
      if (reduce() || quick === true) done(); else setTimeout(done, DUR + Math.max(0, FN.wsMaxD || 0));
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
          if (!on) { on = true; el.classList.add('is-drag'); el.dispatchEvent(new CustomEvent('ws-drag', { bubbles: true, detail: { id: o.id } })); try { el.setPointerCapture(e.pointerId); } catch (x) {} }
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
