/* Armes: motor dos personagens (blobs). Vanilla, sem build. Depende de ../../shared/motion.js (ArmesMotion).
   Um blob = forma SVG (<use> de <defs> reutilizáveis) + olhos em pílula + adereços por estado.
   Movimento: mola (ArmesMotion.spring) para squash/recuperação, balística própria para saltos,
   ArmesMotion.squash para o esticar pela velocidade. Respeita prefers-reduced-motion. */
(function (global) {
  "use strict";
  const M = global.ArmesMotion;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const mq = matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = mq.matches;
  mq.addEventListener("change", (e) => { reduced = e.matches; });

  /* Parâmetros ajustáveis (a página de entrada/saída mexe nestes) */
  const cfg = { stiffness: 260, damping: 14, gravity: 2600 };

  /* ───────── Elenco: forma + cor + papel ───────── */
  const SHAPES = {
    drop: {
      name: "Gota", top: 92, R: 5, F: 0.5, A: 0.025, sway: 2.5,
      eyes: [[50, 78], [72, 76]], w: 9, h: 19, tilt: 8,
      defs: '<path d="M62 12C70 12 74 22 82 34C92 48 98 58 98 72C98 92 82 106 60 106C38 106 22 92 22 72C22 56 34 44 46 30C54 21 56 12 62 12Z"/>',
    },
    triangle: {
      name: "Triângulo arredondado", top: 86, R: 3.6, F: 0.58, A: 0.016, sway: 1.2,
      eyes: [[51, 80], [69, 80]], w: 7, h: 15, tilt: 0,
      defs: '<path d="M60 20C68 20 72 30 80 46C88 62 98 78 102 88C106 98 100 106 90 106L30 106C20 106 14 98 18 88C22 78 32 62 40 46C48 30 52 20 60 20Z"/>',
    },
    cloud: {
      name: "Nuvem", top: 74, R: 5, F: 0.34, A: 0.036, sway: 2,
      eyes: [[45, 66], [75, 63]], w: 9, h: 16, tilt: 24,
      defs: '<circle cx="36" cy="74" r="20"/><circle cx="60" cy="58" r="26"/><circle cx="86" cy="70" r="22"/><circle cx="50" cy="88" r="18"/><circle cx="78" cy="88" r="18"/><rect x="36" y="70" width="52" height="30" rx="10"/>',
    },
    sphere: {
      name: "Esfera", top: 88, R: 5, F: 0.4, A: 0.02, sway: 3.2,
      eyes: [[48, 58], [72, 55]], w: 8, h: 16, tilt: 24,
      defs: '<circle cx="60" cy="62" r="44"/>',
    },
    pill: {
      name: "Pílula achatada", top: 58, R: 6.5, F: 0.62, A: 0.032, sway: 1.5,
      eyes: [[42, 78], [78, 78]], w: 12, h: 20, tilt: 0,
      defs: '<rect x="12" y="48" width="96" height="58" rx="26"/>',
    },
    clover: {
      name: "Trevo", top: 84, R: 5, F: 0.45, A: 0.02, sway: 3,
      eyes: [[50, 66], [72, 64]], w: 8, h: 16, tilt: 22,
      defs: '<g transform="rotate(12 60 64)"><circle cx="42" cy="46" r="22"/><circle cx="80" cy="44" r="22"/><circle cx="40" cy="82" r="22"/><circle cx="80" cy="84" r="22"/><rect x="30" y="40" width="60" height="50" rx="20"/></g>',
    },
  };

  const ROLES = [
    { id: "chefe", name: "Orquestrador", shape: "sphere", color: "--agent-ink", colorName: "Preto", tier: "heavy", model: "claude-opus-5-5", bias: ["thinking", "thinking", "reading"],
      does: "Distribui as tarefas às bancadas e responde ao chat global." },
    { id: "planejador", name: "Planejador", shape: "triangle", color: "--agent-blue", colorName: "Azul", tier: "heavy", model: "claude-opus-5-5", bias: ["thinking", "reading", "thinking"],
      does: "Quebra o pedido em passos e monta o plano para aprovação." },
    { id: "implementador", name: "Implementador", shape: "cloud", color: "--agent-orange", colorName: "Laranja", tier: "medium", model: "claude-sonnet-5-5", bias: ["coding", "coding", "coding", "thinking"],
      does: "Escreve e edita o código de cada passo do plano." },
    { id: "verificador", name: "Verificador", shape: "pill", color: "--agent-green", colorName: "Verde", tier: "medium", model: "claude-sonnet-5-5", bias: ["coding", "reading", "coding"],
      does: "Roda testes e confere o resultado contra o plano." },
    { id: "pesquisador", name: "Pesquisador", shape: "clover", color: "--agent-brown", colorName: "Marrom", tier: "light", model: "claude-haiku-5-5", bias: ["reading", "reading", "reading", "thinking"],
      does: "Lê documentação e arquivos para trazer contexto aos outros." },
    { id: "revisor", name: "Revisor", shape: "drop", color: "--agent-gray", colorName: "Cinza", tier: "medium", model: "claude-sonnet-5-5", bias: ["reading", "thinking", "reading"],
      does: "Lê o diff final e aponta o que merece atenção." },
  ];
  const roleById = (id) => ROLES.find((r) => r.id === id) || ROLES[0];
  const TIER = { heavy: "Pesado", medium: "Médio", light: "Leve" };

  const STATES = [
    { id: "idle", label: "Parado", hint: "Respira e deixa o olhar vagar." },
    { id: "coding", label: "Codando", hint: "Digita num teclado minúsculo, olhos concentrados." },
    { id: "reading", label: "Pesquisando", hint: "Lê um livro e vira as páginas." },
    { id: "thinking", label: "Pensando", hint: "Balão com reticências, olhos para cima." },
    { id: "attention", label: "Precisa de você", hint: "Exclamação, pula de leve; clicável." },
    { id: "done", label: "Concluído", hint: "Satisfação breve e sai." },
    { id: "error", label: "Erro", hint: "Olhar preocupado, sem exagero." },
  ];

  /* expressão-alvo por estado: open (altura do olho), d (inclinação espelhada: + concentrado, - preocupado),
     w (largura), happy (arco ^), x (olho X), asym (um olho mais fechado) */
  const EXPR = {
    idle: { open: 1, d: 0, w: 1, happy: 0, x: 0, asym: 0 },
    coding: { open: 0.74, d: 11, w: 1, happy: 0, x: 0, asym: 0 },
    reading: { open: 0.86, d: 4, w: 1, happy: 0, x: 0, asym: 0 },
    thinking: { open: 0.96, d: 0, w: 1, happy: 0, x: 0, asym: 1 },
    attention: { open: 1.16, d: 0, w: 1.12, happy: 0, x: 0, asym: 0 },
    done: { open: 1, d: 0, w: 1, happy: 1, x: 0, asym: 0 },
    error: { open: 0.92, d: -15, w: 0.96, happy: 0, x: 0, asym: 0 },
  };

  /* ───────── <defs> reutilizáveis (injetados uma vez) ───────── */
  function mountDefs() {
    if (document.getElementById("abs-defs")) return;
    const s = document.createElement("div");
    s.id = "abs-defs";
    s.setAttribute("aria-hidden", "true");
    s.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    s.innerHTML = '<svg width="0" height="0" focusable="false"><defs>' +
      Object.keys(SHAPES).map((k) => '<g id="abs-' + k + '">' + SHAPES[k].defs + "</g>").join("") +
      "</defs></svg>";
    document.body.prepend(s);
  }

  /* ───────── Markup do blob ───────── */
  function eyeMarkup(S) {
    const rx = Math.min(S.w / 2, 5);
    return '<g class="eye"><rect x="' + -S.w / 2 + '" y="' + -S.h / 2 + '" width="' + S.w + '" height="' + S.h + '" rx="' + rx + '"/>' +
      '<path class="eh" d="M-6.5 3.5Q0 -6.5 6.5 3.5"/><path class="ex" d="M-4.6 -4.6L4.6 4.6M4.6 -4.6L-4.6 4.6"/></g>';
  }
  function keysMarkup() {
    let k = "";
    for (let r = 0; r < 2; r++) for (let c = 0; c < 9; c++) k += '<rect class="kb-key" x="' + (33.2 + c * 6.5) + '" y="' + (93 + r * 5) + '" width="5" height="3.4" rx="1"/>';
    return k;
  }
  function svgMarkup(role, S) {
    return '<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">' +
      '<ellipse class="shadow" cx="60" cy="108" rx="34" ry="5"/>' +
      '<g class="body">' +
        '<use class="fill" href="#abs-' + role.shape + '"/>' +
        '<g class="eyes">' + eyeMarkup(S) + eyeMarkup(S) + "</g>" +
        '<g class="p-kb"><rect class="kb-base" x="29" y="90" width="62" height="16" rx="4.5"/>' + keysMarkup() + "</g>" +
        '<g class="p-bk"><path class="bk-cover" d="M24 82Q42 76 60 83Q78 76 96 82L96 106Q78 100 60 107Q42 100 24 106Z"/>' +
          '<path class="bk-page" d="M60 84Q46 78 28 82L28 103Q46 99 60 105Z"/>' +
          '<path class="bk-line" d="M34 88Q45 86 55 89M34 93Q45 91 55 94M34 98Q45 96 55 99"/>' +
          '<path class="bk-page" d="M60 84Q74 78 92 82L92 103Q74 99 60 105Z"/>' +
          '<path class="bk-line" d="M65 89Q75 86 86 88M65 94Q75 91 86 93M65 99Q75 96 86 98"/>' +
          '<g class="bk-flipg"><path class="bk-flip" d="M60 84Q74 78 92 82L92 103Q74 99 60 105Z"/><path class="bk-line" d="M65 89Q75 86 86 88M65 94Q75 91 86 93"/></g>' +
          '<path class="bk-spine" d="M60 84L60 105"/></g>' +
        '<g class="p-arms"><circle class="arm" r="6.6"/><circle class="arm" r="6.6"/></g>' +
      "</g>" +
      '<g class="follow">' +
        '<g class="p-bb"><g class="bb-side"><circle class="bb-shadow" cx="22" cy="-10" r="4.4"/><circle class="bb-shadow" cx="14" cy="-2" r="2.9"/>' +
          '<circle class="bb-body" cx="22" cy="-12" r="4.2"/><circle class="bb-body" cx="14" cy="-4" r="2.8"/>' +
          '<rect class="bb-shadow" x="26" y="-36" width="56" height="30" rx="15"/><rect class="bb-body" x="26" y="-38" width="56" height="30" rx="15"/>' +
          '<circle class="bb-dot" cx="44" cy="-23" r="3.4"/><circle class="bb-dot" cx="54" cy="-23" r="3.4"/><circle class="bb-dot" cx="64" cy="-23" r="3.4"/></g></g>' +
        '<g class="p-ex"><g class="badge-rot"><circle class="badge-shadow" cx="0" cy="-17" r="12"/><circle class="badge-excl" cx="0" cy="-19" r="12"/>' +
          '<rect class="badge-glyph" x="-2" y="-26.5" width="4" height="10" rx="2"/><circle class="badge-glyph" cx="0" cy="-12" r="2.3"/></g></g>' +
        '<g class="p-dn"><g class="badge-rot"><circle class="badge-shadow" cx="0" cy="-17" r="12"/><circle class="badge-done" cx="0" cy="-19" r="12"/>' +
          '<path class="badge-check" d="M-5.5 -19L-1.5 -15L5.8 -23"/></g></g>' +
        '<g class="p-sw"><g class="sw-move"><path class="sweat" d="M0 -9C3 -4 5.2 -1.6 5.2 1.4A5.2 5.2 0 0 1 -5.2 1.4C-5.2 -1.6 -3 -4 0 -9Z"/></g></g>' +
      "</g></svg>";
  }

  /* ───────── Valor com mola (promessa ao assentar) ───────── */
  function Val(init) {
    const o = {
      v: init, vel: 0, ctl: null, target: init,
      to(target, opts) {
        o.target = target;
        if (o.ctl) o.ctl.stop();
        return new Promise((res) => {
          o.ctl = M.spring(o.v, target, Object.assign({ stiffness: cfg.stiffness, damping: cfg.damping, velocity: o.vel }, opts),
            (x, v) => { o.v = x; o.vel = v; }, () => { o.ctl = null; res(); });
        });
      },
      jump(x) { if (o.ctl) o.ctl.stop(); o.ctl = null; o.v = x; o.target = x; o.vel = 0; },
    };
    return o;
  }

  /* ───────── Olhos (também usados no retrato estático) ───────── */
  function drawEyes(eyes, S, e, gx, gy, open, bubbleSide) {
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      const eye = eyes[i];
      const cx = S.eyes[i][0] + gx * S.R;
      const cy = S.eyes[i][1] + gy * S.R * 0.8;
      const tilt = S.tilt + (i === 0 ? e.d : -e.d);
      const shrink = 0.14 * Math.max(0, side * gx);
      const farEye = bubbleSide >= 0 ? 0 : 1;
      const asym = i === farEye ? 1 - e.asym * 0.3 : 1;
      eye.g.setAttribute("transform", "translate(" + cx.toFixed(2) + " " + cy.toFixed(2) + ") rotate(" + tilt.toFixed(1) + ") scale(" + (e.w * (1 - shrink)).toFixed(3) + " 1)");
      eye.r.setAttribute("transform", "scale(1 " + clamp(open * asym, 0.05, 1.3).toFixed(3) + ")");
      const solid = 1 - Math.max(e.happy, e.x);
      eye.r.style.opacity = solid.toFixed(2);
      eye.h.style.opacity = e.happy.toFixed(2);
      eye.x.style.opacity = e.x.toFixed(2);
    }
  }
  function grabEyes(svg) {
    return [...svg.querySelectorAll(".eye")].map((g) => ({ g, r: g.querySelector("rect"), h: g.querySelector(".eh"), x: g.querySelector(".ex") }));
  }

  /* ───────── Ponteiro global (para o olhar) ───────── */
  const pointer = { x: 0, y: 0, t: 0 };
  addEventListener("pointermove", (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.t = performance.now(); }, { passive: true });

  /* ───────── Laço global ───────── */
  const agents = new Set();
  let raf = 0, last = 0;
  const api = { paused: false, followPointer: true };
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    if (!api.paused) agents.forEach((a) => a.update(dt));
    raf = agents.size ? requestAnimationFrame(tick) : 0;
  }
  function ensureLoop() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }

  /* ───────── Agente ───────── */
  class Agent {
    constructor(roleId, opts) {
      opts = opts || {};
      mountDefs();
      this.role = roleById(roleId);
      this.S = SHAPES[this.role.shape];
      this.el = document.createElement("div");
      this.el.className = "ab";
      this.el.dataset.role = this.role.id;
      this.el.style.setProperty("--blob", "var(" + this.role.color + ")");
      this.el.innerHTML = svgMarkup(this.role, this.S);
      const q = (s) => this.el.querySelector(s);
      this.r = {
        shadow: q(".shadow"), body: q(".body"), follow: q(".follow"), eyes: grabEyes(this.el),
        kb: q(".p-kb"), bk: q(".p-bk"), arms: q(".p-arms"), armEls: [...this.el.querySelectorAll(".arm")],
        keys: [...this.el.querySelectorAll(".kb-key")], flip: q(".bk-flipg"), flipPath: q(".bk-flip"),
        bb: q(".p-bb"), bbSide: q(".bb-side"), dots: [...this.el.querySelectorAll(".bb-dot")],
        ex: q(".p-ex"), dn: q(".p-dn"), sw: q(".p-sw"), swMove: q(".sw-move"),
        exRot: q(".p-ex .badge-rot"), dnRot: q(".p-dn .badge-rot"),
      };
      this.sy = Val(1); this.sc = Val(1); this.x = Val(0); this.slot = Val(0); this.op = Val(1); this.rot = Val(0);
      this.p = { kb: Val(0), bk: Val(0), bb: Val(0), ex: Val(0), dn: Val(0), sw: Val(0) };
      this.h = 0; this.vy = 0; this.air = false; this.ex = 0; this.vxMove = 0; this.bounceLeft = 0; this.onLand = null;
      this.state = "idle"; this.stateT = 0; this.t = rnd(0, 20); this.phase = rnd(0, 10);
      this.gx = 0; this.gy = 0; this.nextWander = 0; this.wx = 0; this.wy = 0;
      this.expr = Object.assign({}, EXPR.idle);
      this.restSy = 1; this.boost = 0; this.eyeHold = null; this.hover = false;
      this.side = 1; this.errorStyle = "worried"; this.noTrack = false;
      this.blinkAt = this.t + rnd(0.8, 2.6); this.blinkP = -1; this.blinkDouble = false;
      this.tp = 0; this.bg = 0; this.kl = this.r.keys.map(() => 0); this.lastTap = 0; this.fT = 0; this.attnT = 0.5; this.tapBump = 0;
      this.size = 72; this.dead = false; this.exiting = false;
      this.el.addEventListener("pointerenter", () => { this.hover = true; this.react(); });
      this.el.addEventListener("pointerleave", () => { this.hover = false; });
      if (opts.mount) opts.mount.appendChild(this.el);
      if (opts.state && opts.state !== "idle") this.setState(opts.state, { quiet: true });
      agents.add(this);
      this.update(0.016);
      ensureLoop();
    }

    setSide(s) { this.side = s >= 0 ? 1 : -1; }

    setState(s, o) {
      o = o || {};
      if (!EXPR[s] || s === this.state) return;
      this.state = s; this.stateT = 0;
      const pop = (k, on, st, dp) => this.p[k].to(on ? 1 : 0, { stiffness: st || 320, damping: on ? dp || 17 : 30 });
      pop("kb", s === "coding", 340, 20);
      pop("bk", s === "reading", 340, 20);
      pop("bb", s === "thinking", 300, 13);
      pop("ex", s === "attention", 420, 12);
      pop("dn", s === "done", 420, 12);
      pop("sw", s === "error", 300, 18);
      this.restSy = s === "error" ? 0.93 : 1;
      this.fT = 0; this.attnT = 0.35;
      if (o.quiet) { this.sy.jump(this.restSy); return; }
      if (s === "done") this.hop({ power: 1.05 });
      else if (s === "attention") { /* o laço faz o pulo de chamada */ }
      else this.kick(s === "error" ? 3.2 : 2.4);
    }

    /* empurra a mola vertical (reação): positivo = achata */
    kick(dv) {
      if (reduced) return;
      this.sy.jump(this.sy.v);
      this.sy.vel = -dv;
      this.sy.to(this.restSy);
    }
    react() {
      this.boost = 1;
      if (!this.air) this.kick(2.8);
    }

    hop(o) {
      o = o || {};
      if (this.air || this.dead || reduced) return Promise.resolve();
      const power = o.power || 1;
      return new Promise((res) => {
        this.sy.to(0.76, { stiffness: 620, damping: 38 });
        setTimeout(() => {
          if (this.dead) return res();
          this.sy.to(1, { stiffness: cfg.stiffness * 1.4, damping: cfg.damping });
          this.vy = 400 * power; this.air = true; this.vxMove = o.vx || 0;
          this.onLand = () => { this.vxMove = 0; res(); };
        }, 95);
      });
    }

    landed(imp) {
      const k = clamp(imp * 0.00042, 0, 0.4);
      this.sy.jump(1 - k);
      this.sy.to(this.restSy);
      if (this.bounceLeft > 0 && imp > 600) { this.bounceLeft--; this.air = true; this.vy = imp * 0.3; return; }
      const f = this.onLand; this.onLand = null; if (f) f();
    }

    async spawn(kind) {
      kind = kind || "drip";
      this.exiting = false; this.dead = false; this.noTrack = false;
      this.sy.jump(1); this.sc.jump(1); this.x.jump(0); this.rot.jump(0); this.ex = 0; this.vxMove = 0; this.h = 0; this.vy = 0; this.air = false;
      this.op.jump(0);
      if (reduced) { this.op.jump(1); return; }
      this.eyeHold = 0.1;
      if (kind === "drip") {
        this.op.to(1, { stiffness: 500, damping: 45 });
        this.h = 190; this.vy = -60; this.air = true; this.bounceLeft = 1;
        await new Promise((r) => { this.onLand = r; });
        this.eyeHold = null; this.react();
      } else if (kind === "bud") {
        this.op.jump(1);
        this.sc.jump(0.04); this.sy.jump(0.7);
        this.sc.to(1, { stiffness: cfg.stiffness, damping: cfg.damping * 0.8 });
        this.sy.to(1, { stiffness: cfg.stiffness * 1.2, damping: cfg.damping * 0.7 });
        await wait(420); this.eyeHold = null;
      } else {
        this.op.jump(1);
        this.x.jump(200);
        this.x.to(0, { stiffness: cfg.stiffness * 0.8, damping: cfg.damping * 0.9 });
        await wait(520); this.eyeHold = null;
      }
    }

    async exit(kind, dir) {
      kind = kind || "leap"; dir = dir || 1;
      if (this.exiting) return;
      this.exiting = true; this.noTrack = true;
      if (reduced) { await wait(250); this.op.jump(0); this.gone(); return; }
      if (kind === "leap") {
        this.sy.to(0.7, { stiffness: 620, damping: 36 });
        await wait(120);
        this.sy.to(1.04, { stiffness: cfg.stiffness * 1.4, damping: cfg.damping });
        this.vy = 620; this.air = true; this.vxMove = dir * 300; this.bounceLeft = 0; this.onLand = null;
        setTimeout(() => this.op.to(0, { stiffness: 170, damping: 26 }), 190);
        await wait(560);
      } else if (kind === "dissolve") {
        this.eyeHold = 0.35;
        this.sy.to(0.05, { stiffness: 150, damping: 22 });
        setTimeout(() => this.op.to(0, { stiffness: 110, damping: 20 }), 220);
        await wait(680);
      } else {
        this.sy.to(1.22, { stiffness: 620, damping: 30 });
        await wait(120);
        this.sc.to(0, { stiffness: cfg.stiffness * 0.8, damping: cfg.damping * 0.9 });
        setTimeout(() => this.op.to(0, { stiffness: 200, damping: 28 }), 160);
        await wait(520);
      }
      this.op.jump(0); this.gone();
    }
    gone() { this.dead = true; if (this.onGone) this.onGone(); }

    destroy() { this.dead = true; agents.delete(this); this.el.remove(); }
    blinkNow() { if (this.blinkP < 0) this.blinkAt = this.t; }

    /* ───── quadro ───── */
    update(dt) {
      if (this.dead && !this.exiting && !agents.has(this)) return;
      this.t += dt; this.stateT += dt;
      const t = this.t, S = this.S, st = this.state;
      const rect = this.el.getBoundingClientRect();
      this.size = rect.width || 72;
      const u = 120 / this.size;

      /* balística (saltos, queda do nascer) */
      if (this.air) {
        this.vy -= cfg.gravity * dt; this.h += this.vy * dt;
        if (this.h <= 0) { const imp = -this.vy; this.h = 0; this.vy = 0; this.air = false; this.landed(imp); }
      }
      if (this.vxMove) this.ex += this.vxMove * dt;

      /* gaze */
      this.updateGaze(dt, rect);

      /* movimento por estado */
      let by = 0, rotE = 0;
      switch (st) {
        case "idle": by = Math.sin(t * TAU * S.F + this.phase) * S.A; rotE = Math.sin(t * 0.7 + this.phase) * S.sway * 0.4; break;
        case "coding": by = Math.sin(t * TAU * 1.1) * 0.01 - this.tapBump; rotE = this.gx * 1.2; break;
        case "reading": by = Math.sin(t * TAU * 0.4) * 0.014; rotE = Math.sin(t * 0.8) * 1.6; break;
        case "thinking": by = Math.sin(t * TAU * 0.35) * 0.016; rotE = this.side * (3 + Math.sin(t * 0.9) * 2.2); break;
        case "attention":
          by = Math.sin(t * TAU * 1.4) * 0.012;
          this.attnT -= dt;
          if (this.attnT <= 0 && !this.air) { this.attnT = 2.4; this.hop({ power: this.hover ? 1.3 : 1 }).then(() => { if (!this.dead && this.state === "attention" && !this.exiting) setTimeout(() => this.hop({ power: 0.55 }), 60); }); }
          break;
        case "done": by = Math.sin(t * TAU * 0.5) * 0.012; break;
        case "error": by = Math.sin(t * TAU * 0.3) * 0.01; rotE = Math.sin(t * 52) * Math.max(0, 1 - this.stateT / 0.7) * 1.5 + Math.sin(t * 0.6) * 0.7; break;
      }
      if (reduced) { by = 0; rotE = st === "thinking" ? this.side * 3 : 0; }

      /* composição do corpo */
      const fl = M.squash(this.vy, 0.00055, 0.28);
      let SY = this.sy.v * (this.air ? fl.sx : 1) * (1 + by);
      const vxT = this.x.vel + this.slot.vel + this.vxMove;
      SY *= 1 - clamp(Math.abs(vxT) * 0.00045, 0, 0.22) * 0.7;
      SY = clamp(SY, 0.04, 2.2);
      const scv = Math.max(0, this.sc.v);
      const SX = clamp(1 / Math.sqrt(SY), 0.6, 1.9) * scv;
      SY *= scv;
      const lean = clamp(this.gx, -1, 1) * 1.4;
      const rot = this.rot.v + rotE + lean * 0.8;
      const hu = this.h * u;
      this.r.body.setAttribute("transform", "translate(" + (60 + lean) + " " + (106 - hu).toFixed(2) + ") rotate(" + rot.toFixed(2) + ") scale(" + SX.toFixed(4) + " " + SY.toFixed(4) + ") translate(-60 -106)");
      const sh = 1 / (1 + hu * 0.012);
      this.r.shadow.setAttribute("rx", (34 * scv * (0.75 + 0.25 * SX) * sh).toFixed(2));
      this.r.shadow.setAttribute("ry", (5 * scv * sh).toFixed(2));
      this.r.shadow.style.opacity = (0.1 * sh * clamp(this.op.v, 0, 1)).toFixed(3);
      this.el.style.transform = "translate3d(" + (this.slot.v + this.x.v + this.ex).toFixed(2) + "px,0,0)";
      this.el.style.opacity = clamp(this.op.v, 0, 1).toFixed(3);
      const top = 106 - S.top * SY - hu;
      this.r.follow.setAttribute("transform", "translate(" + (60 + lean).toFixed(2) + " " + top.toFixed(2) + ")");

      /* olhos */
      this.updateEyes(dt);
      /* adereços */
      this.updateProps(dt, t);
    }

    updateGaze(dt, rect) {
      const st = this.state, t = this.t;
      let tx = 0, ty = 0, rate = 14;
      const recent = api.followPointer && !this.noTrack && pointer.t && performance.now() - pointer.t < 3500;
      const toPointer = () => {
        const cx = rect.left + rect.width * 0.5, cy = rect.top + rect.height * 0.55;
        const dx = pointer.x - cx, dy = pointer.y - cy, d = Math.hypot(dx, dy) || 1, m = clamp(d / 140, 0, 1);
        return [(dx / d) * m, (dy / d) * m];
      };
      const wander = () => {
        if (t >= this.nextWander) {
          const px = this.wx, py = this.wy;
          if (reduced) {
            const pts = [[0, 0], [-0.7, 0.1], [0.7, -0.1], [0.2, 0.6], [-0.3, -0.6]];
            const p = pts[Math.floor(Math.random() * pts.length)]; this.wx = p[0]; this.wy = p[1]; this.nextWander = t + 3.2;
          } else {
            this.nextWander = t + rnd(1.1, 3.6);
            if (Math.random() < 0.5) { this.wx = rnd(-0.25, 0.25); this.wy = rnd(-0.2, 0.2); }
            else { const a = rnd(0, TAU), m = rnd(0.5, 1); this.wx = Math.cos(a) * m; this.wy = Math.sin(a) * m * 0.8; }
            if (Math.hypot(this.wx - px, this.wy - py) > 0.9 && Math.random() < 0.4) this.blinkAt = t + 0.06;
          }
        }
        return [this.wx, this.wy];
      };
      switch (st) {
        case "coding": tx = reduced ? (Math.floor(t / 3.2) % 2 ? 0.4 : -0.4) : Math.sin(t * 0.9 + this.phase) * 0.35; ty = reduced ? 0.8 : 0.82 + 0.1 * Math.sin(t * 3.1); break;
        case "reading": {
          if (reduced) { tx = Math.floor(t / 3.2) % 2 ? 0.7 : -0.7; ty = 0.8; break; }
          const c = this.fT % 1.8;
          tx = this.fT > 3.1 ? 0.85 : -0.8 + 1.6 * (c / 1.8); ty = 0.8; rate = this.fT > 3.1 ? 14 : 20; break;
        }
        case "thinking": tx = reduced ? 0.72 * this.side : 0.72 * this.side + 0.12 * Math.sin(t * 0.7); ty = -0.85; rate = 9; break;
        case "error": tx = reduced ? -0.55 : -0.55 + 0.12 * Math.sin(t * 0.5); ty = 0.75; rate = 6; break;
        case "done": tx = 0; ty = -0.15; break;
        case "attention": {
          if (recent || this.hover) { [tx, ty] = toPointer(); }
          else { tx = Math.floor(t / 1.6) % 2 ? 0.4 : -0.4; ty = 0; }
          break;
        }
        default: if (recent || this.hover) { [tx, ty] = toPointer(); } else { [tx, ty] = wander(); }
      }
      if (reduced) { this.gx = tx; this.gy = ty; return; }
      const k = 1 - Math.exp(-dt * rate);
      this.gx += (tx - this.gx) * k; this.gy += (ty - this.gy) * k;
    }

    updateEyes(dt) {
      const tgt = Object.assign({}, EXPR[this.state]);
      if (this.state === "error" && this.errorStyle === "x") { tgt.x = 1; tgt.d = 0; tgt.open = 1; }
      this.boost = Math.max(0, this.boost - dt * 2.2);
      tgt.open *= 1 + this.boost * 0.16;
      const k = reduced ? 1 : 1 - Math.exp(-dt * 11);
      const e = this.expr;
      for (const key in tgt) e[key] += (tgt[key] - e[key]) * k;
      /* piscar: irregular, às vezes duplo, mais raro quando concentrado */
      let bo = 1;
      if (!reduced) {
        if (this.blinkP < 0 && this.t >= this.blinkAt) this.blinkP = 0;
        if (this.blinkP >= 0) {
          this.blinkP += dt / 0.17;
          const p = this.blinkP;
          bo = 1 - 0.93 * (p < 0.4 ? p / 0.4 : Math.max(0, (1 - p) / 0.6));
          if (p >= 1) {
            this.blinkP = -1;
            if (!this.blinkDouble && Math.random() < 0.18) { this.blinkDouble = true; this.blinkAt = this.t + 0.13; }
            else { this.blinkDouble = false; this.blinkAt = this.t + (rnd(1.3, 3) + rnd(0, 3.2)) * (this.state === "coding" ? 1.5 : 1); }
          }
        }
      }
      const open = this.eyeHold != null ? this.eyeHold : e.open * bo;
      drawEyes(this.r.eyes, this.S, e, this.gx, this.gy, open, this.side);
    }

    updateProps(dt, t) {
      const r = this.r, p = this.p;
      const show = (el, v) => { const d = v > 0.012 ? "" : "none"; if (el.style.display !== d) el.style.display = d; };
      /* teclado */
      show(r.kb, p.kb.v); show(r.bk, p.bk.v); show(r.arms, Math.max(p.kb.v, p.bk.v));
      if (p.kb.v > 0.012) {
        r.kb.setAttribute("transform", "translate(0 " + ((1 - p.kb.v) * 26).toFixed(1) + ")");
        r.kb.style.opacity = clamp(p.kb.v * 1.6, 0, 1).toFixed(2);
      }
      if (p.bk.v > 0.012) {
        r.bk.setAttribute("transform", "translate(0 " + ((1 - p.bk.v) * 26).toFixed(1) + ")");
        r.bk.style.opacity = clamp(p.bk.v * 1.6, 0, 1).toFixed(2);
      }
      /* digitar: rajadas irregulares, teclas acendem */
      let tapL = 0, tapR = 0; this.tapBump = 0;
      if (this.state === "coding" && !reduced) {
        const f = 7 + 2 * Math.sin(t * 1.3);
        this.tp += dt * f;
        this.bg += ((Math.sin(t * 0.8 + this.phase) > -0.35 ? 1 : 0) - this.bg) * (1 - Math.exp(-dt * 8));
        tapL = Math.max(0, Math.sin(this.tp * TAU)) * this.bg;
        tapR = Math.max(0, Math.sin(this.tp * TAU + 2.6)) * this.bg;
        const n = Math.floor(this.tp);
        if (n !== this.lastTap) { this.lastTap = n; if (this.bg > 0.3) this.kl[Math.floor(Math.random() * this.kl.length)] = 1; }
        this.tapBump = 0.012 * tapL;
      }
      if (p.kb.v > 0.012) this.r.keys.forEach((k, i) => { this.kl[i] = Math.max(0, this.kl[i] - dt * 6); k.style.opacity = (0.32 + 0.68 * this.kl[i]).toFixed(2); });
      /* livro: vira página */
      let fp = 0;
      if (this.state === "reading" && !reduced) { this.fT += dt; if (this.fT > 3.6) this.fT = 0; fp = clamp((this.fT - 3.1) / 0.5, 0, 1); }
      if (p.bk.v > 0.012) {
        const ease = fp * fp * (3 - 2 * fp);
        r.flip.setAttribute("transform", "translate(60 0) scale(" + Math.cos(ease * Math.PI).toFixed(3) + " 1) translate(-60 0)");
        r.flip.style.opacity = fp > 0 && fp < 1 ? 1 : 0;
      }
      /* braços (pseudópodes) */
      if (Math.max(p.kb.v, p.bk.v) > 0.012) {
        const tk = p.kb.v / (p.kb.v + p.bk.v + 0.0001);
        const off = (1 - Math.max(p.kb.v, p.bk.v)) * 26;
        const lx = 40 * tk + 28 * (1 - tk), rx = 80 * tk + 92 * (1 - tk);
        const ly = (89 + tapL * 5) * tk + (99 + Math.sin(t * 1.4) * 0.6) * (1 - tk);
        const ry = (89 + tapR * 5) * tk + (99 + Math.sin(t * 1.4 + 1) * 0.6) * (1 - tk);
        r.armEls[0].setAttribute("cx", lx.toFixed(1)); r.armEls[0].setAttribute("cy", (ly + off).toFixed(1));
        r.armEls[1].setAttribute("cx", rx.toFixed(1)); r.armEls[1].setAttribute("cy", (ry + off).toFixed(1));
      }
      /* balão: reticências reais, onda de 3 pontos */
      show(r.bb, p.bb.v);
      if (p.bb.v > 0.012) {
        const s = p.bb.v;
        r.bb.setAttribute("transform", "translate(" + (this.side * 20) + " 0) scale(" + s.toFixed(3) + ") translate(" + (-this.side * 20) + " 0)");
        r.bb.style.opacity = clamp(s * 2, 0, 1).toFixed(2);
        r.bbSide.setAttribute("transform", this.side < 0 ? "scale(-1 1)" : "");
        r.dots.forEach((d, i) => {
          const w = reduced ? 0 : Math.pow(Math.max(0, Math.sin(TAU * (t * 0.85 - i * 0.16))), 2);
          d.setAttribute("transform", "translate(0 " + (-3.2 * w).toFixed(2) + ")");
        });
      }
      /* exclamação / check / suor */
      show(r.ex, p.ex.v);
      if (p.ex.v > 0.012) {
        const s = p.ex.v;
        r.ex.setAttribute("transform", "translate(0 -10) scale(" + s.toFixed(3) + ") translate(0 10)");
        r.exRot.setAttribute("transform", "rotate(" + (reduced ? 0 : Math.sin(t * 6) * 7).toFixed(1) + " 0 -12)");
      }
      show(r.dn, p.dn.v);
      if (p.dn.v > 0.012) {
        r.dn.setAttribute("transform", "translate(0 -10) scale(" + p.dn.v.toFixed(3) + ") translate(0 10)");
      }
      show(r.sw, p.sw.v);
      if (p.sw.v > 0.012) {
        const c = reduced ? 0.2 : (t * 0.6) % 1;
        r.sw.setAttribute("transform", "translate(" + (this.side * 0 + 30) + " -2) scale(" + p.sw.v.toFixed(3) + ")");
        r.swMove.setAttribute("transform", "translate(0 " + (c * 9).toFixed(2) + ")");
        r.swMove.style.opacity = (1 - Math.pow(c, 3)).toFixed(2);
      }
    }
  }

  /* ───────── Retrato estático (legendas, popover, folha de olhares) ───────── */
  function portrait(roleId, o) {
    o = o || {};
    mountDefs();
    const role = roleById(roleId), S = SHAPES[role.shape];
    const el = document.createElement("div");
    el.className = "ab"; el.dataset.role = role.id;
    el.style.setProperty("--blob", "var(" + role.color + ")");
    if (o.size) el.style.setProperty("--ab-size", o.size + "px");
    el.innerHTML = svgMarkup(role, S);
    el.querySelectorAll(".p-kb,.p-bk,.p-arms,.p-bb,.p-ex,.p-dn,.p-sw").forEach((n) => { n.style.display = "none"; });
    const st = o.state && EXPR[o.state] ? o.state : "idle";
    if (st !== "idle") {
      const map = { coding: ".p-kb,.p-arms", reading: ".p-bk,.p-arms", thinking: ".p-bb", attention: ".p-ex", done: ".p-dn", error: ".p-sw" };
      el.querySelectorAll(map[st]).forEach((n) => { n.style.display = ""; });
      const arms = el.querySelectorAll(".arm");
      const pos = st === "coding" ? [[40, 92], [80, 91]] : [[28, 99], [92, 99]];
      arms.forEach((a, i) => { a.setAttribute("cx", pos[i][0]); a.setAttribute("cy", pos[i][1]); });
      el.querySelector(".bk-flipg").style.opacity = 0;
      el.querySelector(".follow").setAttribute("transform", "translate(60 " + (106 - S.top) + ")");
      if (st === "error") el.querySelector(".p-sw").setAttribute("transform", "translate(30 -2)");
    }
    const sg = { coding: [0, 0.82], reading: [0.4, 0.8], thinking: [0.72, -0.85], error: [-0.55, 0.75], done: [0, -0.15] }[st] || [0, 0];
    const e = Object.assign({}, EXPR[st], o.expr || {});
    drawEyes(grabEyes(el), S, e, o.gx != null ? o.gx : sg[0], o.gy != null ? o.gy : sg[1], o.open != null ? o.open : e.open, 1);
    el.querySelector(".shadow").style.opacity = o.shadow === false ? 0 : 0.1;
    return el;
  }

  Object.assign(api, {
    ROLES, SHAPES, STATES, TIER, EXPR, cfg, roleById, mountDefs, portrait,
    create(roleId, opts) { return new Agent(roleId, opts); },
    get reduced() { return reduced; },
    agents,
  });
  global.ArmesAgents = api;
})(window);
