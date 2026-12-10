/* Armes · grupo harness: ícones (preenchidos, de shared/icons.js), blob, cartão de projeto, pills de estado,
   toast e dados de exemplo (mock). Requer: shared/icons.js, project-art.js. */
(function (g) {
  const MAP = {
    arrow: "arrow-up-right", plus: "plus", check: "check", back: "chevron-left", next: "chevron-right", edit: "pencil", alert: "warning",
    close: "close", exit: "close", chevron: "chevron-down", refresh: "retry", send: "send", text: "text", design: "layout", db: "database",
    api: "api", board: "server", firmware: "code", stop: "stop", layers: "layout", lock: "lock", sun: "sun", moon: "moon", web: "monitor",
    file: "file", code: "code", cloud: "cloud", layout: "layout", database: "database", server: "server", user: "user", project: "project", bench: "bench"
  };
  /* Ícones que o conjunto compartilhado ainda não tem: preenchidos, mesmo estilo (celular e placa). */
  const EXTRA = {
    mobile: '<path fill-rule="evenodd" d="M8.5 2.5h7A2.5 2.5 0 0 1 18 5v14a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 6 19V5a2.5 2.5 0 0 1 2.5-2.5ZM10 18.2a.9.9 0 0 0 0 1.8h4a.9.9 0 0 0 0-1.8Z"/>',
    hardware: '<path fill-rule="evenodd" d="M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM10 10v4h4v-4Z"/><path d="M9 2.8a.8.8 0 0 1 1.6 0V6H9Zm4.4 0a.8.8 0 0 1 1.6 0V6h-1.6ZM9 18h1.6v3.2a.8.8 0 0 1-1.6 0Zm4.4 0H15v3.2a.8.8 0 0 1-1.6 0ZM2.8 9H6v1.6H2.8a.8.8 0 0 1 0-1.6Zm0 4.4H6V15H2.8a.8.8 0 0 1 0-1.6ZM18 9h3.2a.8.8 0 0 1 0 1.6H18Zm0 4.4h3.2a.8.8 0 0 1 0 1.6H18Z"/>'
  };
  function ico(n, s = 20) {
    if (EXTRA[n]) return `<svg class="armes-icon" width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${EXTRA[n]}</svg>`;
    const A = g.ArmesIcons; if (!A) return "";
    return A.svg(MAP[n] || n, { size: s });
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const BENCHES = {
    design: { id: "design", name: "Design e front-end", short: "Design", icon: "design" },
    front: { id: "front", name: "Front-end", short: "Front-end", icon: "layout" },
    ui: { id: "ui", name: "Interface", short: "Interface", icon: "layout" },
    pub: { id: "pub", name: "Publicação", short: "Publicação", icon: "cloud" },
    schem: { id: "schem", name: "Esquemático", short: "Esquemático", icon: "file" },
    db: { id: "db", name: "Banco de dados", short: "Banco de dados", icon: "db" },
    api: { id: "api", name: "API", short: "API", icon: "api" },
    board: { id: "board", name: "Placa", short: "Placa", icon: "board" },
    firmware: { id: "firmware", name: "Firmware", short: "Firmware", icon: "firmware" }
  };
  const TYPES = { web: "Web", mobile: "Mobile", hardware: "Hardware" };
  const LIGHT_EYES = { blue: 1, ink: 1, brown: 1, violet: 1 };

  /** Pill de estado (ref 18, shared/status.css). kind: draft|running|review|done|error|paused|waiting|skipped */
  function pill(kind, label, o) {
    o = o || {};
    const sm = o.sm !== false, A = g.ArmesIcons;
    const ic = A ? A.svg("st-" + kind, { size: sm ? 16 : 20, cls: kind === "running" ? "st__spin" : "" }) : "";
    const live = kind === "running" && o.live !== false ? ' data-live="true"' : "";
    if (o.icon) return `<span class="st ${sm ? "st--sm" : ""} st--icon" data-st="${kind}"${live} role="img" aria-label="${esc(label)}" title="${esc(label)}">${ic}</span>`;
    return `<span class="st ${sm ? "st--sm" : ""}" data-st="${kind}"${live}>${ic}<span>${esc(label)}</span></span>`;
  }
  const chip = (b) => `<li class="chip">${ico(BENCHES[b].icon, 14)}${BENCHES[b].short}</li>`;

  function blobHTML(color, o) {
    o = o || {};
    const cls = ["blob", o.shape ? "blob--" + o.shape : "", LIGHT_EYES[color] ? "blob--light" : "", o.chief ? "blob--chief" : ""].join(" ");
    const col = color === "violet" ? "var(--a-violet)" : `var(--agent-${color})`;
    return `<span class="${cls}" style="--sz:${o.size || 40}px;${o.chief ? "" : "--blob:" + col}" data-mood="${o.mood || "idle"}" role="img" aria-label="${esc(o.label || "agente")}"><span class="blob__eyes"><span class="blob__eye"></span><span class="blob__eye"></span></span></span>`;
  }

  /** Arte do cartão: a representação do tipo (celular, site, placa), bichinhos em execução e botão de abrir. */
  function artHTML(p, o) {
    o = o || {};
    const art = g.ProjectArt.svg(p.type, { scale: o.scale || 0.85, selected: !!o.selected });
    const crew = (p.agents || []).slice(0, 4).map((c, i) => blobHTML(c, { size: 28, shape: ["drop", "", "cloud", "pill"][i % 4], label: "agente em execução" })).join("");
    const act = p.error
      ? `<button class="folder__open folder__open--retry" type="button" data-act="retry">${ico("refresh", 16)} Tentar de novo</button>`
      : "";
    return `<div class="folder__art">${art}${crew ? `<span class="folder__crew blob-stack">${crew}</span>` : ""}${act}</div>`;
  }

  const SK = { planning: ["draft", "Planejando"], waiting: ["waiting", "Aguardando você"], error: ["error", "Falha ao carregar"] };
  function folderHTML(p, o) {
    o = o || {};
    if (p.loading) return `<article class="folder folder--loading" aria-busy="true" aria-label="Carregando projeto"><div class="folder__art"><span class="sk" style="width:200px;height:170px;border-radius:var(--r-card)"></span></div><div class="folder__meta" style="width:60%;gap:12px"><span class="sk" style="width:80%;height:18px"></span><span class="sk" style="width:40%"></span></div></article>`;
    const st = p.error ? "error" : p.state;
    const pl = st === "running" ? pill("running", `Executando ${p.agents.length} ${p.agents.length === 1 ? "agente" : "agentes"}`) : pill(SK[st][0], SK[st][1]);
    const chips = (p.benches || []).map(chip).join("");
    const cls = ["folder pa-host", p.error ? "folder--error" : "", o.force || ""].join(" ");
    return `<article class="${cls}" data-id="${p.id}">${artHTML(p, o)}
      <div class="folder__meta"><h3 class="folder__title"><a class="folder__select" href="../app/app.html#/p/${p.id}/chat" data-act="open" aria-label="Abrir projeto ${esc(p.name)}">${esc(p.name)}</a></h3>
      <p class="folder__count">${p.error ? "Contagem indisponível" : count(p.items) + " · " + TYPES[p.type]}</p>
      ${chips ? `<ul class="folder__benches" aria-label="Bancadas ativas">${chips}</ul>` : ""}${pl}</div></article>`;
  }
  function count(k) { return k === 0 ? "Nenhum item ainda" : k === 1 ? "1 item" : k + " itens"; }

  /* Dados de exemplo: MOCK. Aparecem sempre com o selo "mock" na página. */
  const PROJECTS = [
    { id: "p1", name: "Diário de viagem", type: "web", items: 14, benches: ["front", "db", "api"], state: "running", agents: ["blue", "orange", "green"] },
    { id: "p2", name: "Loja Aurora", type: "mobile", items: 9, benches: ["ui", "api", "pub"], state: "waiting", agents: [] },
    { id: "p3", name: "Sensor de estufa", type: "hardware", items: 6, benches: ["schem", "firmware", "board"], state: "planning", agents: [] }
  ];

  let tt = 0;
  function toast(html) {
    let el = document.getElementById("hz-toast");
    if (!el) { el = document.createElement("div"); el.id = "hz-toast"; el.className = "toast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); document.body.appendChild(el); }
    el.innerHTML = html; el.classList.add("is-on");
    clearTimeout(tt); tt = setTimeout(() => el.classList.remove("is-on"), 3200);
  }

  /** Nascimento de um blob: mola (gesto-assinatura, personagem). */
  function birth(el) {
    if (!el || !g.ArmesMotion) return;
    el.style.transform = "scale(0)";
    g.ArmesMotion.spring(0, 1, { stiffness: 230, damping: 12 }, (x, v) => {
      const s = g.ArmesMotion.squash(v, 0.0009, 0.3);
      el.style.transform = `scale(${Math.max(0, x * s.sx)}, ${Math.max(0, x * s.sy)})`;
    }, () => { el.style.transform = ""; });
  }

  /** Abre/fecha sobreposição com blur (cena ref 16). */
  function overlay(el, open) {
    clearTimeout(el._t);
    if (open) { el.hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("is-on"))); }
    else { el.classList.remove("is-on"); el._t = setTimeout(() => { el.hidden = true; }, g.ArmesMotion && g.ArmesMotion.reduce() ? 0 : 300); }
  }


  /* os olhos do Armes (blob preto) seguem o mouse */
  (function () {
    let px = 0, py = 0, raf = 0;
    const reduce = () => g.ArmesMotion && g.ArmesMotion.reduce && g.ArmesMotion.reduce();
    function tick() {
      raf = 0;
      document.querySelectorAll(".blob--chief").forEach((b) => {
        const r = b.getBoundingClientRect(); if (!r.width) return;
        const sz = r.width, dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 140);
        b.classList.add("is-following");
        b.style.setProperty("--look", (dx / d * k * sz * 0.1).toFixed(2) + "px");
        b.style.setProperty("--look-y", (dy / d * k * sz * 0.07).toFixed(2) + "px");
      });
    }
    window.addEventListener("pointermove", (e) => { if (reduce()) return; px = e.clientX; py = e.clientY; if (!raf) raf = requestAnimationFrame(tick); }, { passive: true });
  })();

  (function () {
    const reduce = () => g.ArmesMotion && g.ArmesMotion.reduce && g.ArmesMotion.reduce();
    function blink() {
      if (!reduce() && !document.hidden) {
        const all = document.querySelectorAll(".blob--chief");
        all.forEach((b) => { b.classList.add("is-blink"); setTimeout(() => b.classList.remove("is-blink"), 220); });
        if (all.length && Math.random() < 0.2) setTimeout(() => all.forEach((b) => { b.classList.add("is-blink"); setTimeout(() => b.classList.remove("is-blink"), 220); }), 320);
      }
      setTimeout(blink, 2800 + Math.random() * 4200);
    }
    setTimeout(blink, 2500);
  })();
  g.Hz = { overlay, ico, esc, blobHTML, artHTML, folderHTML, pill, chip, PROJECTS, BENCHES, TYPES, toast, birth };
})(window);
