/* Armes: motor "buraco negro" (partículas sob gravidade). Reutilizável.
   Gesto-assinatura: overshoot e deformação permitidos só aqui.

   ArmesBlackhole.create({ panel, source, items, hole, vertices, radius, startOpen, skin, params, onState, onFrame })
     panel   elemento animado, já na geometria FINAL (sem transform). Fica com clip-path durante o movimento.
     source  elemento que é o buraco (ícone, pílula, input). Centro = atrator, a menos que `hole()` devolva {x,y} (viewport).
     items   array, NodeList ou função () => elementos filhos. Cada um é uma partícula (translate + escala + alongamento).
     vertices número de vértices do contorno (40 a 80). radius raio dos cantos do contorno (número ou função).
     skin    { fill, shadow } CSS do "corpo" desenhado em SVG durante o movimento (false = sem corpo).
     params  { k, eps, drag, swirl, capture, stiffness, zeta, kick, itemStiffness, timeScale }
   Retorna { open(), close(), toggle(), isOpen, mode, setParams(p), params, refresh(), destroy() }.

   Física:
     fechar: a = k / (d^2 + eps^2) em direção ao buraco (+ componente tangencial = swirl * a, + arrasto -drag*v).
             Quem está perto é puxado primeiro e mais forte; quem está longe começa devagar e acelera ao chegar.
     abrir:  partículas saem do buraco com impulso (kick) e vão para a posição final por mola subamortecida
             (stiffness, zeta); vértices fora do eixo buraco→centro têm mola mais mole, então a forma começa fio e se desdobra.
     interrupção: posição e velocidade de cada partícula são mantidas; só muda a lei de força. */
