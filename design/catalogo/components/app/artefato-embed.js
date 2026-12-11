/* Armes · ArtefatoEmbed: mostra os artefatos HTML que os agentes apresentam (docs/ARTEFATOS.md).
   SEGURANÇA (requisito central): o artefato roda num <iframe sandbox="allow-scripts"> SEM allow-same-origin (origem opaca), servido
   pelo protocolo próprio do app de desktop armes-artefato://<projeto>.<id>/ (desktop/src/artefatos.cjs), que responde com uma CSP
   sem rede. O artefato não alcança esta página, o localStorage, a API do núcleo nem o token. A única conversa com ele é a mensagem
   de altura (postMessage), aceita só do próprio iframe. Fora do app de desktop (navegador) não renderiza: mostra um aviso.

   API:
     ArtefatoEmbed.available                     -> true no app de desktop (protocolo registrado)
     ArtefatoEmbed.mount(el, ref, { interactive, fit, versao }) -> { el, frame, destroy(), setVersion(v) }
       ref = { id, projectId ('$global' = chat global), titulo, versao, benchId? }
       interactive:false = prévia silenciosa (miniatura em escala, sem ponteiro nem foco, só carrega quando aparece na tela)
       interactive:true  = a página de verdade; fit:true ocupa o contêiner, fit:false cresce com a altura do conteúdo
     ArtefatoEmbed.modal(ref, { onClose })       -> { close(), el }   modal com foco preso, Esc, Exportar, Copiar, Versões, Abrir no navegador
     ArtefatoEmbed.panel(el, ref)                -> { destroy(), update(ref) }   aba da visão do projeto (cabeçalho + barra + página)
     ArtefatoEmbed.cardHtml(ref, { preview })    -> HTML do cartão "Ver artefato" (clique tratado aqui: emite AppData 'open-artefato'
                                                    { projectId, id, artefato, handled }; se nenhuma tela marcar handled, abre o modal)
     ArtefatoEmbed.cardHtml(ref, { rich: true }) -> cartão do chat: prévia em cima, título, endereço de onde é servido e versão,
                                                    "Abrir" e "⋯" (o modal, com versões, exportar e copiar). A prévia é montada por quem
                                                    desenha (mountShot(card) -> instância com destroy), só quando o cartão aparece.
   Eventos: ouve AppData 'artefato' (core-link.js) para atualizar a versão mostrada. */
