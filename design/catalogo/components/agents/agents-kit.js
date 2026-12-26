/* Armes: motor dos personagens (blobs). Vanilla, sem build, sem dependências.
   Um blob = forma SVG (<use> de <defs> reutilizáveis) + olhos em pílula + adereços por estado.
   Movimento: molas próprias (mesma integração semi-implícita de ArmesMotion.spring, mas passadas pelo laço
   compartilhado), balística própria para saltos, esticar pela velocidade. Respeita prefers-reduced-motion.

   Desempenho (regra do app: parado = CPU perto de 0):
   - UM laço de rAF para todos os blobs. Ele só existe enquanto algum blob visível precisa de quadro; quando nada
     anima (reduzir movimento, tudo fora da tela, janela oculta) o laço pára e só um setTimeout acorda no próximo
     evento (piscar, olhar vagar).
   - Níveis: "quente" (mola/salto/transição/piscada/seguir o cursor: ~60 quadros/s, todo quadro se for física),
     "vivo" (codando, pesquisando, pensando, precisa de você, erro: movimento contínuo, ~60 quadros/s), "ambiente"
     (parado/concluído: só respirar e olhar vagar, ~30 quadros/s, 20 com mais de 8 blobs) e "repouso" (blob de ~36 px
     que não respira: só um timer para a próxima piscada). Vivo e ambiente andam numa grade comum: todos dão o passo no
     mesmo quadro e o laço dorme em timer entre um e outro. Qualquer mudança vinda de fora (heat) devolve o blob ao quente.
   - Blob fora da tela (IntersectionObserver) não gasta nada; janela oculta pára o laço.
   - Nenhuma leitura de layout dentro do quadro: a posição para o olhar é lida logo DEPOIS dele (layout já limpo) e usada
     no seguinte; escritas no DOM só acontecem quando o valor mudou. O primeiro desenho de um blob novo vai no primeiro
     quadro do laço (antes da pintura), e um agente descartável esquenta o código quando o navegador está ocioso.
   - destroy() remove observadores, timers e molas; nada fica vivo depois.

   API: ArmesAgents.create(papel, { mount, state, size, label, decorative, side }) -> blob { el, setState, hop, spawn,
   exit, destroy, ... }. Entradas inválidas são ignoradas (papel desconhecido vira "chefe"). */