(function (global) {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let styled = false;
  function injectStyle() {
    if (styled) return; styled = true;
    const st = document.createElement("style");
    st.textContent =
      '[data-bh="moving"]{background:transparent!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;overflow:visible!important}' +
      '[data-bh="moving"] *{overflow:visible!important}' +
      '[data-bh="closed"]{visibility:hidden!important;pointer-events:none!important}' +
      ".bh-skin{position:absolute;pointer-events:none;overflow:visible}";
    document.head.appendChild(st);
  }

  function perimeter(w, h, r, n) {
    r = Math.min(r, w / 2, h / 2);
    const sx = Math.max(0, w - 2 * r), sy = Math.max(0, h - 2 * r), arc = Math.PI * r / 2;
    const segs = [sx, arc, sy, arc, sx, arc, sy, arc];
    const L = segs.reduce((a, b) => a + b, 0), pts = [];
    for (let i = 0; i < n; i++) {
      let s = (i + 0.5) * L / n, k = 0;
      while (k < 7 && s > segs[k]) { s -= segs[k]; k++; }
      let x, y, a;
      switch (k) {
        case 0: x = r + s; y = 0; break;
        case 1: a = -Math.PI / 2 + s / r; x = w - r + Math.cos(a) * r; y = r + Math.sin(a) * r; break;
        case 2: x = w; y = r + s; break;
        case 3: a = s / r; x = w - r + Math.cos(a) * r; y = h - r + Math.sin(a) * r; break;
        case 4: x = w - r - s; y = h; break;
        case 5: a = Math.PI / 2 + s / r; x = r + Math.cos(a) * r; y = h - r + Math.sin(a) * r; break;
        case 6: x = 0; y = h - r - s; break;
        default: a = Math.PI + s / r; x = r + Math.cos(a) * r; y = r + Math.sin(a) * r;
      }
      pts.push([x, y]);
    }
    return pts;
  }
  function pathOf(P) { // spline Catmull-Rom fechada -> bézier
    const n = P.length; let d = "";
    for (let i = 0; i < n; i++) {
      const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
      if (i === 0) d += "M" + p1.x.toFixed(1) + " " + p1.y.toFixed(1);
      d += "C" + (p1.x + (p2.x - p0.x) / 6).toFixed(1) + " " + (p1.y + (p2.y - p0.y) / 6).toFixed(1) + " " +
        (p2.x - (p3.x - p1.x) / 6).toFixed(1) + " " + (p2.y - (p3.y - p1.y) / 6).toFixed(1) + " " + p2.x.toFixed(1) + " " + p2.y.toFixed(1);
    }
    return d + "Z";
  }

  function create(opts) {
    const o = Object.assign({ vertices: 64, radius: 24, items: null, startOpen: true, skin: {} }, opts);
    const P = Object.assign({ k: 8e8, eps: 260, drag: 1.0, swirl: 0.1, capture: 14, stiffness: 70, zeta: 0.38, kick: 1100, itemStiffness: 80, timeScale: 1 }, o.params);
    injectStyle();
    const panel = o.panel, source = o.source, reduce = () => global.ArmesMotion && global.ArmesMotion.reduce();
    let skin = null, skinPath = null;
    if (o.skin !== false) {
      skin = document.createElementNS(NS, "svg"); skin.classList.add("bh-skin"); skin.setAttribute("aria-hidden", "true");
      skinPath = document.createElementNS(NS, "path"); skin.appendChild(skinPath);
      skinPath.style.fill = o.skin.fill || "var(--surface)";
      skin.style.filter = o.skin.shadow || "drop-shadow(0 14px 28px color-mix(in srgb, var(--agent-ink) 22%, transparent)) drop-shadow(0 2px 4px color-mix(in srgb, var(--agent-ink) 10%, transparent))";
      skin.style.display = "none";
      panel.parentNode.insertBefore(skin, panel);
    }
    let mode = o.startOpen ? "open" : "closed", W = 0, H = 0, hole = { x: 0, y: 0 }, verts = [], items = [], raf = 0, last = 0, started = false;
    const byEl = new Map();
    panel.dataset.bh = mode;

    function itemEls() { const it = typeof o.items === "function" ? o.items() : o.items; return it ? [...it] : []; }
    function measure() {
      const pr = panel.getBoundingClientRect(); W = panel.offsetWidth; H = panel.offsetHeight;
      if (skin) {
        skin.style.left = panel.offsetLeft + "px"; skin.style.top = panel.offsetTop + "px"; skin.style.width = W + "px"; skin.style.height = H + "px";
        const z = parseInt(getComputedStyle(panel).zIndex, 10); skin.style.zIndex = isNaN(z) ? 0 : z - 1;
      }
      const hv = o.hole ? o.hole() : (() => { const r = source.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })();
      hole = { x: hv.x - pr.left, y: hv.y - pr.top };
      const rad = typeof o.radius === "function" ? o.radius() : o.radius;
      const rest = perimeter(W, H, rad, o.vertices), fresh = verts.length !== rest.length;
      if (fresh) verts = rest.map(() => ({ x: 0, y: 0, vx: 0, vy: 0, ab: false, rx: 0, ry: 0, ks: P.stiffness }));
      rest.forEach((r, i) => {
        const v = verts[i]; v.rx = r[0]; v.ry = r[1];
        if (fresh) { if (mode === "open") { v.x = v.rx; v.y = v.ry; } else { v.x = hole.x; v.y = hole.y; v.ab = true; } }
      });
      const els = itemEls(), next = [];
      els.forEach((el) => {
        let p = byEl.get(el);
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2 - pr.left, cy = r.top + r.height / 2 - pr.top;
        if (!p) {
          p = { el, x: 0, y: 0, vx: 0, vy: 0, ab: false, rx: 0, ry: 0, ox: 0, oy: 0, ks: P.itemStiffness, d0: 1 };
          p.rx = cx; p.ry = cy;
          if (mode === "open") { p.x = cx; p.y = cy; } else { p.x = hole.x; p.y = hole.y; p.ab = true; }
          byEl.set(el, p);
        } else { p.rx = cx - p.ox; p.ry = cy - p.oy; }
        p.d0 = Math.max(30, Math.hypot(p.rx - hole.x, p.ry - hole.y));
        next.push(p);
      });
      items = next;
    }

    function releaseParticles() {
      const ux0 = W / 2 - hole.x, uy0 = H / 2 - hole.y, ul = Math.hypot(ux0, uy0) || 1, ux = ux0 / ul, uy = uy0 / ul;
      let maxLat = 1, maxD = 1;
      verts.forEach((v) => { maxLat = Math.max(maxLat, Math.abs((v.rx - hole.x) * uy - (v.ry - hole.y) * ux)); });
      items.forEach((p) => { maxD = Math.max(maxD, p.d0); });
      verts.forEach((v, i) => {
        const ln = Math.abs((v.rx - hole.x) * uy - (v.ry - hole.y) * ux) / maxLat;
        v.ks = P.stiffness * (1.7 - 1.0 * ln);
        if (v.ab || Math.hypot(v.x - hole.x, v.y - hole.y) < 24) { const dx = v.rx - hole.x, dy = v.ry - hole.y, dl = Math.hypot(dx, dy) || 1; const f = P.kick * (0.75 + 0.5 * ((i * 37) % 10) / 10); v.vx += dx / dl * f; v.vy += dy / dl * f; }
        v.ab = false;
      });
      items.forEach((p, i) => {
        p.ks = P.itemStiffness * (1.5 - 0.8 * p.d0 / maxD);
        if (p.ab || Math.hypot(p.x - hole.x, p.y - hole.y) < 24) { const dx = p.rx - hole.x, dy = p.ry - hole.y, dl = Math.hypot(dx, dy) || 1; const f = P.kick * (0.8 + 0.4 * ((i * 53) % 10) / 10); p.vx += dx / dl * f; p.vy += dy / dl * f; }
        p.ab = false;
      });
    }

    function step(h) {
      const all = verts.concat(items);
      if (mode === "closing") {
        const e2 = P.eps * P.eps;
        for (const p of all) {
          if (p.ab) continue;
          const dx = hole.x - p.x, dy = hole.y - p.y, d2 = dx * dx + dy * dy, d = Math.sqrt(d2);
          const cap = Math.max(P.capture, Math.hypot(p.vx, p.vy) * h * 1.6);
          if (d < cap) { p.x = hole.x; p.y = hole.y; p.vx = p.vy = 0; p.ab = true; continue; }
          const a = P.k / (d2 + e2), ux = dx / d, uy = dy / d, sw = P.swirl * d / (d + 120);
          p.vx += (a * (ux - sw * uy) - P.drag * p.vx) * h; p.vy += (a * (uy + sw * ux) - P.drag * p.vy) * h;
          // perto do buraco a velocidade tangencial é amortecida: a espiral fecha em vez de virar órbita
          const vr = p.vx * ux + p.vy * uy, tx = p.vx - vr * ux, ty = p.vy - vr * uy, dm = Math.min(1, h * 6 * (1 - d / (d + P.eps)));
          p.vx -= tx * dm; p.vy -= ty * dm;
          p.x += p.vx * h; p.y += p.vy * h;
        }
      } else {
        for (const p of all) {
          const s = p.ks, c = 2 * P.zeta * Math.sqrt(s);
          p.vx += (-s * (p.x - p.rx) - c * p.vx) * h; p.vy += (-s * (p.y - p.ry) - c * p.vy) * h;
          p.x += p.vx * h; p.y += p.vy * h;
        }
      }
    }

    let stats = { openness: 1, speed: 0 };
    function render() {
      const d = pathOf(verts);
      panel.style.clipPath = "path('" + d + "')";
      if (skinPath) skinPath.setAttribute("d", d);
      let sp = 0;
      for (const p of items) {
        const dxh = p.x - hole.x, dyh = p.y - hole.y, dist = Math.hypot(dxh, dyh), speed = Math.hypot(p.vx, p.vy);
        const rho = clamp(dist / p.d0, 0, 1.15), s = Math.pow(rho, 0.55);
        const st = clamp(speed / 2400, 0, 1), along = s * (1 + st), perp = s / (1 + st * 0.6);
        let ux = p.vx, uy = p.vy; const ul = Math.hypot(ux, uy);
        if (ul < 20) { ux = -dxh; uy = -dyh; const l2 = Math.hypot(ux, uy) || 1; ux /= l2; uy /= l2; } else { ux /= ul; uy /= ul; }
        const m11 = perp + (along - perp) * ux * ux, m12 = (along - perp) * ux * uy, m22 = perp + (along - perp) * uy * uy;
        p.ox = p.x - p.rx; p.oy = p.y - p.ry;
        p.el.style.transform = "matrix(" + m11.toFixed(4) + "," + m12.toFixed(4) + "," + m12.toFixed(4) + "," + m22.toFixed(4) + "," + p.ox.toFixed(2) + "," + p.oy.toFixed(2) + ")";
        p.el.style.opacity = clamp(rho * 2.2, 0, 1).toFixed(3);
        sp = Math.max(sp, speed);
      }
      let a = 0, b = 0;
      for (const v of verts) { a += Math.hypot(v.x - hole.x, v.y - hole.y); b += Math.hypot(v.rx - hole.x, v.ry - hole.y); v.vx || 0; sp = Math.max(sp, Math.hypot(v.vx, v.vy)); }
      stats = { openness: clamp(a / (b || 1), 0, 1.3), speed: sp };
      if (o.onFrame) o.onFrame(stats);
    }
    function settle(newMode) {
      mode = newMode; panel.style.clipPath = "";
      if (skin) skin.style.display = "none";
      items.forEach((p) => { p.el.style.transform = ""; p.el.style.opacity = ""; p.ox = p.oy = 0; if (newMode === "closed") { p.x = hole.x; p.y = hole.y; p.ab = true; p.el.style.opacity = ""; } });
      if (newMode === "open") { verts.forEach((v) => { v.x = v.rx; v.y = v.ry; v.vx = v.vy = 0; }); items.forEach((p) => { p.x = p.rx; p.y = p.ry; p.vx = p.vy = 0; }); }
      panel.dataset.bh = newMode;
      if (o.onFrame) o.onFrame({ openness: newMode === "open" ? 1 : 0, speed: 0 });
      if (o.onState) o.onState(newMode);
    }
    function frame(now) {
      const dt = Math.min((now - last) / 1000, 1 / 30); last = now;
      const n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt * P.timeScale / n;
      for (let i = 0; i < n; i++) step(h);
      render();
      const all = verts.concat(items);
      if (mode === "opening" && all.every((p) => Math.abs(p.x - p.rx) < 0.35 && Math.abs(p.y - p.ry) < 0.35 && Math.abs(p.vx) + Math.abs(p.vy) < 8)) { raf = 0; settle("open"); return; }
      if (mode === "closing" && all.every((p) => p.ab)) { raf = 0; settle("closed"); return; }
      raf = requestAnimationFrame(frame);
    }
    function go() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }

    function open() {
      if (mode === "open" || mode === "opening") return;
      if (reduce()) { panel.style.transition = "opacity 150ms"; panel.style.opacity = "0"; panel.dataset.bh = "open"; mode = "open"; requestAnimationFrame(() => { panel.style.opacity = "1"; }); if (o.onState) o.onState("open"); return; }
      measure(); releaseParticles();
      mode = "opening"; panel.dataset.bh = "moving"; panel.style.opacity = ""; panel.style.transition = "";
      if (skin) skin.style.display = "";
      if (o.onState) o.onState("opening");
      render(); go();
    }
    function close() {
      if (mode === "closed" || mode === "closing") return;
      if (reduce()) { panel.style.transition = "opacity 150ms"; panel.style.opacity = "0"; mode = "closed"; setTimeout(() => { panel.dataset.bh = "closed"; panel.style.opacity = ""; panel.style.transition = ""; }, 160); if (o.onState) o.onState("closed"); return; }
      measure(); verts.concat(items).forEach((p) => { p.ab = false; });
      mode = "closing"; panel.dataset.bh = "moving"; panel.style.opacity = ""; panel.style.transition = "";
      if (skin) skin.style.display = "";
      if (o.onState) o.onState("closing");
      render(); go();
    }
    const api = {
      open, close, toggle() { (mode === "open" || mode === "opening") ? close() : open(); },
      get isOpen() { return mode === "open" || mode === "opening"; }, get mode() { return mode; }, get stats() { return stats; },
      setParams(p) { Object.assign(P, p); }, get params() { return P; },
      refresh() { measure(); }, get debug() { return { verts, items, hole, W, H }; },
      destroy() { cancelAnimationFrame(raf); if (skin) skin.remove(); panel.style.clipPath = ""; delete panel.dataset.bh; },
    };
    measure();
    return api;
  }

  /* Campo de link: pílula flutuante; o botão "Adicionar" só existe com link válido e sai do input pelo lado direito. */
  function parseLink(v) {
    v = (v || "").trim(); if (!v || /\s/.test(v)) return null;
    let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : "https://" + v); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    if (!/^[^.]+\.[^.]{2,}/.test(u.hostname) && u.hostname !== "localhost") return null;
    return u;
  }
  function linkField(root, opts) {
    opts = opts || {};
    const input = root.querySelector("input"), pill = root.querySelector(".lf__pill") || input, add = root.querySelector(".lf__add");
    const bh = create({
      panel: add, source: pill, startOpen: false, vertices: 36,
      radius: () => add.offsetHeight / 2,
      hole: () => { const r = pill.getBoundingClientRect(); return { x: r.right - 30, y: r.top + r.height / 2 }; },
      skin: { fill: "var(--ink)", shadow: "drop-shadow(0 8px 16px color-mix(in srgb, var(--agent-ink) 22%, transparent))" },
      params: Object.assign({ k: 6e7, eps: 50, drag: 1.4, swirl: 0.3, capture: 5, stiffness: 140, zeta: 0.42, kick: 650, itemStiffness: 140 }, opts.params),
      items: () => add.querySelectorAll("span"),
      onState: (s) => { add.inert = !(s === "open" || s === "opening"); if (opts.onState) opts.onState(s); },
    });
    add.inert = true;
    const sync = () => { const ok = !!parseLink(input.value); root.dataset.valid = ok; if (ok) bh.open(); else bh.close(); };
    input.addEventListener("input", sync);
    const submit = () => { const u = parseLink(input.value); if (u && opts.onSubmit) { opts.onSubmit(u.href, u.hostname); input.value = ""; sync(); } };
    add.addEventListener("click", submit);
    const onKey = (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } };
    input.addEventListener("keydown", onKey);
    /* destroy(): tira os ouvintes e para a animação (o dono do campo vai embora da tela) */
    return { bh, input, parse: parseLink, reset() { input.value = ""; sync(); },
      destroy() { input.removeEventListener("input", sync); add.removeEventListener("click", submit); input.removeEventListener("keydown", onKey); bh.destroy(); } };
  }

  global.ArmesBlackhole = { create, linkField, parseLink };
})(window);
