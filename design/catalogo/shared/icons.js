/* Armes: conjunto de ícones PREENCHIDOS e arredondados (decisão do Breno, refs 17 e 19).
   SVG 24×24, fill="currentColor", desenhados à mão sobre uma malha com 2 px de margem.
   Regras de desenho: massa visual parecida entre ícones, centro nunca vazado (detalhes são recortes
   pequenos dentro de uma forma sólida), cantos e pontas suaves (raio ≥ 1 em quase tudo),
   traços grossos (2,6 a 3,4) só onde a forma é uma linha de verdade (check, X, setas, clipe).

   API:
     ArmesIcons.svg(name, {size = 20, cls})  → string SVG
     ArmesIcons.mount(root = document)       → troca <i data-icon="nome" data-size="20"> por SVG
     ArmesIcons.names                        → todos os nomes
     ArmesIcons.groups                       → nomes por grupo (para o catálogo)
   O ícone `color` aceita a variável CSS --c (cor da amostra). */
(function (global) {
  "use strict";

  /* ── ferramentas de geometria ── */
  const f = (n) => +n.toFixed(2);
  const pt = (p) => f(p[0]) + " " + f(p[1]);

  /* Polígono com cantos suaves (curva quadrática por vértice). r: número ou lista por vértice. */
  function poly(pts, r) {
    const n = pts.length;
    let d = "";
    for (let i = 0; i < n; i++) {
      const P = pts[(i - 1 + n) % n], V = pts[i], N = pts[(i + 1) % n];
      const rv = Array.isArray(r) ? r[i] : r;
      const l1 = Math.hypot(P[0] - V[0], P[1] - V[1]);
      const l2 = Math.hypot(N[0] - V[0], N[1] - V[1]);
      const dd = Math.min(rv, l1 / 2, l2 / 2);
      const a = [V[0] + (P[0] - V[0]) / l1 * dd, V[1] + (P[1] - V[1]) / l1 * dd];
      const b = [V[0] + (N[0] - V[0]) / l2 * dd, V[1] + (N[1] - V[1]) / l2 * dd];
      d += (i ? "L" : "M") + pt(a) + "Q" + pt(V) + " " + pt(b);
    }
    return d + "Z";
  }
  /* Retângulo arredondado. */
  function rr(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    return `M${f(x + r)} ${f(y)}H${f(x + w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w)} ${f(y + r)}V${f(y + h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w - r)} ${f(y + h)}H${f(x + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + h - r)}V${f(y + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)}Z`;
  }
  const circ = (cx, cy, r) => `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
  /* Polilinha engrossada vira polígono (para recortes com ponta redonda: check, setas). */
  function thick(pts, w) {
    const t = w / 2, L = [], R = [], n = pts.length;
    const nrm = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return [-dy / l, dx / l]; };
    for (let i = 0; i < n; i++) {
      let m;
      if (i === 0) m = nrm(pts[0], pts[1]);
      else if (i === n - 1) m = nrm(pts[n - 2], pts[n - 1]);
      else {
        const a = nrm(pts[i - 1], pts[i]), b = nrm(pts[i], pts[i + 1]);
        const s = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(s[0], s[1]);
        const u = [s[0] / l, s[1] / l], k = 1 / (u[0] * a[0] + u[1] * a[1]);
        m = [u[0] * k, u[1] * k];
      }
      L.push([pts[i][0] + m[0] * t, pts[i][1] + m[1] * t]);
      R.push([pts[i][0] - m[0] * t, pts[i][1] - m[1] * t]);
    }
    return poly(L.concat(R.reverse()), t * 0.92);
  }
  /* Cruz (+) como um polígono só; com ang=45 vira X. */
  function cross(cx, cy, h, w, ang) {
    const t = w / 2;
    const base = [[-t, -h], [t, -h], [t, -t], [h, -t], [h, t], [t, t], [t, h], [-t, h], [-t, t], [-h, t], [-h, -t], [-t, -t]];
    const c = Math.cos((ang || 0) * Math.PI / 180), s = Math.sin((ang || 0) * Math.PI / 180);
    return poly(base.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]), t * 0.9);
  }

  /* ── elementos SVG ── */
  const p = (d, x) => `<path d="${d}"${x ? " " + x : ""}/>`;
  const ev = (...ds) => `<path fill-rule="evenodd" d="${ds.join("")}"/>`;
  const s = (d, w) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w || 2.8}" stroke-linecap="round" stroke-linejoin="round"/>`;
  /* contorno fino na mesma cor só para arredondar pontas de formas pontudas */
  const soft = (d, w) => `<path d="${d}" stroke="currentColor" stroke-width="${w || 1.2}" stroke-linejoin="round"/>`;
  const g = (rot, cx, cy, inner) => `<g transform="rotate(${rot} ${cx} ${cy})">${inner}</g>`;
  const arc = (cx, cy, r, a0, a1) => {
    const A = (a) => [cx + r * Math.cos(a * Math.PI / 180), cy + r * Math.sin(a * Math.PI / 180)];
    return [A(a0), A(a1)];
  };

  function gearPath() {
    const pts = [], rad = (a) => a * Math.PI / 180;
    for (let k = 0; k < 8; k++) {
      [[7.7, -12], [10.2, -7.5], [10.2, 7.5], [7.7, 12]].forEach(([r, o]) => {
        const a = rad(k * 45 + o);
        pts.push([12 + r * Math.sin(a), 12 - r * Math.cos(a)]);
      });
    }
    return ev(poly(pts, 0.85), circ(12, 12, 3.1));
  }
  function sunRays() {
    let o = "";
    for (let k = 0; k < 8; k++) o += g(k * 45, 12, 12, p(rr(10.9, 1.6, 2.2, 3.6, 1.1)));
    return o;
  }
  /* seta circular do "retry" */
  function retry() {
    const c = [12, 12], r = 7.4;
    const a1 = -48;
    const [, end] = arc(c[0], c[1], r, 0, a1);
    const ang = a1 * Math.PI / 180;
    const tan = [-Math.sin(ang), Math.cos(ang)];
    const nor = [Math.cos(ang), Math.sin(ang)];
    const tip = [end[0] + tan[0] * 4.4, end[1] + tan[1] * 4.4];
    const b1 = [end[0] + nor[0] * 3.6 - tan[0] * 0.6, end[1] + nor[1] * 3.6 - tan[1] * 0.6];
    const b2 = [end[0] - nor[0] * 3.6 - tan[0] * 0.6, end[1] - nor[1] * 3.6 - tan[1] * 0.6];
    return s(`M${f(c[0] + r)} 12A${r} ${r} 0 1 1 ${pt(end)}`, 2.8) + p(poly([tip, b1, b2], 1.2));
  }
  const stRing = (w) => `<circle cx="12" cy="12" r="9.3" fill="none" stroke="currentColor" stroke-width="${w || 2.2}"/>`;

  /* ── os ícones ── */
  const I = {
    /* ferramentas */
    select: p(poly([[6, 3.6], [6, 18.4], [9.9, 14.9], [12.5, 20.7], [15.6, 19.3], [13, 13.8], [18.4, 13.4]], [1.6, 1.4, 1, 1.4, 1.4, 1, 1.6])),
    hand: p(rr(6.2, 7.2, 2.9, 9, 1.45)) + p(rr(9.3, 3.8, 2.9, 11, 1.45)) + p(rr(12.4, 4.6, 2.9, 10.4, 1.45)) + p(rr(15.5, 7, 2.9, 8.6, 1.45)) +
      p(rr(5.2, 11, 13.9, 8.8, 4.4)) + g(-38, 6, 14.5, p(rr(2.2, 11.6, 4.6, 8.6, 2.3))),
    pencil: g(45, 12, 12, p(rr(9.4, 2, 5.2, 3.8, 1.7)) + p(rr(9.4, 6.8, 5.2, 8.8, 1.1)) + p(poly([[9.4, 16.6], [14.6, 16.6], [12, 22]], [0.8, 0.8, 1.1]))),
    brush: g(40, 12, 12, p("M12 1.8C15.8 1.8 17.6 5 16.9 9.2H7.1C6.4 5 8.2 1.8 12 1.8Z") + p(rr(7.1, 10.2, 9.8, 3.2, 1.2)) + p(rr(10.1, 14.4, 3.8, 7.8, 1.9))),
    eraser: g(-45, 11.5, 10.5, p(rr(2.4, 6.2, 9.8, 8.6, 2.8)) + p(rr(13.6, 6.2, 8, 8.6, 2.8))) + p(rr(13.4, 19.7, 8, 2, 1)),
    bucket: g(-38, 10, 11, p(poly([[3.4, 8.8], [16.6, 8.8], [15.2, 20], [4.8, 20]], [1.6, 1.6, 2.6, 2.6])) + p(rr(2.8, 6.4, 14.4, 2.4, 1.2))) +
      p("M19.2 12.6C19.2 12.6 16.4 15.9 16.4 18A2.8 2.8 0 0 0 22 18C22 15.9 19.2 12.6 19.2 12.6Z"),
    "shape-rect": p(rr(3.2, 4.6, 17.6, 14.8, 4)),
    "shape-ellipse": p("M12 4.6c5.5 0 9.4 3.1 9.4 7.4s-3.9 7.4-9.4 7.4S2.6 16.3 2.6 12 6.5 4.6 12 4.6Z"),
    "shape-diamond": p(poly([[12, 2.6], [21.4, 12], [12, 21.4], [2.6, 12]], 2.8)),
    "shape-line": s("M5.6 18.4L18.4 5.6", 3.6) + p(circ(5.4, 18.6, 2.6)) + p(circ(18.6, 5.4, 2.6)),
    "shape-arrow": s("M5.6 18.4L15.8 8.2", 3.4) + p(poly([[9.4, 4.4], [19.6, 4.4], [19.6, 14.6]], 1.5)),
    "stroke-width": p(rr(3, 3.6, 18, 2, 1)) + p(rr(3, 8.7, 18, 3.4, 1.7)) + p(rr(3, 15, 18, 5.2, 2.6)),
    "corner-radius": p(`M3.6 12.4A8.8 8.8 0 0 1 12.4 3.6H18.2Q20.4 3.6 20.4 5.8V18.2Q20.4 20.4 18.2 20.4H5.8Q3.6 20.4 3.6 18.2Z`),
    color: `<path d="${rr(3, 3, 18, 18, 6.2)}" style="fill:var(--c,currentColor)"/>`,
    /* conteúdo */
    note: ev(poly([[3.4, 3.2], [20.6, 3.2], [20.6, 12.8], [13.8, 12.8], [13.8, 20.8], [3.4, 20.8]], [3.2, 3.2, 1, 1.2, 1.4, 3.2]), rr(6.6, 7, 10.8, 1.9, 0.95), rr(6.6, 11, 4.8, 1.9, 0.95)) +
      p(poly([[16, 15.2], [20.6, 15.2], [16, 19.8]], [0.8, 1, 1])),
    /* image: moldura em anel, sol e montanhas sólidos dentro */
    image: ev(rr(2.6, 4, 18.8, 16, 3.8), rr(4.9, 6.3, 14.2, 11.4, 1.8)) + p(circ(9, 10.2, 1.9)) +
      p(poly([[6.2, 17.7], [10.4, 12], [13.1, 15.2], [15.1, 12.9], [17.8, 17.7]], [1, 1.4, 1, 1.4, 1])),
    /* pasta: aba separada do corpo por uma fresta */
    folder: p(poly([[3, 8.4], [3, 5.6], [10.4, 5.6], [12.8, 8.4]], [1.6, 2, 1.2, 1.2]).replace(/Z$/, "Z")) + p(rr(3, 9.6, 18, 10.8, 3.2)),
    /* arquivo: folha em pé com canto dobrado e linhas */
    file: ev(poly([[5.4, 2.6], [13.4, 2.6], [18.6, 7.8], [18.6, 21.4], [5.4, 21.4]], [2.6, 1, 1, 2.6, 2.6]),
      thick([[13.2, 3.9], [13.2, 8], [17.3, 8]], 1.5), rr(8.2, 12.1, 7.6, 1.8, 0.9), rr(8.2, 15.4, 7.6, 1.8, 0.9), rr(8.2, 18.5, 4.6, 1.8, 0.9)),
    /* link: duas argolas encaixadas na diagonal */
    link: g(-45, 9.3, 14.7, ev(rr(3.8, 11.3, 11, 6.8, 3.4), rr(5.9, 13.6, 6.8, 2.2, 1.1))) + g(-45, 14.7, 9.3, ev(rr(9.2, 5.9, 11, 6.8, 3.4), rr(11.3, 8.2, 6.8, 2.2, 1.1))),
    text: p(rr(4, 4.4, 16, 3.8, 1.9)) + p(rr(10.1, 4.4, 3.8, 15.6, 1.9)),
    list: p(circ(5.2, 6.6, 1.9)) + p(circ(5.2, 12, 1.9)) + p(circ(5.2, 17.4, 1.9)) + p(rr(9.4, 5.1, 11.6, 3, 1.5)) + p(rr(9.4, 10.5, 11.6, 3, 1.5)) + p(rr(9.4, 15.9, 11.6, 3, 1.5)),
    undo: s("M8.6 9.4H14.2A4.9 4.9 0 0 1 14.2 19.2H8.8", 3) + p(poly([[2.8, 9.4], [9.2, 4], [9.2, 14.8]], 1.5)),
    redo: `<g transform="matrix(-1 0 0 1 24 0)">${s("M8.6 9.4H14.2A4.9 4.9 0 0 1 14.2 19.2H8.8", 3) + p(poly([[2.8, 9.4], [9.2, 4], [9.2, 14.8]], 1.5))}</g>`,
    close: s("M6.2 6.2L17.8 17.8M17.8 6.2L6.2 17.8", 3.2),
    check: s("M5 12.8L9.8 17.6L19 7", 3.4),
    plus: s("M12 4.8V19.2M4.8 12H19.2", 3.2),
    minus: s("M5 12H19", 3.2),
    search: ev(circ(10.4, 10.4, 7.6), circ(7.9, 7.9, 1.3)) + s("M16.4 16.4L20.2 20.2", 3.4),
    more: p(circ(5.6, 12, 2.1)) + p(circ(12, 12, 2.1)) + p(circ(18.4, 12, 2.1)),
    chat: ev(rr(2.8, 3.4, 18.4, 14.2, 5.4), rr(7, 8.2, 10, 1.9, 0.95), rr(7, 11.7, 6, 1.9, 0.95)) + p(poly([[6.4, 15], [6.4, 21], [12.4, 15.4]], [1, 1.2, 1])),
    send: ev(poly([[3.4, 4.4], [21, 12], [3.4, 19.6], [6.2, 12]], [1.6, 1.6, 1.6, 1.4]), rr(7.6, 11.1, 7, 1.8, 0.9)),
    attach: s("M15.6 6.4L8.6 13.4A2.4 2.4 0 0 0 12 16.8L18 10.8A4.6 4.6 0 0 0 11.4 4.3L5.3 10.4A7 7 0 0 0 15.2 20.3L19.4 16.1", 2.6),
    /* interface */
    sun: p(circ(12, 12, 5)) + sunRays(),
    moon: p("M20.4 14.6A8.6 8.6 0 0 1 9.4 3.6A8.8 8.8 0 1 0 20.4 14.6Z", 'stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"'),
    settings: gearPath(),
    project: p(poly([[12, 2.8], [21.4, 8], [12, 13.2], [2.6, 8]], 1.8)) + s("M4.4 12.6L12 16.8L19.6 12.6", 2.6) + s("M4.4 16.6L12 20.8L19.6 16.6", 2.6),
    bench: p(rr(3.2, 12.4, 4.6, 7.6, 1.8)) + p(rr(9.7, 7.6, 4.6, 12.4, 1.8)) + p(rr(16.2, 3.4, 4.6, 16.6, 1.8)) + p(rr(2.4, 20.6, 19.2, 1.6, 0.8)),
    agent: ev(rr(3.2, 6.8, 17.6, 14, 6.6), rr(7.6, 11.4, 2.3, 3.8, 1.15), rr(14.1, 11.4, 2.3, 3.8, 1.15)) + p(rr(10.9, 2.4, 2.2, 5, 1.1)) + p(circ(12, 3.5, 1.9)),
    bell: p("M12 2.8C8.3 2.8 6 5.6 6 9.2V12.4C6 14.3 5.2 15.4 4.2 16.4Q3.2 17.4 4.4 18.1H19.6Q20.8 17.4 19.8 16.4C18.8 15.4 18 14.3 18 12.4V9.2C18 5.6 15.7 2.8 12 2.8Z") + p("M9.4 19.6H14.6Q14.2 21.9 12 21.9Q9.8 21.9 9.4 19.6Z"),
    clock: ev(circ(12, 13.4, 8.4), poly([[11, 8.6], [13, 8.6], [13, 12.4], [15.8, 12.4], [15.8, 14.4], [11, 14.4]], 0.9)) + p(rr(9.6, 2.4, 4.8, 2.6, 1.3)),
    play: p(poly([[7, 4.4], [19.6, 12], [7, 19.6]], 2.4)),
    pause: p(rr(5.8, 4.4, 4.2, 15.2, 1.9)) + p(rr(14, 4.4, 4.2, 15.2, 1.9)),
    stop: p(rr(5.2, 5.2, 13.6, 13.6, 3.4)),
    retry: retry(),
    warning: ev(poly([[12, 2.6], [22, 19.8], [2, 19.8]], [3.4, 3.4, 3.4]), rr(10.8, 8.8, 2.4, 5.6, 1.2), circ(12, 16.9, 1.3)),
    info: ev(circ(12, 12, 9.6), circ(12, 7.9, 1.3), rr(10.9, 10.6, 2.2, 6.6, 1.1)),
    "arrow-up-right": s("M7 17L16.6 7.4", 3.1) + s("M9.2 6.8H17.2V14.8", 3.1),
    "chevron-down": s("M6 9.4L12 15.4L18 9.4", 3.2),
    "chevron-up": s("M6 14.6L12 8.6L18 14.6", 3.2),
    "chevron-left": s("M14.6 6L8.6 12L14.6 18", 3.2),
    "chevron-right": s("M9.4 6L15.4 12L9.4 18", 3.2),
    trash: ev(`M5.6 9.6H18.4L17.5 19.2Q17.3 21.2 15.3 21.2H8.7Q6.7 21.2 6.5 19.2Z`, rr(9.4, 12.2, 1.7, 6, 0.85), rr(12.9, 12.2, 1.7, 6, 0.85)) +
      p(rr(3.2, 5.6, 17.6, 2.8, 1.4)) + p(rr(8.8, 2.6, 6.4, 3.6, 1.6)),
    copy: p(poly([[8.6, 2.8], [20.6, 2.8], [20.6, 16.8], [17.2, 16.8], [17.2, 5.8], [8.6, 5.8]], [3, 3, 3, 1, 1.2, 1.2]).replace(/Z$/, "Z")) + p(rr(3.4, 7.6, 12.6, 13.8, 3.2)),
    lock: ev(rr(4.4, 10.4, 15.2, 11.2, 3.6), `M12 13.2A1.9 1.9 0 0 1 12.9 16.7V18.1Q12.9 18.9 12 18.9Q11.1 18.9 11.1 18.1V16.7A1.9 1.9 0 0 1 12 13.2Z`) + s("M8 10.4V8A4 4 0 0 1 16 8V10.4", 2.7),
    unlock: ev(rr(4.4, 10.4, 15.2, 11.2, 3.6), `M12 13.2A1.9 1.9 0 0 1 12.9 16.7V18.1Q12.9 18.9 12 18.9Q11.1 18.9 11.1 18.1V16.7A1.9 1.9 0 0 1 12 13.2Z`) + s("M8 10.4V7.6A4 4 0 0 1 15.6 6", 2.7),
    expand: s("M18.6 5.4L13.2 10.8", 3) + p(poly([[20.6, 3.4], [20.6, 10.8], [13.2, 3.4]], 1.5)) + s("M5.4 18.6L10.8 13.2", 3) + p(poly([[3.4, 20.6], [3.4, 13.2], [10.8, 20.6]], 1.5)),
    "zoom-in": ev(circ(10.4, 10.4, 7.6), cross(10.4, 10.4, 3.6, 2.1, 0)) + s("M16.4 16.4L20.2 20.2", 3.4),
    "zoom-out": ev(circ(10.4, 10.4, 7.6), rr(6.8, 9.35, 7.2, 2.1, 1.05)) + s("M16.4 16.4L20.2 20.2", 3.4),
    fit: s("M3.8 8.6V6.2A2.4 2.4 0 0 1 6.2 3.8H8.6", 2.8) + s("M15.4 3.8H17.8A2.4 2.4 0 0 1 20.2 6.2V8.6", 2.8) + s("M20.2 15.4V17.8A2.4 2.4 0 0 1 17.8 20.2H15.4", 2.8) + s("M8.6 20.2H6.2A2.4 2.4 0 0 1 3.8 17.8V15.4", 2.8) + p(rr(8.4, 8.4, 7.2, 7.2, 2.2)),
    eye: ev("M2.4 12Q7 4.8 12 4.8T21.6 12Q17 19.2 12 19.2T2.4 12Z", circ(12, 12, 3.7)) + p(circ(12, 12, 1.7)),
    code: s("M8.4 7L3.6 12L8.4 17", 2.9) + s("M15.6 7L20.4 12L15.6 17", 2.9) + s("M13.6 5L10.4 19", 2.9),
    database: ev("M3.4 6.2A8.6 3.6 0 0 1 20.6 6.2V17.8A8.6 3.6 0 0 1 3.4 17.8Z",
      "M3.4 8.6Q12 13.2 20.6 8.6V10.1Q12 14.7 3.4 10.1Z", "M3.4 12.9Q12 17.5 20.6 12.9V14.4Q12 19 3.4 14.4Z"),
    api: s("M9 4.4Q6.4 4.4 6.4 7V9.6Q6.4 12 4 12Q6.4 12 6.4 14.4V17Q6.4 19.6 9 19.6", 2.7) + s("M15 4.4Q17.6 4.4 17.6 7V9.6Q17.6 12 20 12Q17.6 12 17.6 14.4V17Q17.6 19.6 15 19.6", 2.7) + p(circ(12, 12, 1.9)),
    server: ev(rr(3.2, 3.2, 17.6, 7.6, 3), rr(6.4, 6, 5.4, 2, 1), circ(16.4, 7, 1.15)) + ev(rr(3.2, 13.2, 17.6, 7.6, 3), rr(6.4, 16, 5.4, 2, 1), circ(16.4, 17, 1.15)),
    cloud: p("M7.4 19.6A4.8 4.8 0 0 1 6.4 10.1A6.4 6.4 0 0 1 18.4 9A5.3 5.3 0 0 1 17.3 19.6Z", 'stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"'),
    monitor: p(rr(2.6, 3.4, 18.8, 13, 3.4)) + p(rr(10.4, 15.6, 3.2, 4, 0.8)) + p(rr(6.8, 18.8, 10.4, 2.6, 1.3)),
    layout: ev(rr(3, 3.6, 18, 16.8, 4), rr(3, 8.6, 18, 1.7, 0.1), rr(8.8, 10.3, 1.7, 10.1, 0.1)),
    sidebar: ev(rr(3, 3.6, 18, 16.8, 4), rr(8.6, 3.6, 1.8, 16.8, 0.1)),
    calendar: ev(rr(3.4, 5, 17.2, 16, 4), rr(3.4, 9.6, 17.2, 1.6, 0.1), rr(7, 13.2, 2.6, 2.6, 0.9), rr(10.7, 13.2, 2.6, 2.6, 0.9), rr(14.4, 13.2, 2.6, 2.6, 0.9), rr(7, 17, 2.6, 2.4, 0.9), rr(10.7, 17, 2.6, 2.4, 0.9)) +
      p(rr(7.2, 2.4, 2.4, 4.4, 1.2)) + p(rr(14.4, 2.4, 2.4, 4.4, 1.2)),
    user: p(circ(12, 7.8, 4.4)) + p("M4.2 20Q4.2 13.8 12 13.8T19.8 20Q19.8 21.4 18.4 21.4H5.6Q4.2 21.4 4.2 20Z"),
    inbox: ev("M2.8 13.4L5.6 5.6Q6.2 3.8 8.1 3.8H15.9Q17.8 3.8 18.4 5.6L21.2 13.4V17.6Q21.2 20.4 18.4 20.4H5.6Q2.8 20.4 2.8 17.6Z",
      "M2.8 13.4H8.4Q9.1 13.4 9.4 14Q10.2 15.6 12 15.6T14.6 14Q14.9 13.4 15.6 13.4H21.2V15.2H16.1Q15.8 15.2 15.6 15.6Q14.6 17.8 12 17.8T8.4 15.6Q8.2 15.2 7.9 15.2H2.8Z"),
    bookmark: p("M6.8 3.2H17.2Q19 3.2 19 5V20.1Q19 21.1 18.1 20.6L12 17L5.9 20.6Q5 21.1 5 20.1V5Q5 3.2 6.8 3.2Z"),
    sparkle: p("M10.2 2.6Q11 9.4 17.8 10.2Q11 11 10.2 17.8Q9.4 11 2.6 10.2Q9.4 9.4 10.2 2.6Z", 'stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"') +
      p("M18.2 12.4Q18.6 16 22 16.4Q18.6 16.8 18.2 20.4Q17.8 16.8 14.4 16.4Q17.8 16 18.2 12.4Z", 'stroke="currentColor" stroke-width="1" stroke-linejoin="round"'),
    /* estados */
    "st-draft": `<circle cx="12" cy="12" r="8.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1.4 4.54" transform="rotate(-86 12 12)"/>`,
    "st-running": stRing() + p("M12 5.5A6.5 6.5 0 0 1 12 18.5Z", 'stroke="currentColor" stroke-width="1" stroke-linejoin="round"'),
    "st-review": stRing() + p("M12 12V5.5A6.5 6.5 0 1 1 5.5 12Z", 'stroke="currentColor" stroke-width="1" stroke-linejoin="round"'),
    "st-done": ev(circ(12, 12, 10.2), thick([[7.2, 12.4], [10.6, 15.8], [16.9, 8.6]], 2.5)),
    "st-error": ev(circ(12, 12, 10.2), cross(12, 12, 4.4, 2.3, 45)),
    "st-paused": ev(circ(12, 12, 10.2), rr(8.2, 7.8, 2.6, 8.4, 1.3), rr(13.2, 7.8, 2.6, 8.4, 1.3)),
    "st-waiting": ev(circ(12, 12, 10.2), poly([[11, 6.4], [13, 6.4], [13, 11], [16.8, 11], [16.8, 13], [11, 13]], 1)),
    "st-skipped": ev(circ(12, 12, 10.2), poly([[8, 7.8], [13.4, 12], [8, 16.2]], 1), rr(14.4, 8, 2, 8, 1)),
  };

  const groups = {
    "Ferramentas": ["select", "hand", "pencil", "brush", "eraser", "bucket"],
    "Formas e propriedades": ["shape-rect", "shape-ellipse", "shape-diamond", "shape-line", "shape-arrow", "stroke-width", "corner-radius", "color"],
    "Conteúdo": ["note", "image", "folder", "file", "link", "text", "list", "code", "database", "api", "server", "cloud", "monitor", "layout", "sidebar", "calendar", "user", "inbox", "bookmark", "sparkle"],
    "Ação": ["undo", "redo", "close", "check", "plus", "minus", "search", "more", "chat", "send", "attach", "play", "pause", "stop", "retry", "trash", "copy", "expand", "zoom-in", "zoom-out", "fit", "eye", "lock", "unlock"],
    "Interface": ["sun", "moon", "settings", "project", "bench", "agent", "bell", "clock", "warning", "info", "arrow-up-right", "chevron-down", "chevron-up", "chevron-left", "chevron-right"],
    "Estado": ["st-draft", "st-running", "st-review", "st-done", "st-error", "st-paused", "st-waiting", "st-skipped"],
  };

  function svg(name, opts) {
    const o = opts || {};
    const body = I[name];
    if (!body) return "";
    const size = o.size || 20;
    return `<svg class="armes-icon${o.cls ? " " + o.cls : ""}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" data-icon-name="${name}">${body}</svg>`;
  }
  function mount(root) {
    (root || document).querySelectorAll("i[data-icon]").forEach((el) => {
      const html = svg(el.dataset.icon, { size: +el.dataset.size || 20, cls: el.dataset.cls || el.className });
      if (!html) return;
      el.insertAdjacentHTML("afterend", html);
      el.remove();
    });
  }

  global.ArmesIcons = { svg, mount, names: Object.keys(I), groups };
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => mount());
    else mount();
  }
})(typeof window !== "undefined" ? window : globalThis);
