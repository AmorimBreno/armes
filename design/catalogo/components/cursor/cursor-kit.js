/* Armes · cursor-kit.js: o cursor em forma de blob. Global: ArmesCursor.
   Cada estado é um conjunto de até 4 blobs (contornos fechados com o mesmo número de pontos) mais um selo opcional; trocar de estado
   interpola os pontos com uma mola, então a seta "derrete" na forma seguinte. O ponto quente é sempre (0,0).
   ArmesCursor.create({ size, live }) -> { el, set(estado, { ang, color, badge, tall }), press(on), speed(vx, vy), still(on), destroy() }
   ArmesCursor.burst(host, x, y, { kind, color, size }) -> os raios do clique ('click' | 'double' | 'context')
   ArmesCursor.tap(x, y) -> 'click' ou 'double' (o segundo clique no mesmo lugar em até 500 ms). Chame a cada botão apertado.
   burst devolve uma função que apaga os raios na hora: o segundo clique apaga os do primeiro antes de soltar os dele.
   Respeita prefers-reduced-motion: sem mola e sem raios. Sem rede, sem dependências. */
(function (g) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg', N = 132, K = 4, TAU = Math.PI * 2;
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a || {}) e.setAttribute(k, a[k]); return e; };

  /* ── contornos ── */
  const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
  const cw = (p) => (area(p) < 0 ? p.slice().reverse() : p);
  function path(d) { const e = mk('path', { d }), L = e.getTotalLength(), o = []; for (let i = 0; i < N; i++) { const q = e.getPointAtLength(L * i / N); o.push([q.x, q.y]); } return cw(o); }
  const turn = (p, deg, x, y) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return p.map((q) => [q[0] * c - q[1] * s + (x || 0), q[0] * s + q[1] * c + (y || 0)]); };
  const disc = (x, y, r) => Array.from({ length: N }, (_, i) => [x + r * Math.cos(TAU * i / N), y + r * Math.sin(TAU * i / N)]);
  /* união de cápsulas [x0,y0,x1,y1,raio] vista do centro (cx,cy): serve para mãos e lupa */
  function caps(list, cx, cy) {
    const inside = (x, y) => list.some(([a, b, c, d, r]) => { const vx = c - a, vy = d - b, l = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((x - a) * vx + (y - b) * vy) / l)); return Math.hypot(x - a - vx * t, y - b - vy * t) <= r; });
    return Array.from({ length: N }, (_, i) => { const a = TAU * i / N, c = Math.cos(a), s = Math.sin(a); let r = 26; while (r > 0.4 && !inside(cx + c * r, cy + s * r)) r -= 0.12; return [cx + c * r, cy + s * r]; });
  }
  /* seta em arco: de a0 a a1 (graus), raio r */
  function arc(a0, a1, r, w) {
    const at = (a, q) => [q * Math.cos(a * Math.PI / 180), q * Math.sin(a * Math.PI / 180)], o = [];
    for (let i = 0; i <= 14; i++) o.push(at(a0 + (a1 - a0) * i / 14, r + w));
    o.push(at(a1, r + w + 2.9), at(a1 + 34, r + 0.4), at(a1, r - w - 2.5));
    for (let i = 14; i >= 0; i--) o.push(at(a0 + (a1 - a0) * i / 14, r - w));
    return path('M' + o.map((p) => p.map((v) => v.toFixed(2)).join(' ')).join('L') + 'Z');
  }
  const plus = (l, t) => path(`M${-t} ${-l}H${t}V${-t}H${l}V${t}H${t}V${l}H${-t}V${t}H${-l}V${-t}H${-t}Z`);

  const arrow = path('M1 1L17 6.8Q18.9 7.7 17 8.7L11.6 10.6Q10.8 10.9 10.5 11.7L8.6 17Q7.7 18.9 6.8 17Z');
  const half = path('M-13 0L-7.4 -4.6V-1H-2.8V1H-7.4V4.6Z');
  /* mãos: um contorno só (para derreter nas outras formas) e, por cima, os vincos entre os dedos na cor da borda, que dão a leitura de mão em tamanho pequeno */
  const hPoint = path('M-1.5 2.4A1.5 1.5 0 0 1 1.5 2.4V9.4C1.9 8 4.7 8 5 9.8C5.6 8.6 8 8.8 8.3 10.7C9 9.8 11.2 10.2 11.2 12.3V15.6C11.2 18.6 9.6 19.4 9.4 22H1.2C1 20.1 -.5 19 -1.8 17.2L-5.5 12.6C-6.8 10.8 -4.9 9.2 -3.4 10.5L-1.5 12.3Z');
  const cPoint = 'M1.7 9.2V13.6M5.1 9.8V13.8M8.4 10.7V14.1';
  const hOpen = path('M-5.4 1.2L-6.9 -6.4C-7.2 -8.7 -4.5 -9.2 -4 -7L-3 -3.2L-2.9 -9.4C-2.8 -11.7 0 -11.7 .1 -9.4L.6 -3.4L1.9 -8.7C2.4 -10.9 5.1 -10.3 4.8 -8.1L4.2 -2.3L6.2 -6C7.3 -7.9 9.6 -6.7 8.8 -4.6L6.9 2.3C6.2 5.2 5.3 6 5.1 8.7H-3.4C-3.6 6.9 -4.9 6.1 -6 4.8L-9.9 .9C-11.3 -.8 -9.3 -2.7 -7.6 -1.3Z');
  const cOpen = 'M-3.5 -8L-2.9 -2.6M.9 -8.3L.8 -2.8M5.1 -6.3L4.2 -1.7';
  const hShut = path('M-5.9 -2.6C-6.1 -5.9 -2.9 -6.5 -2.5 -4.6C-2.2 -6.9 .9 -6.9 1.1 -4.9C1.5 -6.7 4.3 -6.5 4.5 -4.4C5 -5.7 7.7 -5.3 7.7 -2.7V2.4C7.7 5.6 6 6.4 5.8 9H-3.2C-3.4 7.2 -4.5 6.4 -5.7 4.8L-7.7 2.1C-8.7 .5 -7.8 -1.2 -5.9 -1Z');
  const cShut = 'M-2.4 -5V-.6M1.2 -5.2V-.6M4.6 -4.6V-.6M-5.4 .4C-3.8 .9 -2.9 1.9 -2.7 3.5';
  const S = {
    arrow: { b: [arrow] },
    pointer: { b: [hPoint], crease: cPoint },
    text: { b: [path('M-3.4 -9H3.4V-8.3L0.5 -7.4V7.4L3.4 8.3V9H-3.4V8.3L-0.5 7.4V-7.4L-3.4 -8.3Z')], tall: true },
    typing: { b: [] },
    resize: { b: [half, turn(half, 180)], pull: true },
    prop: { b: [half, turn(half, 180), path('M-2.2 -2.2H2.2V2.2H-2.2Z')], tint: [null, null, '#f5c518'], spread: 2.2, pull: true },
    divider: { b: [turn(half, 0, -1.4), turn(half, 180, 1.4), path('M-0.5 -8.5H0.5V8.5H-0.5Z')] },
    rotate: { b: [arc(192, 306, 9.8, 0.8), arc(12, 126, 9.8, 0.8)] },
    pan: { b: [0, 90, 180, 270].map((a) => turn(path('M-12 0L-7 -4V4Z'), a)) },
    grab: { b: [hOpen], crease: cOpen },
    grabbing: { b: [hShut], crease: cShut },
    wave: { b: [hOpen], crease: cOpen, live: (t) => ({ ang: Math.sin(t / 130) * 14 }) },
    cross: { b: [plus(9, 0.35)] },
    lasso: { b: [plus(6.5, 0.35), path('M7.5 7.5H14.5V14.5H7.5Z')] },
    pencil: { b: [turn(path('M0 -1L-2.4 -6V-18H2.4V-6Z'), 42), turn(path('M0 0L-1.3 -2.8H1.3Z'), 42)], tint: [null, 'var(--cur-color, #1a7cff)'] },
    eraser: { b: [turn(path('M-3.6 -8H3.6V-16.4H-3.6Z'), 42), turn(path('M-3.6 -1.4H3.6V-6.6H-3.6Z'), 42)], tint: [null, '#ff8fb3'] },
    note: { b: [path('M-7 -7H7V3L3 7H-7Z')], tint: ['var(--cur-color, #f5c518)'], ink: 0, glyph: { x: 0, y: 0, d: 'M-3 0H3M0 -3V3' } },
    lens: { b: [caps([[0, 0, 0.01, 0, 6.6], [0, 0, 10, 10, 1.7]], 0, 0)], hole: 5.2 },
    block: { b: [path('M-6.7 3.1A7.4 7.4 0 0 1 3.1 -6.7Z'), path('M6.7 -3.1A7.4 7.4 0 0 1 -3.1 6.7Z')], kick: 26 },
    wait: { b: [disc(-7, 0, 2.2), disc(0, 0, 2.2), disc(7, 0, 2.2)], live: (t) => ({ dy: [0, 1, 2].map((i) => -4.5 * Math.max(0, Math.sin(t / 150 - i * 0.75))) }) },
    progress: { b: [arrow, disc(0, 0, 2.1), disc(0, 0, 1.5)], live: (t) => ({ dx: [0, 18 + 4 * Math.cos(t / 210), 18 - 4 * Math.cos(t / 210)], dy: [0, 18 + 4 * Math.sin(t / 210), 18 - 4 * Math.sin(t / 210)] }), at: [[0, 0], [18, 18], [18, 18]] },
    sleep: { b: [arrow], live: (t) => ({ sq: 0.05 + 0.05 * Math.sin(t / 620), ang: 9 }) },
  };
  /* o cursor de CSS que cada estado substitui (e, no app, o caminho de volta) */
  const FROM_CSS = { default: 'arrow', auto: 'arrow', pointer: 'pointer', text: 'text', grab: 'grab', grabbing: 'grabbing', move: 'pan', 'all-scroll': 'pan', crosshair: 'cross', cell: 'cross', 'not-allowed': 'block', 'no-drop': 'block', wait: 'wait', progress: 'progress', 'zoom-in': 'lens', 'zoom-out': 'lens', 'col-resize': 'divider', 'row-resize': 'divider', 'ew-resize': 'resize', 'ns-resize': 'resize', 'nwse-resize': 'resize', 'nesw-resize': 'resize' };
  const GLYPH = { plus: 'M-3 0H3M0 -3V3', minus: 'M-3 0H3', check: 'M-3 .3L-.9 2.4L3.2 -2.2', out: 'M-2.4 2.4L2.4 -2.4M-1.4 -2.4H2.4V1.4', down: 'M0 -3V2.8M-2.6 .4L0 3L2.6 .4', no: 'M-2.5 -2.5L2.5 2.5M2.5 -2.5L-2.5 2.5' };

  /* alinha o ponto inicial do destino ao da forma atual: a transição não se torce */
  function align(from, to) {
    let best = 0, bd = 1e12;
    for (let s = 0; s < N; s += 2) { let d = 0; for (let i = 0; i < N; i += 6) { const a = from[i], b = to[(i + s) % N]; d += (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2; } if (d < bd) { bd = d; best = s; } }
    return best ? to.slice(best).concat(to.slice(0, best)) : to;
  }
  const D = (p) => 'M' + p.map((q) => q[0].toFixed(2) + ' ' + q[1].toFixed(2)).join('L') + 'Z';
  const mid = (p) => { let x = 0, y = 0; p.forEach((q) => { x += q[0]; y += q[1]; }); return [x / p.length, y / p.length]; };

  function create(o) {
    o = o || {};
    const svg = mk('svg', { viewBox: '-32 -32 64 64', 'aria-hidden': 'true', class: 'cur' }), root = mk('g'), back = mk('g'), front = mk('g');
    svg.style.cssText = 'overflow:visible;pointer-events:none;display:block'; svg.setAttribute('width', 64 * (o.size || 1)); svg.setAttribute('height', 64 * (o.size || 1));
    const out = [], inn = [];
    for (let i = 0; i < K; i++) {
      out.push(mk('path', { fill: 'var(--cur-edge, #fff)', stroke: 'var(--cur-edge, #fff)', 'stroke-linejoin': 'round' }));
      inn.push(mk('path', { 'stroke-linejoin': 'round' })); back.appendChild(out[i]); front.appendChild(inn[i]);
    }
    const hole = mk('circle', { fill: 'var(--cur-edge, #fff)', r: 0 }), glyph = mk('path', { fill: 'none', stroke: 'var(--cur-ink, #0b0b0c)', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    const crease = mk('path', { fill: 'none', stroke: 'var(--cur-edge, #fff)', 'stroke-width': 1.1, 'stroke-linecap': 'round' });
    const bdg = mk('g'), bc = mk('rect', { stroke: 'var(--cur-edge, #fff)', 'stroke-width': 1.6 }), bg = mk('path', { fill: 'none', stroke: '#fff', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }), bt = mk('text', { 'text-anchor': 'middle', y: 3.4, fill: '#fff', 'font-size': 9.6, 'font-weight': 700 });
    bt.style.fontFamily = 'inherit'; bdg.append(bc, bg, bt); root.append(back, front, crease, hole, glyph); svg.append(root, bdg);   /* o selo fica fora do giro: o texto nunca tomba */

    let raf = 0, last = 0, t0 = 0, dead = false, calado = false, st = null, name = '', opt = {};
    /* molas: m = transição da forma; a = ângulo; p = aperto do clique; b = selo; h = altura do I; v = velocidade (esticar) */
    const sp = { m: [1, 0, 1, 300, 21], a: [0, 0, 0, 260, 22], p: [0, 0, 0, 520, 22], b: [0, 0, 0, 330, 17], h: [1, 0, 1, 260, 24], x: [0, 0, 0, 240, 24], y: [0, 0, 0, 240, 24] };
    const cur = Array.from({ length: K }, () => ({ from: disc(0, 0, 0.01), to: disc(0, 0, 0.01), v0: 0, v1: 0 }));
    const lerp = (c, t) => c.from.map((q, i) => [q[0] + (c.to[i][0] - q[0]) * t, q[1] + (c.to[i][1] - q[1]) * t]);
    function draw(now) {
      const lv = st && st.live && !reduce() ? st.live(now - t0) : {}, m = sp.m[0], e = Math.max(0, Math.min(1, m));
      for (let i = 0; i < K; i++) {
        const c = cur[i], vis = c.v0 + (c.v1 - c.v0) * e;
        if (vis < 0.02) { out[i].setAttribute('visibility', 'hidden'); inn[i].setAttribute('visibility', 'hidden'); continue; }
        const d = D(lerp(c, m)), at = st.live && st.at ? st.at[i] : null, tx = lv.dx ? lv.dx[i] || 0 : at ? at[0] : 0, ty = lv.dy ? lv.dy[i] || 0 : at ? at[1] : 0;
        const push = st.pull && i < 2 ? (i ? 1 : -1) * ((st.spread || 0) + Math.min(5, Math.hypot(sp.x[0], sp.y[0]) * 6)) : 0;
        [[out[i], 5.2], [inn[i], 1.9]].forEach(([el, w]) => { el.setAttribute('visibility', 'visible'); el.setAttribute('d', d); el.setAttribute('stroke-width', (w * vis).toFixed(2)); el.setAttribute('transform', `translate(${(tx * e + push * e).toFixed(2)} ${(ty * e).toFixed(2)})`); });
        const tint = (st.tint && st.tint[i]) || 'var(--cur-ink, #0b0b0c)'; if (inn[i]._t !== tint) { inn[i]._t = tint; inn[i].style.fill = tint; inn[i].style.stroke = tint; }
      }
      hole.setAttribute('r', ((st.hole || 0) * e).toFixed(2));
      if (st.crease) crease.setAttribute('d', st.crease); crease.style.opacity = st.crease ? Math.max(0, e * 2.5 - 1.5) : 0;   /* os vincos só entram com a mão quase pronta */
      const gd = opt.glyph && GLYPH[opt.glyph] ? GLYPH[opt.glyph] : st.glyph ? st.glyph.d : ''; if (gd) glyph.setAttribute('d', gd); glyph.style.opacity = gd ? e : 0;
      const bs = Math.max(0, sp.b[0]); bdg.setAttribute('transform', `translate(18.5 18.5) scale(${bs.toFixed(3)})`); bdg.style.display = bs < 0.02 ? 'none' : '';
      /* esticar na direção do movimento e apertar no clique; o ponto quente não sai do lugar */
      const v = Math.min(0.2, Math.hypot(sp.x[0], sp.y[0]) * 0.11), dir = Math.atan2(sp.y[0], sp.x[0]) * 180 / Math.PI, k = 1 - 0.16 * sp.p[0], sq = lv.sq || 0, ang = sp.a[0] + (lv.ang || 0);
      const str = st.pull ? '' : ` rotate(${dir.toFixed(1)}) scale(${(1 + v).toFixed(3)} ${(1 - v * 0.7).toFixed(3)}) rotate(${(-dir).toFixed(1)})`;
      root.setAttribute('transform', `scale(${k.toFixed(3)})` + str + ` rotate(${ang.toFixed(2)}) scale(${(1 + sq).toFixed(3)} ${((1 - sq) * (st.tall ? sp.h[0] : 1)).toFixed(3)})`);
    }
    function frame(now) {
      raf = 0; if (dead) return;
      const dt = Math.min(0.034, (now - (last || now)) / 1000); last = now; let busy = !!(st && st.live && !calado);
      for (const k in sp) { const s = sp[k]; for (let i = 0; i < 6; i++) { const h = dt / 6; s[1] += (-s[3] * (s[0] - s[2]) - s[4] * s[1]) * h; s[0] += s[1] * h; } if (Math.abs(s[0] - s[2]) < 0.002 && Math.abs(s[1]) < 0.02) { s[0] = s[2]; s[1] = 0; } else busy = true; }
      draw(now); if (busy && svg.isConnected) raf = requestAnimationFrame(frame); else last = 0;
    }
    function wake() { if (reduce()) { for (const k in sp) { sp[k][0] = sp[k][2]; sp[k][1] = 0; } draw(performance.now()); return; } if (!raf) raf = requestAnimationFrame(frame); }
    function set(nm, q) {
      q = q || {}; if (!S[nm]) nm = 'arrow';
      if (nm !== name) {
        const nx = S[nm], e = Math.max(0, Math.min(1, sp.m[0])), anchor = nx.b[0] ? mid(nx.b[0]) : [0, 0];
        for (let i = 0; i < K; i++) {
          const c = cur[i], now = lerp(c, sp.m[0]), vis = c.v0 + (c.v1 - c.v0) * e, to = nx.b[i];
          c.from = vis < 0.02 && to ? to.map(() => mid(cur[0].from)) : now; c.v0 = vis;
          c.to = to ? (vis < 0.02 ? to : align(now, to)) : now.map(() => anchor); c.v1 = to ? 1 : 0;
        }
        name = nm; st = nx; t0 = performance.now(); sp.m[0] = 0; sp.m[1] = 0; if (nx.kick) sp.a[1] = nx.kick * 18;
      }
      opt = q;
      let a = q.ang || 0; if (st.pull || nm === 'divider') a = ((a % 180) + 180) % 180;   /* setas opostas: 180 graus é a mesma coisa */
      const sym = st.pull || nm === 'divider' ? 180 : 360; while (a - sp.a[0] > sym / 2) a -= sym; while (a - sp.a[0] < -sym / 2) a += sym; sp.a[2] = a;
      sp.h[2] = q.tall || 1; svg.style.setProperty('--cur-color', q.color || ''); if (!q.color) svg.style.removeProperty('--cur-color');
      if (q.badge != null) { const tx = GLYPH[q.badge] ? '' : String(q.badge), w = tx.length > 1 ? 9 + tx.length * 5 : 13.5; bg.setAttribute('d', GLYPH[q.badge] || ''); bt.textContent = tx; bc.setAttribute('x', -w / 2); bc.setAttribute('width', w); bc.setAttribute('y', -6.75); bc.setAttribute('height', 13.5); bc.setAttribute('rx', 6.75); bc.style.fill = q.bcolor || 'var(--cur-accent, #1a7cff)'; sp.b[2] = 1; } else sp.b[2] = 0;
      wake();
    }
    set(o.state || 'arrow', o); sp.m[0] = 1; for (const k in sp) sp[k][0] = sp[k][2]; draw(0);
    return {
      el: svg, set, get state() { return name; },
      press(on) { sp.p[2] = on ? 1 : 0; wake(); },
      speed(vx, vy) { sp.x[2] = Math.max(-2, Math.min(2, vx)); sp.y[2] = Math.max(-2, Math.min(2, vy)); wake(); },
      still(on) { if (on === calado) return; calado = on; if (!on) wake(); },   /* congela os estados que se mexem sozinhos */
      resize(k) { svg.setAttribute('width', 64 * k); svg.setAttribute('height', 64 * k); },
      destroy() { dead = true; cancelAnimationFrame(raf); svg.remove(); },
    };
  }

  /* os fogos do clique: 7 raios arredondados em volta da ponta, deixando livre o lado do corpo da seta */
  const PARTY = ['#1a7cff', '#00b86b', '#f5c518', '#ff6a00', '#e5484d', '#6e56cf', '#ff8fb3'];
  function burst(host, x, y, o) {
    if (reduce()) return () => {}; o = o || {};
    const s = 64 * (o.size || 1) * (o.kind === 'double' ? 1.5 : 1), svg = mk('svg', { viewBox: '-32 -32 64 64', width: s, height: s, 'aria-hidden': 'true' });
    svg.style.cssText = `position:absolute;left:${x - s / 2}px;top:${y - s / 2}px;overflow:visible;pointer-events:none`;
    const ctx = o.kind === 'context', angs = ctx ? [0, 45, 90] : Array.from({ length: 7 }, (_, i) => 105 + i * 40);
    angs.forEach((a, i) => {
      const r = a * Math.PI / 180, r0 = ctx ? 22 : 7, r1 = r0 + (i % 2 ? 8.5 : 11), l = mk('line', { x1: r0 * Math.cos(r), y1: r0 * Math.sin(r), x2: r1 * Math.cos(r), y2: r1 * Math.sin(r), pathLength: 1, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-dasharray': '1 2' });
      l.style.stroke = o.color === 'party' ? PARTY[i % 7] : o.color || 'var(--cur-rays, #0b0b0c)'; l.style.opacity = 0; svg.appendChild(l);
      l.animate([{ strokeDashoffset: 1, opacity: 1 }, { strokeDashoffset: 0, opacity: 1, offset: 0.4 }, { strokeDashoffset: -1, opacity: 1, offset: 0.94 }, { strokeDashoffset: -1, opacity: 0 }], { duration: 430, delay: (i % 2) * 24, easing: 'cubic-bezier(.22,1,.36,1)' });
    });
    host.appendChild(svg); const fim = setTimeout(() => svg.remove(), 520);
    return () => { if (!svg.isConnected) return; clearTimeout(fim); svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 60, fill: 'forwards' }); setTimeout(() => svg.remove(), 60); };
  }
  let toque = null;
  function tap(x, y) {
    const t = performance.now(), dois = !!toque && t - toque.t < 500 && Math.hypot(x - toque.x, y - toque.y) < 8;
    toque = dois ? null : { t, x, y };   // o terceiro clique começa a conta de novo
    return dois ? 'double' : 'click';
  }
  g.ArmesCursor = { create, burst, tap, FROM_CSS, states: Object.keys(S) };
})(window);