(function (g) {
  "use strict";
  if (g.ArtefatoEmbed) return;
  const DESK = g.armesDesktop || null;
  const AD = g.AppData || null;
  const available = !!(DESK && DESK.artefato && DESK.artefato.protocol);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ico = (n, s) => (g.ArmesIcons ? g.ArmesIcons.svg(n, { size: s || 18 }) : "");
  const reduce = () => !!(g.ArmesMotion ? g.ArmesMotion.reduce() : matchMedia("(prefers-reduced-motion: reduce)").matches);
  const ID = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
  const GLOBAL = "$global";
  const PREVIEW_W = 1024;   /* largura virtual da prévia (a página é desenhada nessa largura e reduzida) */
  const DUR = 300;

  const norm = (r) => (r && typeof r === "object" ? { id: String(r.id || ""), projectId: String(r.projectId || ""), titulo: String(r.titulo || "Artefato"), versao: +r.versao || 0, benchId: r.benchId || null } : { id: "", projectId: "", titulo: "Artefato", versao: 0 });
  const hostOf = (r) => (r.projectId === GLOBAL ? "global" : r.projectId) + "." + r.id;
  const okRef = (r) => ID.test(r.id) && (r.projectId === GLOBAL || /^[a-z0-9][a-z0-9-]{0,63}$/.test(r.projectId));
  const src = (r, v) => "armes-artefato://" + hostOf(r) + "/" + (v ? "?v=" + v : "");
  const deskRef = (r, v) => ({ projeto: r.projectId === GLOBAL ? "global" : r.projectId, id: r.id, ...(v ? { versao: v } : {}) });

  /* ───────── núcleo (leitura de versões, cópia e restaurar): mesmo endereço e token do core-link ───────── */
  const base = DESK && typeof DESK.core === "string" ? DESK.core.replace(/\/+$/, "") : null;
  const token = DESK && DESK.coreToken;
  const pathOf = (r, rest) => (r.projectId === GLOBAL ? "/api/global/artefatos/" : "/api/projects/" + encodeURIComponent(r.projectId) + "/artefatos/") + encodeURIComponent(r.id) + (rest || "");
  async function call(method, path, body, asText) {
    if (!base) throw new Error("Sem ligação com o núcleo do Armes.");
    const h = {}; if (token) h["x-armes-token"] = token; if (body !== undefined) h["content-type"] = "application/json";
    const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
    if (!res.ok) { let m = "O núcleo recusou o pedido (código " + res.status + ")."; try { const j = await res.json(); if (j && j.error) m = String(j.error); } catch (e) { /* sem corpo */ } throw new Error(m.charAt(0).toUpperCase() + m.slice(1)); }
    return asText ? res.text() : res.json();
  }
  const api = {
    detail: (r) => call("GET", pathOf(r)),
    content: (r, v) => call("GET", pathOf(r, "/conteudo" + (v ? "?v=" + v : "")), undefined, true),
    restore: (r, v) => call("POST", pathOf(r, "/restaurar"), { versao: v }),
  };

  /* versão mais nova conhecida de cada artefato (eventos 'artefato' do SSE) */
  const latest = new Map();
  const keyOf = (r) => r.projectId + "/" + r.id;
  const subs = new Set();
  if (AD && AD.on) AD.on("artefato", (e) => {
    if (!e || !e.artefato) return;
    const a = norm(Object.assign({ projectId: e.projectId }, e.artefato));
    latest.set(keyOf(a), a.versao);
    subs.forEach((f) => { try { f(a); } catch (x) { console.error(x); } });
  });
  const versionOf = (r) => Math.max(r.versao || 0, latest.get(keyOf(r)) || 0);

  /* ───────── altura vinda do artefato (única mensagem aceita; o pai confere a origem pelo contentWindow) ───────── */
  const frames = new Map();   // contentWindow -> fn(altura)
  g.addEventListener("message", (e) => {
    const fn = e.source && frames.get(e.source); if (!fn) return;
    const d = e.data; if (!d || d.armesArtefato !== 1 || d.tipo !== "altura" || typeof d.altura !== "number" || !isFinite(d.altura)) return;
    fn(Math.max(40, Math.min(20000, Math.round(d.altura))));
  });

  const unavailableHtml = () => '<div class="afe__na" role="note">' + ico("info", 16) + "<span>O artefato só é exibido no app de desktop do Armes, isolado e sem rede. Abra pelo atalho do aplicativo.</span></div>";

  /* ───────── mount ───────── */
  function mount(host, ref, opts) {
    opts = opts || {}; const r = norm(ref);
    const interactive = !!opts.interactive, fit = opts.fit !== false;
    const root = document.createElement("div");
    root.className = "afe" + (interactive ? " afe--live" : " afe--preview") + (fit ? " afe--fit" : " afe--auto");
    host.appendChild(root);
    const inst = { el: root, frame: null, destroy, setVersion };
    if (!available || !okRef(r)) { root.innerHTML = available ? '<div class="afe__na" role="note">Artefato inválido.</div>' : unavailableHtml(); return inst; }
    let v = opts.versao || 0, dead = false, io = null, ro = null;
    const fr = document.createElement("iframe");
    fr.className = "afe__frame";
    fr.setAttribute("sandbox", "allow-scripts");
    fr.setAttribute("referrerpolicy", "no-referrer");
    fr.setAttribute("allow", "");
    fr.title = "Artefato: " + r.titulo;
    if (!interactive) { fr.tabIndex = -1; fr.setAttribute("aria-hidden", "true"); root.setAttribute("aria-hidden", "true"); }
    const wait = document.createElement("div"); wait.className = "afe__wait"; wait.textContent = "Carregando o artefato…";
    root.append(wait, fr);
    inst.frame = fr;
    fr.addEventListener("load", () => { wait.hidden = true; if (fr.contentWindow) frames.set(fr.contentWindow, onHeight); });
    function onHeight(h) { if (dead) return; if (!fit) fr.style.height = h + "px"; else if (!interactive) root.style.setProperty("--afe-h", h + "px"); }
    function load() { if (dead) return; fr.src = src(r, v || null); }
    function setVersion(nv) { v = nv || 0; if (fr.src || interactive) load(); }
    if (!interactive) {
      /* miniatura: a página é desenhada em PREVIEW_W e reduzida para caber; só carrega quando aparece na tela */
      const scale = () => { const w = root.clientWidth || 1; root.style.setProperty("--afe-s", String(w / PREVIEW_W)); };
      scale(); if (g.ResizeObserver) { ro = new ResizeObserver(scale); ro.observe(root); }
      if (g.IntersectionObserver) { io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); io = null; load(); } }); io.observe(root); } else load();
    } else load();
    function destroy() {
      if (dead) return; dead = true;
      if (io) io.disconnect(); if (ro) ro.disconnect();
      if (fr.contentWindow) frames.delete(fr.contentWindow);
      try { fr.src = "about:blank"; } catch (e) { /* já saiu */ }
      root.remove();
    }
    return inst;
  }

  /* ───────── barra de ações (modal e aba) ───────── */
  function toolbarHtml(id) {
    const b = (k, icon, label, extra) => '<button type="button" class="afe-btn" data-afe="' + k + '"' + (extra || "") + ">" + ico(icon, 16) + "<span>" + label + "</span></button>";
    return '<div class="afe-bar" role="toolbar" aria-label="Ações do artefato">' +
      b("versions", "clock", "Versões", ' aria-expanded="false" aria-controls="' + id + '-v"') + b("copy", "copy", "Copiar") + b("export", "attach", "Exportar") + b("browser", "arrow-up-right", "Abrir no navegador") +
      '<span class="afe-bar__msg" role="status" aria-live="polite"></span></div>' +
      '<div class="afe-vers" id="' + id + '-v" hidden></div>';
  }
  /* liga a barra: r = ref (mutável), getV/setV = versão mostrada */
  function wireBar(scope, r, getV, setV) {
    const msg = scope.querySelector(".afe-bar__msg"), vers = scope.querySelector(".afe-vers"), vbtn = scope.querySelector('[data-afe="versions"]');
    let tMsg = 0;
    const say = (t) => { msg.textContent = t; clearTimeout(tMsg); tMsg = setTimeout(() => { msg.textContent = ""; }, 4000); };
    if (!available) scope.querySelectorAll("[data-afe]").forEach((b) => { if (b.dataset.afe !== "copy") b.disabled = true; });
    if (!base) scope.querySelectorAll("[data-afe]").forEach((b) => { b.disabled = true; });
    async function renderVers() {
      vers.innerHTML = '<p class="afe-vers__wait">Carregando versões…</p>';
      try {
        const d = await api.detail(r);
        const cur = getV() || d.versao;
        vers.innerHTML = '<ul class="afe-vers__list">' + d.versoes.map((x) => '<li><span class="afe-vers__n">Versão ' + x.versao + (x.versao === d.versao ? " (atual)" : "") + (x.restauradaDe ? " · restaurada da " + x.restauradaDe : "") + '</span><small>' + esc(new Date(x.criadoEm).toLocaleString("pt-BR")) + " · " + Math.max(1, Math.round(x.tamanho / 1024)) + " KB</small>" +
          '<span class="afe-vers__act"><button type="button" class="afe-btn afe-btn--sm" data-ver="' + x.versao + '"' + (x.versao === cur ? ' aria-current="true" disabled' : "") + ">Ver</button>" +
          (x.versao !== d.versao ? '<button type="button" class="afe-btn afe-btn--sm" data-rest="' + x.versao + '">Restaurar</button>' : "") + "</span></li>").join("") + "</ul>" +
          (d.avisos && d.avisos.length ? '<p class="afe-vers__warn">' + ico("warning", 14) + "<span>" + esc(d.avisos.join(" · ")) + "</span></p>" : "");
      } catch (e) { vers.innerHTML = '<p class="afe-vers__wait" role="alert">' + esc(e.message) + "</p>"; }
    }
    scope.addEventListener("click", async (e) => {
      const t = e.target.closest("[data-afe],[data-ver],[data-rest]"); if (!t || !scope.contains(t) || t.disabled) return;
      if (t.dataset.ver) { setV(+t.dataset.ver); say("Mostrando a versão " + t.dataset.ver + "."); renderVers(); return; }
      if (t.dataset.rest) {
        t.disabled = true;
        try { const res = await api.restore(r, +t.dataset.rest); r.versao = res.artefato.versao; setV(0); say("Versão " + t.dataset.rest + " restaurada como versão " + res.artefato.versao + "."); renderVers(); }
        catch (err) { t.disabled = false; say(err.message); }
        return;
      }
      const k = t.dataset.afe;
      if (k === "versions") { const open = vers.hidden; vers.hidden = !open; t.setAttribute("aria-expanded", String(open)); if (open) renderVers(); return; }
      if (k === "copy") {
        try { const html = await api.content(r, getV() || null); await navigator.clipboard.writeText(html); say("HTML copiado."); }
        catch (err) { say("Não consegui copiar: " + err.message); }
        return;
      }
      if (k === "export") { const res = await DESK.artefato.exportar(deskRef(r, getV() || null)).catch((err) => ({ ok: false, reason: err.message })); if (res && res.ok) say("Salvo como " + res.nome + "."); else if (res && res.reason !== "cancelado") say("Não consegui exportar: " + res.reason); return; }
      if (k === "browser") { const res = await DESK.artefato.abrirNoNavegador(deskRef(r, getV() || null)).catch((err) => ({ ok: false, reason: err.message })); if (res && !res.ok && res.reason !== "cancelado") say("Não consegui abrir: " + res.reason); }
    });
    return { refresh: () => { if (!vers.hidden) renderVers(); }, vbtn };
  }

  /* ───────── modal ───────── */
  const X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.7 5.3 12 10.6l5.3-5.3 1.4 1.4-5.3 5.3 5.3 5.3-1.4 1.4-5.3-5.3-5.3 5.3-1.4-1.4 5.3-5.3-5.3-5.3z"/></svg>';
  let MID = 0;
  function modal(ref, opts) {
    opts = opts || {}; const r = norm(ref), id = "afe-m" + ++MID;
    const prev = document.activeElement;
    const root = document.createElement("div"); root.className = "afe-modal";
    root.innerHTML = '<div class="afe-modal__card" role="dialog" aria-modal="true" aria-labelledby="' + id + '-t" tabindex="-1">' +
      '<header class="afe-modal__head"><div class="afe-modal__tt"><span class="afe-modal__kind">Artefato · <span data-v></span></span><h2 class="afe-modal__title" id="' + id + '-t"></h2></div>' +
      toolbarHtml(id) +
      '<button type="button" class="afe-modal__x" aria-label="Fechar artefato">' + X_ICON + "<span>Fechar</span></button></header>" +
      '<div class="afe-modal__body"></div></div>';
    const card = root.querySelector(".afe-modal__card"), body = root.querySelector(".afe-modal__body"), x = root.querySelector(".afe-modal__x"), vEl = root.querySelector("[data-v]");
    root.querySelector(".afe-modal__title").textContent = r.titulo;
    document.body.appendChild(root);
    card.focus({ preventScroll: true });
    const hidden = [...document.body.children].filter((c) => c !== root && !c.hasAttribute("aria-hidden") && c.tagName !== "SCRIPT");
    hidden.forEach((c) => c.setAttribute("aria-hidden", "true"));
    let shown = 0, inst = null, closed = false, raf = 0, tEnd = 0;
    const paintV = () => { vEl.textContent = "versão " + (shown || versionOf(r) || "atual"); };
    const setV = (v) => { shown = v; paintV(); if (inst) inst.setVersion(v); };
    paintV();
    wireBar(card, r, () => shown, setV);
    void root.offsetWidth; root.classList.add("is-in");
    raf = requestAnimationFrame(() => { if (!closed) inst = mount(body, r, { interactive: true, fit: true }); });
    const onNew = (a) => { if (a.id === r.id && a.projectId === r.projectId && !shown && inst) { r.versao = a.versao; paintV(); inst.setVersion(0); } };
    subs.add(onNew);
    function close() {
      if (closed) return; closed = true;
      cancelAnimationFrame(raf); subs.delete(onNew);
      document.removeEventListener("keydown", onKey, true);
      hidden.forEach((c) => c.removeAttribute("aria-hidden"));
      if (prev && prev.focus && document.contains(prev)) prev.focus({ preventScroll: true });
      root.style.pointerEvents = "none"; root.setAttribute("aria-hidden", "true"); root.classList.remove("is-in");
      if (opts.onClose) opts.onClose();
      const fin = () => { clearTimeout(tEnd); if (inst) inst.destroy(); root.remove(); };
      if (reduce()) fin(); else tEnd = setTimeout(fin, DUR + 60);
    }
    function onKey(e) {
      if (e.key === "Escape") { const v = root.querySelector(".afe-vers"); if (v && !v.hidden && v.contains(document.activeElement)) { v.hidden = true; root.querySelector('[data-afe="versions"]').setAttribute("aria-expanded", "false"); root.querySelector('[data-afe="versions"]').focus(); } else close(); e.stopPropagation(); e.preventDefault(); return; }
      if (e.key !== "Tab") return;
      const f = [...card.querySelectorAll('button:not([disabled]), [href], iframe, [tabindex]:not([tabindex="-1"])')].filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (!f.length) { e.preventDefault(); card.focus(); return; }
      const first = f[0], last = f[f.length - 1], a = document.activeElement;
      if (!card.contains(a)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && (a === first || a === card)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", onKey, true);
    x.addEventListener("click", close);
    root.addEventListener("pointerdown", (e) => { if (e.target === root) close(); });
    return { close, el: root, get closed() { return closed; } };
  }

  /* ───────── aba da visão do projeto ───────── */
  let PID = 0;
  function panel(el, ref) {
    const r = norm(ref), id = "afe-p" + ++PID;
    el.innerHTML = '<header class="cv-phead afe-phead"><div><h2></h2><small data-v></small></div>' + toolbarHtml(id) + '<button type="button" class="afe-btn" data-afe-full>' + ico("expand", 16) + "<span>Tela cheia</span></button></header><div class=\"afe-pbody\"></div>";
    el.querySelector("h2").textContent = r.titulo;
    const vEl = el.querySelector("[data-v]"), bodyEl = el.querySelector(".afe-pbody");
    let shown = 0, dead = false;
    const paintV = () => { vEl.textContent = "Artefato · versão " + (shown || versionOf(r) || "atual") + (r.benchId && AD && AD.get && AD.get(r.projectId) ? (() => { const b = (AD.get(r.projectId).benches || []).find((x) => x.id === r.benchId); return b ? " · " + b.name : ""; })() : ""); };
    const inst = mount(bodyEl, r, { interactive: true, fit: true });
    const setV = (v) => { shown = v; paintV(); inst.setVersion(v); };
    paintV();
    const bar = wireBar(el, r, () => shown, setV);
    const full = el.querySelector("[data-afe-full]");
    if (!available) full.disabled = true;
    full.addEventListener("click", () => modal(Object.assign({}, r, { versao: shown || versionOf(r) })));
    const onNew = (a) => { if (dead || a.id !== r.id || a.projectId !== r.projectId) return; r.versao = a.versao; if (a.titulo) { r.titulo = a.titulo; el.querySelector("h2").textContent = a.titulo; } if (!shown) inst.setVersion(0); paintV(); bar.refresh(); };
    subs.add(onNew);
    return { destroy() { dead = true; subs.delete(onNew); inst.destroy(); }, update(nr) { onNew(norm(nr)); } };
  }

  /* ───────── cartão "Ver artefato" (chat do projeto e chat global) ───────── */
  function cardHtml(ref, o) {
    const r = norm(ref), pv = !!(o && o.preview);
    if (o && o.rich) return richHtml(r);
    return '<div class="afe-card" data-afe-card data-proj="' + esc(r.projectId) + '" data-id="' + esc(r.id) + '" data-v="' + r.versao + '" data-t="' + esc(r.titulo) + '"' + (r.benchId ? ' data-b="' + esc(r.benchId) + '"' : "") + ">" +
      '<button type="button" class="afe-card__open" data-afe-open aria-label="Ver artefato: ' + esc(r.titulo) + '"><span class="afe-card__ico" aria-hidden="true">' + ico("monitor", 20) + '</span><span class="afe-card__t"><strong title="' + esc(r.titulo) + '">' + esc(r.titulo) + "</strong><span>Artefato · versão " + r.versao + '</span></span><span class="afe-card__go">Ver artefato ' + ico("arrow-up-right", 14) + "</span></button>" +
      (pv ? '<button type="button" class="afe-card__pvb" data-afe-pv aria-expanded="false">' + ico("eye", 14) + "<span>Mostrar prévia</span></button><div class=\"afe-card__pv\" hidden></div>" : "") + "</div>";
  }
  /* endereço de onde o artefato é servido (o "link do servidor" do cartão) */
  const urlOf = (r) => "armes-artefato://" + hostOf(r) + "/";
  function richHtml(r) {
    const shot = available ? "" : '<span class="afe-card__ph">' + ico("monitor", 28) + "<span>A prévia aparece no app de desktop</span></span>";
    return '<div class="afe-card afe-card--rich" data-afe-card data-proj="' + esc(r.projectId) + '" data-id="' + esc(r.id) + '" data-v="' + r.versao + '" data-t="' + esc(r.titulo) + '"' + (r.benchId ? ' data-b="' + esc(r.benchId) + '"' : "") + ">" +
      '<button type="button" class="afe-card__shot" data-afe-open tabindex="-1" aria-hidden="true"><span class="afe-card__shotin" data-afe-shot>' + shot + "</span></button>" +
      '<div class="afe-card__bar"><span class="afe-card__t"><strong title="' + esc(r.titulo) + '">' + esc(r.titulo) + '</strong><span class="afe-card__url" title="' + esc(urlOf(r)) + '">' + esc(urlOf(r)) + " · versão " + r.versao + "</span></span>" +
      '<button type="button" class="afe-card__abrir" data-afe-open aria-label="Abrir o artefato ' + esc(r.titulo) + '">Abrir</button>' +
      '<button type="button" class="afe-card__more" data-afe-more aria-label="Mais do artefato ' + esc(r.titulo) + ': versões, exportar e copiar" title="Versões, exportar e copiar">' + ico("more", 18) + "</button></div></div>";
  }
  /* prévia do cartão rico (miniatura silenciosa, carrega quando aparece); sem o app de desktop fica o aviso */
  function mountShot(card) {
    const box = card && card.querySelector("[data-afe-shot]");
    if (!box || !available || box._afe) return box && box._afe || null;
    const inst = mount(box, refOfCard(card), { interactive: false, fit: true }), d = inst.destroy;
    inst.destroy = () => { d(); box._afe = null; };   // destruída por quem montou: o cartão pode montar de novo
    box._afe = inst;
    return inst;
  }
  const refOfCard = (c) => ({ id: c.dataset.id, projectId: c.dataset.proj, titulo: c.dataset.t, versao: +c.dataset.v || 0, benchId: c.dataset.b || null });
  /* abrir: a visão do projeto abre a aba (marca handled); sem quem trate (chat global, whiteboard), abre o modal */
  function open(ref) {
    const r = norm(ref);
    const ev = { projectId: r.projectId, id: r.id, artefato: r, handled: false };
    if (AD && AD.emit) AD.emit("open-artefato", ev);
    if (!ev.handled) modal(r);
  }
  document.addEventListener("click", (e) => {
    const t = e.target.closest && e.target.closest("[data-afe-open],[data-afe-pv],[data-afe-more]"); if (!t) return;
    const c = t.closest("[data-afe-card]"); if (!c) return;
    if (t.hasAttribute("data-afe-open")) { open(refOfCard(c)); return; }
    if (t.hasAttribute("data-afe-more")) { modal(norm(refOfCard(c))); return; }
    const box = c.querySelector(".afe-card__pv"), on = box.hidden;
    box.hidden = !on; t.setAttribute("aria-expanded", String(on)); t.querySelector("span").textContent = on ? "Esconder prévia" : "Mostrar prévia";
    if (on && !box._afe) box._afe = mount(box, refOfCard(c), { interactive: false, fit: true });
    else if (!on && box._afe) { box._afe.destroy(); box._afe = null; }
  });

  g.ArtefatoEmbed = { available, mount, mountShot, modal, panel, cardHtml, open, src, api, version: 1 };
})(window);