(function (global) {
  "use strict";
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const mq = global.matchMedia ? global.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  let reduced = !!mq.matches;
  const squash = (v, k, max) => { const s = Math.max(-max, Math.min(max, Math.abs(v) * k)); return { sx: 1 + s, sy: 1 - s * 0.8 }; };

  /* Parâmetros ajustáveis (a página de entrada/saída mexe nestes) */
  const cfg = { stiffness: 260, damping: 14, gravity: 2600 };

  /* ───────── Elenco: forma + cor + papel ─────────
     lk/lr: quanto os olhos sobem (unidades do desenho) quando o teclado (codando) ou o livro (pesquisando) cobriria
     o rosto desta forma. Formas baixas (pílula) e estreitas (gota, triângulo) precisam; as altas não. */
  const SHAPES = {
    drop: {
      name: "Gota", top: 92, R: 5, F: 0.5, A: 0.025, sway: 2.5, lk: 3, lr: 12,
      eyes: [[50, 78], [72, 76]], w: 9, h: 19, tilt: 8,
      defs: '<path d="M62 12C70 12 74 22 82 34C92 48 98 58 98 72C98 92 82 106 60 106C38 106 22 92 22 72C22 56 34 44 46 30C54 21 56 12 62 12Z"/>',
    },
    triangle: {
      name: "Triângulo arredondado", top: 86, R: 3.6, F: 0.58, A: 0.016, sway: 1.2, lk: 3, lr: 11,
      eyes: [[51, 80], [69, 80]], w: 7, h: 15, tilt: 0,
      defs: '<path d="M60 20C68 20 72 30 80 46C88 62 98 78 102 88C106 98 100 106 90 106L30 106C20 106 14 98 18 88C22 78 32 62 40 46C48 30 52 20 60 20Z"/>',
    },
    cloud: {
      name: "Nuvem", top: 74, R: 5, F: 0.34, A: 0.036, sway: 2, lk: 0, lr: 3,
      eyes: [[45, 66], [75, 63]], w: 9, h: 16, tilt: 24,
      defs: '<circle cx="36" cy="74" r="20"/><circle cx="60" cy="58" r="26"/><circle cx="86" cy="70" r="22"/><circle cx="50" cy="88" r="18"/><circle cx="78" cy="88" r="18"/><rect x="36" y="70" width="52" height="30" rx="10"/>',
    },
    sphere: {
      name: "Esfera", top: 88, R: 5, F: 0.4, A: 0.02, sway: 3.2, lk: 0, lr: 0,
      eyes: [[48, 58], [72, 55]], w: 8, h: 16, tilt: 24,
      defs: '<circle cx="60" cy="62" r="44"/>',
    },
    pill: {
      name: "Pílula achatada", top: 58, R: 6.5, F: 0.62, A: 0.032, sway: 1.5, lk: 9, lr: 13,
      eyes: [[42, 78], [78, 78]], w: 12, h: 20, tilt: 0,
      defs: '<rect x="12" y="48" width="96" height="58" rx="26"/>',
    },
    clover: {
      name: "Trevo", top: 84, R: 5, F: 0.45, A: 0.02, sway: 3, lk: 0, lr: 0,
      eyes: [[50, 66], [72, 64]], w: 8, h: 16, tilt: 22,
      defs: '<g transform="rotate(12 60 64)"><circle cx="42" cy="46" r="22"/><circle cx="80" cy="44" r="22"/><circle cx="40" cy="82" r="22"/><circle cx="80" cy="84" r="22"/><rect x="30" y="40" width="60" height="50" rx="20"/></g>',
    },
  };

  const ROLES = [
    { id: "chefe", name: "Orquestrador", shape: "sphere", color: "--agent-ink", colorName: "Preto", tier: "heavy", model: "claude-opus-5-5", bias: ["thinking", "thinking", "reading"],
      does: "Responde pelo projeto: faz o trabalho e chama os especialistas quando a tarefa é grande." },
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
  const isState = (s) => typeof s === "string" && Object.prototype.hasOwnProperty.call(EXPR, s);
  const stateLabel = (id) => (STATES.find((s) => s.id === id) || STATES[0]).label;
  /* estados com movimento contínuo próprio (digitar, virar página, reticências, pulo, gota de suor) */
  const LIVE = { coding: 1, reading: 1, thinking: 1, attention: 1, error: 1 };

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
  const EKEYS = ["open", "d", "w", "happy", "x", "asym"];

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
    (document.body || document.documentElement).prepend(s);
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

  /* ───────── Escrita no DOM só quando o valor mudou ───────── */
  function setA(c, k, el, attr, v) { if (c) { if (c[k] === v) return; c[k] = v; } el.setAttribute(attr, v); }
  function setS(c, k, el, prop, v) { if (c) { if (c[k] === v) return; c[k] = v; } el.style[prop] = v; }

  /* ───────── Valor com mola, integrado pelo laço compartilhado ───────── */
  class Val {
    /* own: o agente dono; ao armar a mola ele volta ao nível "quente", senão um blob em repouso (que só acorda por
       evento) ficaria com a mola armada e nunca seria desenhado */
    constructor(init, own) { this.v = init; this.vel = 0; this.target = init; this.on = false; this.k = 260; this.c = 18; this.own = own || null; }
    to(target, o) {
      if (!isFinite(target)) return; /* NaN/Infinity: ignora */
      this.target = target;
      if (reduced) { this.v = target; this.vel = 0; this.on = false; return; }
      o = o || {};
      this.k = o.stiffness || cfg.stiffness; this.c = o.damping || cfg.damping; this.on = true;
      if (this.own) this.own.heat(); else wake();
    }
    jump(x) { if (!isFinite(x)) return; this.v = x; this.target = x; this.vel = 0; this.on = false; }
    settle() { if (this.on) { this.v = this.target; this.vel = 0; this.on = false; } }
    step(dt) {
      if (!this.on) return;
      if (dt > 1 / 30) dt = 1 / 30;
      const n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
      let x = this.v, v = this.vel;
      for (let i = 0; i < n; i++) { v += ((-this.k * (x - this.target) - this.c * v)) * h; x += v * h; }
      if (x !== x || v !== v) { x = this.target; v = 0; this.on = false; } /* nunca deixa NaN entrar na mola */
      else if (Math.abs(x - this.target) < 0.001 && Math.abs(v) < 0.01) { x = this.target; v = 0; this.on = false; }
      this.v = x; this.vel = v;
    }
  }

  /* ───────── Olhos (também usados no retrato estático) ───────── */
  function drawEyes(eyes, S, e, gx, gy, open, bubbleSide, lift, c) {
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      const eye = eyes[i];
      const cx = S.eyes[i][0] + gx * S.R;
      const cy = S.eyes[i][1] + gy * S.R * 0.8 - lift;
      const tilt = S.tilt + (i === 0 ? e.d : -e.d);
      const shrink = 0.14 * Math.max(0, side * gx);
      const farEye = bubbleSide >= 0 ? 0 : 1;
      const asym = i === farEye ? 1 - e.asym * 0.3 : 1;
      setA(c, "g" + i, eye.g, "transform", "translate(" + cx.toFixed(2) + " " + cy.toFixed(2) + ") rotate(" + tilt.toFixed(1) + ") scale(" + (e.w * (1 - shrink)).toFixed(3) + " 1)");
      setA(c, "r" + i, eye.r, "transform", "scale(1 " + clamp(open * asym, 0.05, 1.3).toFixed(3) + ")");
      const solid = 1 - Math.max(e.happy, e.x);
      setS(c, "o" + i, eye.r, "opacity", solid.toFixed(2));
      setS(c, "h" + i, eye.h, "opacity", e.happy.toFixed(2));
      setS(c, "x" + i, eye.x, "opacity", e.x.toFixed(2));
    }
  }
  function grabEyes(svg) {
    return [...svg.querySelectorAll(".eye")].map((g) => ({ g, r: g.querySelector("rect"), h: g.querySelector(".eh"), x: g.querySelector(".ex") }));
  }

  /* ───────── Ponteiro global (para o olhar) ───────── */
  const pointer = { x: 0, y: 0, t: 0 };
  addEventListener("pointermove", (e) => {
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.t = performance.now();
    if (!api.followPointer) return;
    for (const a of all) { if (a.vis && !a.noTrack && (a.state === "idle" || a.state === "attention") && a.tier < 2) a.heat(); }
  }, { passive: true });
  /* cursor saiu da janela: o olhar volta a vagar em vez de ficar preso no último ponto */
  document.addEventListener("mouseout", (e) => { if (!e.relatedTarget) { pointer.t = 0; all.forEach((a) => { if (a.vis && a.tier < 2) a.heat(); }); } });

  /* ───────── Laço global ───────── */
  const all = new Set();
  const byEl = new Map();
  let raf = 0, tmr = 0;
  const api = { followPointer: true };
  let paused = false;

  /* quanto menos folga, menos quadros por segundo para o que é só ambiente (respirar) ou movimento contínuo */
  const ivLive = (n) => (n <= 24 ? 16 : 33); /* ~60 quadros/s bastam para teclado, livro e balanço; 144 Hz só gastaria CPU */
  const ivAmb = (n) => (n <= 8 ? 33 : 50); /* respirar move frações de pixel: 30 quadros/s bastam com poucos blobs; 20 com mais */

  /* duração de um quadro da tela (média móvel), medida só entre quadros seguidos do próprio laço: o corte de cadência
     fica a ~0,6 quadro abaixo do intervalo pedido, então 60, 75, 90, 120 e 144 Hz caem no múltiplo certo de quadros */
  let fd = 1000 / 60, lastTick = 0, chained = false;
  /* o ambiente e o movimento contínuo andam em grade comum: todos os blobs desse nível dão o passo no mesmo quadro, e entre
     um quadro e outro o laço dorme em timer (sem fases defasadas, que mantinham um quadro por vsync mesmo a 30 quadros/s) */
  let gridLive = 0, gridAmb = 0;
  function wake() {
    if (raf || paused || document.hidden) return;
    if (tmr) { clearTimeout(tmr); tmr = 0; }
    chained = false;
    raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    raf = 0;
    if (paused || document.hidden) return;
    if (chained) { const d = now - lastTick; if (d > 3 && d < 40) fd += (d - fd) * 0.1; }
    lastTick = now;
    const cut = (iv) => iv - Math.min(0.6 * fd, iv * 0.5);
    let nLive = 0, nAmb = 0;
    all.forEach((a) => { if (a.awake()) { if (a.tier === 1) nLive++; else if (a.tier === 0) nAmb++; } });
    const iL = ivLive(nLive), iA = ivAmb(nAmb);
    const liveDue = nLive > 0 && now - gridLive >= cut(iL), ambDue = nAmb > 0 && now - gridAmb >= cut(iA);
    if (liveDue) gridLive = now;
    if (ambDue) gridAmb = now;
    const due = [];
    all.forEach((a) => {
      if (!a.awake()) return;
      const t = a.tier;
      if (t >= 2 ? (a.fast || now - a.lastT >= cut(16)) : t === 1 ? liveDue : t === 0 ? ambDue : now >= a.eventAt - 4) due.push(a);
    });
    let follow = false;
    for (let i = 0; i < due.length; i++) { due[i].pre(now); if (due[i].following) follow = true; }
    for (let i = 0; i < due.length; i++) due[i].step(now);
    if (follow) readSoon();
    let needRaf = false, soon = Infinity;
    all.forEach((a) => {
      if (!a.awake()) return;
      if (a.tier >= 2) needRaf = true;
      else if (a.tier === 1) soon = Math.min(soon, gridLive + iL);
      else if (a.tier === 0) soon = Math.min(soon, gridAmb + iA);
      else soon = Math.min(soon, a.eventAt);
    });
    if (needRaf || soon - now < 10) { chained = true; raf = requestAnimationFrame(tick); }
    else if (soon < Infinity) tmr = setTimeout(() => { tmr = 0; wake(); }, Math.max(0, soon - now - 6));
  }
  /* geometria dos blobs que seguem o cursor: lida DEPOIS do quadro (layout já limpo, leitura de graça) e usada no quadro
     seguinte. Ler dentro do laço forçava o layout da tela inteira quando ela tinha acabado de montar (35-43 ms no whiteboard) */
  let rdTmr = 0;
  function readSoon() {
    if (rdTmr) return;
    rdTmr = setTimeout(() => { rdTmr = 0; all.forEach((a) => { if (a.following && !a.destroyed) a.rect = a.el.getBoundingClientRect(); }); }, 0);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { all.forEach((a) => { a.lastT = 0; }); wake(); } });
  const io = typeof IntersectionObserver === "function" ? new IntersectionObserver((es) => {
    for (const e of es) {
      const a = byEl.get(e.target); if (!a) continue;
      if (a.vis !== e.isIntersecting) { a.vis = e.isIntersecting; if (a.vis) a.lastT = 0; wake(); }
    }
  }, { rootMargin: "80px" }) : null;
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver((es) => {
    for (const e of es) { const a = byEl.get(e.target); if (a && e.contentRect.width > 0) a.size = e.contentRect.width; }
  }) : null;
  mq.addEventListener && mq.addEventListener("change", (e) => {
    reduced = e.matches;
    all.forEach((a) => a.motionChanged());
    wake();
  });

  const mountTarget = (m) => (m instanceof Element ? m : typeof m === "string" ? document.querySelector(m) : null);

  /* a cor do papel, ou a do chefe deste projeto (`cor`: um nome de --chefe-*). Sem ela, o chefe é o Armes, preto */
  function pinta(el, role, cor) {
    if (role.id === "chefe" && /^[a-z]+$/.test(cor || "")) { el.dataset.cor = cor; el.style.setProperty("--blob", "var(--chefe-" + cor + ", var(" + role.color + "))"); }
    else el.style.setProperty("--blob", "var(" + role.color + ")");
  }

  /* ───────── Agente ───────── */
  class Agent {
    constructor(roleId, opts) {
      opts = opts && typeof opts === "object" ? opts : {};
      mountDefs();
      this.role = roleById(roleId);
      this.S = SHAPES[this.role.shape];
      this.el = document.createElement("div");
      this.el.className = "ab";
      this.el.dataset.role = this.role.id;
      pinta(this.el, this.role, opts.cor);
      if (+opts.size >= 8) this.el.style.setProperty("--ab-size", Math.round(+opts.size) + "px");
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
      const V = (x) => new Val(x, this);
      this.sy = V(1); this.sc = V(1); this.x = V(0); this.slot = V(0); this.op = V(1); this.rot = V(0);
      this.p = { kb: V(0), bk: V(0), bb: V(0), ex: V(0), dn: V(0), sw: V(0) };
      this.vals = [this.sy, this.sc, this.x, this.slot, this.op, this.rot, this.p.kb, this.p.bk, this.p.bb, this.p.ex, this.p.dn, this.p.sw];
      this.c = {}; /* cache do que já está no DOM */
      this.h = 0; this.vy = 0; this.air = false; this.ex = 0; this.vxMove = 0; this.bounceLeft = 0; this.landCbs = []; this.winding = false;
      this.timers = new Set(); this.pend = new Set();
      this.state = "idle";
      this.tOff = rnd(0, 20); this.phase = rnd(0, 10);
      this.t = performance.now() / 1000 + this.tOff; this.stateAt = this.t;
      this.gx = 0; this.gy = 0; this.gtx = 0; this.gty = 0; this.nextWander = 0; this.wx = 0; this.wy = 0;
      this.expr = Object.assign({}, EXPR.idle); this.tgt = Object.assign({}, EXPR.idle); this.exprDiff = 0;
      this.restSy = 1; this.boost = 0; this.eyeHold = null; this.hover = false;
      this.side = 1; this.errorStyle = "worried"; this.noTrack = false;
      this.blinkAt = this.t + rnd(0.8, 2.6); this.blinkP = -1; this.blinkDouble = false;
      this.tp = 0; this.bg = 0; this.kl = this.r.keys.map(() => 0); this.lastTap = 0; this.fT = 0; this.attnT = 0.5; this.tapBump = 0;
      this.size = 72; this.dead = false; this.exiting = false; this.destroyed = false; this.onGone = null;
      this.byS = 0; this.rotS = 0; this.primed = false; this.settling = false;
      this.vis = true; this.tier = 2; this.fast = true; this.eventAt = Infinity; this.lastT = 0; this.rect = null; this.following = false;
      this.decorative = !!opts.decorative; this.name = typeof opts.label === "string" && opts.label ? opts.label : this.role.name;
      this.el.addEventListener("pointerenter", () => { this.hover = true; this.react(); });
      this.el.addEventListener("pointerleave", () => { this.hover = false; this.heat(); });
      if (opts.side != null) this.setSide(opts.side);
      const host = mountTarget(opts.mount);
      if (host) host.appendChild(this.el);
      if (typeof opts.state === "string" && opts.state !== "idle") this.setState(opts.state, { quiet: true });
      this.labelize();
      all.add(this); byEl.set(this.el, this);
      if (io) io.observe(this.el);
      if (ro) ro.observe(this.el);
      this.lastT = performance.now() - 16;
      /* o primeiro desenho vai no primeiro quadro do laço, que roda antes da pintura: o blob nunca aparece sem pose, e a
         montagem da tela (que pode criar vários blobs e muito DOM em volta) não paga o custo agora nem força layout no meio
         dela. Só desenha já se o laço não for rodar (janela oculta ou laço pausado). */
      if (paused || document.hidden) this.step(performance.now());
      wake();
    }

    awake() { return !this.destroyed && !this.dead && (this.vis || this.tier >= 2 || this.exiting); }
    labelize() {
      if (this.decorative) { this.el.setAttribute("aria-hidden", "true"); this.el.removeAttribute("role"); this.el.removeAttribute("aria-label"); return; }
      this.el.removeAttribute("aria-hidden"); this.el.setAttribute("role", "img");
      this.el.setAttribute("aria-label", this.name + ", " + stateLabel(this.state));
    }
    clock() { return performance.now() / 1000 + this.tOff; }
    later(fn, ms) {
      const id = setTimeout(() => { this.timers.delete(id); if (!this.destroyed) fn(); }, ms);
      this.timers.add(id); return id;
    }
    sleep(ms) {
      return new Promise((res) => { this.pend.add(res); this.later(() => { this.pend.delete(res); res(); }, ms); });
    }
    flushLand() { const l = this.landCbs; this.landCbs = []; l.forEach((f) => f()); }
    motionChanged() { this.vals.forEach((v) => v.settle()); if (reduced) { this.air = false; this.h = 0; this.vy = 0; this.vxMove = 0; this.ex = 0; this.flushLand(); } }
    /* qualquer mudança vinda de fora (estado, salto, mola, olhar) tira o blob do repouso: o nível é recalculado no
       fim do próximo quadro (classify), então "quente" aqui é só até lá */
    heat() {
      /* vindo do repouso, o primeiro quadro não pode herdar um intervalo longo (a suavização e a mola andariam de uma vez) */
      if (this.tier < 2) this.lastT = performance.now() - 8;
      this.tier = 2; this.fast = true; wake();
    }
    poke() { this.heat(); }

    setSide(s) { s = +s; if (s === s) this.side = s >= 0 ? 1 : -1; this.heat(); }

    setState(s, o) {
      o = o || {};
      if (this.destroyed || typeof s !== "string" || !isState(s) || s === this.state) return this;
      this.state = s; this.stateAt = this.clock();
      const pop = (k, on, st, dp) => this.p[k].to(on ? 1 : 0, { stiffness: st || 320, damping: on ? dp || 17 : 30 });
      pop("kb", s === "coding", 340, 20);
      pop("bk", s === "reading", 340, 20);
      pop("bb", s === "thinking", 300, 13);
      pop("ex", s === "attention", 420, 12);
      pop("dn", s === "done", 420, 12);
      pop("sw", s === "error", 300, 18);
      this.restSy = s === "error" ? 0.93 : 1;
      this.fT = 0; this.attnT = 0.35;
      this.labelize();
      if (o.quiet || reduced) { this.sy.jump(this.restSy); } else if (s === "done") this.hop({ power: 1.05 });
      else if (s === "attention") { /* o laço faz o pulo de chamada */ }
      else this.kick(s === "error" ? 3.2 : 2.4);
      this.heat();
      return this;
    }

    /* empurra a mola vertical (reação): positivo = achata */
    kick(dv) {
      dv = +dv; if (reduced || this.destroyed || dv !== dv || Math.abs(dv) > 50) return;
      this.sy.jump(this.sy.v);
      this.sy.vel = -dv;
      this.sy.to(this.restSy);
    }
    react() {
      if (this.destroyed) return;
      this.boost = 1;
      if (!this.air && !this.exiting) this.kick(2.8);
      this.heat();
    }

    hop(o) {
      o = o || {};
      if (this.air || this.winding || this.dead || this.exiting || this.destroyed || reduced) return Promise.resolve();
      const power = clamp(+o.power || 1, 0.2, 2), vx = isFinite(+o.vx) ? +o.vx : 0;
      this.winding = true;
      this.sy.to(0.76, { stiffness: 620, damping: 38 });
      return new Promise((res) => {
        this.pend.add(res);
        this.later(() => {
          this.winding = false;
          if (this.exiting || this.dead) { this.pend.delete(res); res(); return; }
          this.sy.to(1, { stiffness: cfg.stiffness * 1.4, damping: cfg.damping });
          this.vy = 400 * power; this.air = true; this.vxMove = vx;
          this.landCbs.push(() => { this.vxMove = 0; this.pend.delete(res); res(); });
          this.heat();
        }, 95);
      });
    }

    landed(imp) {
      const k = clamp(imp * 0.00042, 0, 0.4);
      this.sy.jump(1 - k);
      this.sy.to(this.restSy);
      if (this.bounceLeft > 0 && imp > 600) { this.bounceLeft--; this.air = true; this.vy = imp * 0.3; return; }
      this.flushLand();
    }

    async spawn(kind) {
      if (this.destroyed) return;
      kind = kind || "drip";
      this.exiting = false; this.dead = false; this.noTrack = false; this.winding = false;
      this.flushLand();
      this.sy.jump(1); this.sc.jump(1); this.x.jump(0); this.rot.jump(0); this.ex = 0; this.vxMove = 0; this.h = 0; this.vy = 0; this.air = false;
      this.op.jump(0);
      if (reduced) { this.op.jump(1); this.heat(); return; }
      this.eyeHold = 0.1;
      if (kind === "drip") {
        this.op.to(1, { stiffness: 500, damping: 45 });
        this.h = 190; this.vy = -60; this.air = true; this.bounceLeft = 1;
        await new Promise((r) => { this.pend.add(r); this.landCbs.push(() => { this.pend.delete(r); r(); }); });
        if (this.destroyed) return;
        this.eyeHold = null; this.react();
      } else if (kind === "bud") {
        this.op.jump(1);
        this.sc.jump(0.04); this.sy.jump(0.7);
        this.sc.to(1, { stiffness: cfg.stiffness, damping: cfg.damping * 0.8 });
        this.sy.to(1, { stiffness: cfg.stiffness * 1.2, damping: cfg.damping * 0.7 });
        await this.sleep(420); this.eyeHold = null;
      } else {
        this.op.jump(1);
        this.x.jump(200);
        this.x.to(0, { stiffness: cfg.stiffness * 0.8, damping: cfg.damping * 0.9 });
        await this.sleep(520); this.eyeHold = null;
      }
      this.heat();
    }

    async exit(kind, dir) {
      if (this.destroyed || this.exiting) return;
      kind = kind || "leap"; dir = +dir < 0 ? -1 : 1;
      this.exiting = true; this.noTrack = true; this.heat();
      if (reduced) { await this.sleep(250); if (this.destroyed) return; this.op.jump(0); this.gone(); return; }
      if (kind === "leap") {
        this.flushLand();
        this.sy.to(0.7, { stiffness: 620, damping: 36 });
        await this.sleep(120); if (this.destroyed) return;
        this.sy.to(1.04, { stiffness: cfg.stiffness * 1.4, damping: cfg.damping });
        this.vy = 620; this.air = true; this.vxMove = dir * 300; this.bounceLeft = 0;
        this.later(() => this.op.to(0, { stiffness: 170, damping: 26 }), 190);
        await this.sleep(560);
      } else if (kind === "dissolve") {
        this.eyeHold = 0.35;
        this.sy.to(0.05, { stiffness: 150, damping: 22 });
        this.later(() => this.op.to(0, { stiffness: 110, damping: 20 }), 220);
        await this.sleep(680);
      } else {
        this.sy.to(1.22, { stiffness: 620, damping: 30 });
        await this.sleep(120); if (this.destroyed) return;
        this.sc.to(0, { stiffness: cfg.stiffness * 0.8, damping: cfg.damping * 0.9 });
        this.later(() => this.op.to(0, { stiffness: 200, damping: 28 }), 160);
        await this.sleep(520);
      }
      if (this.destroyed) return;
      this.op.jump(0); this.gone();
    }
    gone() {
      this.dead = true; this.air = false; this.vxMove = 0; this.winding = false;
      this.c = {}; this.step(performance.now()); /* última pintura: invisível, sem salto residual */
      if (this.onGone) this.onGone();
    }

    destroy() {
      if (this.destroyed) return;
      this.destroyed = true; this.dead = true;
      all.delete(this); byEl.delete(this.el);
      if (io) io.unobserve(this.el);
      if (ro) ro.unobserve(this.el);
      this.timers.forEach(clearTimeout); this.timers.clear();
      this.vals.forEach((v) => { v.on = false; });
      const pend = [...this.pend]; this.pend.clear(); this.landCbs = []; this.onGone = null;
      pend.forEach((f) => { try { f(); } catch (e) { /* já destruído */ } });
      this.el.remove();
    }
    blinkNow() { if (this.blinkP < 0) this.blinkAt = this.t; this.heat(); }

    /* ───── leituras (antes de escrever) ───── */
    tracks(now) {
      const s = this.state;
      if (s !== "idle" && s !== "attention") return false;
      if (this.hover) return true;
      return api.followPointer && !this.noTrack && pointer.t > 0 && now - pointer.t < 3500;
    }
    pre(now) { this.following = this.tracks(now); if (!this.following) this.rect = null; }

    /* ───── quadro ───── */
    step(now) {
      if (this.destroyed) return;
      let dt = (now - this.lastT) / 1000;
      if (!(dt > 0) || dt > 0.25) dt = 1 / 60;
      if (dt > 0.04) dt = 0.04; /* quadro atrasado vira câmera lenta, não salto */
      this.lastT = now;
      const t = this.t = now / 1000 + this.tOff, S = this.S, st = this.state, stT = t - this.stateAt;
      const u = 120 / (this.size || 72);
      for (let i = 0; i < this.vals.length; i++) this.vals[i].step(dt);

      /* balística (saltos, queda do nascer) */
      if (this.air) {
        this.vy -= cfg.gravity * dt; this.h += this.vy * dt;
        if (this.h <= 0) { const imp = -this.vy; this.h = 0; this.vy = 0; this.air = false; this.landed(imp); }
      }
      if (this.vxMove) this.ex += this.vxMove * dt;

      this.updateGaze(dt, now);

      /* movimento por estado */
      let by = 0, rotE = 0, shake = 0;
      switch (st) {
        case "idle": by = Math.sin(t * TAU * S.F + this.phase) * S.A; rotE = Math.sin(t * 0.7 + this.phase) * S.sway * 0.4; break;
        case "coding": by = Math.sin(t * TAU * 1.1) * 0.01; rotE = this.gx * 1.2; break;
        case "reading": by = Math.sin(t * TAU * 0.4) * 0.014; rotE = Math.sin(t * 0.8) * 1.6; break;
        case "thinking": by = Math.sin(t * TAU * 0.35) * 0.016; rotE = this.side * (3 + Math.sin(t * 0.9) * 2.2); break;
        case "attention":
          by = Math.sin(t * TAU * 1.4) * 0.012;
          this.attnT -= dt;
          if (this.attnT <= 0 && !this.air && !this.winding && !this.exiting) {
            this.attnT = 2.4;
            this.hop({ power: this.hover ? 1.3 : 1 }).then(() => {
              if (!this.destroyed && this.state === "attention" && !this.exiting) this.later(() => { if (this.state === "attention" && !this.exiting) this.hop({ power: 0.55 }); }, 60);
            });
          }
          break;
        case "done": by = Math.sin(t * TAU * 0.5) * 0.012; break;
        case "error": by = Math.sin(t * TAU * 0.3) * 0.01; rotE = Math.sin(t * 0.6) * 0.7; shake = Math.sin(t * 52) * Math.min(1, stT / 0.05) * Math.max(0, 1 - stT / 0.7) * 1.5; break;
      }
      /* respirar com menos de ~0,75 px de vaivém (blob de 36 px: o do chat e o do botão) não é visível e custaria um quadro
         contínuo e escritas no DOM para sempre: fica parado, só pisca, olha e reage */
      const ampPx = (this.size || 72) / 120 * S.top * S.A;
      const calm = (st === "idle" || st === "done") && ampPx < 0.75;
      if (reduced) { by = 0; rotE = st === "thinking" ? this.side * 3 : 0; }
      else if (calm) { by = 0; rotE = 0; }
      /* ao trocar de estado, o balanço e a respiração mudam de padrão: suaviza (sem salto); a tremida do erro e as
         batidas do teclado são rápidas de propósito e entram depois, sem suavizar */
      if (!this.primed || reduced) { this.byS = by; this.rotS = rotE; this.primed = true; }
      else { const ks = 1 - Math.exp(-dt * 12.5); this.byS += (by - this.byS) * ks; this.rotS += (rotE - this.rotS) * ks; }
      by = this.byS - this.tapBump; rotE = this.rotS + shake;
      this.settling = !reduced && stT < 0.8; /* logo após trocar de estado a suavização ainda anda: fica em ~60 quadros/s */

      /* composição do corpo */
      const c = this.c, r = this.r;
      const fl = squash(this.vy, 0.00055, 0.28);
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
      setA(c, "body", r.body, "transform", "translate(" + (60 + lean).toFixed(2) + " " + (106 - hu).toFixed(2) + ") rotate(" + rot.toFixed(2) + ") scale(" + SX.toFixed(4) + " " + SY.toFixed(4) + ") translate(-60 -106)");
      const sh = 1 / (1 + hu * 0.012), opv = clamp(this.op.v, 0, 1);
      setA(c, "shrx", r.shadow, "rx", (34 * scv * (0.75 + 0.25 * SX) * sh).toFixed(1));
      setA(c, "shry", r.shadow, "ry", (5 * scv * sh).toFixed(1));
      setS(c, "shop", r.shadow, "opacity", (0.1 * sh * opv).toFixed(3));
      const off = this.slot.v + this.x.v + this.ex;
      setS(c, "elx", this.el, "transform", Math.abs(off) > 0.005 ? "translate3d(" + off.toFixed(2) + "px,0,0)" : "");
      setS(c, "elo", this.el, "opacity", opv >= 0.9995 ? "" : opv.toFixed(3));
      const p = this.p;
      if (p.bb.v > 0.012 || p.ex.v > 0.012 || p.dn.v > 0.012 || p.sw.v > 0.012) {
        const top = 106 - S.top * SY - hu;
        setA(c, "follow", r.follow, "transform", "translate(" + (60 + lean).toFixed(2) + " " + top.toFixed(2) + ")");
      }

      this.updateEyes(dt);
      this.updateProps(dt, t);
      this.classify(now, calm);
    }

    /* nível de quadros que este blob precisa a partir de agora */
    classify(now, calm) {
      const st = this.state;
      /* quente "rápido": física (mola, salto, saída) pede todo quadro da tela; "suave": só olhos (piscada, olhar,
         expressão), 60 quadros/s bastam */
      let fast = this.air || this.vxMove !== 0 || this.exiting || this.winding || this.boost > 0.002;
      if (!fast) for (let i = 0; i < this.vals.length; i++) if (this.vals[i].on) { fast = true; break; }
      const gazing = !LIVE[st] && (this.gx !== this.gtx || this.gy !== this.gty);
      /* piscar e expressão pedem ~60 quadros/s; o olhar que só vaga (sem cursor) move frações de pixel e fica na cadência do
         ambiente; seguir o cursor é interação e também fica em ~60 */
      const soft = this.settling || this.blinkP >= 0 || this.exprDiff > 0.004 || (gazing && this.following);
      if (fast || soft) { this.tier = 2; this.fast = fast; return; }
      if (gazing && !reduced) { this.tier = 0; return; }
      if (LIVE[st] && !reduced) { this.tier = 1; return; }
      if (LIVE[st] && reduced) { this.tier = -1; this.eventAt = this.nextEvent(now); return; }
      if (!reduced && !calm) { this.tier = 0; return; }
      this.tier = -1; this.eventAt = this.nextEvent(now);
    }
    /* próximo instante (ms, relógio da página) em que um blob em repouso precisa de quadro: piscar, olhar vagar, olhar soltar o cursor */
    nextEvent(now) {
      const st = this.state, off = this.tOff, t = this.t;
      const edge = (period) => ((Math.floor(t / period) + 1) * period - off) * 1000; /* próxima virada do vaivém do olhar */
      let ev = Infinity;
      if (!reduced) ev = Math.min(ev, (this.blinkAt - off) * 1000);
      const follows = this.hover || this.tracks(now);
      if (st === "idle" && !follows) ev = Math.min(ev, (this.nextWander - off) * 1000);
      if (reduced && !follows) {
        if (st === "coding" || st === "reading") ev = Math.min(ev, edge(3.2));
        if (st === "attention") ev = Math.min(ev, edge(1.6));
      }
      if ((st === "idle" || st === "attention") && pointer.t > 0 && now - pointer.t < 3500) ev = Math.min(ev, pointer.t + 3520);
      return Math.max(ev, now + 16);
    }

    updateGaze(dt, now) {
      const st = this.state, t = this.t;
      let tx = 0, ty = 0, rate = 14;
      const tracking = this.tracks(now);
      const toPointer = () => {
        const rc = this.rect; if (!rc) return [this.gtx, this.gty]; /* ainda sem medida (primeiro quadro): mantém o olhar */
        const cx = rc.left + rc.width * 0.5, cy = rc.top + rc.height * 0.55;
        const dx = pointer.x - cx, dy = pointer.y - cy, d = Math.hypot(dx, dy) || 1, m = clamp(d / 140, 0, 1);
        return [(dx / d) * m, (dy / d) * m];
      };
      const wander = () => {
        if (t >= this.nextWander) {
          const px = this.wx, py = this.wy;
          if (reduced) {
            const pts = [[0, 0], [-0.7, 0.1], [0.7, -0.1], [0.2, 0.6], [-0.3, -0.6]];
            const pt = pts[Math.floor(Math.random() * pts.length)]; this.wx = pt[0]; this.wy = pt[1]; this.nextWander = t + 3.2;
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
          if (tracking) { [tx, ty] = toPointer(); }
          else { tx = Math.floor(t / 1.6) % 2 ? 0.4 : -0.4; ty = 0; }
          break;
        }
        default: if (tracking) { [tx, ty] = toPointer(); } else { [tx, ty] = wander(); }
      }
      this.gtx = tx; this.gty = ty;
      if (reduced) { this.gx = tx; this.gy = ty; return; }
      const k = 1 - Math.exp(-dt * rate);
      this.gx += (tx - this.gx) * k; this.gy += (ty - this.gy) * k;
      /* chegou (a menos de 0,02 de olhar = frações de pixel): assenta de vez, para o blob poder descansar */
      if (!LIVE[st] && Math.abs(tx - this.gx) < 0.02 && Math.abs(ty - this.gy) < 0.02) { this.gx = tx; this.gy = ty; }
    }

    updateEyes(dt) {
      const tgt = this.tgt, src = EXPR[this.state];
      for (let i = 0; i < EKEYS.length; i++) tgt[EKEYS[i]] = src[EKEYS[i]];
      if (this.state === "error" && this.errorStyle === "x") { tgt.x = 1; tgt.d = 0; tgt.open = 1; }
      this.boost = Math.max(0, this.boost - dt * 2.2);
      tgt.open *= 1 + this.boost * 0.16;
      const k = reduced ? 1 : 1 - Math.exp(-dt * 11);
      const e = this.expr;
      let diff = 0;
      for (let i = 0; i < EKEYS.length; i++) { const key = EKEYS[i]; e[key] += (tgt[key] - e[key]) * k; diff = Math.max(diff, Math.abs(tgt[key] - e[key])); }
      if (diff < 0.01) { for (let i = 0; i < EKEYS.length; i++) e[EKEYS[i]] = tgt[EKEYS[i]]; diff = 0; } /* chegou: assenta */
      this.exprDiff = diff;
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
      const lift = this.S.lk * this.p.kb.v + this.S.lr * this.p.bk.v; /* olhos sobem acima do teclado/livro */
      drawEyes(this.r.eyes, this.S, e, this.gx, this.gy, open, this.side, lift, this.c);
    }

    updateProps(dt, t) {
      const r = this.r, p = this.p, c = this.c;
      const show = (k, el, v) => { setS(c, "d" + k, el, "display", v > 0.012 ? "" : "none"); };
      show("kb", r.kb, p.kb.v); show("bk", r.bk, p.bk.v); show("ar", r.arms, Math.max(p.kb.v, p.bk.v));
      if (p.kb.v > 0.012) {
        setA(c, "kbt", r.kb, "transform", "translate(0 " + ((1 - p.kb.v) * 26).toFixed(1) + ")");
        setS(c, "kbo", r.kb, "opacity", clamp(p.kb.v * 1.6, 0, 1).toFixed(2));
      }
      if (p.bk.v > 0.012) {
        setA(c, "bkt", r.bk, "transform", "translate(0 " + ((1 - p.bk.v) * 26).toFixed(1) + ")");
        setS(c, "bko", r.bk, "opacity", clamp(p.bk.v * 1.6, 0, 1).toFixed(2));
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
      if (p.kb.v > 0.012) { const ks = r.keys; for (let i = 0; i < ks.length; i++) { this.kl[i] = Math.max(0, this.kl[i] - dt * 6); setS(c, "k" + i, ks[i], "opacity", (0.32 + 0.68 * this.kl[i]).toFixed(2)); } }
      /* livro: vira página */
      let fp = 0;
      if (this.state === "reading" && !reduced) { this.fT += dt; if (this.fT > 3.6) this.fT = 0; fp = clamp((this.fT - 3.1) / 0.5, 0, 1); }
      if (p.bk.v > 0.012) {
        const ease = fp * fp * (3 - 2 * fp);
        setA(c, "flip", r.flip, "transform", "translate(60 0) scale(" + Math.cos(ease * Math.PI).toFixed(3) + " 1) translate(-60 0)");
        setS(c, "flipo", r.flip, "opacity", fp > 0 && fp < 1 ? "1" : "0");
      }
      /* braços (pseudópodes) */
      if (Math.max(p.kb.v, p.bk.v) > 0.012) {
        const tk = p.kb.v / (p.kb.v + p.bk.v + 0.0001);
        const off = (1 - Math.max(p.kb.v, p.bk.v)) * 26;
        const lx = 40 * tk + 28 * (1 - tk), rx = 80 * tk + 92 * (1 - tk);
        const ly = (89 + tapL * 5) * tk + (99 + Math.sin(t * 1.4) * 0.6) * (1 - tk);
        const ry = (89 + tapR * 5) * tk + (99 + Math.sin(t * 1.4 + 1) * 0.6) * (1 - tk);
        setA(c, "alx", r.armEls[0], "cx", lx.toFixed(1)); setA(c, "aly", r.armEls[0], "cy", (ly + off).toFixed(1));
        setA(c, "arx", r.armEls[1], "cx", rx.toFixed(1)); setA(c, "ary", r.armEls[1], "cy", (ry + off).toFixed(1));
      }
      /* balão: reticências reais, onda de 3 pontos */
      show("bb", r.bb, p.bb.v);
      if (p.bb.v > 0.012) {
        const s = p.bb.v;
        setA(c, "bbt", r.bb, "transform", "translate(" + (this.side * 20) + " 0) scale(" + s.toFixed(3) + ") translate(" + (-this.side * 20) + " 0)");
        setS(c, "bbo", r.bb, "opacity", clamp(s * 2, 0, 1).toFixed(2));
        setA(c, "bbs", r.bbSide, "transform", this.side < 0 ? "scale(-1 1)" : "");
        for (let i = 0; i < r.dots.length; i++) {
          const w = reduced ? 0 : Math.pow(Math.max(0, Math.sin(TAU * (t * 0.85 - i * 0.16))), 2);
          setA(c, "dot" + i, r.dots[i], "transform", "translate(0 " + (-3.2 * w).toFixed(2) + ")");
        }
      }
      /* exclamação / check / suor */
      show("ex", r.ex, p.ex.v);
      if (p.ex.v > 0.012) {
        const s = p.ex.v;
        setA(c, "ext", r.ex, "transform", "translate(0 -10) scale(" + s.toFixed(3) + ") translate(0 10)");
        setA(c, "exr", r.exRot, "transform", "rotate(" + (reduced ? 0 : Math.sin(t * 6) * 7).toFixed(1) + " 0 -12)");
      }
      show("dn", r.dn, p.dn.v);
      if (p.dn.v > 0.012) setA(c, "dnt", r.dn, "transform", "translate(0 -10) scale(" + p.dn.v.toFixed(3) + ") translate(0 10)");
      show("sw", r.sw, p.sw.v);
      if (p.sw.v > 0.012) {
        const cyc = reduced ? 0.2 : (t * 0.6) % 1;
        setA(c, "swt", r.sw, "transform", "translate(30 -2) scale(" + p.sw.v.toFixed(3) + ")");
        setA(c, "swm", r.swMove, "transform", "translate(0 " + (cyc * 9).toFixed(2) + ")");
        setS(c, "swo", r.swMove, "opacity", (1 - Math.pow(cyc, 3)).toFixed(2));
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
    pinta(el, role, o.cor);
    if (o.size) el.style.setProperty("--ab-size", o.size + "px");
    el.innerHTML = svgMarkup(role, S);
    el.querySelectorAll(".p-kb,.p-bk,.p-arms,.p-bb,.p-ex,.p-dn,.p-sw").forEach((n) => { n.style.display = "none"; });
    const st = isState(o.state) ? o.state : "idle";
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
    const lift = st === "coding" ? S.lk : st === "reading" ? S.lr : 0;
    drawEyes(grabEyes(el), S, e, o.gx != null ? o.gx : sg[0], o.gy != null ? o.gy : sg[1], o.open != null ? o.open : e.open, 1, lift, null);
    el.querySelector(".shadow").style.opacity = o.shadow === false ? 0 : 0.1;
    return el;
  }

  /* estado do laço, para testes e diagnóstico */
  function stats() {
    let awake = 0, hot = 0, live = 0, amb = 0, rest = 0;
    all.forEach((a) => { if (!a.awake()) return; awake++; if (a.tier >= 2) hot++; else if (a.tier === 1) live++; else if (a.tier === 0) amb++; else rest++; });
    return { agents: all.size, awake, hot, live, ambient: amb, resting: rest, loop: raf ? "quadros" : tmr ? "timer" : "parado" };
  }

  Object.assign(api, {
    ROLES, SHAPES, STATES, TIER, EXPR, cfg, roleById, mountDefs, portrait, stats,
    create(roleId, opts) { return new Agent(roleId, opts); },
    agents: all,
  });
  Object.defineProperties(api, {
    reduced: { get() { return reduced; }, enumerable: true },
    paused: {
      get() { return paused; }, enumerable: true,
      set(v) { paused = !!v; if (!paused) { all.forEach((a) => { a.lastT = 0; }); wake(); } },
    },
  });
  global.ArmesAgents = api;

  /* esquenta fora do caminho crítico: o primeiro blob da página (código frio, SVG dos adereços, caches) custava vários ms
     no quadro em que a tela montava (12 ms com a CPU a 4x); um agente solto, sem DOM visível, passa por criar, animar e
     destruir quando o navegador está ocioso */
  function warmUp() {
    try {
      const a = new Agent("chefe", { state: "coding" }), n = performance.now();
      a.step(n); a.setState("thinking"); a.step(n + 16); a.step(n + 33); a.setState("idle"); a.step(n + 50);
      a.destroy();
    } catch (e) { /* esquentar nunca pode quebrar a página */ }
  }
  if (typeof requestIdleCallback === "function") requestIdleCallback(warmUp, { timeout: 1500 }); else setTimeout(warmUp, 800);
})(window);
