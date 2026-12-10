/* Armes: kit de diagramas. A IA emite um JSON semântico (evento `diagram` / `graph`, propostos);
   este arquivo valida, faz auto-layout e desenha tudo em SVG. Vanilla, sem dependências. */
(function (global) {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const SQ3 = Math.sqrt(3) / 2;
  let UID = 0;
  /* os tokens de status/botão-ícone (shared/status.css) vivem em [data-scope]; espelha o tema da página */
  (function syncScope() {
    const r = document.documentElement, f = () => r.setAttribute("data-scope", r.getAttribute("data-theme") === "dark" ? "dark" : "light");
    f(); new MutationObserver(f).observe(r, { attributes: true, attributeFilter: ["data-theme"] });
  })();


  /* ───────── helpers de DOM ───────── */
  function el(tag, attrs) {
    const n = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) { const v = attrs[k]; if (v == null || v === false) continue; if (k === "text") n.textContent = v; else n.setAttribute(k, v); }
    for (let i = 2; i < arguments.length; i++) { const c = arguments[i]; if (Array.isArray(c)) c.forEach((x) => x && n.appendChild(x)); else if (c) n.appendChild(c); }
    return n;
  }
  function h(tag, attrs) {
    const n = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k]; if (v == null || v === false) continue;
      if (k === "text") n.textContent = v; else if (k === "html") n.innerHTML = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v);
    }
    for (let i = 2; i < arguments.length; i++) { const c = arguments[i]; if (Array.isArray(c)) c.forEach((x) => x && n.appendChild(x)); else if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); }
    return n;
  }
  const cv = document.createElement("canvas").getContext("2d");
  function fontOf(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "system-ui, sans-serif"; }
  function measure(text, size, weight, mono) {
    cv.font = (weight || 500) + " " + (size || 13) + "px " + (mono ? fontOf("--font-mono") : fontOf("--font-ui"));
    return cv.measureText(String(text)).width;
  }
  function fit(text, max, size, weight, mono) {
    text = String(text); if (measure(text, size, weight, mono) <= max) return text;
    while (text.length > 1 && measure(text + "…", size, weight, mono) > max) text = text.slice(0, -1);
    return text.trimEnd() + "…";
  }

  /* ───────── ícones: SEMPRE preenchidos, vindos de shared/icons.js (ArmesIcons) ─────────
     Os poucos que o catálogo ainda não tem (fluxo/paralelo/junção/bandeira) são desenhados aqui, também preenchidos. */
  const MAP = { x: "close", alert: "warning", replay: "retry", reset: "retry", loop: "retry", diamond: "shape-diamond", queue: "inbox", shield: "lock", subflow: "layout", board: "layout", gear: "settings", step: "play", dash: "minus", back: "chevron-left", gesture: "hand", cube: "project" };
  const R = (x, y, w, h, r) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '"/>';
  const EXTRA = {
    flag: R(4.6, 3, 2.8, 18, 1.4) + '<path d="M8.2 4.4h10.4c.8 0 1.2.8.8 1.5l-2 3.1 2 3.1c.4.7 0 1.5-.8 1.5H8.2z"/>',
    parallel: R(3, 4.6, 18, 3.8, 1.9) + R(3, 10.1, 18, 3.8, 1.9) + R(3, 15.6, 18, 3.8, 1.9),
    join: R(3, 4.6, 9, 3.8, 1.9) + R(3, 15.6, 9, 3.8, 1.9) + R(9.5, 10.1, 11.5, 3.8, 1.9) + '<path d="M9 6.5l4.2 4.2M9 17.5l4.2-4.2" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>',
  };
  /* ── gestos (ícones preenchidos originais, grade 24): mão de indicador + marca do movimento ── */
  const HAND = R(8.4, 2.4, 3.6, 10.8, 1.8) + R(5.2, 10, 13.2, 10.6, 4.4) + R(12, 8.2, 3.2, 6.6, 1.6) + R(15.2, 9, 3.2, 6.6, 1.6);
  const hand = (x, y, k) => '<g transform="translate(' + x + " " + y + ") scale(" + k + ')">' + HAND + "</g>";
  const ln = (d, w) => '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="' + (w || 1.9) + '" stroke-linecap="round" stroke-linejoin="round"/>';
  const tri = (d) => '<path d="' + d + '"/>';
  const rrP = (x, y, w, h, r) => "M" + (x + r) + " " + y + "h" + (w - 2 * r) + "a" + r + " " + r + " 0 0 1 " + r + " " + r + "v" + (h - 2 * r) + "a" + r + " " + r + " 0 0 1 " + -r + " " + r + "h" + -(w - 2 * r) + "a" + r + " " + r + " 0 0 1 " + -r + " " + -r + "v" + -(h - 2 * r) + "a" + r + " " + r + " 0 0 1 " + r + " " + -r + "z";
  const sqP = (x, y, w, h) => "M" + x + " " + y + "h" + w + "v" + h + "h" + -w + "z";
  const evenodd = (d) => '<path fill-rule="evenodd" d="' + d + '"/>';
  const keys = (() => { let d = ""; for (let i = 0; i < 5; i++) d += sqP(5 + i * 3.4, 8.4, 2.2, 2.2) + sqP(5 + i * 3.4, 11.6, 2.2, 2.2); return d + sqP(7.4, 15, 9.2, 1.8); })();
  const GEST = {
    tap: hand(3.5, 8.7, 0.72) + ln("M8.2 7.2a3.8 3.8 0 0 1 5.3 0") + ln("M5.2 4.4a8 8 0 0 1 11.3 0"),
    doubletap: hand(4.2, 10, 0.66) + ln("M8.6 8.4a3.2 3.2 0 0 1 4.6 0", 1.8) + ln("M6.4 6a6.4 6.4 0 0 1 9 0", 1.8) + ln("M4.2 3.6a9.6 9.6 0 0 1 13.4 0", 1.8),
    hold: hand(3.5, 8.9, 0.72) + '<path d="M10.85 3.2a4 4 0 1 1-.01 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-dasharray="3.2 2.4"/>',
    drag: hand(4.2, 10.2, 0.66) + ln("M6 6h12") + tri("M2.2 6l4.4-3.4v6.8z") + tri("M21.8 6l-4.4-3.4v6.8z"),
    "swipe-right": hand(1.4, 9.2, 0.7) + ln("M3 5h12.6") + tri("M22 5l-5.4-3.8v7.6z"),
    "swipe-left": hand(9.6, 9.2, 0.7) + ln("M21 5H8.4") + tri("M2 5l5.4-3.8v7.6z"),
    "swipe-up": hand(0.8, 8.4, 0.74) + ln("M19.4 21.4V9.6") + tri("M19.4 1.6l3.8 5.6h-7.6z"),
    "swipe-down": hand(0.8, 8.4, 0.74) + ln("M19.4 2.6v11.8") + tri("M19.4 22.4l3.8-5.6h-7.6z"),
    pinch: ln("M20.2 3.8L16 8", 3.4) + ln("M3.8 20.2L8 16", 3.4) + tri("M12.6 11.4l5.1-.9-4.2-4.2z") + tri("M11.4 12.6l-5.1.9 4.2 4.2z"),
    type: evenodd(rrP(2, 5.6, 20, 12.8, 3.4) + keys),
    scroll: evenodd(rrP(7.6, 6.4, 8.8, 11.2, 4.4) + rrP(11, 8.8, 2, 4, 1)) + tri("M12 1.2l3.2 3.6H8.8z") + tri("M12 22.8l3.2-3.6H8.8z"),
    key: evenodd(rrP(3, 4.6, 18, 14.8, 4.6) + "M12 8.2l4.4 4.9h-3v2.7h-2.8v-2.7h-3z"),
  };
  Object.keys(GEST).forEach((k) => (EXTRA[k] = GEST[k]));
  Object.assign(MAP, { select: "select" });
  const GESTURE_NAMES = Object.keys(GEST);
  const GESTURE_ALIAS = { select: "tap", click: "tap", press: "tap", "double-tap": "doubletap", dbltap: "doubletap", "long-press": "hold", longpress: "hold", swipe: "swipe-right", back: "swipe-right", "swipe-l": "swipe-left", scrollwheel: "scroll", keyboard: "type", shortcut: "key", write: "type", zoom: "pinch" };
  const GESTURE_PT = { tap: "Toque", doubletap: "Toque duplo", hold: "Segurar", drag: "Arrastar", "swipe-right": "Deslizar para a direita", "swipe-left": "Deslizar para a esquerda", "swipe-up": "Deslizar para cima", "swipe-down": "Deslizar para baixo", pinch: "Pinça", type: "Digitar", scroll: "Rolar", key: "Atalho" };
  const gestureName = (g) => (GEST[g] ? g : GESTURE_ALIAS[g] || "tap");
  const ICON_BODY = {};
  function iconBody(name) {
    if (EXTRA[name]) return EXTRA[name];
    if (name === "select") name = "select";
    if (ICON_BODY[name]) return ICON_BODY[name];
    const nm = MAP[name] || name; const A = window.ArmesIcons;
    let svg = A && A.names.indexOf(nm) >= 0 ? A.svg(nm, { size: 24 }) : "";
    if (!svg) svg = A ? A.svg("shape-diamond", { size: 24 }) : "";
    return (ICON_BODY[name] = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, ""));
  }
  /** <g> SVG centrado na origem, `size` px, preenchido. */
  function icon(name, size, cls) {
    const s = (size || 20) / 24;
    const g = el("g", { class: "ico " + (cls || ""), transform: `scale(${s}) translate(-12 -12)` });
    g.innerHTML = iconBody(name); return g;
  }
  /** SVG HTML inline (para botões, chips). */
  function iconSvg(name) { return '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" class="armes-icon">' + iconBody(name) + "</svg>"; }
  function iconPaths(name) { return [iconBody(name)]; }
  /** Pill de estado no padrão da ref 18 (shared/status.css). */
  const ST_MAP = { pending: "draft", running: "running", waiting: "waiting", done: "done", error: "error", skipped: "skipped" };
  function stPill(st, o) {
    o = o || {}; const k = ST_MAP[st] || "draft";
    const ic = window.ArmesIcons ? window.ArmesIcons.svg("st-" + k, { size: o.size || 16, cls: k === "running" ? "st__spin" : "" }) : "";
    return '<span class="st st--sm' + (o.icon ? " st--icon" : "") + '" data-st="' + k + '"' + (k === "running" ? ' data-live="true"' : "") + (o.icon ? ' role="img" aria-label="' + STATUS_PT[st] + '"' : "") + ">" + ic + (o.icon ? "" : STATUS_PT[st].charAt(0).toUpperCase() + STATUS_PT[st].slice(1)) + "</span>";
  }

  /* ───────── geometria ───────── */
  function roundedPoly(p, r) {
    const n = p.length; let d = "";
    for (let i = 0; i < n; i++) {
      const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n];
      const l1 = Math.hypot(a.x - b.x, a.y - b.y), l2 = Math.hypot(c.x - b.x, c.y - b.y), rr = Math.min(r, l1 / 2, l2 / 2);
      const p1 = { x: b.x + ((a.x - b.x) / l1) * rr, y: b.y + ((a.y - b.y) / l1) * rr };
      const p2 = { x: b.x + ((c.x - b.x) / l2) * rr, y: b.y + ((c.y - b.y) / l2) * rr };
      d += (i ? "L" : "M") + p1.x.toFixed(2) + "," + p1.y.toFixed(2) + "Q" + b.x.toFixed(2) + "," + b.y.toFixed(2) + " " + p2.x.toFixed(2) + "," + p2.y.toFixed(2);
    }
    return d + "Z";
  }
  const P = (arr) => arr.map(([x, y]) => ({ x, y }));
  const pts = (arr) => arr.map((p) => p.join(",")).join(" ");
  const ACC = ["blue", "green", "orange", "red", "violet", "yellow"];
  const accVar = (a) => "var(--a-" + (ACC.includes(a) ? a : "violet") + ")";

  /* ───────── validação do JSON da IA ───────── */
  const GRAPH_TYPES = ["task", "route", "parallel", "join", "loop", "approval", "subflow", "end"];
  const STATUSES = ["pending", "running", "waiting", "done", "error", "skipped"];
  const STATUS_PT = { pending: "pendente", running: "executando", waiting: "esperando você", done: "concluído", error: "erro", skipped: "pulado" };
  const TIER_PT = { heavy: "Pesado", medium: "Médio", light: "Leve" };

  function normalize(raw, kind) {
    const errors = [], warnings = [];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { errors: ['O JSON precisa ser um objeto com "nodes" e "edges".'], warnings };
    if (!Array.isArray(raw.nodes)) errors.push('Falta o campo "nodes" (uma lista).');
    if (raw.edges != null && !Array.isArray(raw.edges)) errors.push('"edges" precisa ser uma lista.');
    if (errors.length) return { errors, warnings };
    const seen = new Set(), nodes = [], edges = [];
    raw.nodes.forEach((n, i) => {
      if (!n || typeof n.id !== "string" || !n.id) return errors.push(`nodes[${i}] precisa de "id" (texto).`);
      if (seen.has(n.id)) return errors.push(`Id repetido: "${n.id}".`);
      seen.add(n.id);
      const c = Object.assign({}, n, { label: String(n.label != null ? n.label : n.id) });
      if (kind === "graph") {
        if (!GRAPH_TYPES.includes(c.type)) { warnings.push(`Tipo desconhecido em "${n.id}": usei "task".`); c.type = "task"; }
        if (!STATUSES.includes(c.status)) { if (c.status) warnings.push(`Status desconhecido em "${n.id}": usei "pending".`); c.status = "pending"; }
      }
      nodes.push(c);
    });
    (raw.edges || []).forEach((e, i) => {
      if (!e || typeof e !== "object") return errors.push(`edges[${i}] precisa ser um objeto.`);
      for (const k of ["from", "to"]) if (!seen.has(e[k])) return errors.push(`edges[${i}]: o nó "${e[k]}" (${k}) não existe em nodes.`);
      if (seen.has(e.from) && seen.has(e.to)) edges.push(Object.assign({}, e));
    });
    if (!nodes.length && !errors.length) warnings.push("Nenhum nó: nada para desenhar.");
    if (errors.length) return { errors, warnings };
    return { errors, warnings, spec: Object.assign({}, raw, { kind, nodes, edges, groups: Array.isArray(raw.groups) ? raw.groups : [] }) };
  }

  /* ───────── auto-layout em camadas ─────────
     1) arestas de retorno por DFS; 2) camada = caminho mais longo; 3) linha por baricentro com a
     "espinha" (caminho principal) fixa na linha 0; 4) cada tipo de diagrama converte (camada, linha) em x,y. */
  function autoLayout(nodes, edges, spine, wrap) {
    const ids = nodes.map((n) => n.id), out = new Map(ids.map((i) => [i, []])), inn = new Map(ids.map((i) => [i, []]));
    edges.forEach((e, i) => { out.get(e.from).push({ to: e.to, i }); inn.get(e.to).push({ from: e.from, i }); });
    const state = new Map(), back = new Set();
    const dfs = (id) => { state.set(id, 1); for (const { to, i } of out.get(id)) { const s = state.get(to); if (s === 1) back.add(i); else if (!s) dfs(to); } state.set(id, 2); };
    ids.filter((i) => !inn.get(i).length).forEach((i) => { if (!state.get(i)) dfs(i); });
    ids.forEach((i) => { if (!state.get(i)) dfs(i); });
    const layer = new Map(ids.map((i) => [i, 0]));
    for (let it = 0; it < ids.length; it++) {
      let ch = false;
      edges.forEach((e, i) => { if (back.has(i)) return; const l = layer.get(e.from) + 1; if (l > layer.get(e.to)) { layer.set(e.to, l); ch = true; } });
      if (!ch) break;
    }
    const max = Math.max(0, ...layer.values()), row = new Map(), byL = [];
    for (let l = 0; l <= max; l++) byL.push(ids.filter((i) => layer.get(i) === l));
    byL.forEach((list, l) => {
      const want = new Map();
      list.forEach((id) => {
        const ps = inn.get(id).filter((x) => !back.has(x.i)).map((x) => row.get(x.from)).filter((v) => v != null);
        want.set(id, ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 0);
      });
      list.sort((a, b) => want.get(a) - want.get(b) || (spine.has(b) ? 1 : 0) - (spine.has(a) ? 1 : 0) || ids.indexOf(a) - ids.indexOf(b));
      let prev = -Infinity; const asg = new Map();
      list.forEach((id) => { const r = Math.max(want.get(id), prev + 1); asg.set(id, r); prev = r; });
      const sp = list.find((id) => spine.has(id));
      const shift = sp ? want.get(sp) - asg.get(sp) : list.reduce((s, id) => s + want.get(id) - asg.get(id), 0) / list.length;
      list.forEach((id) => row.set(id, asg.get(id) + shift));
    });
    const minRow = Math.min(0, ...row.values());
    let ser = null;
    if (wrap && nodes.length > wrap.minNodes && max + 1 > wrap.minLayers) {
      ser = serpentine(layer, row, max + 1, wrap);
      /* só quebra se o desenho couber maior numa tela de referência: fluxo com muitos nós por camada fica alto demais quebrado e não ganha nada */
      const est = (w, h) => Math.min(wrap.ref.w / w, wrap.ref.h / h), rs = [...row.values()], ys = [];
      row.forEach((r, id) => ys.push(r + ser.lines[ser.line.get(id)].y0));
      const s1 = est(max * wrap.px + wrap.nw, (Math.max(...rs) - Math.min(...rs)) * wrap.py + wrap.nh);
      const s2 = est(Math.max(...ser.col.values()) * wrap.px + wrap.nw, (Math.max(...ys) - Math.min(...ys)) * wrap.py + wrap.nh);
      if (s2 < s1 * wrap.gain) ser = null;
    }
    return Object.assign({ layer, row, back, maxLayer: max, minRow }, ser);
  }

  /** Quebra em linhas (serpentina) de um fluxo/grafo comprido: as camadas se repartem em `lines` linhas de largura parecida e a
      linha de baixo corre ao contrário, de modo que o último nó de uma fica logo abaixo do primeiro da seguinte (a ligação que
      muda de linha é um traço curto na vertical). A quebra nunca corta um grupo ao meio. Devolve, por nó, a linha e a coluna, e por
      linha o deslocamento vertical (em unidades de linha do layout) já com a folga `gapRows` entre elas. */
  function serpentine(layer, row, nLayers, wrap) {
    const nl = Math.ceil(nLayers / wrap.per), groups = wrap.groups || [];
    const cut = (b) => groups.some((g) => { const ls = g.map((id) => layer.get(id)).filter((v) => v != null); return ls.length > 1 && Math.min(...ls) < b && Math.max(...ls) >= b; });
    const starts = [0];
    for (let k = 1; k < nl; k++) {
      let b = Math.ceil((nLayers * k) / nl); const lim = nLayers - (nl - k);
      for (let t = b; t <= lim; t++) if (!cut(t)) { b = t; break; }
      starts.push(Math.max(b, starts[k - 1] + 1));
    }
    const lines = starts.map((s, k) => ({ from: s, to: (k + 1 < nl ? starts[k + 1] : nLayers) - 1, rev: k % 2 === 1 }));
    const W = Math.max(...lines.map((ln) => ln.to - ln.from + 1)), line = new Map(), col = new Map();
    let prevEnd = 0, off = 0;
    lines.forEach((ln, k) => {
      const len = ln.to - ln.from + 1, rs = [];
      const start = ln.rev ? Math.min(W - 1, Math.max(len - 1, prevEnd)) : Math.min(W - len, Math.max(0, prevEnd)), dir = ln.rev ? -1 : 1;
      layer.forEach((l, id) => { if (l < ln.from || l > ln.to) return; line.set(id, k); col.set(id, start + dir * (l - ln.from)); rs.push(row.get(id)); });
      const lo = rs.length ? Math.min(...rs) : 0, hi = rs.length ? Math.max(...rs) : 0;
      ln.y0 = off - lo; off += hi - lo + 1 + wrap.gapRows; prevEnd = start + dir * (len - 1);
    });
    return { lines, line, col };
  }

  /* ───────── construtores de nó ───────── */
  const E = 46, HW = E * SQ3, HH = E / 2;
  const DEFICON = { client: "monitor", api: "server", db: "database", queue: "queue", external: "cloud", service: "gear", model: "sparkle" };

  function shell(n, inner, bbox, extra) {
    const g = el("g", { class: "dgn" + (extra || ""), "data-id": n.id, tabindex: 0, role: "button", "aria-pressed": "false", "aria-label": n.aria || n.label });
    g.appendChild(el("rect", { class: "dgn__hit", x: bbox.x0, y: bbox.y0, width: bbox.x1 - bbox.x0, height: bbox.y1 - bbox.y0 }));
    g.appendChild(el("g", { class: "dgn__in" }, inner));
    return g;
  }

  function buildCube(n, o) {
    const cid = "cc" + ++UID, acc = n.accent ? (n.accent === true ? "violet" : n.accent) : null, ext = n.type === "external" || n.external;
    const hex = P([[0, -E / 2 - HH], [HW, -E / 2], [HW, E / 2], [0, E / 2 + HH], [-HW, E / 2], [-HW, -E / 2]]);
    const top = [[0, -E / 2 - HH], [HW, -E / 2], [0, -E / 2 + HH], [-HW, -E / 2]];
    const left = [[-HW, -E / 2], [0, -E / 2 + HH], [0, E / 2 + HH], [-HW, E / 2]];
    const right = [[0, -E / 2 + HH], [HW, -E / 2], [HW, E / 2], [0, E / 2 + HH]];
    const g = el("g", { class: "cube" + (acc ? " cube--acc" : "") + (ext ? " cube--ext" : ""), style: acc ? "--acc:" + accVar(acc) : null });
    const body = el("g", { class: "cube__body" });
    body.appendChild(el("clipPath", { id: cid }, el("path", { d: roundedPoly(hex, 9) })));
    body.appendChild(el("g", { "clip-path": `url(#${cid})` },
      el("polygon", { class: "f-left", points: pts(left) }), el("polygon", { class: "f-right", points: pts(right) }), el("polygon", { class: "f-top", points: pts(top) }),
      el("path", { class: "cube__in", d: `M0,0 L${-HW},${-E / 2} M0,0 L${HW},${-E / 2} M0,0 L0,${E / 2 + HH}` })));
    body.appendChild(el("path", { class: "cube__out", d: roundedPoly(hex, 9) }));
    const ic = n.icon || DEFICON[n.type] || "server";
    body.appendChild(el("g", { class: "cube__glyph", transform: `translate(0 ${-E / 2}) matrix(.866 .5 -.866 .5 0 0)` }, icon(ic, 22)));
    const ports = [];
    if (o.sides.l) ports.push(el("ellipse", { class: "cube__port", cx: 0, cy: 0, rx: 4.4, ry: 4.4, transform: `matrix(.866 .5 0 1 ${-HW + 9} 5)` }));
    if (o.sides.r) ports.push(el("ellipse", { class: "cube__port", cx: 0, cy: 0, rx: 5, ry: 5, transform: `matrix(.866 -.5 0 1 ${HW - 9} 5)` }));
    body.append(...ports);
    /* as medidas usam o mesmo tamanho do CSS (.t-label 14px/600, .t-sub 12px): senão o limite do rótulo fica menor que o texto */
    const sub = n.sub ? fit(n.sub, 150, 12, 400) : "";
    const lbl = fit(n.label, 170, 14, 600);
    g.appendChild(el("ellipse", { class: "cube__ground", cx: 0, cy: E / 2 + HH + 2, rx: HW * 1.05, ry: HH * 0.85 }));
    g.appendChild(body);
    g.appendChild(el("line", { x1: 0, y1: -E / 2 - HH - 5, x2: 0, y2: -E / 2 - HH - 15, stroke: "var(--ink-3)", "stroke-width": 1, "stroke-linecap": "round", opacity: ".7" }));
    if (sub) g.appendChild(el("text", { class: "t-sub", x: 0, y: -E / 2 - HH - 21, "text-anchor": "middle", text: sub }));
    g.appendChild(el("text", { class: "t-label", x: 0, y: -E / 2 - HH - (sub ? 39 : 22), "text-anchor": "middle", text: lbl }));
    const lw = Math.max(measure(lbl, 14, 600), sub ? measure(sub, 12, 400) : 0);
    const bbox = { x0: -Math.max(HW + 8, lw / 2 + 6), x1: Math.max(HW + 8, lw / 2 + 6), y0: -E / 2 - HH - (sub ? 54 : 38), y1: E / 2 + HH + 12 };
    const ringHex = P([[0, -E / 2 - HH - 9], [HW + 9, -E / 2 - 4.5], [HW + 9, E / 2 + 4.5], [0, E / 2 + HH + 9], [-HW - 9, E / 2 + 4.5], [-HW - 9, -E / 2 - 4.5]]);
    const ring = el("path", { class: "dgn__ring", d: roundedPoly(ringHex, 14) });
    const node = shell(n, [g], bbox);
    node.appendChild(ring);
    /* lbl: faixa do título e do subtítulo, acima do cubo; nenhuma ligação nem linha-guia pode passar por ela */
    const lbl0 = { x0: -Math.max(HW + 8, lw / 2 + 6), x1: Math.max(HW + 8, lw / 2 + 6), y0: bbox.y0, y1: -E / 2 - HH - 8 };
    return { g: node, bbox, lbl: lbl0, kind: "cube", anch: (side) => ({ l: { x: -HW + 9, y: 5, gap: 5 }, r: { x: HW - 9, y: 5, gap: 5 }, t: { x: 0, y: -E / 2 - HH - 20, gap: 0 }, b: { x: 0, y: E / 2 + HH, gap: 2 } }[side]), cornerTL: { x: -HW, y: -E / 2 }, cornerBR: { x: HW, y: E / 2 }, spread: false };
  }

  /* selo de estado: pill .st (ref 18) dentro de foreignObject, ancorada pelo centro-direita */
  function badge(st, w, hgt) {
    const fw = w || 92, fh = hgt || 28;
    const fo = el("foreignObject", { class: "bdg", x: 0, y: -fh / 2, width: fw, height: fh, style: "overflow:visible" });
    fo.innerHTML = '<div xmlns="http://www.w3.org/1999/xhtml" class="bdg__in">' + stPill(st) + "</div>";
    return fo;
  }
  const typeIcon = { task: "code", route: "diamond", parallel: "parallel", join: "join", loop: "loop", approval: "shield", subflow: "subflow", end: "flag" };
  const typeLabel = { task: "Tarefa", route: "Decisão", parallel: "Em paralelo", join: "Junção", loop: "Repetição", approval: "Aprovação", subflow: "Subfluxo", end: "Fim" };

  function buildCard(n) {
    const w = 244, hgt = 80, st = n.status || "pending";
    const lbl = fit(n.label, 150, 14, 600);
    const bbox = { x0: -w / 2 - 4, x1: w / 2 + 4, y0: -hgt / 2 - 4, y1: hgt / 2 + 6 };
    const bx = -w / 2 + 34;
    const inner = [
      el("rect", { class: "card__bg", x: -w / 2, y: -hgt / 2, width: w, height: hgt }),
      el("circle", { class: "card__bub", cx: bx, cy: 0, r: 20 }),
      el("g", { class: "card__ico", transform: `translate(${bx} 0)` }, icon(typeIcon[n.type] || "code", 20)),
      el("text", { class: "t-label", x: -w / 2 + 66, y: -8, text: lbl }),
      el("g", { transform: `translate(${-w / 2 + 66} 12)` }, badge(st, 128, 24)),
    ];
    const ask = n.type === "approval" && st === "waiting";
    if (ask) inner.push(el("g", { class: "ask-cur", transform: `translate(${w / 2 - 22} ${hgt / 2 - 14})` }, el("g", { class: "ask-cur__in" }, icon("select", 26))));
    const node = shell(n, inner, bbox, " st-" + st + (ask ? " is-ask" : ""));
    node.appendChild(el("rect", { class: "dgn__ring", x: -w / 2 - 5, y: -hgt / 2 - 5, width: w + 10, height: hgt + 10, rx: 29 }));
    return { g: node, bbox, kind: "card", w, h: hgt, anch: (s) => ({ l: { x: -w / 2, y: 0, gap: 0 }, r: { x: w / 2, y: 0, gap: 0 }, t: { x: 0, y: -hgt / 2, gap: 0 }, b: { x: 0, y: hgt / 2, gap: 0 } }[s]), spread: true };
  }


  /* nó final: linha de chegada (faixa quadriculada) + bandeira que acena */
  function buildEnd(n) {
    const st = n.status || "pending", w = 148, hgt = 60, sq = 8, cols = Math.round(w / sq), cid = "ce" + ++UID, lbl = fit(n.label, 120, 13, 600);
    const bbox = { x0: -w / 2 - 4, x1: w / 2 + 40, y0: -hgt / 2 - 38, y1: hgt / 2 + 6 };
    const chk = []; for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) if ((r + c) % 2 === 0) chk.push(el("rect", { class: "end__sq", x: -w / 2 + c * sq, y: -hgt / 2 + r * sq, width: sq, height: sq }));
    const px = w / 2 - 22, py = -hgt / 2, sl = [];
    for (let i = 0; i < 9; i++) sl.push(el("rect", { class: "end__sl", x: px + 2.6 + i * 3.6, y: py - 33, width: 3.9, height: 14, style: "--i:" + i }));
    const inner = [
      el("clipPath", { id: cid }, el("rect", { x: -w / 2, y: -hgt / 2, width: w, height: hgt, rx: 18 })),
      el("rect", { class: "pill__bg end__bg", x: -w / 2, y: -hgt / 2, width: w, height: hgt, rx: 18 }),
      el("g", { "clip-path": "url(#" + cid + ")" }, el("rect", { class: "end__strip", x: -w / 2, y: -hgt / 2, width: w, height: 2 * sq }), ...chk),
      el("text", { class: "t-label", x: 0, y: 14, "text-anchor": "middle", style: "font-size:13px", text: lbl }),
      el("rect", { class: "end__pole", x: px, y: py - 35, width: 2.6, height: 35, rx: 1.3 }),
      el("g", { class: "end__flag" }, ...sl),
    ];
    const node = shell(n, inner, bbox, " st-" + st + " dgn--end");
    node.appendChild(el("rect", { class: "dgn__ring", x: -w / 2 - 5, y: -hgt / 2 - 5, width: w + 10, height: hgt + 10, rx: 22 }));
    return { g: node, bbox, kind: "end", w, h: hgt, anch: (s) => ({ l: { x: -w / 2, y: 6, gap: 0 }, r: { x: w / 2, y: 6, gap: 0 }, t: { x: 0, y: -hgt / 2, gap: 0 }, b: { x: 0, y: hgt / 2, gap: 0 } }[s]), spread: true };
  }

  /* nó em elipse (grafo de execução): SÓ TEXTO, sem ícones; o estado vem da cor da borda/preenchimento e do anel */
  function buildPill(n) {
    const st = n.status || "pending", lbl = fit(n.label, 170, 13, 600), tw = measure(lbl, 13, 600), w = Math.max(96, Math.ceil(tw) + 48), hgt = 44;
    const bbox = { x0: -w / 2 - 4, x1: w / 2 + 4, y0: -hgt / 2 - 4, y1: hgt / 2 + 6 };
    const inner = [
      el("rect", { class: "pill__bg", x: -w / 2, y: -hgt / 2, width: w, height: hgt }),
      st === "running" ? el("rect", { class: "pill__run", pathLength: 100, x: -w / 2, y: -hgt / 2, width: w, height: hgt, rx: hgt / 2 }) : null,
      el("text", { class: "t-label", x: 0, y: 4.5, "text-anchor": "middle", style: "font-size:13px", text: lbl }),
    ];
    const node = shell(n, inner, bbox, " st-" + st);
    node.appendChild(el("rect", { class: "dgn__ring", x: -w / 2 - 5, y: -hgt / 2 - 5, width: w + 10, height: hgt + 10, rx: 27 }));
    return { g: node, bbox, kind: "pill", w, h: hgt, anch: (s) => ({ l: { x: -w / 2, y: 0, gap: 0 }, r: { x: w / 2, y: 0, gap: 0 }, t: { x: 0, y: -hgt / 2, gap: 0 }, b: { x: 0, y: hgt / 2, gap: 0 } }[s]), spread: true };
  }

  const SW = 136, SH = 248;
  /* moldura da tela no app-flow (data.device): celular, navegador (barra de endereço com a rota) ou janela de desktop.
     O padrão vem do tipo do projeto (diagram-embed.js: web → browser); sem nada, celular. */
  const DEVICES = { phone: { w: SW, h: SH, r: 20, bar: 0 }, browser: { w: 272, h: 184, r: 10, bar: 20 }, desktop: { w: 288, h: 192, r: 10, bar: 20 } };
  const DEVICE_NAMES = Object.keys(DEVICES);
  const devOf = (spec) => (spec && DEVICES[spec.device] ? spec.device : "phone");
  /* formas de fluxograma no app-flow (node.shape): pílula de início e fim, processo, decisão (losango), entrada/saída (paralelogramo) */
  const SHAPES = ["screen", "start", "end", "process", "decision", "io"];
  const SHAPE_PT = { screen: "Tela", start: "Início", end: "Fim", process: "Processo", decision: "Decisão", io: "Entrada/Saída" };
  const OVERLAYS = ["popup", "snackbar", "sheet", "toast"];
  const ANSWERS = { sim: "Sim", nao: "Não" };
  const BLOCK_PT = { title: "Título", text: "Texto", tiles: "Blocos", cards: "Cartões", list: "Lista", chips: "Filtros", button: "Botão", graph: "Gráfico", bubbles: "Conversa", toolbar: "Barra de ferramentas", canvas: "Área de trabalho", progress: "Progresso", tabs: "Abas", hero: "Destaque", input: "Campo", nav: "Navegação", image: "Imagem" };
  const BLK_H = { title: 10, text: 22, tiles: 0, cards: 0, list: 0, chips: 18, button: 26, graph: 66, bubbles: 0, toolbar: 24, canvas: 96, progress: 6, tabs: 16, hero: 58, input: 26, nav: 14, image: 64 };
  const tileCols = (w) => (w > 200 ? 3 : 2);
  function blockHeight(b, w) {
    const n = b.n || 3;
    if (b.k === "tiles") return Math.ceil(n / tileCols(w || SW - 24)) * 46 - 6;
    if (b.k === "cards") return n * 40 - 6;
    if (b.k === "list") return n * 24 - 6;
    if (b.k === "bubbles") return n * 22 - 6;
    return BLK_H[b.k] != null ? BLK_H[b.k] : 20;
  }
  /* blocos do esboço: tudo proporcional à largura da tela (celular estreito ou navegador largo) */
  function drawBlock(b, y, w) {
    const g = el("g", { transform: `translate(0 ${y})` }), n = b.n || 3, k = b.k;
    const R = (x, yy, ww, hh, c, rx) => el("rect", { class: c, x, y: yy, width: ww, height: hh, rx: rx != null ? rx : 6 });
    if (k === "title") g.append(R(0, 0, w * 0.55, 8, "wf-ink", 4));
    else if (k === "text") { g.append(R(0, 0, w, 5, "wf-b", 2.5), R(0, 8, w * 0.82, 5, "wf-b", 2.5), R(0, 16, w * 0.55, 5, "wf-b", 2.5)); }
    else if (k === "tiles") { const c = tileCols(w), cw = (w - 8 * (c - 1)) / c; for (let i = 0; i < n; i++) g.append(R((i % c) * (cw + 8), Math.floor(i / c) * 46, cw, 40, "wf-a", 10), R((i % c) * (cw + 8) + 8, Math.floor(i / c) * 46 + 28, cw * 0.5, 4, "wf-b", 2)); }
    else if (k === "cards") for (let i = 0; i < n; i++) g.append(R(0, i * 40, w, 34, "wf-a", 10), R(10, i * 40 + 12, w * 0.4, 5, "wf-b", 2.5));
    else if (k === "list") for (let i = 0; i < n; i++) g.append(R(0, i * 24, 18, 18, "wf-a", 6), R(26, i * 24 + 3, w * 0.6, 5, "wf-b", 2.5), R(26, i * 24 + 12, w * 0.35, 4, "wf-a", 2));
    else if (k === "chips") { const cw = Math.min(w / n, 64); for (let i = 0; i < n; i++) g.append(R(i * cw, 0, cw - 6, 18, "wf-a", 9)); }
    else if (k === "button") { const bw = w > 200 ? w * 0.42 : w; g.append(R(0, 0, bw, 26, b.soft ? "wf-b" : "wf-ink", 13), R(bw / 2 - 14, 11, 28, 4, b.soft ? "wf-ink2" : "wf-a", 2)); }
    else if (k === "graph") g.append(R(0, 4, 30, 24, "wf-a", 8), R(w / 2 - 15, 0, 30, 24, "wf-ink", 8), R(w - 30, 36, 30, 24, "wf-a", 8), el("path", { class: "wf-line", d: `M30,16 L${w / 2 - 15},12 M${w / 2},24 L${w - 15},36` }));
    else if (k === "bubbles") for (let i = 0; i < n; i++) g.append(i % 2 ? R(w * 0.3, i * 22, w * 0.7, 16, "wf-ink", 8) : R(0, i * 22, w * 0.7, 16, "wf-a", 8));
    else if (k === "toolbar") { const tw = Math.min(w - 16, 140), x0 = (w - tw) / 2; g.append(R(x0, 0, tw, 24, "wf-ink", 12), ...[0, 1, 2, 3].map((i) => R(x0 + 14 + i * ((tw - 28) / 3) - 4, 8, 8, 8, "wf-a", 3))); }
    else if (k === "canvas") g.append(R(0, 0, w, 96, "wf-a", 12), R(w * 0.08, 12, w * 0.3, 30, "wf-b", 6), R(w * 0.45, 24, w * 0.32, 36, "wf-ink2", 6), R(w * 0.14, 56, w * 0.26, 28, "wf-b", 6));
    else if (k === "progress") g.append(R(0, 0, w, 6, "wf-b", 3), R(0, 0, w * 0.4, 6, "wf-ink", 3));
    else if (k === "tabs") g.append(R(0, 0, 36, 14, "wf-ink", 7), R(42, 0, 30, 14, "wf-a", 7), R(78, 0, 30, 14, "wf-a", 7));
    else if (k === "hero") g.append(R(0, 0, w, 58, "wf-a", 12), R(w / 2 - 12, 22, 24, 14, "wf-b", 4));
    else if (k === "input") g.append(R(0, 0, Math.min(w * 0.3, 48), 4, "wf-b", 2), R(0, 8, w, 18, "wf-in", 6), R(8, 15, Math.min(w * 0.35, 60), 4, "wf-a", 2));
    else if (k === "nav") g.append(R(0, 0, 14, 14, "wf-ink", 4), ...[0, 1, 2].map((i) => R(w - 26 - i * 30, 5, 22, 4, "wf-b", 2)));
    else if (k === "image") g.append(R(0, 0, w, 64, "wf-a", 10), el("path", { class: "wf-img", d: `M${w / 2 - 22},48 L${w / 2 - 6},30 L${w / 2 + 4},40 L${w / 2 + 12},33 L${w / 2 + 24},48Z` }), el("circle", { class: "wf-img", cx: w / 2 + 12, cy: 20, r: 5 }));
    else g.append(R(0, 0, w, 16, "wf-a", 6));
    return g;
  }
  function buildGraphNode(n) { return ["task", "approval", "loop", "subflow"].includes(n.type) ? buildCard(n) : n.type === "end" ? buildEnd(n) : buildPill(n); }
  /* Tela sem blocos (o modelo só deu nome e subtítulo): desenha um esboço que combina com o nome, para o telefone não ficar vazio. */
  function autoBlocks(n) {
    const t = ((n.label || "") + " " + (n.sub || "")).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const has = (re) => re.test(t);
    if (has(/barra|ferramenta|toolbar|menu/)) return [{ k: "title" }, { k: "canvas" }, { k: "toolbar" }, { k: "chips", n: 4 }];
    if (has(/chat|conversa|mensag|pergunta|assistente|ia\b/)) return [{ k: "title" }, { k: "bubbles", n: 4 }, { k: "button", soft: true }];
    if (has(/lista|projetos|historico|arquivos|resultados|biblioteca/)) return [{ k: "title" }, { k: "chips", n: 3 }, { k: "list", n: 5 }];
    if (has(/painel|dashboard|resumo|inicio|home|visao/)) return [{ k: "title" }, { k: "tiles", n: 4 }, { k: "progress" }, { k: "cards", n: 2 }];
    if (has(/desenho|caneta|quadro|canvas|editor|visualiza|leitor|pdf|pagina|documento|mapa|diagrama/)) return [{ k: "title" }, { k: "canvas" }, { k: "tabs" }, { k: "button", soft: true }];
    if (has(/post-?it|nota|anotac|comentario/)) return [{ k: "title" }, { k: "cards", n: 2 }, { k: "text" }, { k: "button" }];
    if (has(/login|entrar|senha|cadastro/)) return [{ k: "title" }, { k: "input" }, { k: "input" }, { k: "button" }];
    if (has(/novo|criar|formulario|configur|ajuste|perfil|nome/)) return [{ k: "title" }, { k: "text" }, { k: "cards", n: 2 }, { k: "button" }];
    if (has(/grafico|metric|custo|relatorio|estatistic/)) return [{ k: "title" }, { k: "graph" }, { k: "tiles", n: 2 }, { k: "text" }];
    return [{ k: "title" }, { k: "hero" }, { k: "text" }, { k: "cards", n: 2 }, { k: "button" }];
  }
  /* elemento por cima da tela apagada (screen.overlay): como aparece o popup, o aviso, a folha de baixo ou o toast */
  function drawOverlay(kind, W, H, top0) {
    const R = (x, y, w, h, c, rx) => el("rect", { class: c, x, y, width: w, height: h, rx: rx != null ? rx : 6 }), out = [];
    out.push(R(-W / 2, top0 - 8, W, H / 2 - top0 + 8, "scr__dim", 0));
    if (kind === "popup") { const pw = Math.min(W * 0.76, 190), ph = 66, x = -pw / 2, y = (top0 + H / 2) / 2 - ph / 2; out.push(R(x, y, pw, ph, "ov__card", 10), R(x + 12, y + 12, pw * 0.5, 7, "wf-ink", 3.5), R(x + 12, y + 25, pw - 24, 5, "wf-b", 2.5), R(x + pw - 70, y + ph - 22, 26, 12, "wf-b", 6), R(x + pw - 40, y + ph - 22, 28, 12, "wf-ink", 6)); }
    else if (kind === "snackbar") { const sw = Math.min(W - 20, 220), x = -sw / 2, y = H / 2 - 32; out.push(R(x, y, sw, 22, "ov__snack", 6), R(x + 10, y + 9, sw * 0.5, 4, "ov__snackt", 2), R(x + sw - 34, y + 7, 24, 8, "ov__snacka", 4)); }
    else if (kind === "sheet") { const sh = (H / 2 - top0) * 0.55 + 20, y = H / 2 - sh; out.push(R(-W / 2, y, W, sh + 12, "ov__card", 14), R(-14, y + 7, 28, 4, "wf-b", 2), R(-W / 2 + 14, y + 22, W * 0.5, 7, "wf-ink", 3.5), R(-W / 2 + 14, y + 36, W - 28, 16, "wf-a", 6), R(-W / 2 + 14, y + 56, W - 28, 16, "wf-a", 6)); }
    else if (kind === "toast") { const tw = Math.min(W * 0.6, 150); out.push(R(-tw / 2, top0, tw, 18, "ov__snack", 9), R(-tw / 2 + 12, top0 + 7, tw * 0.55, 4, "ov__snackt", 2)); }
    return out;
  }
  function buildScreen(n, o) {
    o = o || {};
    const dn = DEVICES[o.device] ? o.device : "phone", dv = DEVICES[dn], W = dv.w, H = dv.h;
    const sc = n.screen || {}, blocks = Array.isArray(sc.blocks) && sc.blocks.length ? sc.blocks : autoBlocks(n), inner = [], cid = "cs" + ++UID;
    inner.push(el("rect", { class: "scr__bg scr__bg--" + dn, x: -W / 2, y: -H / 2, width: W, height: H, rx: dv.r }));
    let top0;
    if (dn === "phone") { inner.push(el("rect", { class: "wf-b", x: -14, y: -H / 2 + 9, width: 28, height: 4, rx: 2 })); top0 = -H / 2 + 28; }
    else {
      // barra do navegador (3 bolinhas + endereço com a rota) ou da janela (3 bolinhas + título)
      const by = -H / 2, cy = by + dv.bar / 2;
      [0, 1, 2].forEach((i) => inner.push(el("circle", { class: "scr__dot", cx: -W / 2 + 11 + i * 8, cy, r: 2.6 })));
      if (dn === "browser") {
        const ux = -W / 2 + 40, uw = W - 52;
        inner.push(el("rect", { class: "scr__url", x: ux, y: cy - 6, width: uw, height: 12, rx: 6 }));
        if (n.sub) inner.push(el("text", { class: "scr__urlt mono", x: ux + 8, y: cy + 3, text: fit(n.sub, uw - 16, 8, 400, true) }));
      } else inner.push(el("text", { class: "scr__urlt", x: 0, y: cy + 3, "text-anchor": "middle", text: fit(n.label, W - 80, 8, 500) }));
      inner.push(el("line", { class: "scr__sep", x1: -W / 2, x2: W / 2, y1: by + dv.bar, y2: by + dv.bar }));
      top0 = by + dv.bar + 10;
    }
    // conteúdo recortado pela moldura: o esboço nunca vaza da tela
    const content = el("g", { "clip-path": `url(#${cid})` });
    inner.push(el("clipPath", { id: cid }, el("rect", { x: -W / 2, y: -H / 2, width: W, height: H, rx: dv.r })), content);
    const cw = W - 24; let y = top0; const hot = {};
    blocks.forEach((b) => {
      const hh = blockHeight(b, cw), g = drawBlock(b, y, cw);
      g.setAttribute("transform", `translate(${-W / 2 + 12} ${y})`);
      if (typeof b.desc === "string" && b.desc) { g.setAttribute("data-tip", (BLOCK_PT[b.k] || "Elemento") + ": " + b.desc); g.classList.add("wf-tip"); }
      content.appendChild(g);
      if (b.id) hot[b.id] = { x: -W / 2 + 12 + Math.min(cw, b.k === "button" && cw > 200 ? cw * 0.42 : cw) - 14, y: y + hh / 2, box: { x: -W / 2 + 9, y: y - 3, w: (b.k === "button" && cw > 200 ? cw * 0.42 : cw) + 6, h: hh + 6 } };
      y += hh + 10;
    });
    if (OVERLAYS.includes(sc.overlay)) drawOverlay(sc.overlay, W, H, top0).forEach((x) => content.appendChild(x));
    const lbl = fit(n.label, Math.max(150, W - 10), 14, 600), sub = n.sub && dn === "phone" ? fit(n.sub, 150, 11, 400, true) : "";
    const hasStep = n._step != null, tx = hasStep ? 26 : 0;
    inner.push(el("text", { class: "t-label", x: -W / 2 + tx, y: -H / 2 - 28 + (sub ? 0 : 12), text: lbl }));
    if (sub) inner.push(el("text", { class: "t-sub mono", x: -W / 2 + tx, y: -H / 2 - 12, style: "font-size:11px", text: sub }));
    if (hasStep) inner.push(el("g", { transform: `translate(${-W / 2 + 9} ${-H / 2 - 28 + (sub ? 0 : 12)})` }, el("circle", { class: "step__bg", r: 9, cy: -5 }), el("text", { class: "step__n", x: 0, y: -1.2, "text-anchor": "middle", text: String(n._step) })));
    // origem da ligação (fromHot): o bloco ganha contorno tracejado e o ponto azul
    (o.hots || []).forEach((hid) => { const p = hot[hid]; if (!p) return; inner.push(el("rect", { class: "hot__box", x: p.box.x, y: p.box.y, width: p.box.w, height: p.box.h, rx: 8 }), el("g", { transform: `translate(${p.x} ${p.y})` }, el("circle", { class: "hot__ring", r: 6 }))); });
    const bbox = { x0: -W / 2 - 6, x1: W / 2 + 6, y0: -H / 2 - 52, y1: H / 2 + 12 };
    const node = shell(n, inner, bbox, (sc.ghost ? " is-ghost" : "") + (sc.overlay ? " has-ov" : ""));
    node.appendChild(el("rect", { class: "dgn__ring", x: -W / 2 - 6, y: -H / 2 - 6, width: W + 12, height: H + 12, rx: dv.r + 6 }));
    return { g: node, bbox, kind: "screen", w: W, h: H, hot, anch: (s) => ({ l: { x: -W / 2, y: 0, gap: 0 }, r: { x: W / 2, y: 0, gap: 0 }, t: { x: 0, y: -H / 2, gap: 0 }, b: { x: 0, y: H / 2, gap: 0 } }[s]), spread: true };
  }
  /* forma de fluxograma (node.shape): pílula (início/fim), processo, losango (decisão), paralelogramo (entrada/saída). Só texto. */
  function buildShape(n) {
    const s = SHAPES.includes(n.shape) && n.shape !== "screen" ? n.shape : "process", dia = s === "decision";
    const lbl = fit(n.label, dia ? 112 : 176, 13, 600), sub = n.sub ? fit(n.sub, dia ? 100 : 168, 11, 400) : "";
    const tw = Math.max(measure(lbl, 13, 600), sub ? measure(sub, 11, 400) : 0), sk = 14;
    let w, hh, shape, ring;
    if (dia) {
      w = Math.max(156, tw * 1.6 + 30); hh = Math.round(Math.max(96, w * 0.6));
      const pt = (m) => P([[0, -hh / 2 - m], [w / 2 + m, 0], [0, hh / 2 + m], [-w / 2 - m, 0]]);
      shape = el("path", { class: "fsh__bg", d: roundedPoly(pt(0), 9) }); ring = el("path", { class: "dgn__ring", d: roundedPoly(pt(7), 12) });
    } else if (s === "io") {
      w = Math.max(156, tw + 60); hh = sub ? 58 : 50;
      const pt = (m) => P([[-w / 2 + sk - m, -hh / 2 - m], [w / 2 + m, -hh / 2 - m], [w / 2 - sk + m, hh / 2 + m], [-w / 2 - m, hh / 2 + m]]);
      shape = el("path", { class: "fsh__bg", d: roundedPoly(pt(0), 7) }); ring = el("path", { class: "dgn__ring", d: roundedPoly(pt(5), 10) });
    } else {
      const pill = s === "start" || s === "end";
      w = Math.max(pill ? 112 : 144, tw + (pill ? 48 : 40)); hh = pill ? 44 : sub ? 58 : 50;
      const rx = pill ? hh / 2 : 9;
      shape = el("rect", { class: "fsh__bg", x: -w / 2, y: -hh / 2, width: w, height: hh, rx });
      ring = el("rect", { class: "dgn__ring", x: -w / 2 - 5, y: -hh / 2 - 5, width: w + 10, height: hh + 10, rx: rx + 5 });
    }
    const inner = [shape, el("text", { class: "t-label", x: 0, y: sub ? -3 : 4.5, "text-anchor": "middle", style: "font-size:13px", text: lbl })];
    if (sub) inner.push(el("text", { class: "t-sub", x: 0, y: 13, "text-anchor": "middle", style: "font-size:11px", text: sub }));
    const bbox = { x0: -w / 2 - 8, x1: w / 2 + 8, y0: -hh / 2 - 8, y1: hh / 2 + 10 };
    const node = shell(n, inner, bbox, " fsh fsh--" + s);
    node.appendChild(ring);
    const ins = s === "io" ? sk / 2 : 0;
    return { g: node, bbox, kind: "shape", w, h: hh, anch: (side) => ({ l: { x: -w / 2 + ins, y: 0, gap: 0 }, r: { x: w / 2 - ins, y: 0, gap: 0 }, t: { x: 0, y: -hh / 2, gap: 0 }, b: { x: 0, y: hh / 2, gap: 0 } }[side]), spread: !dia };
  }
  function buildFlowNode(n, o) { return SHAPES.includes(n.shape) && n.shape !== "screen" ? buildShape(n) : buildScreen(n, o); }
  /* texto do tooltip de um nó (só com desc): "Decisão: o usuário já tem conta?" */
  function tipOf(n, kind) {
    if (!n || typeof n.desc !== "string" || !n.desc) return "";
    return kind === "app-flow" ? (SHAPE_PT[SHAPES.includes(n.shape) ? n.shape : "screen"] + ": " + n.desc) : n.label + ": " + n.desc;
  }

  /* caixa de código (primitivo) */
  function buildCodeBox(d) {
    const lines = d.lines || [], title = d.title || "";
    let m = "", rest = title; const mm = /^(GET|POST|PUT|PATCH|DELETE)\s+(.*)$/.exec(title); if (mm) { m = mm[1] + " "; rest = mm[2]; }
    const w = Math.ceil(Math.max(measure(title, 11.5, 500, true), ...lines.map((l) => measure(l, 11, 400, true)))) + 32, hh = 36 + lines.length * 17 + (lines.length ? 6 : 0);
    const g = el("g", { class: "cb" });
    g.appendChild(el("rect", { class: "cb__bg", x: 0, y: 0, width: w, height: hh }));
    g.appendChild(el("text", { class: "cb__head", x: 16, y: 23 }, el("tspan", { class: "m", text: m }), el("tspan", { text: rest })));
    if (lines.length) g.appendChild(el("line", { class: "cb__sep", x1: 16, x2: w - 16, y1: 34, y2: 34 }));
    lines.forEach((l, i) => g.appendChild(el("text", { class: "cb__line" + ((d.hl || []).includes(i) ? " hl" : ""), x: 16, y: 53 + i * 17, "xml:space": "preserve", style: "white-space:pre", text: l })));
    return { g, w, h: hh };
  }

  /* ───────── rotas das ligações ───────── */
  function routePath(a, b, mode, back) {
    if (back) {
      const yb = Math.max(a.y, b.y) + 64;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + 3 * yb + 3 * yb + b.y) / 8 };
      return { d: `M${a.x},${a.y} C${a.x},${yb} ${b.x},${yb} ${b.x},${b.y}`, mid, ang: -90 };
    }
    const dx = b.x - a.x, dy = b.y - a.y;
    if (mode === "curve") {
      const k = Math.max(36, Math.abs(dx) * 0.5);
      return { d: `M${a.x},${a.y} C${a.x + k},${a.y} ${b.x - k},${b.y} ${b.x},${b.y}`, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, ang: 0 };
    }
    if (mode === "elbow" && Math.abs(dy) > 1) {
      const mx = a.x + dx / 2, sx = Math.sign(dx) || 1, sy = Math.sign(dy), r = Math.min(14, Math.abs(dy) / 2, Math.abs(dx) / 4);
      return { d: `M${a.x},${a.y} L${mx - sx * r},${a.y} Q${mx},${a.y} ${mx},${a.y + sy * r} L${mx},${b.y - sy * r} Q${mx},${b.y} ${mx + sx * r},${b.y} L${b.x},${b.y}`, mid: { x: mx, y: (a.y + b.y) / 2 }, ang: dx < 0 ? 180 : 0 };
    }
    return { d: `M${a.x},${a.y} L${b.x},${b.y}`, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, ang: (Math.atan2(dy, dx) * 180) / Math.PI };
  }

  /* ───────── legenda (HTML + swatch SVG) ───────── */
  const SWATCH = {
    cube: '<path d="M14 2l9 5v8l-9 5-9-5V7z" fill="var(--c-cube-left)" stroke="var(--c-cube-edge)"/><path d="M5 7l9 5 9-5" fill="var(--c-cube-top)" stroke="var(--c-cube-edge)"/>',
    accent: '<path d="M14 2l9 5v8l-9 5-9-5V7z" fill="var(--a-violet)"/><path d="M5 7l9 5 9-5" fill="color-mix(in srgb, var(--a-violet) 78%, var(--c-white))"/>',
    ext: '<path d="M14 2l9 5v8l-9 5-9-5V7z" fill="none" stroke="var(--ink-3)" stroke-dasharray="3 3"/>',
    flow: '<path d="M2 10h24" stroke="var(--c-wire)" stroke-width="1.5" stroke-linecap="round" fill="none"/><path d="M6 10h.01 M13 10h.01 M20 10h.01" stroke="var(--ink)" stroke-width="3.4" stroke-linecap="round"/>',
    line: '<path d="M2 10h24" stroke="var(--c-wire)" stroke-width="1.5" stroke-linecap="round" fill="none"/>',
    dashed: '<path d="M2 10h24" stroke="var(--ink-3)" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round" fill="none"/>',
    main: '<path d="M2 10h24" stroke="var(--a-blue)" stroke-width="2.5" stroke-linecap="round" fill="none"/>',
    group: '<rect x="2" y="2" width="24" height="16" rx="6" fill="none" stroke="var(--ink-3)" stroke-dasharray="3 4"/>',
    screen: '<rect x="8" y="1" width="12" height="18" rx="3" fill="var(--surface)" stroke="var(--c-cube-edge)"/><rect x="10.5" y="5" width="7" height="3" rx="1.5" fill="var(--surface-3)"/>',
    done: '<rect x="4" y="2" width="20" height="16" rx="8" fill="var(--a-green)"/><path d="M10 10.5l3 3 5-6" fill="none" stroke="var(--c-on-accent)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    running: '<circle cx="14" cy="10" r="7" fill="none" stroke="var(--surface-3)" stroke-width="2.5"/><path d="M14 3a7 7 0 0 1 7 7" fill="none" stroke="var(--a-blue)" stroke-width="2.5" stroke-linecap="round"/>',
    waiting: '<rect x="4" y="2" width="20" height="16" rx="8" fill="var(--a-orange)"/><circle cx="14" cy="8" r="2.2" fill="none" stroke="var(--c-on-accent)" stroke-width="1.6"/><path d="M9.8 15c.6-2 2.2-2.8 4.2-2.8s3.6.8 4.2 2.8" fill="none" stroke="var(--c-on-accent)" stroke-width="1.6" stroke-linecap="round"/>',
    error: '<rect x="4" y="2" width="20" height="16" rx="8" fill="var(--a-red)"/><path d="M10.5 6.5l7 7M17.5 6.5l-7 7" stroke="var(--c-on-accent)" stroke-width="1.8" stroke-linecap="round"/>',
    pending: '<rect x="4" y="2" width="20" height="16" rx="8" fill="var(--surface-2)"/><path d="M14 6v4l2.5 1.5" fill="none" stroke="var(--ink-3)" stroke-width="1.6" stroke-linecap="round"/>',
    skipped: '<rect x="4" y="2" width="20" height="16" rx="8" fill="var(--surface-3)"/><path d="M10 10h8" stroke="var(--ink-3)" stroke-width="1.8" stroke-linecap="round"/>',
  };
  /* legenda de estado: mini-pill .st (fundo e glifo nos tokens --st-*) */
  [["done", "done", "done"], ["running", "run", "running"], ["waiting", "review", "waiting"], ["error", "error", "error"], ["pending", "draft", "draft"], ["skipped", "paused", "skipped"]].forEach(([k, t, ic]) => {
    SWATCH[k] = '<rect x="3" y="1" width="22" height="18" rx="6" fill="var(--st-' + t + '-bg)"/><g transform="translate(8 3) scale(.5)" fill="currentColor" style="color:var(--st-' + t + '-fg)">' + iconBody("st-" + ic) + "</g>";
  });
  const LEGENDS = {
    architecture: [["cube", "Componente"], ["accent", "Nó em destaque"], ["ext", "Serviço externo"], ["flow", "Tráfego em curso"], ["line", "Ligação sem tráfego"]],
    "app-flow": [["screen", "Tela"], ["process", "Processo"], ["decision", "Decisão"], ["io", "Entrada/Saída"], ["yesno", "Sim / Não"], ["main", "Caminho principal"], ["dashed", "Voltar"]],
    graph: [["done", "Concluído"], ["running", "Executando"], ["waiting", "Esperando você"], ["error", "Erro"], ["pending", "Pendente"], ["skipped", "Pulado"]],
  };
  Object.assign(SWATCH, {
    browser: '<rect x="2" y="3" width="24" height="15" rx="3" fill="var(--surface)" stroke="var(--c-cube-edge)"/><path d="M2 7h24" stroke="var(--c-cube-edge)"/><circle cx="5" cy="5" r=".9" fill="var(--ink-3)"/><circle cx="8" cy="5" r=".9" fill="var(--ink-3)"/>',
    start: '<rect x="2" y="5" width="24" height="10" rx="5" fill="var(--ink)"/>',
    process: '<rect x="3" y="4" width="22" height="12" rx="2.5" fill="var(--surface)" stroke="var(--ink-3)" stroke-width="1.3"/>',
    decision: '<path d="M14 1.5 L25 10 L14 18.5 L3 10Z" fill="var(--surface)" stroke="var(--ink-3)" stroke-width="1.3" stroke-linejoin="round"/>',
    io: '<path d="M7 4 H25 L21 16 H3Z" fill="var(--surface)" stroke="var(--ink-3)" stroke-width="1.3" stroke-linejoin="round"/>',
    yesno: '<circle cx="7" cy="10" r="6" fill="var(--a-green)"/><path d="M4.4 10.2l1.8 1.8 3.4-3.6" fill="none" stroke="var(--c-on-accent)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="21" cy="10" r="6" fill="var(--a-red)"/><path d="M19 8l4 4M23 8l-4 4" stroke="var(--c-on-accent)" stroke-width="1.5" stroke-linecap="round"/>',
  });
  function legendSvg(key) { return `<svg viewBox="0 0 28 20" aria-hidden="true">${SWATCH[key] || ""}</svg>`; }

  /* ───────── Viewer ───────── */
  const DEFAULTS = { kind: "architecture", pan: false, zoom: false, askBar: true, focusOnClick: false, maxFit: 1.2, minFit: 0.5, align: "center", pad: { t: 112, r: 64, b: 132, l: 64 }, legend: true, hint: null, interactive: true, flowColor: null, route: null, wrap: true };

  function Viewer(root, opts) {
    const o = (this.o = Object.assign({}, DEFAULTS, opts));
    this.root = root; this.sel = new Set(); this.nodes = new Map(); this.edgeEls = []; this.view = { k: 1, tx: 0, ty: 0 }; this.touched = false; this.spec = null;
    root.classList.add("dg", "dgscope"); if (o.pan) root.classList.add("is-pan"); if (o.dragNodes) root.classList.add("dg--drag"); if (o.cls) root.classList.add(...o.cls.split(" "));
    root.innerHTML = "";
    this.svg = el("svg", { class: "dg__svg", role: "group", "aria-label": o.label || "Diagrama" });
    /* vista que o usuário move (zoom/pan): o SVG vira uma camada própria; durante o gesto a GPU só escala/translada o desenho já pronto
       (ver _apply). A prévia muda não ganha camada: não tem gesto. */
    this._fast = !!(o.interactive && (o.zoom || o.pan)); if (this._fast) { this.svg.style.willChange = "transform"; this.svg.style.transformOrigin = "0 0"; }
    this.world = el("g", { class: "dg__world" });
    this.L = {}; ["groups", "edges", "details", "nodes", "top"].forEach((k) => { this.L[k] = el("g", { class: "dgL-" + k }); this.world.appendChild(this.L[k]); });
    this.svg.appendChild(this.world); root.appendChild(this.svg);
    /* tráfego das ligações: pontos HTML animados só com transform/opacity (compositor, sem repintar o SVG), entre o desenho e os controles */
    this.fx = h("div", { class: "dg__fx", "aria-hidden": "true" }); root.appendChild(this.fx); if (o.flowColor) this.fx.style.setProperty("--c-flow", o.flowColor);
    this._timers = new Set(); this._fxMap = new Map(); this._pz = { user: false, auto: false };
    if (o.interactive && (o.zoom || o.pan)) {
      root.tabIndex = 0; root.setAttribute("role", "group");
      root.setAttribute("aria-label", (o.label || "Diagrama") + ". Setas movem a vista, mais e menos dão zoom, zero ajusta à tela.");
    }
    this.legendEl = h("div", { class: "dg__legend", "aria-label": "Legenda" }); this.ctl = h("div", { class: "dg__ctl" });
    this.bar = h("div", { class: "dgbar", hidden: true, role: "toolbar", "aria-label": "Seleção" });
    this.marq = h("div", { class: "dg__marq", hidden: true }); this.stateEl = h("div", { class: "dg__state", hidden: true, role: "status" });
    /* tooltip próprio (descrição do nó, do bloco da tela ou da ligação): mouse e foco do teclado; o <title> nativo não é usado */
    this.tip = h("div", { class: "dg__tip", role: "tooltip", hidden: true });
    root.append(this.legendEl, this.ctl, this.bar, this.marq, this.stateEl, this.tip);
    const tipAt = (t) => { const x = t && t.closest ? t.closest("[data-tip]") : null; if (!x || !this.svg.contains(x) || this._dragging) { this.tip.hidden = true; return; } this._showTip(x); };
    this.svg.addEventListener("pointerover", (e) => { if (e.pointerType !== "touch") tipAt(e.target); });
    this.svg.addEventListener("pointerleave", () => { this.tip.hidden = true; });
    this.svg.addEventListener("pointerdown", () => { this.tip.hidden = true; });
    this.svg.addEventListener("wheel", () => { this.tip.hidden = true; }, { passive: true });
    this.svg.addEventListener("focusin", (e) => tipAt(e.target));
    this.svg.addEventListener("focusout", () => { this.tip.hidden = true; });
    if (o.hint) root.appendChild(h("div", { class: "dg__hint", text: o.hint }));
    this._buildControls(); this._bind();
    this.ro = new ResizeObserver(() => { if (!this.spec) return; if (!this.touched) this.fit(false); this._placeBar(); });
    this.ro.observe(root);
    /* movimento reduzido ligado/desligado com o app aberto: troca pontos animados por traços fixos */
    this._mq = matchMedia("(prefers-reduced-motion: reduce)"); this._onMq = () => { if (this.spec && !this._gone) { this._draw(); this._reforce(); this._syncSel(); } };
    if (this._mq.addEventListener) this._mq.addEventListener("change", this._onMq);
  }
  const VP = Viewer.prototype;

  /** setTimeout que morre junto com o Viewer. */
  VP._later = function (fn, ms) { const id = setTimeout(() => { this._timers.delete(id); if (!this._gone) fn(); }, ms); this._timers.add(id); return id; };
  VP._dots = function () { return this.o.flowDots !== false && !(global.ArmesMotion && global.ArmesMotion.reduce()); };

  /* ── tráfego das ligações (pontos HTML no compositor) ──
     Cada ligação com tráfego ganha poucos pontos que percorrem a curva (keyframes de transform amostrados do próprio caminho).
     Somem sob o rótulo da ligação e perto das pontas. Custo de CPU ≈ zero, porque nada é repintado. */
  VP._fxDirty = function () {
    if (this._gone) return;
    if (this._dragging || this._reorg) { this.fx.classList.add("is-stale"); clearTimeout(this._fxT); this._fxT = setTimeout(() => this._fxDirty(), 120); return; }
    clearTimeout(this._fxT); this._fxT = 0; this._fxBuild();
  };
  VP._fxClear = function (key) {
    const m = this._fxMap, go = (k, r) => { r.anims.forEach((a) => { try { a.cancel(); } catch (e) { /* ok */ } }); r.els.forEach((x) => x.remove()); m.delete(k); };
    if (key) { const r = m.get(key); if (r) go(key, r); } else [...m].forEach(([k, r]) => go(k, r));
  };
  VP._fxBuild = function () {
    const fx = this.fx, want = new Map();
    if (this._dots()) this.edgeEls.forEach((x) => { if (x.flowOn) want.set(x.key, x); });
    [...this._fxMap.keys()].forEach((k) => { const w = want.get(k), r = this._fxMap.get(k); if (!w || r.sig !== this._fxSig(w)) this._fxClear(k); });
    want.forEach((x, k) => { if (!this._fxMap.has(k)) this._fxEdge(x); });
    fx.classList.remove("is-stale"); this._applyPause();
  };
  VP._fxSig = function (x) { return x.d + "|" + x.st + "|" + (x.lrect ? Math.round(x.lrect.x0) + "," + Math.round(x.lrect.y0) : ""); };
  VP._fxEdge = function (x) {
    const len = x.len; if (!(len > 60)) return;
    const N = Math.max(10, Math.ceil(len / 20)), P = [];
    for (let i = 0; i <= N; i++) { const q = x.at((len * i) / N); P.push({ x: q.x, y: q.y, s: (len * i) / N }); }
    const lr = x.lrect ? { x0: x.lrect.x0 - 2, y0: x.lrect.y0 - 2, x1: x.lrect.x1 + 2, y1: x.lrect.y1 + 2 } : null;
    const vis = P.map((p) => (p.s < 16 || p.s > len - 18 || (lr && inR(p, lr, 0)) ? 0 : 1));
    const speed = 44, T = Math.max(5, Math.min(16, len / speed)) * 1000, packets = Math.max(1, Math.min(3, Math.round(len / 240))), gap = 12;
    const rec = { sig: this._fxSig(x), els: [], anims: [] }, active = x.st === "active";
    for (let j = 0; j < packets; j++) for (let d = 0; d < (this.o.flowTail === false ? 1 : 2); d++) {
      const dot = h("i", { class: "dg__dot" + (active ? " is-active" : "") + (d ? " is-tail" : "") });
      const frames = P.map((p, i) => ({ offset: i / N, transform: `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`, opacity: vis[i] ? (d ? 0.55 : 1) : 0 }));
      this.fx.appendChild(dot);
      const ph = (j / packets) - (d * gap) / len, a = dot.animate(frames, { duration: T, iterations: Infinity, easing: "linear", delay: -(((ph % 1) + 1) % 1) * T });
      rec.els.push(dot); rec.anims.push(a);
    }
    this._fxMap.set(x.key, rec);
  };
  /** pausa de quem usa (botão Pausar) e pausa automática (fora da tela ou janela oculta) */
  VP.setPaused = function (p) { this._pz.user = !!p; this._applyPause(); };
  VP.setAutoPause = function (p) { this._pz.auto = !!p; this._applyPause(); };
  VP._applyPause = function () {
    const p = this._pz.user || this._pz.auto; this.root.classList.toggle("is-paused", p);
    this._fxMap.forEach((r) => r.anims.forEach((a) => { try { p ? a.pause() : a.play(); } catch (e) { /* ok */ } }));
  };

  VP._buildControls = function () {
    const o = this.o, mk = (ic, label, fn, txt) => { const b = h("button", { type: "button", class: txt ? "" : "ico-btn", "aria-label": label, title: label, html: iconSvg(ic) + (txt ? `<span>${txt}</span>` : "") }); b.addEventListener("click", fn); return b; };
    if (o.zoom) {
      this.ctl.append(mk("minus", "Diminuir zoom", () => this.zoomBy(1 / 1.25)), mk("plus", "Aumentar zoom", () => this.zoomBy(1.25)), mk("fit", "Ajustar à tela", () => { this.touched = false; this.fit(true); }, "Ajustar"));
      [["Diminuir zoom", "Diminuir zoom (−)"], ["Aumentar zoom", "Aumentar zoom (+)"], ["Ajustar à tela", "Ajustar à tela (0)"]].forEach(([a, t], i) => { this.ctl.children[i].title = t; });
    }
    if (o.dragNodes) { const b = mk("layout", "Reorganizar: volta ao auto-layout", () => this.reorganize(), "Reorganizar"); b.disabled = true; this._reorgBtn = b; this.ctl.append(b); }
    if (o.finish) this.ctl.append(mk("sparkle", "Rever a chegada", () => this.celebrate(), "Chegada"));
    if (o.replay) this.ctl.append(mk("replay", "Reproduzir a entrada de novo", () => this.setSpec(this.spec, { animate: true }), "Reproduzir"));
    if (o.pause) {
      const b = mk("pause", "Pausar animações", () => { const p = !this._pz.user; this.setPaused(p); b.setAttribute("aria-pressed", p); b.title = p ? "Retomar animações" : "Pausar animações"; b.setAttribute("aria-label", b.title); b.querySelector("span").textContent = p ? "Retomar" : "Pausar"; }, "Pausar");
      b.setAttribute("aria-pressed", "false"); this.ctl.append(b);
    }
    if (!this.ctl.children.length) this.ctl.hidden = true;
  };

  VP.setState = function (kind, msg) {
    const s = this.stateEl; this._st = kind ? [kind, msg] : null; if (!kind) { s.hidden = true; return; }
    const T = { empty: ["Sem diagrama ainda", msg || "Quando a IA enviar um evento diagram, o desenho aparece aqui."], loading: ["Desenhando", msg || "A IA está montando o grafo."], error: ["Não foi possível desenhar", msg || "O JSON enviado tem um problema."] }[kind];
    const art = kind === "loading"
      ? `<svg viewBox="0 0 96 80" aria-hidden="true"><path class="skel" d="M20 30l14-8 14 8v16l-14 8-14-8z"/><path class="skel" d="M48 18l14-8 14 8v16l-14 8-14-8z"/><path class="skel" d="M48 50l14-8 14 8v16l-14 8-14-8z"/></svg>`
      : `<svg viewBox="0 0 24 24" aria-hidden="true" style="width:40px;height:40px;fill:currentColor;color:${kind === "error" ? "var(--a-red)" : "var(--ink-3)"}">${iconBody(kind === "error" ? "alert" : "diamond")}</svg>`;
    s.innerHTML = `<div>${art}<strong>${T[0]}</strong><p></p></div>`; s.querySelector("p").textContent = T[1]; s.hidden = false;
  };

  /** Desenha (ou redesenha) o spec já validado. */
  VP.setSpec = function (spec, opt) {
    if (this._gone) return;   /* viewer já desmontado (troca de rota, JSON ou fonte chegando depois): nada a desenhar */
    opt = opt || {}; const o = this.o; this.spec = spec;
    ["groups", "edges", "details", "nodes", "top"].forEach((k) => (this.L[k].textContent = ""));
    this.nodes.clear(); this.edgeEls = []; this.stateEl.hidden = true;
    if (!spec.nodes.length) { if (this._st) this.setState(...this._st); else this.setState("empty"); this._renderLegend(); this._syncSel(); this._fxBuild(); return; }
    const kind = spec.kind, byId = new Map(spec.nodes.map((n) => [n.id, n]));
    const spine = new Set(); spec.edges.forEach((e) => { if (e.main) { spine.add(e.from); spine.add(e.to); } });
    /* fluxo ou grafo comprido (mais de 7 nós e camadas demais para uma fila só) quebra em linhas, em serpentina; o resto não muda */
    const flow = kind === "app-flow", device = devOf(spec), DW = DEVICES[device].w, DH = DEVICES[device].h;
    const wr = o.wrap && kind !== "architecture" ? {
      minNodes: 7, minLayers: flow ? 6 : 7, per: 6, gapRows: flow ? 90 / (DH + 118) : 70 / 124, groups: (spec.groups || []).map((g) => g.members || []),
      px: flow ? DW + 262 : 296, py: flow ? DH + 118 : 124, nw: flow ? DW : 200, nh: flow ? DH : 80, ref: { w: 700, h: 400 }, gain: 1.2
    } : null;
    const lay = autoLayout(spec.nodes, spec.edges, spine, wr);
    // passo do caminho principal (ordem das telas pelo caminho principal)
    if (kind === "app-flow") {
      spec.nodes.forEach((n) => { delete n._step; });
      const order = spec.nodes.filter((n) => spine.has(n.id) && !(SHAPES.includes(n.shape) && n.shape !== "screen")).sort((a, b) => lay.layer.get(a.id) - lay.layer.get(b.id)); order.forEach((n, i) => (n._step = i + 1));
    }
    const hasIn = {}, hasOut = {};
    spec.edges.forEach((e, i) => { if (lay.back.has(i)) return; hasOut[e.from] = 1; hasIn[e.to] = 1; });
    // posição: manual (sessão) > x,y do JSON > auto-layout
    const D = 228, U = { x: SQ3 * D, y: -0.5 * D }, V = { x: SQ3 * D, y: 0.5 * D };
    let order = 0; this.manual = this.manual || this._loadManual();
    spec.nodes.forEach((n) => {
      const l = lay.layer.get(n.id), r = lay.row.get(n.id) - 0;
      let pos;
      if (kind === "architecture") pos = { x: l * U.x + r * V.x, y: l * U.y + r * V.y };
      else if (lay.lines) pos = { x: lay.col.get(n.id) * wr.px, y: (r + lay.lines[lay.line.get(n.id)].y0) * wr.py };
      else if (kind === "app-flow") pos = { x: l * (DW + 262), y: r * (DH + 118) };
      else pos = { x: l * 296, y: r * 124 };
      const auto = pos, man = this.manual[n.id] || (Number.isFinite(n.x) && Number.isFinite(n.y) ? { x: n.x, y: n.y } : null);
      if (man && o.dragNodes) pos = { x: man.x, y: man.y };
      let b;
      const hots = spec.edges.filter((e) => e.from === n.id && e.fromHot).map((e) => e.fromHot);
      if (kind === "architecture") b = buildCube(n, { sides: { l: !!hasIn[n.id], r: !!hasOut[n.id] } });
      else if (kind === "app-flow") b = buildFlowNode(n, { hots, device });
      else b = buildGraphNode(n);
      b.pos = pos; b.auto = auto; b.n = n; b.layer = l; b.idx = order++;
      const tip = tipOf(n, kind); if (tip) { b.g.setAttribute("data-tip", tip); b.g.setAttribute("aria-label", (n.aria || n.label) + ". " + tip); }
      const wrap = el("g", { transform: `translate(${pos.x.toFixed(1)} ${pos.y.toFixed(1)})`, "data-wrap": n.id });
      b.g.querySelector(".dgn__in").style.setProperty("--d", Math.round(b.layer * 110 + (b.idx % 3) * 30) + "ms");
      wrap.appendChild(b.g); b.wrap = wrap;
      this.nodes.set(n.id, b);
    });
    /* fluxo numa fila só: cada camada ocupa a largura do seu nó mais largo (formas de fluxograma são menores que telas) */
    if (flow && !lay.lines) {
      const lw = []; this.nodes.forEach((b) => { lw[b.layer] = Math.max(lw[b.layer] || 0, b.w || DW); });
      const X = [0]; for (let l = 1; l < lw.length; l++) X[l] = X[l - 1] + (lw[l - 1] || DW) / 2 + 200 + (lw[l] || DW) / 2;
      this.nodes.forEach((b, id) => {
        const auto = { x: X[b.layer] || 0, y: b.auto.y }, man = this.manual[id] || (Number.isFinite(b.n.x) && Number.isFinite(b.n.y) ? b.n : null);
        b.auto = auto; if (!(man && o.dragNodes)) { b.pos = { x: auto.x, y: auto.y }; b.wrap.setAttribute("transform", `translate(${auto.x.toFixed(1)} ${auto.y.toFixed(1)})`); }
      });
    }
    this.world.insertBefore(this.L.edges, kind === "graph" ? this.L.details : this.L.top);
    this._lay = lay; this._byId = byId; this._sortNodes();
    this._draw();
    this._renderLegend();
    // eventos dos nós
    this.nodes.forEach((b, id) => this._wireNode(b, id));
    if (!this.touched || opt.fit) this.fit(false);
    if (opt.animate !== false && o.interactive) this._enter();
    if (this._st) this.setState(...this._st);
    if (this._reorgBtn) this._reorgBtn.disabled = !this.hasManual();
    this._syncSel(); this._reforce();
    /* fonte ainda carregando: redesenha uma vez quando terminar (medidas de texto mudam). Com a fonte já pronta não há segundo desenho. */
    if (!this._fc) { this._fc = 1; this._later(() => { const f = document.fonts; if (f && f.status === "loading") f.ready.then(() => { if (this.spec && !this._gone) this.setSpec(this.spec, { animate: false }); }); }, 0); }
  };

  /** Ordem de profundidade isométrica: quem está mais abaixo (y maior) é desenhado por cima. */
  VP._sortNodes = function () {
    [...this.nodes.values()].sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x).forEach((b) => this.L.nodes.appendChild(b.wrap));
  };

  /** Redesenha o que depende da posição dos nós: detalhes, grupos, ligações, rótulos. */
  VP._draw = function () {
    if (this._gone || !this.spec || !this._lay) return;
    const spec = this.spec, o = this.o, kind = spec.kind, lay = this._lay, byId = this._byId;
    ["groups", "edges", "details", "top"].forEach((k) => (this.L[k].textContent = ""));
    this.details = []; this.groups = []; this.edgeEls = [];
    this.nodes.forEach((b) => {
      b.wrap.setAttribute("transform", `translate(${b.pos.x.toFixed(1)} ${b.pos.y.toFixed(1)})`);
      b.world = { x0: b.pos.x + b.bbox.x0, y0: b.pos.y + b.bbox.y0, x1: b.pos.x + b.bbox.x1, y1: b.pos.y + b.bbox.y1 };
      b.lblW = b.lbl ? { x0: b.pos.x + b.lbl.x0, y0: b.pos.y + b.lbl.y0, x1: b.pos.x + b.lbl.x1, y1: b.pos.y + b.lbl.y1 } : null;
    });
    // detalhes (caixas de código) para arquitetura: a linha-guia nunca atravessa o título do cubo
    if (kind === "architecture") spec.nodes.forEach((n) => {
      if (!n.detail) return; const b = this.nodes.get(n.id), box = buildCodeBox(n.detail), side = n.detail.side === "tl" ? "tl" : "br";
      const cx = b.pos.x, cy = b.pos.y, A = side === "tl" ? { x: cx + b.cornerTL.x, y: cy + b.cornerTL.y } : { x: cx + b.cornerBR.x, y: cy + b.cornerBR.y };
      const r = 12; let bx, by, path;
      if (side === "tl") {
        const vx = Math.min(A.x - 18, b.lblW ? b.lblW.x0 - 14 : A.x - 18), tx = vx - 28;
        bx = tx - box.w; by = A.y - 50 - box.h / 2;
        const midY = by + Math.min(26, box.h / 2);
        path = `M${A.x},${A.y} L${vx + r},${A.y} Q${vx},${A.y} ${vx},${A.y - r} L${vx},${midY + r} Q${vx},${midY} ${vx - r},${midY} L${tx},${midY}`;
      } else {
        bx = A.x + 44; by = A.y + 44 - box.h / 2;
        const midY = by + Math.min(26, box.h / 2);
        path = `M${A.x},${A.y} L${A.x},${midY - r} Q${A.x},${midY} ${A.x + r},${midY} L${bx},${midY}`;
      }
      const g = el("g", { class: "dgd", "data-for": n.id, style: `--d:${Math.round(b.layer * 110 + 260)}ms` }, el("path", { class: "lead__line", d: path }), el("g", { transform: `translate(${bx} ${by})` }, box.g));
      this.L.details.appendChild(g); this.details.push({ id: n.id, g, x0: bx, y0: by, x1: bx + box.w, y1: by + box.h });
    });
    // grupos (seguem os membros)
    (spec.groups || []).forEach((gr) => {
      const ms = (gr.members || []).map((id) => this.nodes.get(id)).filter(Boolean); if (!ms.length) return;
      const x0 = Math.min(...ms.map((m) => m.world.x0)) - 22, y0 = Math.min(...ms.map((m) => m.world.y0)) - 52, x1 = Math.max(...ms.map((m) => m.world.x1)) + 22, y1 = Math.max(...ms.map((m) => m.world.y1)) + 18;
      const g = el("g", { class: "grp", style: "--d:0ms" }, el("rect", { class: "grp__box", x: x0, y: y0, width: x1 - x0, height: y1 - y0 }), el("text", { class: "grp__lbl", x: x0 + 24, y: y0 + 26, text: gr.label || "" }));
      this.L.groups.appendChild(g); this.groups.push({ x0, y0, x1, y1 });
    });
    // ligações: portas espalhadas, curvas que contornam nós, caixas e títulos; depois rótulos sem colisão
    const slots = {};
    /* em fluxo quebrado em linhas: "v" = a ligação muda de linha (sai por baixo e chega por cima, ou o inverso no retorno);
       "w" = corre para a esquerda numa linha de volta. Sem quebra o modo é sempre nulo e nada muda. */
    const lines = lay.lines, lineOf = (id) => (lines ? lay.line.get(id) : 0);
    const modeOf = (e, i) => { if (!lines || e.from === e.to) return null; const a = lineOf(e.from), b = lineOf(e.to); return a !== b ? "v" : !lay.back.has(i) && lines[a].rev ? "w" : null; };
    const side = (e, i) => { const m = modeOf(e, i); return m === "v" ? (lineOf(e.to) > lineOf(e.from) ? ["b", "t"] : ["t", "b"]) : m === "w" ? ["l", "r"] : lay.back.has(i) || e.from === e.to ? ["b", "b"] : ["r", "l"]; };
    spec.edges.forEach((e, i) => { const [s1, s2] = side(e, i); (slots[e.from + s1] = slots[e.from + s1] || []).push({ i, end: "from" }); (slots[e.to + s2] = slots[e.to + s2] || []).push({ i, end: "to" }); });
    const off = {};
    Object.keys(slots).forEach((k) => { const arr = slots[k]; arr.sort((a, b) => { const ea = spec.edges[a.i], eb = spec.edges[b.i]; const oa = this.nodes.get(a.end === "from" ? ea.to : ea.from), ob = this.nodes.get(b.end === "from" ? eb.to : eb.from); return oa.pos.y - ob.pos.y || oa.pos.x - ob.pos.x; }); arr.forEach((s, j) => { off[s.i + s.end] = (j - (arr.length - 1) / 2) * 16; }); });
    const ports = (e, i, s1, s2, A, B, vert, alt) => {
      const a1 = A.anch(s1), a2 = B.anch(s2), oa = A.spread && !alt && (s1 !== "t" || vert) ? off[i + "from"] || 0 : 0, ob = B.spread && (s2 !== "t" || vert) ? off[i + "to"] || 0 : 0;
      const hz = (s) => s === "b" || (vert && s === "t");
      let p1 = { x: A.pos.x + a1.x + (hz(s1) ? oa : 0), y: A.pos.y + a1.y + (hz(s1) ? 0 : oa) };
      const p2 = { x: B.pos.x + a2.x + (hz(s2) ? ob : 0), y: B.pos.y + a2.y + (hz(s2) ? 0 : ob) };
      if (e.fromHot && A.hot && A.hot[e.fromHot] && !(vert && s1 === "t")) p1 = { x: A.pos.x + A.hot[e.fromHot].x, y: A.pos.y + A.hot[e.fromHot].y };
      return { p1, p2, a2 };
    };
    const geo = spec.edges.map((e, i) => {
      const A = this.nodes.get(e.from), B = this.nodes.get(e.to), back = lay.back.has(i) || e.from === e.to;
      // ligação de retorno: por baixo; se o desenho não for de cubos e algo atrapalhar, tenta por cima
      // mudando de linha: de preferência reto na vertical; se houver nó no caminho, sai pelo lado e contorna
      const m = modeOf(e, i), sd = m ? side(e, i) : null, sides = m === "v" ? [sd, ["r", sd[1]], ["l", sd[1]]] : m ? [sd] : back ? (A.kind !== "cube" && B.kind !== "cube" && e.from !== e.to ? [["b", "b"], ["t", "t"]] : [["b", "b"]]) : [["r", "l"]];
      let best = null;
      sides.forEach(([s1, s2], k) => {
        const pp = ports(e, i, s1, s2, A, B, m === "v", m === "v" && k > 0), rt = this._route(pp.p1, pp.p2, back, e, s1 === "t" ? -1 : 1, m, s1);
        if (!best || rt.score < best.rt.score) best = Object.assign(pp, { rt, back });
      });
      return best;
    });
    this._edgeKeys = {}; const placed = [];
    spec.edges.forEach((e, i) => {
      const g0 = geo[i], rt = g0.rt, p2 = g0.p2, a2 = g0.a2, p1 = g0.p1, A = this.nodes.get(e.from), back = g0.back;
      const st = kind === "graph" ? this._edgeState(e, byId) : null;
      const cls = (st ? " e-" + st : "") + (e.dashed || (kind === "app-flow" && back) ? " is-dashed" : "") + (e.main ? " is-main" : "");
      const flowOn = kind === "graph" ? st === "active" : !!e.flow, dots = flowOn && this._dots();
      const dly = Math.round(A.layer * 110 + 150) + "ms";
      let key = "e:" + e.from + ">" + e.to; if (this._edgeKeys[key]) key += "#" + (this._edgeKeys[key] + 1); this._edgeKeys[key] = (this._edgeKeys[key] || 0) + 1;
      const line = el("g", { class: "dge" + cls, "data-i": i, "data-key": key, style: `--d:${dly}` + (o.flowColor ? ";--c-flow:" + o.flowColor : "") }, el("path", { class: "dge__line", d: rt.d, pathLength: 1 }), flowOn && !dots ? el("path", { class: "dge__flow", d: rt.d }) : null);
      if (o.interactive && o.selectEdges) {
        const len = rt.len, hit = el("path", { class: "dge__hit", d: rt.d, "stroke-dasharray": Math.max(1, len - 56).toFixed(1) + " " + (len + 10).toFixed(1), "stroke-dashoffset": -28 });
        line.appendChild(hit); this._wireEdge(hit, i, key);
      }
      this.L.edges.appendChild(line);
      const top = el("g", { class: "dge-top" + cls, "data-i": i, style: `--d:${dly}` });
      if (this.sel.has(key)) { line.classList.add("is-sel"); top.classList.add("is-sel"); }
      const gap = a2.gap || 0, rad = (rt.ang * Math.PI) / 180, tip = { x: p2.x - Math.cos(rad) * gap, y: p2.y - Math.sin(rad) * gap };
      if (kind === "architecture") top.appendChild(el("circle", { class: "dge__term", cx: p1.x.toFixed(1), cy: p1.y.toFixed(1), r: 3.2 }));
      top.appendChild(el("path", { class: "dge__arrow", d: "M0,0 L-9,-4.6 L-6.5,0 L-9,4.6Z", transform: `translate(${tip.x.toFixed(1)} ${tip.y.toFixed(1)}) rotate(${rt.ang})` }));
      let mid = rt.mid, lrect = null;
      if (e.label || e.gesture || ANSWERS[e.answer]) { const lb = this._label(e); const pk = this._placeLabel(rt, lb, e, placed, geo, i); mid = pk; lrect = pk.rect; lb.g.setAttribute("transform", `translate(${mid.x.toFixed(1)} ${mid.y.toFixed(1)})`); top.appendChild(lb.g); if (o.interactive && o.selectEdges) { lb.g.classList.add("is-hit"); this._wireEdge(lb.g, i, key); } }
      this.L.top.appendChild(top);
      this.edgeEls.push({ e, line, top, from: e.from, to: e.to, st, flowOn, d: rt.d, mid, key, len: rt.len, at: rt.at, pts: rt.pts, lrect, ang: rt.ang });
    });
    this._fxDirty();
  };

  const inR = (p, r, m) => p.x > r.x0 - m && p.x < r.x1 + m && p.y > r.y0 - m && p.y < r.y1 + m;
  const ovR = (a, b) => a.x1 > b.x0 && a.x0 < b.x1 && a.y1 > b.y0 && a.y0 < b.y1;

  /** Curva feita de segmentos cúbicos e medida por comprimento de arco em JS puro. Nada de getPointAtLength/getTotalLength:
      cada chamada atravessa o layout do SVG e era o maior custo de montar um diagrama (centenas por ligação). */
  function mkCurve(p1, segs) {
    const S = []; let a = p1; segs.forEach((s) => { S.push([a, s[0], s[1], s[2]]); a = s[2]; });
    const bz = (s, t) => { const u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t; return { x: w0 * s[0].x + w1 * s[1].x + w2 * s[2].x + w3 * s[3].x, y: w0 * s[0].y + w1 * s[1].y + w2 * s[2].y + w3 * s[3].y }; };
    const STEP = 32, tab = [{ x: p1.x, y: p1.y, s: 0 }]; let acc = 0, prev = tab[0];
    S.forEach((s) => { for (let i = 1; i <= STEP; i++) { const q = bz(s, i / STEP); acc += Math.hypot(q.x - prev.x, q.y - prev.y); prev = { x: q.x, y: q.y, s: acc }; tab.push(prev); } });
    const len = acc, last = tab[tab.length - 1], f2 = (v) => +v.toFixed(2);
    const at = (L) => {
      if (L <= 0) return { x: p1.x, y: p1.y };
      if (L >= len) return { x: last.x, y: last.y };
      let lo = 0, hi = tab.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m].s < L) lo = m; else hi = m; }
      const A = tab[lo], B = tab[hi], f = (L - A.s) / ((B.s - A.s) || 1); return { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f };
    };
    const d = "M" + f2(p1.x) + "," + f2(p1.y) + segs.map((s) => " C" + f2(s[0].x) + "," + f2(s[0].y) + " " + f2(s[1].x) + "," + f2(s[1].y) + " " + f2(s[2].x) + "," + f2(s[2].y)).join("");
    return { d, len, at };
  }

  /** Curva suave entre duas portas. Gera candidatas (arcos maiores, para cima e para baixo), mede quantos pontos
      caem em cima de outros nós, títulos de cubos e caixas de código, e fica com a primeira que não bate em nada
      (ou com a que bate menos). */
  VP._route = function (p1, p2, back, e, dir, mode, s1) {
    /* mode "w": linha que corre para a esquerda (quebra em serpentina), a mesma curva espelhada; mode "v": muda de linha, na vertical */
    const sx = mode === "w" ? -1 : 1, dx = (p2.x - p1.x) * sx, dy = p2.y - p1.y, P = (x, y) => ({ x, y });
    const meas = (segs) => {
      const c = mkCurve(p1, segs), len = c.len, N = Math.max(24, Math.min(110, Math.ceil(len / 7))), pts = [];
      for (let i = 0; i <= N; i++) pts.push(c.at((len * i) / N));
      const a = c.at(Math.max(0, len - 7)), b = c.at(len);
      return { d: c.d, len, at: c.at, pts, ang: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, mid: c.at(len / 2), score: 0 };
    };
    const score = (pts) => {
      let n = 0; const skip = Math.max(1, Math.round(pts.length * 0.03));
      for (let i = skip; i < pts.length - skip; i++) {
        const p = pts[i];
        for (const [id, b] of this.nodes) {
          if (id === e.from || id === e.to) { if (b.lblW && inR(p, b.lblW, 5)) n += 2; continue; }
          if (inR(p, b.world, 6)) n++;
        }
        for (const d of this.details || []) if (inR(p, d, 6)) n++;
      }
      return n;
    };
    const pick = (list) => { let best = null; for (const segs of list) { const r = meas(segs); r.score = score(r.pts); if (!best || r.score < best.score) best = r; if (!r.score) break; } return best; };
    if (mode === "v") {
      // sai de um lado e chega ao outro na vertical; se algo atrapalhar, arqueia para os lados
      const sy = Math.sign(dy) || 1, kv = Math.max(36, Math.abs(dy) * 0.45), list = [];
      if (s1 === "r" || s1 === "l") for (const k of [70, 130, 200]) list.push([[P(p1.x + (s1 === "r" ? k : -k), p1.y), P(p2.x, p2.y - sy * kv), p2]]);
      else for (const bow of [0, 60, -60, 120, -120, 190, -190]) list.push([[P(p1.x + bow, p1.y + sy * kv), P(p2.x + bow, p2.y - sy * kv), p2]]);
      return pick(list);
    }
    if (back) {
      const up = dir < 0, ys = [64, 120, 190, 280].map((v) => (up ? Math.min(p1.y, p2.y) - v : Math.max(p1.y, p2.y) + v));
      return pick(ys.map((yb) => [[P(p1.x, yb), P(p2.x, yb), p2]]));
    }
    const k0 = Math.max(40, Math.min(220, Math.abs(dx) * 0.45));
    const mk = (bow, k) => {
      if (dx < 48) { const kv = Math.max(40, Math.abs(dy) * 0.5) * (Math.sign(dy) || 1), o = 50 + bow + (k - k0) / 2; return [[P(p1.x + sx * o, p1.y + kv), P(p2.x - sx * o, p2.y - kv), p2]]; }
      if (!bow) return [[P(p1.x + sx * k, p1.y), P(p2.x - sx * k, p2.y), p2]];
      const m = P((p1.x + p2.x) / 2, (p1.y + p2.y) / 2 + bow), k2 = Math.max(30, Math.abs(dx) * 0.28);
      return [[P(p1.x + sx * k, p1.y), P(m.x - sx * k2, m.y), m], [P(m.x + sx * k2, m.y), P(p2.x - sx * k, p2.y), p2]];
    };
    const list = [];
    // alvo quase na vertical da origem: primeiro tenta "S" que sai longe e chega curto, subindo rente ao lado do título
    // (sem dar a volta por cima dele nem cruzá-lo)
    if (dx >= 8 && dx < 90 && Math.abs(dy) > 70) for (const ko of [dx + 12, dx + 26, 52, 68]) for (const ki of [8, 16]) list.push([[P(p1.x + sx * ko, p1.y), P(p2.x - sx * ki, p2.y), p2]]);
    for (const k of [k0, Math.min(340, k0 * 1.9 + 30)]) for (const bow of [0, 56, -56, 110, -110, 170, -170]) list.push(mk(bow, k));
    return pick(list);
  };

  /** Escolhe o ponto da curva onde o rótulo não cobre nós, títulos, caixas de código, outros rótulos nem outras ligações. */
  VP._placeLabel = function (rt, lb, e, placed, geo, self) {
    const len = rt.len, at = (t) => rt.at(len * t);
    const pref = e.labelAt != null ? e.labelAt : 0.5, cand = [pref];
    for (let s = 0.03; s < 0.46; s += 0.03) { cand.push(+(pref + s).toFixed(3), +(pref - s).toFixed(3)); }
    const hw = lb.w / 2 + 6, hh = lb.h / 2 + 6;
    const ovA = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    const cost = (p) => {
      const r = { x0: p.x - hw, y0: p.y - hh, x1: p.x + hw, y1: p.y + hh }; let n = 0;
      // sobreposição pesa pela área (o que cobre menos ganha); linhas de outras ligações pesam por ponto
      for (const b of this.nodes.values()) { if (ovR(r, b.world)) n += 6 + ovA(r, b.world) / 40; if (b.lblW && ovR(r, b.lblW)) n += 6 + ovA(r, b.lblW) / 40; }
      for (const q of placed) if (ovR(r, q)) n += 6 + ovA(r, q) / 40;
      for (const d of this.details || []) if (ovR(r, d)) n += 6 + ovA(r, d) / 40;
      (geo || []).forEach((g2, j) => { if (j === self) return; const ps = g2.rt.pts; for (let k = 0; k < ps.length; k++) { const q = ps[k]; if (q.x > r.x0 && q.x < r.x1 && q.y > r.y0 && q.y < r.y1) n++; } });
      return n;
    };
    let best = null;
    const consider = (p, t, ox, oy) => { const q = { x: p.x + ox, y: p.y + oy }, c = cost(q) + Math.abs(t - pref) * 3 + (ox || oy ? 2.5 : 0); if (!best || c < best.c) best = { p: q, c }; return c; };
    const ts = cand.filter((t) => t >= 0.08 && t <= 0.92);
    for (const t of ts) if (consider(at(t), t, 0, 0) < 0.4) break;
    // nenhum ponto livre em cima da linha (corredor estreito entre cubos): o rótulo vai encostado ao lado dela
    if (best.c >= 3) for (const t of ts) {
      const p = at(t), a = at(t - 0.01), b = at(t + 0.01);
      const steep = Math.abs(b.y - a.y) > Math.abs(b.x - a.x);
      (steep ? [[hw - 3, 0], [-(hw - 3), 0]] : [[0, hh - 3], [0, -(hh - 3)]]).forEach(([ox, oy]) => consider(p, t, ox, oy));
      if (best.c < 3) break;
    }
    const pick = best.p, rect = { x0: pick.x - hw, y0: pick.y - hh, x1: pick.x + hw, y1: pick.y + hh };
    placed.push(rect);
    return { x: pick.x, y: pick.y, rect };
  };

  /** Rótulo da ligação. Com gesto: círculo com a mão + retângulo branco de mesma altura com a descrição. */
  /* rótulo com o selo de sim (✓) ou não (✕) à esquerda (edge.answer) e o texto do tooltip (gesto, resposta, desc) */
  VP._label = function (e) {
    const ans = ANSWERS[e.answer] ? e.answer : null, base = e.label || e.gesture ? this._labelBase(e) : null;
    let out = base;
    if (ans) {
      const D = 22, g = el("g", { class: "elbl elbl--ans" + (e.main ? " is-main" : "") }), W = base ? D + 6 + base.w : D, hh = base ? base.h : D;
      g.appendChild(el("g", { class: "eans eans--" + ans, transform: `translate(${-W / 2 + D / 2} 0)` }, el("circle", { class: "eans__bg", r: D / 2 }),
        el("path", { class: "eans__ico", d: ans === "sim" ? "M-4.6,0.4 L-1.4,3.6 L4.8,-3.2" : "M-3.6,-3.6 L3.6,3.6 M3.6,-3.6 L-3.6,3.6" })));
      if (base) { base.g.setAttribute("transform", `translate(${-W / 2 + D + 6 + base.w / 2} 0)`); g.appendChild(base.g); }
      out = { g, w: W, h: hh };
    }
    const tip = [ans ? ANSWERS[ans] : "", e.gesture ? GESTURE_PT[gestureName(e.gesture)] || "" : "", e.label || ""].filter(Boolean).join(" · ") + (e.desc ? (e.label || ans || e.gesture ? ": " : "") + e.desc : "");
    if (tip && (e.desc || e.gesture || ans)) out.g.setAttribute("data-tip", tip);
    return out;
  };
  VP._labelBase = function (e) {
    const mono = e.mono;
    if (e.gesture) {
      const D = 48, name = gestureName(e.gesture), txt = e.label ? fit(e.label, 150, 12, 500, mono) : "", tw = txt ? measure(txt, 12, 500, mono) : 0, W = txt ? D + 8 + tw + 18 : D, x0 = -W / 2;
      const g = el("g", { class: "elbl elbl--g" + (e.main ? " is-main" : "") });
      if (txt) g.appendChild(el("rect", { class: "elbl__bg", x: x0 + D / 2, y: -D / 2, width: W - D / 2, height: D, rx: D / 2 }));
      g.appendChild(el("circle", { class: "elbl__cir", cx: x0 + D / 2, cy: 0, r: D / 2 }));
      g.appendChild(el("g", { class: "elbl__ico", transform: `translate(${x0 + D / 2} 0)` }, icon(name, 38)));
      if (txt) g.appendChild(el("text", { class: mono ? "mono" : "", x: x0 + D + 6, y: 4, text: txt }));
      return { g, w: W, h: D };
    }
    const txt = fit(e.label || "", 150, mono ? 11 : 12, 500, mono), tw = measure(txt, mono ? 11 : 12, 500, mono), w = tw + 22, hh = 24;
    const g = el("g", { class: "elbl" }, el("rect", { class: "elbl__bg", x: -w / 2, y: -hh / 2, width: w, height: hh }));
    g.appendChild(el("text", { class: mono ? "mono" : "", x: 0, y: 4, "text-anchor": "middle", text: txt }));
    return { g, w, h: hh };
  };

  /* ── posições manuais (arrastar cubos): sessão + JSON opcional x,y ── */
  VP._mkey = function () { return "armes.dg.pos:" + (this.o.persistKey || location.pathname); };
  VP._loadManual = function () { if (!this.o.dragNodes) return {}; try { return JSON.parse(sessionStorage.getItem(this._mkey()) || "{}") || {}; } catch (e) { return {}; } };
  VP._saveManual = function () {
    try { if (Object.keys(this.manual).length) sessionStorage.setItem(this._mkey(), JSON.stringify(this.manual)); else sessionStorage.removeItem(this._mkey()); } catch (e) { /* sem storage */ }
    if (this._reorgBtn) this._reorgBtn.disabled = !this.hasManual();
    if (this.o.onLayout) this.o.onLayout(Object.assign({}, this.manual));
  };
  VP.hasManual = function () { return !!((this.manual && Object.keys(this.manual).length) || (this.o.dragNodes && this.spec && this.spec.nodes.some((n) => Number.isFinite(n.x) && Number.isFinite(n.y)))); };
  /** Volta ao auto-layout (animado, 300 ms; sem animação com movimento reduzido). */
  VP.reorganize = function () {
    this.manual = {}; if (this.spec) this.spec.nodes.forEach((n) => { delete n.x; delete n.y; }); this._saveManual();
    const from = new Map([...this.nodes].map(([id, b]) => [id, { x: b.pos.x, y: b.pos.y }]));
    const done = () => { this._reorg = false; this.nodes.forEach((b) => (b.pos = { x: b.auto.x, y: b.auto.y })); this._draw(); this._sortNodes(); this._reforce(); this._syncSel(); if (!this.touched) this.fit(true); };
    cancelAnimationFrame(this._rafR);
    if (global.ArmesMotion && global.ArmesMotion.reduce()) { done(); return; }
    const t0 = performance.now(), dur = 300; this._reorg = true;
    const step = (now) => {
      if (this._gone) return;
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      this.nodes.forEach((b, id) => { const f = from.get(id); b.pos = { x: f.x + (b.auto.x - f.x) * e, y: f.y + (b.auto.y - f.y) * e }; });
      this._draw(); if (p < 1) this._rafR = requestAnimationFrame(step); else done();
    };
    this._rafR = requestAnimationFrame(step);
  };
  VP._wireDrag = function (b, id) {
    const g = b.g; let st = null;
    g.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !this.o.dragNodes) return;
      st = { x: e.clientX, y: e.clientY, p0: { x: b.pos.x, y: b.pos.y }, all: new Map([...this.nodes].map(([k, n]) => [k, { x: n.pos.x, y: n.pos.y }])), moved: false, id: e.pointerId };
    });
    g.addEventListener("pointermove", (e) => {
      if (!st || e.pointerId !== st.id) return; const dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (!st.moved) { if (Math.hypot(dx, dy) < 5) return; st.moved = true; try { g.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } this.root.classList.add("is-dragging"); this._hl(null); this._dragging = { id, st }; }
      const k = this.view.k; b.pos = { x: st.p0.x + dx / k, y: st.p0.y + dy / k };
      if (!this._drawQ) this._drawQ = requestAnimationFrame(() => { this._drawQ = 0; this._draw(); });
    });
    const end = (e) => {
      if (!st || e.pointerId !== st.id) return; const s = st; st = null;
      if (!s.moved) return; this.root.classList.remove("is-dragging");
      const cancelled = !this._dragging; this._dragging = null;   // Esc durante o arrasto já restaurou as posições
      this._suppressClick = true; this._later(() => (this._suppressClick = false), 0);
      cancelAnimationFrame(this._drawQ); this._drawQ = 0;
      if (cancelled) { this._fxDirty(); return; }
      if (e.type === "pointercancel") { this._restore(s); return; }
      this.manual[id] = { x: Math.round(b.pos.x), y: Math.round(b.pos.y) }; b.pos = { x: this.manual[id].x, y: this.manual[id].y };
      this._draw(); this._sortNodes(); this._saveManual(); this._reforce(); this._syncSel();
    };
    g.addEventListener("pointerup", end); g.addEventListener("pointercancel", end);
    this._dragEsc = this._dragEsc || ((ev) => { if (ev.key === "Escape" && this._dragging) { const d = this._dragging; this._dragging = null; this.root.classList.remove("is-dragging"); this._restore(d.st); } });
  };
  VP._restore = function (s) { s.all.forEach((p, k) => { const n = this.nodes.get(k); if (n) n.pos = { x: p.x, y: p.y }; }); this._draw(); this._sortNodes(); this._reforce(); this._syncSel(); };

  /* ── chegada: bandeira + fogos de artifício (cores dos tokens, curto, uma vez) ── */
  VP.celebrate = function (id) {
    if (global.ArmesMotion && global.ArmesMotion.reduce()) return;
    if (!id) { const e = this.spec && this.spec.nodes.find((n) => n.type === "end"); if (!e) return; id = e.id; }
    const b = this.nodes.get(id); if (!b) return;
    const cols = ["--a-blue", "--a-orange", "--a-green", "--a-violet", "--a-red"], g = el("g", { class: "fw", transform: `translate(${b.pos.x} ${b.pos.y})` });
    [[-34, -88, 0], [16, -112, 220], [58, -80, 440]].forEach(([cx, cy, dl], bi) => {
      const burst = el("g", { class: "fw__b", transform: `translate(${cx} ${cy})`, style: `--bd:${dl}ms` });
      burst.appendChild(el("circle", { class: "fw__ring", r: 5 }));
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + bi * 0.3, d = 30 + (i % 3) * 9, c = cols[(i + bi) % cols.length];
        burst.appendChild(el("circle", { class: "fw__p", r: i % 2 ? 2.4 : 3.2, style: `--dx:${(Math.cos(a) * d).toFixed(1)}px;--dy:${(Math.sin(a) * d).toFixed(1)}px;fill:var(${c});animation-delay:calc(var(--bd) + ${(i % 4) * 25}ms)` }));
      }
      g.appendChild(burst);
    });
    this.L.top.querySelectorAll(".fw").forEach((x) => x.remove());
    this.L.top.appendChild(g); b.g.classList.remove("is-arrive"); void b.g.getBoundingClientRect(); b.g.classList.add("is-arrive");
    this._later(() => { g.remove(); b.g.classList.remove("is-arrive"); }, 1900);
  };

  /* ── aprovação pendente: ondas concêntricas no clique, depois segue (gaveta) ── */
  VP._pulse = function (b, then) {
    const reduce = global.ArmesMotion && global.ArmesMotion.reduce();
    if (reduce) { then(); return; }
    const g = el("g", { class: "pls", transform: `translate(${b.pos.x + b.w / 2 - 12} ${b.pos.y + b.h / 2 - 8})` });
    for (let i = 0; i < 3; i++) g.appendChild(el("circle", { class: "pls__c", r: 8, style: `animation-delay:${i * 130}ms` }));
    this.L.top.appendChild(g); this._later(then, 420); this._later(() => g.remove(), 1100);
  };

  VP._edgeState = function (e, byId) {
    const f = byId.get(e.from).status, t = byId.get(e.to).status;
    if (f === "skipped" || t === "skipped") return "skipped";
    if (f === "error" || t === "error") return "error";
    if (f === "done" && (t === "running" || t === "waiting")) return "active";
    if (f === "done" && t === "done") return "done";
    if (f === "running" && t === "done") return "done";
    return "pending";
  };

  VP._renderLegend = function () {
    let l = this.spec && this.spec.legend !== undefined ? this.spec.legend : LEGENDS[this.spec ? this.spec.kind : "architecture"];
    if (this.spec && this.spec.legend === undefined && this.spec.kind === "app-flow") {
      const sp = this.spec, used = new Set(sp.nodes.map((n) => (SHAPES.includes(n.shape) ? n.shape : "screen")));
      const has = { screen: used.has("screen"), process: used.has("process"), decision: used.has("decision"), io: used.has("io"), yesno: sp.edges.some((e) => ANSWERS[e.answer]), main: sp.edges.some((e) => e.main), dashed: true };
      l = l.filter(([k]) => has[k] !== false).map(([k, t]) => (k === "screen" && devOf(sp) !== "phone" ? ["browser", t] : [k, t]));
      if (used.has("start") || used.has("end")) l.splice(l.findIndex(([k]) => k !== "screen" && k !== "browser") >>> 0, 0, ["start", "Início / Fim"]);
    }
    this.legendEl.innerHTML = ""; if (!this.o.legend || !l || !l.length) { this.legendEl.hidden = true; return; }
    this.legendEl.hidden = false; this.root.style.setProperty("--ctl-w", (this.ctl.hidden ? 0 : this.ctl.offsetWidth) + 48 + "px");
    l.forEach((it) => { const [k, t] = Array.isArray(it) ? it : [it.swatch, it.label]; const s = h("span"); s.innerHTML = legendSvg(k); s.appendChild(document.createTextNode(t)); this.legendEl.appendChild(s); });
  };

  VP._enter = function () {
    const r = this.root; r.classList.remove("dg--enter"); void r.getBoundingClientRect(); r.classList.add("dg--enter");
    clearTimeout(this._et); this._et = this._later(() => r.classList.remove("dg--enter"), 2400);
  };

  /* hover, foco, clique */
  VP._wireNode = function (b, id) {
    const g = b.g;
    if (!this.o.interactive) { g.removeAttribute("tabindex"); g.removeAttribute("role"); g.style.pointerEvents = "none"; return; }
    const on = () => this._hl(id), off = () => this._hl(null);
    g.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") on(); }); g.addEventListener("pointerleave", off);
    g.addEventListener("focus", () => { on(); if (g.matches(":focus-visible")) this._reveal(id); }); g.addEventListener("blur", off);
    if (this.o.dragNodes) this._wireDrag(b, id);
    g.addEventListener("click", (e) => {
      e.stopPropagation(); if (this._suppressClick) return; const add = e.shiftKey || e.ctrlKey || e.metaKey;
      if (g.classList.contains("is-ask") && this.o.askPulse) this._pulse(b, () => this._nodeActivate(id, add)); else this._nodeActivate(id, add);
    });
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this._nodeActivate(id, e.shiftKey || e.ctrlKey || e.metaKey); } });
  };
  VP._nodeActivate = function (id, add) {
    if (add) { this.sel.has(id) ? this.sel.delete(id) : this.sel.add(id); }
    else if (this.sel.size === 1 && this.sel.has(id)) this.sel.clear(); else { this.sel.clear(); this.sel.add(id); }
    this._syncSel(true);
    if (this.o.onNodeClick) this.o.onNodeClick(id, this.nodes.get(id).n);
    if (this.o.focusOnClick && this.sel.has(id)) this.focusNode(id);
  };
  VP._hl = function (id) {
    const r = this.root; r.querySelectorAll(".is-hl").forEach((x) => x.classList.remove("is-hl"));
    if (id == null) { r.classList.remove("has-hl"); return; }
    r.classList.add("has-hl"); const keep = new Set([id]);
    this.edgeEls.forEach((x) => { if (x.from === id || x.to === id) { keep.add(x.from); keep.add(x.to); x.line.classList.add("is-hl"); x.top.classList.add("is-hl"); } });
    keep.forEach((k) => { const n = this.nodes.get(k); if (n) n.g.classList.add("is-hl"); });
    this.L.details.querySelectorAll(".dgd").forEach((d) => { if (keep.has(d.getAttribute("data-for"))) d.classList.add("is-hl"); });
  };

  /* ligações selecionáveis (opção selectEdges): clique na curva escolhe a ligação; passar o mouse destaca os dois nós */
  VP._hlEdge = function (i) {
    const x = this.edgeEls[i]; this._hl(null); if (!x) return;
    const r = this.root; r.classList.add("has-hl"); x.line.classList.add("is-hl"); x.top.classList.add("is-hl");
    [x.from, x.to].forEach((k) => { const n = this.nodes.get(k); if (n) n.g.classList.add("is-hl"); });
    this.L.details.querySelectorAll(".dgd").forEach((d) => { const f = d.getAttribute("data-for"); if (f === x.from || f === x.to) d.classList.add("is-hl"); });
  };
  VP._wireEdge = function (hit, i, key) {
    hit.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch" && !this._dragging) this._hlEdge(i); }); hit.addEventListener("pointerleave", () => this._hl(null));
    hit.addEventListener("click", (e) => {
      e.stopPropagation(); const add = e.shiftKey || e.ctrlKey || e.metaKey;
      if (add) { this.sel.has(key) ? this.sel.delete(key) : this.sel.add(key); }
      else if (this.sel.size === 1 && this.sel.has(key)) this.sel.clear(); else { this.sel.clear(); this.sel.add(key); }
      this._syncSel(true);
    });
  };
  VP.select = function (ids) { this.sel = new Set(ids); this._syncSel(true); };
  VP.clearSelection = function () { if (!this.sel.size) return; this.sel.clear(); this._syncSel(true); };
  VP.forceClass = function (id, cls) { (this._forced = this._forced || []).push([id, cls]); this._reforce(); };
  VP.forceHover = function (id) { this._fh = id; this._reforce(); };
  VP._reforce = function () { (this._forced || []).forEach(([id, c]) => { const n = this.nodes.get(id); if (n) n.g.classList.add(c); }); if (this._fh) this._hl(this._fh); };
  VP._syncSel = function (notify) {
    const keys = new Set(this.edgeEls.map((x) => x.key));
    this.sel.forEach((id) => { if (!this.nodes.has(id) && !keys.has(id)) this.sel.delete(id); });
    this.nodes.forEach((b, id) => { const s = this.sel.has(id); b.g.classList.toggle("is-sel", s); b.g.setAttribute("aria-pressed", s ? "true" : "false"); });
    this.edgeEls.forEach((x) => { const s = this.sel.has(x.key); x.line.classList.toggle("is-sel", s); x.top.classList.toggle("is-sel", s); });
    this._renderBar();
    if (notify && this.o.onSelect) this.o.onSelect([...this.sel]);
  };
  VP._renderBar = function () {
    const n = this.sel.size, b = this.bar; if (!this.o.askBar || !n) { b.hidden = true; return; }
    b.innerHTML = ""; b.hidden = false;
    const ask = h("button", { type: "button", class: "ask", html: iconSvg("chat") + "<span>Perguntar sobre isto</span>" });
    ask.addEventListener("click", () => { const ids = [...this.sel]; if (!this.o.keepOnAsk) { this.sel.clear(); this._syncSel(true); } if (this.o.onAsk) this.o.onAsk(ids); });
    const x = h("button", { type: "button", class: "x", "aria-label": "Limpar seleção", html: iconSvg("x") }); x.addEventListener("click", () => this.clearSelection());
    b.append(h("span", { class: "dgbar__count", text: n === 1 ? "1 selecionado" : n + " selecionados" }), ask, x);
    this._placeBar();
  };
  VP._showTip = function (x) {
    const t = x.getAttribute("data-tip") || "", i = t.indexOf(": "), tip = this.tip;
    tip.textContent = "";
    if (i > 0 && i < 40) { const b = document.createElement("strong"); b.textContent = t.slice(0, i); tip.append(b, document.createTextNode(" " + t.slice(i + 2))); } else tip.textContent = t;
    tip.hidden = false;
    const rc = this.root.getBoundingClientRect(), r = x.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    let top = r.top - rc.top - th - 8; if (top < 8) top = r.bottom - rc.top + 8;
    tip.style.left = Math.max(8, Math.min(rc.width - tw - 8, r.left - rc.left + r.width / 2 - tw / 2)) + "px";
    tip.style.top = Math.min(top, rc.height - th - 8) + "px";
  };
  VP._placeBar = function () {
    if (this.bar.hidden) return; const ids = [...this.sel], rc = this.root.getBoundingClientRect(), v = this.view;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    ids.forEach((id) => {
      const b = this.nodes.get(id), ed = b ? null : this.edgeEls.find((x) => x.key === id), r = b ? b.world : ed ? { x0: ed.mid.x - 14, y0: ed.mid.y - 14, x1: ed.mid.x + 14, y1: ed.mid.y + 14 } : null; if (!r) return;
      x0 = Math.min(x0, r.x0); y0 = Math.min(y0, r.y0); x1 = Math.max(x1, r.x1); y1 = Math.max(y1, r.y1);
    });
    if (x0 > x1) return;
    const bw = this.bar.offsetWidth, bh = this.bar.offsetHeight, cx = v.tx + ((x0 + x1) / 2) * v.k;
    let top = v.ty + y0 * v.k - bh - 10; if (top < 8) top = Math.min(v.ty + y1 * v.k + 10, rc.height - bh - 8);
    this.bar.style.left = Math.max(8, Math.min(rc.width - bw - 8, cx - bw / 2)) + "px"; this.bar.style.top = top + "px";
  };

  /* vista: fit, zoom, pan, foco */
  VP.bounds = function () {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const add = (a) => { x0 = Math.min(x0, a.x0); y0 = Math.min(y0, a.y0); x1 = Math.max(x1, a.x1); y1 = Math.max(y1, a.y1); };
    this.nodes.forEach((b) => add(b.world)); (this.details || []).forEach(add); (this.groups || []).forEach(add);
    return { x0, y0, x1, y1 };
  };
  VP.fit = function (animate) {
    if (!this.nodes.size) return; const o = this.o, W = this.root.clientWidth, H = this.root.clientHeight, bd = this.bounds(), p = o.pad;
    const cw = bd.x1 - bd.x0, ch = bd.y1 - bd.y0, aw = W - p.l - p.r, ah = H - p.t - p.b;
    let k = Math.min(aw / cw, ah / ch, o.maxFit); const mn = o.minFit; let left = false;
    if (k < mn) { k = mn; left = true; }
    if (o.align === "left") left = true;
    const tx = left ? p.l - bd.x0 * k : p.l + (aw - cw * k) / 2 - bd.x0 * k, ty = p.t + (ah - ch * k) / 2 - bd.y0 * k;
    this._to({ k, tx, ty }, animate);
  };
  /** Aplica this.view. `fast` = gesto em curso (roda, arrasto, passo de animação): o SVG não é refeito; a camada dele recebe um
      transform CSS (translate + scale em relação ao que já foi desenhado) e a GPU só move o bitmap. Refazer o SVG a cada passo custava
      de 20 a 140 ms por quadro (cerca de 30 sombras de filtro); agora é uma vez, 150 ms depois do último passo, e o resto vem nítido. */
  VP._apply = function (fast) {
    const v = this.view;
    this.fx.style.transform = `translate(${v.tx.toFixed(2)}px, ${v.ty.toFixed(2)}px) scale(${v.k.toFixed(4)})`;
    /* afastado, o ponto não pode sumir: o tamanho na tela nunca fica abaixo de ~2,6 px */
    const ds = Math.min(4, Math.max(1, 2.6 / (3.8 * v.k))).toFixed(2); if (ds !== this._ds) { this._ds = ds; this.fx.style.setProperty("--ds", ds); }
    this._placeBar();
    const w = this._wv;
    if (!fast || !w || !this._fast) { this._commit(); return; }
    const s = v.k / w.k, dx = v.tx - s * w.tx, dy = v.ty - s * w.ty;
    this.svg.style.transform = `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) scale(${s.toFixed(5)})`;
    clearTimeout(this._ct); this._ct = setTimeout(() => { this._ct = 0; if (!this._gone) this._commit(); }, 150);
  };
  /** Desenha o SVG na vista atual (nítido) e zera o transform provisório da camada. */
  VP._commit = function () {
    clearTimeout(this._ct); this._ct = 0; const v = this.view;
    this.world.setAttribute("transform", `translate(${v.tx.toFixed(2)} ${v.ty.toFixed(2)}) scale(${v.k.toFixed(4)})`);
    if (this.svg.style.transform) this.svg.style.transform = "";
    this._wv = { k: v.k, tx: v.tx, ty: v.ty };
  };
  VP._to = function (t, animate) {
    cancelAnimationFrame(this._raf);
    if (!animate || (global.ArmesMotion && global.ArmesMotion.reduce())) { this.view = t; this._apply(); return; }
    const f = Object.assign({}, this.view), t0 = performance.now(), dur = 300;
    const step = (now) => { const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); this.view = { k: f.k + (t.k - f.k) * e, tx: f.tx + (t.tx - f.tx) * e, ty: f.ty + (t.ty - f.ty) * e }; this._apply(p < 1); if (p < 1) this._raf = requestAnimationFrame(step); };
    this._raf = requestAnimationFrame(step);
  };
  VP.zoomAt = function (cx, cy, f) {
    /* o piso é o menor entre 0,25, o ajuste mínimo e o zoom de agora: "diminuir" nunca vira "aumentar" */
    const v = this.view, k = Math.max(Math.min(0.25, this.o.minFit, v.k), Math.min(2.5, v.k * f)), r = k / v.k; this.touched = true; cancelAnimationFrame(this._raf);
    this.view = { k, tx: cx - (cx - v.tx) * r, ty: cy - (cy - v.ty) * r }; this._apply(true);
  };
  /** Move a vista em px de tela (teclado). */
  VP._panBy = function (dx, dy) { const v = this.view; this.touched = true; cancelAnimationFrame(this._raf); this.view = { k: v.k, tx: v.tx + dx, ty: v.ty + dy }; this._apply(true); };
  /** Traz um nó focado por teclado para dentro da vista, com folga para os controles. */
  VP._reveal = function (id) {
    const b = this.nodes.get(id); if (!b) return; const v = this.view, W = this.root.clientWidth, H = this.root.clientHeight, m = 96;
    const x0 = v.tx + b.world.x0 * v.k, x1 = v.tx + b.world.x1 * v.k, y0 = v.ty + b.world.y0 * v.k, y1 = v.ty + b.world.y1 * v.k; let dx = 0, dy = 0;
    if (x1 - x0 > W - 2 * m) dx = W / 2 - (x0 + x1) / 2; else if (x0 < m) dx = m - x0; else if (x1 > W - m) dx = W - m - x1;
    if (y1 - y0 > H - 2 * m) dy = H / 2 - (y0 + y1) / 2; else if (y0 < m) dy = m - y0; else if (y1 > H - m) dy = H - m - y1;
    if (dx || dy) { this.touched = true; this._to({ k: v.k, tx: v.tx + dx, ty: v.ty + dy }, true); }
  };
  VP.zoomBy = function (f) { this.zoomAt(this.root.clientWidth / 2, this.root.clientHeight / 2, f); };
  VP.focusNode = function (id, k) {
    const b = this.nodes.get(id); if (!b) return; this.touched = true;
    const W = this.root.clientWidth - (this.o.focusInset || 0), H = this.root.clientHeight, kk = k || Math.max(this.view.k, Math.min(1, W / 520));
    this._to({ k: kk, tx: W / 2 - b.pos.x * kk, ty: H / 2 - b.pos.y * kk }, true);
  };
  VP.ensureVisible = function (id) {
    const b = this.nodes.get(id); if (!b || this._userPan) return; const v = this.view, W = this.root.clientWidth - (this.o.focusInset || 0), H = this.root.clientHeight;
    const sx = v.tx + b.pos.x * v.k, sy = v.ty + b.pos.y * v.k, m = 150 * v.k;
    if (sx < m || sx > W - m || sy < m || sy > H - m) this._to({ k: v.k, tx: W / 2 - b.pos.x * v.k, ty: H / 2 - b.pos.y * v.k }, true);
  };

  /* ponteiro: pan, marquee, pinça */
  VP._bind = function () {
    const o = this.o, svg = this.svg, ptr = new Map(); let drag = null, pinch = null;
    const rel = (e) => { const r = this.root.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    svg.addEventListener("pointerdown", (e) => {
      if (!o.interactive || (e.pointerType === "mouse" && e.button !== 0)) return;
      if (e.target.closest(".dgn, .dge__hit, .elbl.is-hit")) return;
      ptr.set(e.pointerId, rel(e)); svg.setPointerCapture(e.pointerId);
      if (ptr.size === 2 && (o.zoom || o.pan)) { const [a, b] = [...ptr.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; drag = null; return; }
      const touch = e.pointerType === "touch", pan = (o.pan || touch) && !e.shiftKey;
      drag = { mode: pan ? "pan" : "marq", s: rel(e), v: Object.assign({}, this.view), moved: false, add: e.shiftKey || e.ctrlKey || e.metaKey };
    });
    svg.addEventListener("pointermove", (e) => {
      if (!ptr.has(e.pointerId)) return; ptr.set(e.pointerId, rel(e));
      if (pinch && ptr.size >= 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (o.zoom) this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch.d); pinch.d = d; return; }
      if (!drag) return; const p = rel(e), dx = p.x - drag.s.x, dy = p.y - drag.s.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return; drag.moved = true;
      if (drag.mode === "pan") { this.touched = true; this._userPan = true; cancelAnimationFrame(this._raf); this.root.classList.add("is-panning"); this.view = { k: drag.v.k, tx: drag.v.tx + dx, ty: drag.v.ty + dy }; this._apply(true); }
      else { const m = this.marq; m.hidden = false; m.style.left = Math.min(p.x, drag.s.x) + "px"; m.style.top = Math.min(p.y, drag.s.y) + "px"; m.style.width = Math.abs(dx) + "px"; m.style.height = Math.abs(dy) + "px"; }
    });
    const end = (e) => {
      if (!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); if (ptr.size < 2) pinch = null; this.root.classList.remove("is-panning");
      if (!drag) return; const d = drag; drag = null; const p = rel(e);
      if (d.mode === "marq") {
        this.marq.hidden = true;
        if (!d.moved) { if (!d.add) this.clearSelection(); return; }
        const v = this.view, rx0 = Math.min(p.x, d.s.x), rx1 = Math.max(p.x, d.s.x), ry0 = Math.min(p.y, d.s.y), ry1 = Math.max(p.y, d.s.y); const hit = d.add ? new Set(this.sel) : new Set();
        this.nodes.forEach((b, id) => { const x0 = v.tx + b.world.x0 * v.k, x1 = v.tx + b.world.x1 * v.k, y0 = v.ty + b.world.y0 * v.k, y1 = v.ty + b.world.y1 * v.k; if (x1 >= rx0 && x0 <= rx1 && y1 >= ry0 && y0 <= ry1) hit.add(id); });
        this.sel = hit; this._syncSel(true);
      } else if (!d.moved) this.clearSelection();
    };
    svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
    /* no meio de um gesto o SVG pode estar menor que o palco (transform provisório): a roda sobre a faixa descoberta cai no próprio palco */
    const wheel = (e) => { if (!o.zoom || !o.interactive) return; e.preventDefault(); const p = rel(e); this.zoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))); };
    svg.addEventListener("wheel", wheel, { passive: false });
    this.root.addEventListener("wheel", (e) => { if (e.target === this.root) wheel(e); }, { passive: false });
    this.root.addEventListener("keydown", (e) => {
      const t = e.target; if (t && t.closest && t.closest("input, textarea, select, .dgover")) return;
      if (e.key === "Escape") {
        if (this._dragging) { const d = this._dragging; this._dragging = null; this.root.classList.remove("is-dragging"); this._restore(d.st); return; }
        if (this.sel.size) this.clearSelection(); else if (o.dragNodes && this.hasManual()) this.reorganize();
        return;
      }
      if (!o.interactive || e.ctrlKey || e.metaKey || e.altKey) return;
      /* teclado da vista: + e − dão zoom, 0 ajusta, setas movem (Shift move mais) */
      const k = e.key, step = e.shiftKey ? 280 : 90;
      if (o.zoom && (k === "+" || k === "=")) { e.preventDefault(); this.zoomBy(1.25); }
      else if (o.zoom && (k === "-" || k === "_")) { e.preventDefault(); this.zoomBy(1 / 1.25); }
      else if (o.zoom && k === "0") { e.preventDefault(); this.touched = false; this.fit(true); }
      else if (o.pan && k.startsWith("Arrow")) { e.preventDefault(); this._panBy(k === "ArrowLeft" ? step : k === "ArrowRight" ? -step : 0, k === "ArrowUp" ? step : k === "ArrowDown" ? -step : 0); }
    });
    this.root.addEventListener("pointerdown", () => { this._userPan = false; }, true);
    /* o foco nunca pode rolar o palco (o desenho se move pela vista, não pelo scroll) */
    this.root.addEventListener("scroll", () => { this.root.scrollLeft = 0; this.root.scrollTop = 0; });
  };

  /** Atualiza só os estados (execução): troca os nós alterados e recalcula as ligações sem refazer o layout. */
  VP.patchStatus = function (spec) {
    if (this._gone) return;
    this.spec = spec; if (!this.nodes.size) return; const byId = new Map(spec.nodes.map((n) => [n.id, n]));
    spec.nodes.forEach((n) => {
      const b = this.nodes.get(n.id); if (!b || b.n.status === n.status) { if (b) b.n = n; return; }
      const nb = buildGraphNode(n);
      nb.pos = b.pos; nb.n = n; nb.layer = b.layer; nb.idx = b.idx; nb.world = b.world; nb.wrap = b.wrap;
      if (this.sel.has(n.id)) nb.g.classList.add("is-sel");
      nb.auto = b.auto; nb.world = b.world; b.wrap.replaceChild(nb.g, b.g); this.nodes.set(n.id, nb); this._wireNode(nb, n.id);
      if (n.type === "end" && n.status === "done" && b.n.status !== "done") this._later(() => this.celebrate(n.id), 180);
    });
    let flowChanged = false;
    this.edgeEls.forEach((x) => {
      const st = this._edgeState(x.e, byId); if (st === x.st) return; x.st = st; x.flowOn = st === "active"; flowChanged = true;
      const cls = " e-" + st + (x.e.main ? " is-main" : "") + (this.sel.has(x.key) ? " is-sel" : "");
      x.line.setAttribute("class", "dge" + cls); x.top.setAttribute("class", "dge-top" + cls);
      const fl = x.line.querySelector(".dge__flow");
      if (st === "active" && !fl && !this._dots()) x.line.insertBefore(el("path", { class: "dge__flow", d: x.d }), x.line.querySelector(".dge__hit")); else if (st !== "active" && fl) fl.remove();
    });
    if (flowChanged) this._fxDirty();
    this._syncSel();
  };

  /** Desmonta de verdade: nenhum rAF, timeout, observador nem animação fica vivo. */
  VP.destroy = function () {
    if (this._gone) return; this._gone = true;
    try { this.ro.disconnect(); } catch (e) { /* ok */ }
    [this._raf, this._rafR, this._drawQ].forEach((id) => cancelAnimationFrame(id)); clearTimeout(this._fxT); clearTimeout(this._ct);
    this._timers.forEach((id) => clearTimeout(id)); this._timers.clear();
    this._fxClear(); if (this._mq && this._mq.removeEventListener) this._mq.removeEventListener("change", this._onMq);
  };

  /* ───────── painel JSON da IA (abas) ───────── */
  function JsonPanel(root, o) {
    // o: {kind, initial(spec obj), eventType, onSpec(spec), extraTabs:[{id,label,el}], sample}
    this.o = o; this.root = root; this.last = null;
    root.classList.add("dgpanel");
    const tabs = h("div", { class: "dgtabs", role: "tablist", "aria-label": "Dados do diagrama" });
    const panes = [];
    const add = (id, label, content) => {
      const t = h("button", { type: "button", role: "tab", id: "tab-" + id, "aria-controls": "pane-" + id, "aria-selected": "false", tabindex: "-1", text: label });
      const p = h("div", { class: "dgpane", role: "tabpanel", id: "pane-" + id, "aria-labelledby": "tab-" + id, hidden: true }, content);
      tabs.appendChild(t); panes.push({ t, p }); root.appendChild(p);
      t.addEventListener("click", () => sel(panes.length ? panes.findIndex((x) => x.t === t) : 0));
    };
    const sel = (i) => panes.forEach((x, j) => { const on = i === j; x.t.setAttribute("aria-selected", on); x.t.tabIndex = on ? 0 : -1; x.p.hidden = !on; });
    this.ta = h("textarea", { class: "dgjson", spellcheck: "false", "aria-label": "JSON do diagrama enviado pela IA. Edite para atualizar o desenho.", "aria-describedby": "dgstatus-" + (this.id = ++UID) });
    this.evt = h("pre", { class: "dgevt", tabindex: "0", "aria-label": "Evento como chega pelo SSE" });
    root.appendChild(tabs);
    add("json" + this.id, "JSON da IA", this.ta); add("evt" + this.id, "Evento recebido", this.evt);
    (o.extraTabs || []).forEach((t) => add(t.id + this.id, t.label, t.el));
    tabs.addEventListener("keydown", (e) => { if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return; const i = panes.findIndex((x) => x.t.getAttribute("aria-selected") === "true"), n = (i + (e.key === "ArrowRight" ? 1 : -1) + panes.length) % panes.length; sel(n); panes[n].t.focus(); });
    sel(0); this.sel = sel; this.panes = panes;
    this.status = h("p", { class: "dgstatus", id: "dgstatus-" + this.id, role: "status", "aria-live": "polite" });
    const fmt = h("button", { type: "button", class: "dgbtn", text: "Formatar" }), rst = h("button", { type: "button", class: "dgbtn", text: "Restaurar exemplo" });
    root.appendChild(h("div", { class: "dgpanel__foot" }, this.status, fmt, rst));
    fmt.addEventListener("click", () => { try { this.ta.value = JSON.stringify(JSON.parse(this.ta.value), null, 2); this._ok("JSON formatado."); } catch (e) { this._parse(); } });
    rst.addEventListener("click", () => this.set(o.initial));
    let t; this.ta.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => this._parse(), 320); });
    this.set(o.initial, true);
  }
  JsonPanel.prototype._ok = function (m, warn) { this.status.className = "dgstatus is-ok"; this.status.innerHTML = iconSvg("check"); this.status.appendChild(document.createTextNode(m + (warn ? " " + warn : ""))); };
  JsonPanel.prototype._err = function (m) { this.status.className = "dgstatus is-err"; this.status.innerHTML = iconSvg("alert"); this.status.appendChild(document.createTextNode(m)); };
  /** Atualiza o texto do JSON sem redesenhar (ex.: x,y gravados ao arrastar). */
  JsonPanel.prototype.sync = function (obj, msg) { this.ta.value = JSON.stringify(obj, null, 2); this._ok(msg || "JSON atualizado."); };
  JsonPanel.prototype.set = function (obj, silent) { this.ta.value = JSON.stringify(obj, null, 2); this._parse(silent); };
  JsonPanel.prototype._parse = function () {
    let raw; try { raw = JSON.parse(this.ta.value); } catch (e) { this._err("JSON inválido: " + e.message.replace(/^JSON\.parse: /, "")); if (this.o.onError) this.o.onError(e.message); return; }
    const r = normalize(raw, this.o.kind);
    if (r.errors.length) { this._err(r.errors[0] + (r.errors.length > 1 ? ` (+${r.errors.length - 1})` : "")); if (this.o.onError) this.o.onError(r.errors[0]); return; }
    this.last = r.spec;
    this._ok(`JSON válido: ${r.spec.nodes.length} nós, ${r.spec.edges.length} ligações.`, r.warnings[0]);
    this.evt.textContent = "id: 128\ndata: " + JSON.stringify(Object.assign({ type: this.o.eventType }, raw));
    if (this.o.onSpec) this.o.onSpec(r.spec, raw);
  };
  JsonPanel.prototype.update = function (obj) { this.ta.value = JSON.stringify(obj, null, 2); this.evt.textContent = "id: 128\ndata: " + JSON.stringify(Object.assign({ type: this.o.eventType }, obj)); };

  /* ───────── sobreposição com blur (ref. 16): um cartão em foco, o diagrama desfocado atrás ───────── */
  function Overlay(stage) {
    this.stage = stage;
    this.root = h("div", { class: "dgover scrim-blur", hidden: true });
    this.col = h("div", { class: "dgover__col" });
    this.card = h("div", { class: "dgover__card", role: "dialog", "aria-modal": "true", tabindex: "-1" });
    this.x = h("button", { type: "button", class: "dgover__x", "aria-label": "Fechar e voltar ao diagrama", html: iconSvg("x") });
    this.col.append(this.card, this.x); this.root.appendChild(this.col); stage.appendChild(this.root);
    this.x.addEventListener("click", () => this.close());
    this.root.addEventListener("pointerdown", (e) => { if (e.target === this.root || e.target === this.col) this.close(); });
    this.root.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); this.close(); } });
    this.onClose = null;
    stage.addEventListener("keydown", (e) => { if (e.key === "Escape" && this.isOpen()) this.close(); });
  }
  Overlay.prototype.open = function (content, label, o) {
    o = o || {}; this.card.textContent = ""; this.card.appendChild(content); this.card.setAttribute("aria-label", label || "Detalhes");
    this.card.style.setProperty("--w", (o.width || 720) + "px");
    if (this.root.hidden) this.prev = document.activeElement;
    this.root.hidden = false; this.key = o.key || null; this.onClose = o.onClose || null;
    if (o.focus !== false) this.card.focus({ preventScroll: true });
    if (this.onOpen) this.onOpen(this.key);
  };
  Overlay.prototype.close = function () {
    if (this.root.hidden) return; this.root.hidden = true; const cb = this.onClose; this.onClose = null; this.key = null;
    if (this.prev && this.prev.focus && document.contains(this.prev)) this.prev.focus({ preventScroll: true });
    if (cb) cb(); if (this.afterClose) this.afterClose();
  };
  Overlay.prototype.isOpen = function () { return !this.root.hidden; };

  /* pílula segmentada flutuante no topo central (ativo em pílula clara) */
  function Dock(stage, items, onPick) {
    this.root = h("div", { class: "dgdock", role: "group", "aria-label": "Visão" }); this.btns = {};
    items.forEach((it) => {
      const b = h("button", { type: "button", "aria-pressed": "false", html: iconSvg(it.icon) + "<span>" + it.label + "</span>" });
      b.addEventListener("click", () => onPick(it.id)); this.root.appendChild(b); this.btns[it.id] = b;
    });
    stage.appendChild(this.root);
  }
  Dock.prototype.set = function (id) { for (const k in this.btns) this.btns[k].setAttribute("aria-pressed", k === id ? "true" : "false"); };

  /* ───────── chat de exemplo com referências (mock) ───────── */
  function ChatMock(stage, ov, o) {
    this.o = o; this.ov = ov; this.refs = [];
    this.msgs = h("div", { class: "dgmsgs", role: "log", "aria-live": "polite", "aria-label": "Conversa de exemplo" });
    this.chips = h("span", { style: "display:contents" });
    this.input = h("input", { type: "text", placeholder: "Pergunte algo sobre o projeto", "aria-label": "Mensagem para o chat do projeto", autocomplete: "off" });
    this.send = h("button", { type: "button", class: "dgsend", "aria-label": "Enviar mensagem", html: iconSvg("send"), disabled: true });
    this.openBtn = h("button", { type: "button", class: "dgcomp__open", "aria-label": "Abrir conversa", title: "Abrir conversa", html: iconSvg("chat") });
    this.comp = h("form", { class: "dgcomp dgcomp--float" }, this.openBtn, this.chips, this.input, this.send);
    stage.appendChild(this.comp);
    this.payload = h("pre", { class: "dgpayload", "aria-label": "Corpo enviado em POST /api/message" });
    this.convo = h("div", { class: "dgconvo" },
      h("div", { class: "dgchat__head" }, h("h3", { text: "Chat do projeto" }), h("span", { class: "tag tag--mock", text: "mock: resposta simulada" })),
      this.msgs, h("div", {}, h("p", { class: "dgcap", text: "Corpo que Enviar manda para POST /api/message (proposto):" }), this.payload));
    this._pay(); this.input.addEventListener("input", () => this._upd());
    this.comp.addEventListener("submit", (e) => { e.preventDefault(); this.submit(); });
    this.openBtn.addEventListener("click", () => this.show());
  }
  ChatMock.prototype.show = function () { this.ov.open(this.convo, "Chat do projeto", { width: 720, key: "chat", focus: false }); this.msgs.scrollTop = this.msgs.scrollHeight; };
  ChatMock.prototype._upd = function () { this.send.disabled = !this.input.value.trim(); };
  ChatMock.prototype._pay = function () { this.payload.textContent = JSON.stringify({ text: this.input.value || "", refs: this.refs.map((id) => ({ kind: "diagram-node", id })) }, null, 2); };
  ChatMock.prototype.addRefs = function (ids) { ids.forEach((id) => { if (!this.refs.includes(id)) this.refs.push(id); }); this._chips(); this.input.focus(); };
  ChatMock.prototype._chipEl = function (id, rm) {
    const n = (this.o.getSpec().nodes || []).find((x) => x.id === id); if (!n) return null;
    const ic = n.icon || DEFICON[n.type] || (n.screen ? "board" : typeIcon[n.type]) || "diamond";
    const c = h("span", { class: "dgchip", html: iconSvg(ic) }); c.appendChild(document.createTextNode(n.label));
    if (rm) { const b = h("button", { type: "button", "aria-label": "Remover referência " + n.label, html: iconSvg("x") }); b.firstChild.style.cssText = "width:12px;height:12px"; b.addEventListener("click", () => { this.refs = this.refs.filter((x) => x !== id); this._chips(); this.input.focus(); }); c.appendChild(b); }
    return c;
  };
  ChatMock.prototype._chips = function () { this.chips.textContent = ""; this.refs.forEach((id) => { const c = this._chipEl(id, true); if (c) this.chips.appendChild(c); }); this._pay(); };
  ChatMock.prototype.prune = function () { const ids = new Set((this.o.getSpec().nodes || []).map((n) => n.id)); const l = this.refs.length; this.refs = this.refs.filter((r) => ids.has(r)); if (l !== this.refs.length) this._chips(); };
  ChatMock.prototype.reply = function (text, refs) {
    const spec = this.o.getSpec(), by = new Map(spec.nodes.map((n) => [n.id, n]));
    const ns = refs.map((id) => by.get(id)).filter(Boolean);
    if (!ns.length) return "Não vi nenhuma parte do diagrama anexada. Clique num nó e use Perguntar sobre isto, ou arraste para selecionar vários.";
    const q = text.toLowerCase(), lab = (id) => (by.get(id) || {}).label || id;
    const desc = (n) => `${n.label}${n.sub ? " (" + n.sub + ")" : ""}: ${n.desc || (n.detail && n.detail.title) || "a IA não enviou descrição para este nó."}`;
    const conn = (n) => { const i = spec.edges.filter((e) => e.to === n.id).map((e) => lab(e.from) + (e.label ? " [" + e.label + "]" : "")), o = spec.edges.filter((e) => e.from === n.id).map((e) => lab(e.to) + (e.label ? " [" + e.label + "]" : "")); return (i.length ? "Recebe de " + i.join(", ") + ". " : "") + (o.length ? "Envia para " + o.join(", ") + "." : "Não envia para ninguém."); };
    const code = (n) => (n.detail ? `${n.label}: ${n.detail.title}` + (n.detail.lines && n.detail.lines.length ? "  |  " + n.detail.lines.join(" ").replace(/\s+/g, " ") : "") : n.label + ": sem trecho de código neste nó.");
    if (ns.length > 1 && /(rela|conecta|liga|entre)/.test(q)) {
      const ids = new Set(ns.map((n) => n.id)), es = spec.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
      return es.length ? es.map((e) => `${lab(e.from)} para ${lab(e.to)}${e.label ? ": " + e.label : ""}.`).join(" ") : "Entre esses itens não há ligação direta; falam por meio de outros nós.";
    }
    if (/(rota|c[oó]digo|endpoint|payload|corpo)/.test(q)) return ns.map(code).join("  //  ");
    if (/(liga|conecta|recebe|envia|fala com|depende)/.test(q)) return ns.map((n) => n.label + ": " + conn(n)).join(" ");
    return ns.map((n) => desc(n) + (ns.length === 1 ? " " + conn(n) : "")).join("  ");
  };
  ChatMock.prototype.submit = function () {
    const text = this.input.value.trim(); if (!text) return; const refs = this.refs.slice();
    const um = h("div", { class: "dgmsg dgmsg--user" }); if (refs.length) { const r = h("div", { class: "dgmsg__refs" }); refs.forEach((id) => { const c = this._chipEl(id, false); if (c) r.appendChild(c); }); um.appendChild(r); } um.appendChild(h("span", { text }));
    this.msgs.appendChild(um);
    this.refs = []; this.input.value = ""; this._chips(); this._upd();
    this.payload.textContent = JSON.stringify({ text, refs: refs.map((id) => ({ kind: "diagram-node", id })) }, null, 2);
    const am = h("div", { class: "dgmsg dgmsg--ai" }); this.msgs.appendChild(am);
    this.show();
    const full = this.reply(text, refs), fast = global.ArmesMotion && global.ArmesMotion.reduce();
    this.msgs.scrollTop = this.msgs.scrollHeight;
    if (fast) { am.textContent = full; return; }
    let i = 0; am.textContent = ""; // simula o evento delta (anexa pedaços)
    const t = setInterval(() => { i += 3; am.textContent = full.slice(0, i); this.msgs.scrollTop = this.msgs.scrollHeight; if (i >= full.length) clearInterval(t); }, 16);
  };

  global.ArmesDiagram = { GESTURE_NAMES, GESTURE_PT, gestureName, el, h, icon, iconSvg, iconPaths, normalize, autoLayout, Viewer, JsonPanel, ChatMock, Overlay, Dock, measure, fit, roundedPoly, buildCube, buildCard, buildPill, buildScreen, buildShape, buildFlowNode, DEVICES, DEVICE_NAMES, SHAPES, SHAPE_PT, OVERLAYS, ANSWERS, BLOCK_PT, buildCodeBox, routePath, badge, stPill, buildEnd, buildGraphNode, legendSvg, LEGENDS, STATUS_PT, TIER_PT, GRAPH_TYPES, STATUSES, SW, SH, E, HW, HH, typeIcon, typeLabel };
})(window);
