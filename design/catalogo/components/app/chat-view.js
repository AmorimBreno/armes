/* Armes · ChatView: visão de chat do projeto. Chat do chefe no meio; o que se abre vira aba num painel à direita.
   Requer: shared/icons.js, harness/project-art.js, harness/harness.js (Hz), app/app-data.js (AppData).
   Opcionais (de outros módulos): GlobalChat, DiagramEmbed.
   API: ChatView.mount(el, { projectId, chat, enxuto, onPanel }) -> { el, openTab(id), togglePanel(), panelOpen(), destroy(), chat }
   enxuto (app com barra lateral): o chat não tem cabeçalho nem os atalhos Resumo, Decisões, Arquivos e Git; quem monta põe o botão
   do painel onde quiser (togglePanel) e recebe onPanel({ open, n }). Os atalhos ficam no "+" da barra de abas do painel.
   ids de aba: 'summary' | 'tree' | 'agents' (só no chat simples) | 'd:<diagramId>' | 'b:<benchId>' | 'f:<caminho>' | 'a:<artefatoId>'. openTab também aceita um id de diagrama ou de bancada.
   Escuta AppData: 'diagram' (abre/cria a aba), 'open-diagram' (foca a aba) e 'decision' (atualiza bancadas e decisões). */
(function (g) {
  const { ico, esc, blobHTML, pill } = g.Hz;
  const AD = g.AppData;
  /* ícone do arquivo por tipo (file-icons.js); sem o módulo, o ícone genérico */
  const fico = (path, size) => (g.FileIcons ? g.FileIcons.html(path, size) : ico("file", size));
  const fdico = (name, size) => (g.FileIcons ? g.FileIcons.folder(name, size) : ico("folder", size));
  const reduce = () => g.matchMedia && g.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
  const GHOST_MS = 60;   // tempo da cópia da aba fechada; as vizinhas esperam esse tempo para deslizar

  const BSTATE = {
    running: ["running", "Rodando"],
    done: ["done", "Concluída"],
    waiting: ["waiting", "Esperando você"],
    idle: ["draft", "Parada"],
    paused: ["paused", "Parada"],
    nao_se_aplica: ["skipped", "Não se aplica"],
    same: ["done", "Concluída sem alterações"],
  };
  const ST_LBL = { done: "concluída", now: "em andamento", paused: "parada", todo: "parada" };
  /* estado exibido da bancada unificado (rodando | esperando você | parada | concluída | não se aplica). */
  function bview(b) {
    const d = b.progress ? b.progress.done : 0, n = b.progress ? b.progress.total : 0;
    if (b.state === "nao_se_aplica") return BSTATE.nao_se_aplica;
    if (b.state === "running") return BSTATE.running;
    if (b.state === "waiting") return BSTATE.waiting;
    if (b.state === "done" || (n > 0 && d >= n)) return b.semAlteracoes ? BSTATE.same : BSTATE.done;
    if (d > 0) return BSTATE.paused;
    return BSTATE[b.state] || BSTATE.idle;
  }
  /* estado da etapa da régua: a etapa com bancada segue a bancada; sem bancada, o do núcleo */
  const stepState = (s, b) => { if (!b) return s; const v = bview(b); return v === BSTATE.done || v === BSTATE.same || v === BSTATE.nao_se_aplica ? "done" : v === BSTATE.running || v === BSTATE.waiting ? "now" : v === BSTATE.paused ? "paused" : "todo"; };
  const ACT = { working: ["code", "down", "programando"], thinking: ["search", "look", "pesquisando"], waiting: ["moon", "sleep", "dormindo, esperando outro agente"], ask: ["chat", "alert", "esperando você"], idle: ["moon", "sleep", "parado"], done: ["check", "sleep", "terminou"] };
  const KIND_LBL = { architecture: "Arquitetura", flow: "Fluxo", graph: "Plano" };
  const SUBS = { Escopo: ["Entender o pedido", "Definir o tipo de projeto", "Fechar o escopo inicial", "Aprovar com você"], Integração: ["Ligar as bancadas", "Rodar o fluxo completo", "Corrigir o que quebrou"], Entrega: ["Revisão final", "Empacotar os arquivos", "Publicar"] };
  const GENERIC = ["Planejar a bancada", "Executar o trabalho", "Revisar o plano", "Entregar os arquivos"];
  /* texto só para leitor de tela (a classe hz-sr é ignorada pela auditoria de texto cortado) */
  const sr = (t) => `<span class="hz-sr cv-sr">${t}</span>`;

  /* nome curto da etapa para a régua estreita: a primeira palavra que diz algo ("Provedores e permissões" → "Provedores");
     o nome inteiro fica no title e no aria-label */
  const shortName = (n) => { const w = String(n || "").split(/\s+/).filter(Boolean); return w.length <= 1 ? n : w[0].length >= 4 ? w[0] : w.slice(0, 2).join(" "); };
  const pct = (d, n) => (n ? Math.round(d / n * 100) : 0);
  const ticks = (p, label, text) => `<div class="cv-ticks" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" aria-valuetext="${esc(text)}"><i style="--p:${p}%"></i></div>`;
  const agentState = (a, bench) => (a.state === "waiting" && bench.state === "waiting" ? "ask" : a.state);
  const agb = (a, bench, size) => { const t = ACT[agentState(a, bench)] || ACT.waiting; return `<span class="cv-agb" title="${esc(a.task)}: ${t[2]}">${blobHTML(a.color, { size: size || 28, mood: t[1], label: a.task + ", " + t[2] })}<span class="cv-agb__act" aria-hidden="true">${ico(t[0], 12)}</span></span>`; };

  /* conteúdo de exemplo para a aba Arquivo (mock): só para projetos sem arquivos reais; usa o nome do projeto */
  function sample(path, pname) {
    const name = path.split("/").pop(), ext = (name.split(".").pop() || "").toLowerCase(), base = name.replace(/\.[^.]*$/, "");
    pname = pname || "Projeto";
    if (ext === "md") return "# " + (/^readme$/i.test(base) ? pname : base) + "\n\n" + pname + ": projeto gerado pelo Armes.\n\n## Como rodar\n\n1. Instale as dependências\n2. Rode o servidor local\n3. Abra no navegador\n";
    if (ext === "css") return ":root {\n  --cor-fundo: #ffffff;\n  --cor-texto: #111111;\n  --espaco: 16px;\n}\n\nbody {\n  margin: 0;\n  background: var(--cor-fundo);\n  color: var(--cor-texto);\n}\n";
    if (ext === "sql") return "-- " + pname + "\ncreate table registros (\n  id integer primary key,\n  nome text not null,\n  criado_em text not null\n);\n\ninsert into registros (nome, criado_em) values\n  ('Primeiro', '2026-01-01'),\n  ('Segundo', '2026-01-02');\n";
    if (ext === "csv") return "ref,componente,valor\nR1,Resistor,10k\nC1,Capacitor,100n\nU1,Sensor,SHT31\n";
    if (ext === "c") return "#include <stdio.h>\n\n/* " + pname + " */\nint main(void) {\n  float temperatura = 24.5f;\n  printf(\"temp=%.1f\\n\", temperatura);\n  return 0;\n}\n";
    if (ext === "kicad") return "(kicad_sch (version 20230121)\n  (generator armes)\n  (paper \"A4\")\n  (title_block (title \"" + pname.replace(/["\\]/g, "") + "\")))\n";
    if (ext === "ts") return "// " + pname + " · " + path + "\nimport type { Request, Response } from \"express\";\n\ntype Registro = { id: number; criadoEm: string };\nconst dados: Registro[] = [];\n\nexport function listar(_req: Request, res: Response) {\n  res.json(dados);\n}\n\nexport function criar(_req: Request, res: Response) {\n  const novo: Registro = { id: dados.length + 1, criadoEm: new Date().toISOString() };\n  dados.push(novo);\n  res.status(201).json(novo);\n}\n";
    if (ext === "tsx") return "import { useState } from \"react\";\n\nexport default function " + (base.replace(/\W.*/, "") || "pagina").replace(/^./, (c) => c.toUpperCase()) + "() {\n  const [qtd, setQtd] = useState(1);\n  return (\n    <section>\n      <h1>" + pname.replace(/[<>{}]/g, "") + "</h1>\n      <button onClick={() => setQtd(qtd + 1)}>Adicionar ({qtd})</button>\n    </section>\n  );\n}\n";
    return "// " + pname + " · " + path + "\n// Conteúdo de exemplo: este arquivo ainda não tem pré-visualização real.\n";
  }
  const IMG_RE = /\.(png|jpe?g|gif|webp|avif|bmp|ico|svg)$/i;
  const BIN_RE = /\.(pdf|zip|gz|tgz|7z|rar|exe|dll|so|dylib|bin|wasm|db|sqlite|woff2?|ttf|otf|mp3|mp4|wav|ogg|mov|avi|webm|psd|ai|sketch|fig|docx?|xlsx?|pptx?)$/i;
  const nlines = (s) => (s ? s.split("\n").length - (s.endsWith("\n") ? 1 : 0) : 0);

  function mount(el, opts) {
    opts = opts || {};
    const projectId = opts.projectId;
    let P = AD.get(projectId);
    if (!P) { el.textContent = "Projeto não encontrado."; return { el, openTab() {}, destroy() {} }; }
    let seq = 0; const uid = (p) => "cv" + (++seq) + "-" + p;
    const timers = [], cleanups = [];   // tudo o que precisa ser desfeito no destroy()
    const later = (fn, ms) => { const id = setTimeout(() => { const i = timers.indexOf(id); if (i >= 0) timers.splice(i, 1); fn(); }, ms); timers.push(id); return id; };
    let dead = false;
    let booting = true;   // 1ª montagem: sem animação de entrada nas abas/painéis (a tela já entra com a sua) e sem gravar o estado

    el.classList.add("cv");
    const sideId = uid("side");
    el.innerHTML = `
      <section class="cv-col cv-col--chat" aria-label="Chat com o chefe do projeto"><h1 class="hz-sr cv-sr" data-h1>${esc(P.name)}</h1><div class="cv-trust" data-trust-bar hidden role="status"><span>Pasta existente em modo somente leitura. Confirme confiança para permitir edições e comandos.</span><button type="button" data-trust-ok>Confirmar confiança</button></div><div class="cv-chat" data-chat></div></section>
      <div class="cv-veil" data-veil aria-hidden="true"></div>
      <div class="cv-split" role="separator" aria-orientation="vertical" aria-controls="${sideId}" aria-label="Largura do painel" tabindex="0" title="Arraste para mudar a largura do painel" data-split></div>
      <section class="cv-col cv-col--side" id="${sideId}" aria-label="Painel do projeto" data-side>
        <div class="cv-tabsbar"><div class="cv-tabs-wrap" data-wrap><div class="cv-tabs" role="tablist" aria-label="Abas do painel" data-tabs></div></div><span class="cv-addw" data-morew hidden><button class="cv-hide" type="button" data-more aria-haspopup="menu" aria-expanded="false" aria-label="Todas as abas" title="Todas as abas (algumas não cabem na barra)">${ico("chevron-down", 16)}</button><span class="cv-addmenu cv-moremenu" role="menu" aria-label="Todas as abas" data-moremenu hidden></span></span><span class="cv-addw"><button class="cv-hide" type="button" data-add aria-haspopup="menu" aria-expanded="false" aria-label="Abrir no painel" title="Abrir no painel">${ico("plus", 16)}</button><span class="cv-addmenu" role="menu" aria-label="Abrir no painel" data-addmenu hidden><button type="button" role="menuitem" data-open="tree">${ico("folder", 16)}Arquivos</button>${P.modo === "conversa" ? `<button type="button" role="menuitem" data-open="agents">${ico("agent", 16)}Agentes</button>` : ""}<button type="button" role="menuitem" data-open="git">${ico("code", 16)}Git</button><button type="button" role="menuitem" data-open="summary">${ico("project", 16)}Resumo</button><button type="button" role="menuitem" data-open="decisions">${ico("list", 16)}Decisões</button></span></span><button class="cv-hide" type="button" data-hide aria-label="Fechar o painel" title="Fechar o painel (as abas continuam abertas)">${ico("close", 16)}</button></div>
        <div class="cv-panels" data-panels></div>
      </section>`;
    const $ = (s) => el.querySelector(s);
    const tabsEl = $("[data-tabs]"), wrapEl = $("[data-wrap]"), panelsEl = $("[data-panels]"), sideEl = $("[data-side]"), splitEl = $("[data-split]");
    /* a árvore de arquivos vive na aba "Arquivos" do painel; o elemento existe desde o início (a aba pode abrir depois) */
    const treeEl = document.createElement("ul");
    treeEl.className = "cv-tree"; treeEl.setAttribute("role", "tree"); treeEl.setAttribute("aria-label", "Arquivos e pastas do projeto");

    const tabs = [];   // { id, kind, title, icon, closable, panel, benchId, diagram, path, embed, sub, built, refresh, closeSc }
    let active = null;

    /* abas abertas e aba ativa ficam no projeto (P._tabs): ao voltar do whiteboard a visão reabre do mesmo jeito.
       open = ids na ordem; active = id; subs = sub-aba de cada bancada; seen = diagramas que já existiam (o que chegou depois, abre); tree = pastas abertas; sel = item selecionado na árvore */
    const saved = P._tabs && Array.isArray(P._tabs.open) ? P._tabs : null;
    function save() {
      if (booting || dead) return;
      const subs = {}; tabs.forEach((t) => { if (t.kind === "bench" && t.sub) subs[t.id] = t.sub; });
      P._tabs = { open: tabs.map((t) => t.id), active, subs, seen: AD.allDiagrams(projectId).map((d) => d.id), tree: [...open], sel: selPath, panel: panelOpen || autoHid, w: sideW };
    }

    /* ── painel da direita: some quando não há nada aberto; abre sozinho quando algo é aberto (aba nova ativa) ── */
    let panelOpen = false, sideW = saved && saved.w > 0 ? saved.w : 0;   // largura em px escolhida no divisor (0 = padrão do CSS)
    /* tela estreita: a visão (não a janela) tem menos de NARROW px, porque não cabem o chat (420) e o painel (420) lado a lado.
       Conta a largura real: barra lateral fixa e o painel do Armes aberto estreitam a visão sem mudar a janela.
       Estreita, o painel só abre por cima do chat a pedido; ao estreitar ele fecha sozinho (autoHid) e reabre quando o espaço volta. */
    const NARROW = 860;
    let isNarrow = false, autoHid = false, holdPanel = false, settleUntil = 0;
    const narrow = () => isNarrow;
    /* abrir o painel a pedido, com o Armes aberto e sem espaço para o chat (420 px) e o painel lado a lado: o Armes fecha,
       como abrir o Armes fecha o painel. Vale o último que você abriu, e o chat do projeto continua à vista.
       Em janela larga o Armes empurra a tela: se ao fechar ele o painel couber ao lado, o painel já abre como coluna
       (sem passar por cima do chat enquanto a tela alarga). */
    function makeRoom() {
      const A = g.ArmesGlobal;
      if (panelOpen || !narrow() || !A || !A.isOpen || !A.isOpen()) return;
      const gp = document.getElementById("gp"), pushes = !!(g.matchMedia && g.matchMedia("(min-width: 1100px)").matches);
      const gain = pushes && gp ? gp.getBoundingClientRect().width + 16 : 0;
      A.close();
      if (cvW() + gain >= NARROW) { isNarrow = false; el.classList.remove("is-narrow"); settleUntil = Date.now() + 500; later(onSize, 520); }
    }
    const cvW = () => el.clientWidth || (el.parentElement && el.parentElement.clientWidth) || g.innerWidth;
    function applyW() {
      if (!sideW) { el.style.removeProperty("--cv-side"); return; }
      const max = Math.max(360, el.clientWidth - 428);   // o chat nunca fica com menos de 420 px (+ o divisor)
      el.style.setProperty("--cv-side", Math.round(Math.max(360, Math.min(max, sideW))) + "px");
    }
    function showPanel(v, focus) {
      v = !!v && tabs.length > 0;
      autoHid = false;   // abrir ou fechar de propósito vale mais que o fechamento automático
      const was = panelOpen; panelOpen = v;
      el.classList.toggle("has-side", v);
      sideEl.inert = !v; splitEl.hidden = !v;
      syncTools();
      if (v && !was && !booting) {
        if (!reduce()) sideEl.animate([{ opacity: 0, transform: "translateX(var(--s-4))" }, { opacity: 1, transform: "none" }], { duration: 200, easing: EASE });
        later(edges, 0);
      }
      if (!v && was && focus) focusToggle();
      if (v && focus) { const t = byId(active); if (t) tabBtn(t).focus({ preventScroll: true }); }
      save();
    }
    /* devolve o foco ao botão que abre o painel: o do chat ou, no modo enxuto, o da barra de cima do app (#panel-btn) */
    function focusToggle() {
      const vis = (b) => b && !b.hidden && b.offsetParent !== null;
      const b = [el.querySelector("[data-toggle]"), document.getElementById("panel-btn"), el.querySelector(".cv-tools [data-open]")].find(vis);
      if (b) b.focus({ preventScroll: true });
      else { const c = el.querySelector("[data-chat] textarea"); if (c) c.focus({ preventScroll: true }); }
    }
    function syncTools() {
      el.querySelectorAll("[data-open]").forEach((b) => b.setAttribute("aria-pressed", String(panelOpen && active === b.dataset.open)));
      const dn = el.querySelector("[data-dec-n]");
      if (dn) {
        const cnt = (P && P.suposicoesNaoRevisadas) || 0;
        dn.textContent = cnt > 0 ? String(cnt) : "";
        dn.hidden = cnt <= 0;
      }
      const tb = el.querySelector("[data-trust-bar]");
      if (tb) tb.hidden = !(P && P.pastaExterna && P.pastaConfiavel === false);
      if (opts.onPanel) { try { opts.onPanel({ open: panelOpen, n: tabs.length }); } catch (e) {} }
      const tg = el.querySelector("[data-toggle]"); if (!tg) return;
      const n = tabs.length;
      tg.hidden = !n;
      tg.setAttribute("aria-expanded", String(panelOpen));
      tg.setAttribute("aria-label", (panelOpen ? "Fechar o painel" : "Mostrar o painel") + (n ? `, ${n} ${n === 1 ? "aba aberta" : "abas abertas"}` : ""));
      tg.title = (panelOpen ? "Fechar o painel" : "Mostrar o painel") + (n ? ` (${n} ${n === 1 ? "aba" : "abas"})` : "");
      const c = tg.querySelector("[data-n]"); if (c) c.textContent = n;
    }

    /* ── chat docado ── */
    let chatApi = null, ownChat = false;
    const ctxFn = () => { const t = tabs.find((x) => x.id === active); return { projectId, benchId: t && t.benchId || null, selection: [] }; };
    (function () {
      const c = opts.chat, box = $("[data-chat]");
      const GC = (c && typeof c.mount === "function") ? c : g.GlobalChat;
      if (c && c.el && typeof c.mount !== "function") { box.appendChild(c.el); chatApi = c; }
      else if (GC && GC.mount) { chatApi = GC.mount(box, { mode: "docked", getContext: ctxFn, projectId, noBlob: true, noHead: !!opts.enxuto }); ownChat = true; if (chatApi && chatApi.setProject) chatApi.setProject(projectId); }
      else box.innerHTML = `<p class="cv-empty">O Armes ainda não está disponível.</p>`;
      /* atalhos do painel no cabeçalho do chat (à direita do título); sem cabeçalho, ficam no topo da coluna */
      const tools = document.createElement("div");
      tools.className = "cv-tools"; tools.setAttribute("role", "group"); tools.setAttribute("aria-label", "Abrir no painel da direita");
      /* Resumo | Decisões | Arquivos | Git num controle segmentado; o botão do painel fica à parte, só ícone, com a contagem de abas num selo */
      tools.innerHTML = `<div class="cv-seg"><button class="cv-tool" type="button" data-open="summary" aria-pressed="false" title="Visão geral, etapas e bancadas do projeto">${ico("project", 16)}<span class="cv-tool__l">Resumo</span></button><button class="cv-tool" type="button" data-open="decisions" aria-pressed="false" title="Decisões e suposições do projeto">${ico("list", 16)}<span class="cv-tool__l">Decisões</span><span class="cv-tool__badge" data-dec-n hidden></span></button><button class="cv-tool" type="button" data-open="tree" aria-pressed="false" title="Arquivos e pastas do projeto">${ico("folder", 16)}<span class="cv-tool__l">Arquivos</span></button><button class="cv-tool" type="button" data-open="git" aria-pressed="false" title="Branches, alterações e commits Git">${ico("code", 16)}<span class="cv-tool__l">Git</span></button></div><button class="cv-tool cv-tool--panel" type="button" data-toggle aria-controls="${sideId}" aria-expanded="false" hidden><span class="cv-tool__flip">${ico("sidebar", 16)}</span><span class="cv-tool__n" data-n aria-hidden="true"></span></button>`;
      if (opts.enxuto) return;   // sem atalhos no chat: o botão do painel mora na barra de cima do app e os atalhos no "+" do painel
      const head = box.querySelector(".gc-head");
      if (head) head.appendChild(tools); else { tools.classList.add("cv-tools--top"); box.parentNode.insertBefore(tools, box); }
    })();

    /* ── abas ── */
    const byId = (id) => tabs.find((t) => t.id === id);
    const tabBtn = (t) => tabsEl.querySelector(`[data-tab="${CSS.escape(t.id)}"]`);

    function addTab(t, activate) {
      if (byId(t.id)) { if (activate) select(t.id); return byId(t.id); }
      t.panel = document.createElement("div");
      t.panel.className = "cv-panel"; t.panel.id = uid("panel"); t.panel.hidden = true;
      t.panel.setAttribute("role", "tabpanel");
      const first = t.id === "summary";   // o Resumo volta sempre para a primeira posição
      if (first) tabs.unshift(t); else tabs.push(t);
      panelsEl.appendChild(t.panel);
      const w = document.createElement("div"); w.className = "cv-tab" + (activate && !booting && !reduce() ? " is-new" : ""); w.dataset.wrap = t.id;
      w.innerHTML = `<button class="cv-tab__b" type="button" role="tab" id="${uid("tab")}" data-tab="${esc(t.id)}" aria-selected="false" aria-controls="${t.panel.id}" tabindex="-1" title="${esc(t.title)}"><span class="cv-tab__i" aria-hidden="true">${t.kind === "file" ? fico(t.path, 16) : ico(t.icon, 16)}</span><span class="cv-tab__t">${esc(t.title)}</span></button>${t.closable ? `<button class="cv-tab__x" type="button" aria-label="Fechar aba ${esc(t.title)}" title="Fechar aba" tabindex="-1" data-close="${esc(t.id)}">${ico("close", 12)}</button>` : ""}`;
      if (first) tabsEl.prepend(w); else tabsEl.appendChild(w);
      t.panel.setAttribute("aria-labelledby", w.querySelector("[role=tab]").id);
      if (w.classList.contains("is-new")) w.addEventListener("animationend", () => w.classList.remove("is-new"), { once: true });
      if (activate) select(t.id); else { edges(); syncTools(); save(); }
      return t;
    }

    /* mostra a aba inteira na barra (só a barra rola, nunca a página) */
    function reveal(w) {
      const l = w.offsetLeft, r = w.offsetLeft + w.offsetWidth, v = tabsEl.scrollLeft, vw = tabsEl.clientWidth, pad = 28;
      let to = v; if (l - pad < v) to = Math.max(0, l - pad); else if (r + pad > v + vw) to = r + pad - vw;
      if (Math.abs(to - v) > 1) tabsEl.scrollTo({ left: to, behavior: reduce() || booting ? "auto" : "smooth" });
    }

    function select(id, focus) {
      const t = byId(id); if (!t) return;
      active = id;
      tabs.forEach((x) => {
        const on = x.id === id, b = tabBtn(x);
        /* o painel só anima ao ser mostrado numa troca de aba (cv-in via .is-in), nunca na 1ª montagem */
        if (on && x.panel.hidden && !booting) x.panel.classList.add("is-in");
        x.panel.hidden = !on; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
        const cx = b.parentNode.querySelector("[data-close]"); if (cx) cx.tabIndex = on ? 0 : -1;
        if (!on && x.closeSc) x.closeSc(false);
      });
      if (!t.built) { t.built = true; build(t); }
      else if (t.kind === "bench") renderBench(t);
      else if (t.kind === "decisions" && t.refresh) t.refresh();
      else if (t.kind === "git" && t.git && t.git.refresh) t.git.refresh();
      else if (t.kind === "agents" && t.agentes) t.agentes.refresh();
      if (t.kind === "file") revealInTree(t.path);
      const b = tabBtn(t);
      /* abrir/ativar uma aba mostra o painel (na montagem, só se ele estava aberto) */
      if (!booting && !panelOpen && !holdPanel) showPanel(true);
      if (focus) b.focus({ preventScroll: true });
      reveal(b.parentNode); edges(); syncTools(); save();
    }

    function closeTab(id) {
      const i = tabs.findIndex((x) => x.id === id), t = tabs[i]; if (!t || !t.closable) return;
      if (t.embed && t.embed.destroy) t.embed.destroy();
      if (t.git && t.git.destroy) t.git.destroy();
      if (t.agentes) t.agentes.destroy();
      if (t.code) t.code.destroy();
      if (t.closeSc) t.closeSc(false);
      const wasActive = active === id, w = tabBtn(t).parentNode;
      /* saída animada só com transform/opacity: a aba some (fantasma) e as vizinhas deslizam para o lugar (FLIP) */
      const sib = [...tabsEl.children].filter((x) => x !== w && !x.classList.contains("is-ghost")), from = sib.map((x) => x.getBoundingClientRect().left);
      const r = w.getBoundingClientRect(), hr = tabsEl.getBoundingClientRect();
      tabs.splice(i, 1); t.panel.remove();
      let ghost = null;
      if (!reduce()) {
        ghost = w.cloneNode(true); ghost.classList.remove("is-new"); ghost.classList.add("is-ghost"); ghost.setAttribute("aria-hidden", "true"); ghost.inert = true;
        ghost.querySelectorAll("[id],[role],[data-tab],[data-close],[aria-controls]").forEach((n) => ["id", "role", "data-tab", "data-close", "aria-controls"].forEach((a) => n.removeAttribute(a)));
        ghost.style.left = (r.left - hr.left + tabsEl.scrollLeft) + "px"; ghost.style.top = (r.top - hr.top) + "px";
      }
      w.remove();
      if (ghost) tabsEl.appendChild(ghost);
      if (!tabs.length) { active = null; showPanel(false); focusToggle(); }   // fechou a última: o painel some e o chat volta a ocupar tudo
      else if (wasActive) { const n = tabs[Math.min(i, tabs.length - 1)]; active = null; select(n.id, true); }
      edges(); syncTools(); save();
      if (ghost) {
        /* a cópia some rápido (60 ms) e só depois as vizinhas deslizam para o lugar dela: nunca texto sobre texto */
        const a = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: GHOST_MS, easing: "linear", fill: "forwards" });
        a.onfinish = () => ghost.remove();
        const to = sib.map((x) => x.getBoundingClientRect().left);   // lê tudo antes de animar (sem leitura e escrita alternadas)
        sib.forEach((x, k) => { const dx = from[k] - to[k]; if (Math.abs(dx) > 1) x.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 180, delay: GHOST_MS, easing: EASE, fill: "backwards" }); });
      }
    }

    /* abas que passam da barra: as bordas esmaecem do lado em que há abas escondidas (o Resumo não fica preso: nada some atrás dele) */
    const moreW = $("[data-morew]"), moreB = $("[data-more]"), moreM = $("[data-moremenu]");
    function edges() {
      const l = tabsEl.scrollLeft > 2, r = tabsEl.scrollLeft + tabsEl.clientWidth < tabsEl.scrollWidth - 2;
      wrapEl.classList.toggle("is-l", l);
      wrapEl.classList.toggle("is-r", r);
      /* abas que não cabem: o botão "Todas as abas" aparece e lista todas (as escondidas também) */
      const over = l || r;
      if (moreW.hidden === over) {
        moreW.hidden = !over; if (!over) closeMore();
        const t = byId(active); if (t) reveal(tabBtn(t).parentNode);   // o botão tomou (ou devolveu) espaço da barra: a aba ativa continua à vista
      }
    }
    tabsEl.addEventListener("scroll", edges, { passive: true });
    const ro = g.ResizeObserver ? new ResizeObserver(edges) : null; if (ro) ro.observe(tabsEl);
    /* a roda do mouse (vertical) rola a barra de abas na horizontal */
    tabsEl.addEventListener("wheel", (e) => {
      if (tabsEl.scrollWidth <= tabsEl.clientWidth + 1 || e.ctrlKey) return;
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (!d) return;
      e.preventDefault(); tabsEl.scrollLeft += d * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? tabsEl.clientWidth : 1);
    }, { passive: false });
    function closeMore(focus) {
      if (moreM.hidden) return;
      moreM.hidden = true; moreB.setAttribute("aria-expanded", "false");
      if (focus) moreB.focus({ preventScroll: true });
    }
    function openMore() {
      moreM.innerHTML = tabs.map((t) => `<button type="button" role="menuitemradio" aria-checked="${t.id === active}" data-pick="${esc(t.id)}" title="${esc(t.title)}">${t.kind === "file" ? fico(t.path, 16) : ico(t.icon, 16)}<span>${esc(t.title)}</span></button>`).join("");
      moreM.hidden = false; moreB.setAttribute("aria-expanded", "true");
      const f = moreM.querySelector('[aria-checked="true"]') || moreM.querySelector("button"); if (f) f.focus({ preventScroll: true });
    }
    moreB.addEventListener("click", (e) => {
      e.stopPropagation();
      const am = el.querySelector("[data-addmenu]"); if (am && !am.hidden) { am.hidden = true; el.querySelector("[data-add]").setAttribute("aria-expanded", "false"); }   // um menu de cada vez
      if (moreM.hidden) openMore(); else closeMore();
    });
    moreM.addEventListener("click", (e) => { e.stopPropagation(); const b = e.target.closest("[data-pick]"); if (!b) return; closeMore(); select(b.dataset.pick, true); });
    moreM.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); closeMore(true); return; }
      const list = [...moreM.querySelectorAll("button")], at = list.indexOf(document.activeElement);
      const to = { ArrowDown: (at + 1) % list.length, ArrowUp: (at - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[e.key];
      if (to == null || !list.length) return; e.preventDefault(); list[to].focus({ preventScroll: true });
    });
    const offMore = (e) => { if (!moreW.contains(e.target)) closeMore(); };
    document.addEventListener("pointerdown", offMore, true); cleanups.push(() => document.removeEventListener("pointerdown", offMore, true));

    tabsEl.addEventListener("click", (e) => {
      const x = e.target.closest("[data-close]"); if (x) { closeTab(x.dataset.close); return; }
      const b = e.target.closest("[role=tab]"); if (b) select(b.dataset.tab);
    });
    tabsEl.addEventListener("auxclick", (e) => { if (e.button !== 1) return; const b = e.target.closest("[role=tab]"); if (b) { e.preventDefault(); closeTab(b.dataset.tab); } });
    tabsEl.addEventListener("keydown", (e) => {
      const list = [...tabsEl.querySelectorAll("[role=tab]")], at = list.indexOf(document.activeElement);
      if (at < 0) return;
      if (e.key === "Delete" || (e.key === "Backspace" && e.metaKey)) { const t = byId(list[at].dataset.tab); if (t && t.closable) { e.preventDefault(); closeTab(t.id); } return; }
      const to = { ArrowRight: (at + 1) % list.length, ArrowLeft: (at - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[e.key];
      if (to == null) return; e.preventDefault(); select(list[to].dataset.tab, true);
    });

    /* ── construção dos painéis ── */
    function build(t) {
      if (t.kind === "summary") renderSummary(t);
      else if (t.kind === "decisions") renderDecisions(t);
      else if (t.kind === "git") renderGit(t);
      else if (t.kind === "agents") {   // chat simples: a árvore das delegações, por mensagem (agentes-view.js)
        if (g.AgentesView) t.agentes = g.AgentesView.mount(t.panel, { projectId });
        else t.panel.innerHTML = `<p class="cv-empty">A aba Agentes ainda não está disponível.</p>`;
      }
      else if (t.kind === "tree") {
        t.panel.classList.add("cv-panel--tree");
        t.panel.innerHTML = `<div class="cv-files"></div>`;   // sem título: a aba já diz "Arquivos"
        t.panel.querySelector(".cv-files").appendChild(treeEl);
      }
      else if (t.kind === "diagram") renderDiagram(t);
      else if (t.kind === "bench") renderBench(t);
      else if (t.kind === "file") renderFile(t);
      else if (t.kind === "artefato") {   // artefato HTML isolado (artefato-embed.js): página interativa + Versões, Copiar, Exportar, Abrir no navegador
        t.panel.classList.add("cv-panel--artefato");
        if (g.ArtefatoEmbed) t.embed = g.ArtefatoEmbed.panel(t.panel, t.artefato);
        else t.panel.innerHTML = `<p class="cv-empty">O módulo de artefatos ainda não está disponível.</p>`;
      }
    }

    function renderDiagram(t) {
      const d = t.diagram;
      t.panel.classList.add("cv-panel--diagram");
      t.panel.innerHTML = `<div class="cv-diagram" data-dg></div><p class="cv-pmeta">${esc(KIND_LBL[d.kind] || "Diagrama")} · ${esc(d.title)}${d.benchName ? " · " + esc(d.benchName) : ""}</p>`;   // sem título: o nome está na aba
      const box = t.panel.querySelector("[data-dg]");
      /* zoom inicial nunca abaixo de 0,6: diagrama grande abre legível (texto ~8 px ou mais) alinhado à esquerda, e o resto se vê arrastando ou com "Ajustar" */
      if (g.DiagramEmbed) t.embed = g.DiagramEmbed.mount(box, d, { interactive: true, fit: true, viewer: { minFit: 0.6 } });
      else box.innerHTML = `<p class="cv-empty">O módulo de diagramas ainda não está disponível.</p>`;
    }

    /* arquivos reais (projeto com P.arquivos): imagem em images[caminho], texto em content[caminho]; só o que cair no sample() leva a etiqueta mock */
    const filesOf = () => (P && P.arquivos) || null;
    const imageOf = (path) => { const A = filesOf(), im = A && A.images && A.images[path]; return im && im.src ? im : null; };
    function renderFile(t) {
      const name = t.path.split("/").pop(), A = filesOf(), im = imageOf(t.path), txt = A && A.content ? A.content[t.path] : undefined;
      t.panel.classList.add("cv-panel--file");
      /* sem título (a aba já diz o nome): o caminho completo fica em cima, abaixo das abas; o resto (tipo, linhas) embaixo, na linha da caixa de texto do chat */
      const head = (sub) => fpath(t.path) + `<p class="cv-pmeta">${sub}</p>`;
      if (AD.live && AD.core) return renderLiveFile(t, name, head);
      if (im) {
        const w = im.w && im.h ? ` · ${im.w}×${im.h} px` : "";
        t.panel.innerHTML = `<div class="cv-imgwrap"><figure class="cv-img"><img alt="${esc(im.alt || name)}" decoding="async"></figure></div>` + head(`Imagem${w}`);
        const img = t.panel.querySelector("img"); if (im.w) img.width = im.w; if (im.h) img.height = im.h;
        img.src = new URL("../../" + im.src, document.baseURI).href;
        img.addEventListener("error", () => { const f = img.closest(".cv-imgwrap"); if (f) f.innerHTML = '<p class="cv-empty">Não consegui carregar esta imagem.</p>'; }, { once: true });
      } else if (typeof txt === "string") {
        const n = nlines(txt), cnt = (k) => `${k} ${k === 1 ? "linha" : "linhas"}`;
        t.panel.innerHTML = `<div data-code class="cv-codehost"></div>` + head(`Arquivo · <span data-lc>${cnt(n)}</span>`);
        mountCode(t, t.panel.querySelector("[data-code]"), txt, name, (i) => { const lc = t.panel.querySelector("[data-lc]"); if (lc) lc.textContent = cnt(i.lines) + (i.formatted ? " · formatado" : ""); });
      } else if (A) {
        t.panel.innerHTML = `<p class="cv-empty cv-bin">Arquivo binário: sem pré-visualização</p>` + head(`Arquivo`);
      } else {
        t.panel.innerHTML = `<div data-code class="cv-codehost"></div>` + head(`Arquivo <span class="tag tag--mock">mock</span>`);
        mountCode(t, t.panel.querySelector("[data-code]"), sample(t.path, P.name), name);
      }
    }
    /* caminho do arquivo: pastas apagadas e o nome forte; vai antes do conteúdo (order: -1 no CSS) */
    function fpath(path) {
      const i = path.lastIndexOf("/"), dir = i >= 0 ? path.slice(0, i + 1) : "";
      return `<p class="cv-fpath" title="${esc(path)}">${dir ? `<span>${esc(dir)}</span>` : ""}<b>${esc(path.slice(i + 1))}</b></p>`;
    }
    /* modo real: o arquivo vem do núcleo (GET /file?path=, texto até 256 KB); enquanto isso, só uma linha de estado */
    function renderLiveFile(t, name, head) {
      const cnt = (k) => `${k} ${k === 1 ? "linha" : "linhas"}`;
      if (IMG_RE.test(name)) return renderLiveImage(t, name, head);
      if (BIN_RE.test(name)) { t.panel.innerHTML = binNote(name) + head(`Arquivo`); return; }
      t.panel.innerHTML = `<p class="cv-empty" role="status">Abrindo o arquivo.</p>` + head(`Arquivo`);
      t.reqs = (t.reqs || 0) + 1; const ask = t.reqs;
      AD.core.file(projectId, t.path).then((r) => {
        if (dead || t.reqs !== ask || !t.panel.isConnected) return;
        const text = String((r && r.content) || ""), n = nlines(text);
        const note = r && r.truncated ? " · mostrando o começo (arquivo grande)" : "";
        t.panel.innerHTML = `<div data-code class="cv-codehost"></div>` + head(`Arquivo · <span data-lc>${cnt(n)}</span>${note}`);
        mountCode(t, t.panel.querySelector("[data-code]"), text, name, (i) => { const lc = t.panel.querySelector("[data-lc]"); if (lc) lc.textContent = cnt(i.lines) + (i.formatted ? " · formatado" : ""); });
      }, (err) => {
        if (dead || t.reqs !== ask || !t.panel.isConnected) return;
        /* 415: o núcleo só entrega texto; "Tentar de novo" não mudaria nada */
        if (err && (err.status === 415 || /bin[áa]rio/i.test(err.message || ""))) { t.panel.innerHTML = binNote(name) + head(`Arquivo`); return; }
        t.panel.innerHTML = `<div class="cv-ferr" role="alert"><p>${ico("warning", 16)}<span>Não consegui abrir este arquivo. ${esc(err && err.message || "")}</span></p><button class="cv-go" type="button" data-reload>Tentar de novo</button></div>` + head(`Arquivo`);
        const b = t.panel.querySelector("[data-reload]"); if (b) b.onclick = () => { if (t.code) { t.code.destroy(); t.code = null; } renderLiveFile(t, name, head); };
      });
    }
    /* imagem da pasta do projeto: vem da rota /asset do núcleo (core-link.js monta a URL com o token); cabe na aba, fundo neutro, nome, dimensões e tamanho */
    const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
    function binNote(name) {
      const ext = (name.split(".").pop() || "").toUpperCase();
      return `<div class="cv-bin" role="note"><p>${ico("file", 18)}<span><b>Sem pré-visualização para ${ext && ext !== name.toUpperCase() ? "arquivos " + esc(ext) : "este arquivo"}.</b> O Armes mostra aqui imagens e arquivos de texto. O arquivo continua na pasta do projeto.</span></p></div>`;
    }
    function renderLiveImage(t, name, head) {
      const B = AD.core && AD.core.boards, url = B && B.toUrl ? B.toUrl("armes-asset:" + projectId + "/" + t.path) : null;
      t.panel.innerHTML = `<div class="cv-imgwrap cv-imgwrap--live"><figure class="cv-img"><img alt="${esc(name)}" decoding="async"></figure></div>` + head(`Imagem <span data-dim></span>`);
      const img = t.panel.querySelector("img"), dim = t.panel.querySelector("[data-dim]");
      const fail = () => { const f = img.closest(".cv-imgwrap"); if (f) f.innerHTML = `<p class="cv-empty" role="alert">Não consegui carregar esta imagem.</p>`; };
      if (!url) return fail();
      t.reqs = (t.reqs || 0) + 1; const ask = t.reqs;
      fetch(url, { cache: "no-store" }).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then((b) => {
        if (dead || t.reqs !== ask || !img.isConnected) return;
        const obj = URL.createObjectURL(b);
        img.addEventListener("load", () => { if (dim) dim.textContent = `· ${img.naturalWidth}×${img.naturalHeight} px · ${kb(b.size)}`; URL.revokeObjectURL(obj); }, { once: true });
        img.addEventListener("error", () => { URL.revokeObjectURL(obj); fail(); }, { once: true });
        img.src = obj;
      }, () => { if (!dead && t.reqs === ask) fail(); });
    }
    /* texto de arquivo: visualizador com cor, números de linha, Copiar e Formatar (code-view.js); sem ele, o <pre> simples de antes */
    function mountCode(t, host, text, name, onInfo) {
      /* markdown: alterna "Código" e "Visualizar" (markdown.js, seguro); abre em Visualizar */
      const md = /\.(md|markdown)$/i.test(name) && g.ArmesMarkdown ? (s) => g.ArmesMarkdown.render(s) : null;
      if (g.ArmesCode) { t.code = g.ArmesCode.mount(host, { path: t.path, text, label: "Conteúdo de " + name, onInfo, render: md, view: md ? "preview" : "code" }); return; }
      host.innerHTML = `<pre class="cv-code${/\.(md|markdown|txt)$/i.test(name) ? " cv-code--wrap" : ""}" tabindex="0" aria-label="Conteúdo de ${esc(name)}"></pre>`;
      host.querySelector("pre").textContent = text;
    }

    /* Resumo: visão geral (plataformas, nível de verificação, autonomia, custo) + etapas + bancadas */
    function renderSummary(t) {
      const usd = (n) => "US$ " + (+n || 0).toFixed(AD.live && n > 0 && n < 0.01 ? 4 : 2).replace(".", ",");
      const NIVEIS = [
        ["economica", "Econômica", "Checagens essenciais e menor custo"],
        ["equilibrada", "Equilibrada", "Qualidade e custo balanceados"],
        ["forte", "Forte", "Conferência independente a cada tarefa"],
      ];
      /* a etapa que tem bancada (s.b) lê estado, passos e progresso da bancada: os dois lugares nunca se contradizem */
      const calcSteps = () => P.steps.map((s, i) => {
        const b = s.b && P.benches.find((x) => x.id === s.b), subs = b ? b.steps.map((q) => q.t) : (SUBS[s.n] || GENERIC);
        const done = b ? b.progress.done : s.s === "done" ? subs.length : s.s === "now" ? 2 : 0;
        return { i, n: s.n, s: stepState(s.s, b), b: b || null, subs, done };
      });
      const stLabel = (s) => (s.b ? bview(s.b)[1].toLowerCase() : ST_LBL[s.s]);
      const rowHTML = (list) => list.map((s) => `<li><button class="cv-step is-${s.s}" type="button" data-s="${s.i}" title="${esc(s.n)}" aria-label="${esc(s.n)}, ${stLabel(s)}"${s.s === "now" ? ' aria-current="step"' : ""} aria-expanded="false"><i>${s.s === "done" ? ico("check", 14) : ""}</i><span class="cv-step__full">${esc(s.n)}</span><span class="cv-step__short" aria-hidden="true">${esc(shortName(s.n))}</span></button></li>`).join("");
      let steps = calcSteps();
      const hid = uid("hs");
      t.panel.innerHTML = `<div class="cv-sum">
        <section class="cv-card cv-ov" aria-label="Visão geral do projeto" data-ov></section>
        <section class="cv-card cv-card--steps" aria-labelledby="${hid}"><h2 class="hz-sr cv-sr" id="${hid}">Etapas</h2><ol class="cv-steps" data-steps>${rowHTML(steps)}</ol>
          <div class="cv-stepcard" role="group" aria-label="Status da etapa" tabindex="-1" inert data-sc></div></section>
        <section class="cv-sec"><div class="cv-sechead"><h2>Bancadas${AD.live ? "" : ' <span class="tag tag--mock">mock</span>'}</h2>${AD.core && AD.core.addBench ? `<button class="cv-addb" type="button" data-addb aria-expanded="false" aria-controls="${hid}-add">${ico("plus", 16)}<span>Adicionar bancada</span></button>` : ""}</div>
          <div class="cv-addpick" id="${hid}-add" role="group" aria-label="Bancadas da biblioteca que servem para este projeto" hidden data-addpick></div><div class="cv-bgrid" data-bgrid></div></section></div>`;
      const ovEl = t.panel.querySelector("[data-ov]");
      const grid = t.panel.querySelector("[data-bgrid]"), stepsEl = t.panel.querySelector("[data-steps]");
      const sc = t.panel.querySelector("[data-sc]"), box = t.panel.querySelector(".cv-card--steps"); let opener = null, flip = null;
      const isOpen = () => sc.classList.contains("is-open");
      /* chat simples com níveis: a barra é a dos cinco níveis (P.nivel); nas bancadas e em núcleo antigo, a de verificação */
      const comNiveis = () => !!(P.modo === "conversa" && AD.core && AD.core.temNiveis && AD.core.temNiveis() && P.niveis && P.niveis.length);
      const nivelHTML = () => {
        const fora = P.niveis.filter((n) => !n.disponivel);
        return `<div class="cv-ov__ver">
            <span class="cv-ov__lbl">Nível</span>
            <div class="cv-vseg" role="group" aria-label="Nível do projeto no chat">${P.niveis.map((n) => `<button type="button" class="cv-vbtn" data-nv="${esc(n.id)}" aria-pressed="${P.nivel === n.id}" title="${esc(n.disponivel ? n.paraQue : n.motivo || "")}"${n.disponivel ? "" : " disabled"}>${esc(n.nome)}</button>`).join("")}</div>
          </div>${fora.length ? `<p class="cv-ov__fora">${fora.length === P.niveis.length ? "Nenhum nível pode ser escolhido ainda." : `Ainda não dá para escolher: ${fora.map((n) => esc(n.nome)).join(", ")}.`}</p>` : ""}`;
      };
      const overviewHTML = () => {
        const pm = AD.PLAT_MAP || {};
        const pls = Array.isArray(P.plataformas) ? P.plataformas : [];
        const platChips = pls.length
          ? pls.map((id) => `<span class="cv-chip">${ico((pm[id] && pm[id].icone) || "monitor", 13)}${esc((pm[id] && pm[id].curto) || id)}</span>`).join("")
          : '<span class="cv-chip is-muted">Plataformas a definir</span>';
        const dsChip = P.designSystemCompartilhado ? `<span class="cv-chip is-accent">${ico("sparkle", 13)}Design System compartilhado</span>` : "";
        const nv = P.verificacao || "equilibrada";
        const auto = P.autonomia || {};
        const openCards = (P.messages || []).filter((m) => m.ask && !m.ask.picked && m.ask.kind !== "menu").length;
        const filaQ = Array.isArray(P.filaPerguntas) ? P.filaPerguntas.length : 0;
        const supN = P.suposicoesNaoRevisadas || 0;
        const costTxt = P.cost && typeof P.cost.total === "number" ? usd(P.cost.total) : "US$ 0,00";
        const ciclo = P.ciclo || null;
        const faltaTxt = ciclo && Array.isArray(ciclo.faltas) && ciclo.faltas.length ? ciclo.faltas[0] : "";
        const cicloBar = ciclo && ciclo.rotulo
          ? `<div class="cv-ciclo${P.entregueEm ? " is-done" : ""}">
              <span class="cv-ciclo__st">${ico(P.entregueEm ? "check" : "sparkle", 13)}<span>Etapa: <b>${esc(ciclo.rotulo)}</b></span></span>
              ${faltaTxt ? `<span class="cv-ciclo__falta">${esc(faltaTxt)}</span>` : ""}
              ${AD.live && AD.core && AD.core.integracao && !P.entregueEm ? `<span class="cv-ciclo__acts">${!P.integracaoOk ? '<button type="button" class="cv-mini" data-ciclo-act="integracao">Integrar</button>' : ""}${P.integracaoOk && !P.revisaoFinalOk ? '<button type="button" class="cv-mini" data-ciclo-act="revisao-final">Revisão final</button>' : ""}<button type="button" class="cv-mini cv-mini--pri" data-ciclo-act="entrega">Conferir entrega</button></span>` : ""}
            </div>`
          : "";
        const autoBar = (auto.sigoPara || auto.pausado)
          ? `<div class="cv-auto${auto.pausado ? " is-paused" : ""}">
              <span class="cv-auto__tx">${ico(auto.pausado ? "pause" : "play", 14)}<span>${auto.pausado ? "Encadeamento automático pausado." : `Sigo para <b>${esc(auto.sigoPara)}</b>${auto.motivo ? " porque " + esc(auto.motivo) : ""}.`}</span></span>
              ${AD.live && AD.core && AD.core.pausarAutonomia ? `<button type="button" class="cv-mini" data-auto-toggle="${auto.pausado ? "0" : "1"}">${auto.pausado ? "Continuar" : "Pausar"}</button>` : ""}
            </div>`
          : "";
        return `<div class="cv-ov__row"><div class="cv-chips">${platChips}${dsChip}</div><span class="cv-ov__cost" title="Gasto acumulado do projeto">${esc(costTxt)}</span></div>
          ${cicloBar}
          ${autoBar}
          ${comNiveis() ? nivelHTML() : `<div class="cv-ov__ver">
            <span class="cv-ov__lbl">Verificação</span>
            <div class="cv-vseg" role="group" aria-label="Nível de verificação do projeto">${NIVEIS.map(([id, rot, desc]) => `<button type="button" class="cv-vbtn" data-ver="${id}" aria-pressed="${nv === id}" title="${esc(desc)}">${esc(rot)}</button>`).join("")}</div>
          </div>`}
          <div class="cv-ov__meta">
            <span>${openCards ? `<b>${openCards}</b> ${openCards === 1 ? "cartão aberto" : "cartões abertos"}${filaQ ? ` (+${filaQ} na fila)` : ""}` : "Sem cartões pendentes"}</span>
            <button type="button" class="cv-link" data-open-dec-btn>${supN ? `<b>${supN}</b> ${supN === 1 ? "suposição não revisada" : "suposições não revisadas"}` : "Ver decisões e suposições"}</button>
          </div>`;
      };
      const cardHTML = (s) => {
        const b = s.b, done = b ? b.progress.done : s.done, total = b ? b.steps.length : s.subs.length, p = pct(done, total), next = b ? b.steps.findIndex((q) => !q.done) : done;
        const st = b ? bview(b) : s.s === "done" ? ["done", "Concluída"] : s.s === "now" ? ["running", "Rodando"] : ["draft", "Parada"];
        const txt = `${done} de ${total} ${total === 1 ? "passo" : "passos"}`;
        return `<h3>${esc(s.n)} ${pill(st[0], st[1])}</h3>${ticks(p, "Progresso de " + s.n, txt)}<span class="cv-prog"><span><b>${done}</b> de ${total} ${total === 1 ? "passo" : "passos"}</span><span>${p}%</span></span><ul class="cv-subs">${s.subs.map((q, k) => { const dn = b && b.steps[k] ? b.steps[k].done : k < done, nx = b ? k === next : k === done; return `<li class="${dn ? "is-done" : nx ? "is-next" : ""}"><i>${dn ? ico("check", 12) : ""}</i><span>${esc(q)}${sr(dn ? ", feito" : nx ? ", próximo" : ", falta")}</span></li>`; }).join("")}</ul>${b ? `<button class="cv-go" type="button" data-b="${b.id}">Abrir bancada</button>` : ""}`;
      };
      t.refresh = () => {
        P = AD.get(projectId) || P; steps = calcSteps();
        ovEl.innerHTML = overviewHTML();
        grid.innerHTML = P.benches.length ? P.benches.map(benchCard).join("") : '<p class="cv-empty">Nenhuma bancada ainda.</p>';
        /* a linha de etapas e o cartão aberto acompanham o dado novo (mantém o foco e o cartão onde estavam) */
        const idx = opener ? +opener.dataset.s : -1, fi = stepsEl.contains(document.activeElement) ? document.activeElement.dataset.s : null;
        stepsEl.innerHTML = rowHTML(steps);
        opener = idx >= 0 ? stepsEl.querySelector(`.cv-step[data-s="${idx}"]`) : null;
        if (isOpen() && steps[idx]) { sc.innerHTML = cardHTML(steps[idx]); stepsEl.querySelectorAll(".cv-step").forEach((x) => x.setAttribute("aria-expanded", +x.dataset.s === idx)); }
        if (fi != null) { const f = stepsEl.querySelector(`.cv-step[data-s="${fi}"]`); if (f) f.focus({ preventScroll: true }); }
        syncTools();
      };
      t.refresh();
      ovEl.addEventListener("click", (e) => {
        const nb = e.target.closest("[data-nv]");
        if (nb) {
          const id = nb.dataset.nv, fim = () => { if (dead) return; t.refresh(); const b = ovEl.querySelector(`[data-nv="${id}"]`); if (b) b.focus({ preventScroll: true }); };
          if (id !== P.nivel) AD.core.setNivel(projectId, id).then(fim, (err) => { fim(); if (g.Hz && g.Hz.toast) g.Hz.toast(esc((err && err.message) || "Não consegui trocar o nível.")); });
          return;
        }
        const vb = e.target.closest("[data-ver]");
        if (vb && AD.live && AD.core && AD.core.setVerificacao) {
          vb.disabled = true;
          AD.core.setVerificacao(projectId, vb.dataset.ver).then(() => { if (!dead) t.refresh(); }, (err) => { vb.disabled = false; if (g.Hz && g.Hz.toast) g.Hz.toast((err && err.message) || "Não consegui trocar o nível de verificação."); });
          return;
        }
        const ab = e.target.closest("[data-auto-toggle]");
        if (ab && AD.live && AD.core && AD.core.pausarAutonomia) {
          ab.disabled = true;
          AD.core.pausarAutonomia(projectId, ab.dataset.autoToggle === "1").then(() => { if (!dead) t.refresh(); }, (err) => { ab.disabled = false; if (g.Hz && g.Hz.toast) g.Hz.toast((err && err.message) || "Não consegui atualizar o encadeamento."); });
          return;
        }
        const ca = e.target.closest("[data-ciclo-act]");
        if (ca && AD.live && AD.core) {
          const act = ca.dataset.cicloAct;
          ca.disabled = true;
          const pAct = act === "integracao" ? AD.core.integracao(projectId)
            : act === "revisao-final" ? AD.core.revisaoFinal(projectId)
            : AD.core.entrega(projectId, { abrirCartao: true });
          pAct.then(() => { if (!dead) t.refresh(); }, (err) => { ca.disabled = false; if (g.Hz && g.Hz.toast) g.Hz.toast((err && err.message) || "Não consegui executar esta etapa."); });
          return;
        }
        if (e.target.closest("[data-open-dec-btn]")) { openDecisions(true); }
      });
      /* fechar clicando fora do cartão (em qualquer lugar do app) */
      const outside = (e) => { if (!e.target.closest(".cv-stepcard, .cv-step")) closeSc(false); };
      const closeSc = (refocus) => {
        const was = isOpen(); sc.classList.remove("is-open"); sc.inert = true; document.removeEventListener("pointerdown", outside, true);
        t.panel.querySelectorAll(".cv-step").forEach((x) => x.setAttribute("aria-expanded", "false"));
        if (was && refocus && opener) opener.focus();
      };
      t.closeSc = closeSc; cleanups.push(() => document.removeEventListener("pointerdown", outside, true));
      const openSc = (i) => {
        P = AD.get(projectId) || P; steps = calcSteps();   // estado de agora, não o de quando a aba foi montada
        const s = steps[i], was = isOpen();
        /* trocou de etapa com o cartão aberto: lê onde ele está (já com um deslize em curso) antes de mexer */
        const prev = was ? sc.getBoundingClientRect().left : 0;
        if (flip) { flip.cancel(); flip = null; }
        sc.setAttribute("aria-label", "Status: " + s.n);
        sc.innerHTML = cardHTML(s);
        opener = t.panel.querySelector(`.cv-step[data-s="${i}"]`);
        const bx = box.getBoundingClientRect(), r = opener.getBoundingClientRect(), w = Math.min(340, bx.width - 16);
        sc.style.left = Math.max(8, Math.min(r.left - bx.left + r.width / 2 - w / 2, bx.width - w - 8)) + "px";
        sc.classList.add("is-open"); sc.inert = false;
        /* FLIP em translateX: o cartão desliza da posição antiga para a nova; o conteúdo troca na hora, sem baixar a opacidade */
        if (was && !reduce()) { const dx = prev - sc.getBoundingClientRect().left; if (Math.abs(dx) > 1) flip = sc.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 200, easing: EASE }); }
        t.panel.querySelectorAll(".cv-step").forEach((x) => x.setAttribute("aria-expanded", +x.dataset.s === i));
        document.addEventListener("pointerdown", outside, true);
        sc.focus({ preventScroll: true });
      };
      stepsEl.addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (!b) return; const open = b.getAttribute("aria-expanded") === "true"; open ? closeSc(true) : openSc(+b.dataset.s); });
      stepsEl.addEventListener("keydown", (e) => {
        const list = [...stepsEl.querySelectorAll(".cv-step")], at = list.indexOf(document.activeElement); if (at < 0) return;
        const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: list.length - 1 }[e.key]; if (to == null) return;
        e.preventDefault(); list[Math.max(0, Math.min(list.length - 1, to))].focus();
      });
      t.panel.addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen()) { e.stopPropagation(); closeSc(true); } });
      t.panel.addEventListener("click", (e) => {
        const re = e.target.closest("[data-reativar]");
        if (re && AD.live && AD.core && AD.core.reativarBancada) {
          e.stopPropagation();
          re.disabled = true;
          AD.core.reativarBancada(projectId, re.dataset.reativar).then(() => { if (!dead) t.refresh(); }, (err) => { re.disabled = false; if (g.Hz && g.Hz.toast) g.Hz.toast((err && err.message) || "Não consegui reativar a bancada."); });
          return;
        }
        const go = e.target.closest("[data-b]"); if (go) openBench(go.dataset.b, true);
      });
      /* Adicionar bancada: lista as definições da biblioteca que servem para o tipo do projeto e ainda não estão nele.
         O núcleo confere de novo (POST /api/projects/:id/benches: 422 se o tipo não bate, 409 se já existe). */
      const addBtn = t.panel.querySelector("[data-addb]"), pick = t.panel.querySelector("[data-addpick]");
      if (addBtn) {
        const closePick = (refocus) => { pick.hidden = true; addBtn.setAttribute("aria-expanded", "false"); if (refocus) addBtn.focus(); };
        const say = (txt, err) => { pick.innerHTML = `<p class="cv-addpick__msg${err ? " is-err" : ""}" role="${err ? "alert" : "status"}">${esc(txt)}</p>`; };
        addBtn.addEventListener("click", async () => {
          if (!pick.hidden) return closePick(false);
          pick.hidden = false; addBtn.setAttribute("aria-expanded", "true"); say("Lendo a biblioteca de bancadas…");
          try {
            const lib = await AD.core.library(); P = AD.get(projectId) || P;
            const have = new Set(P.benches.map((b) => b.id));
            const list = (lib.bancadas || []).filter((d) => !have.has(d.id) && (!d.tipos || !d.tipos.length || !P.kind || d.tipos.includes(P.kind)));
            if (!list.length) return say("Nenhuma outra bancada da biblioteca serve para este tipo de projeto.");
            pick.innerHTML = list.map((d) => `<button type="button" class="cv-addpick__it" data-addid="${esc(d.id)}"><span class="cv-bsec__ico">${ico(d.icone || "bench", 18)}</span><span><b>${esc(d.nome)}</b>${d.descricao ? `<small>${esc(d.descricao)}</small>` : ""}</span></button>`).join("");
            pick.querySelector("button").focus();
          } catch (err) { say((err && err.message) || "Não consegui ler a biblioteca.", true); }
        });
        pick.addEventListener("click", async (e) => {
          const it = e.target.closest("[data-addid]"); if (!it) return;
          pick.querySelectorAll("button").forEach((b) => { b.disabled = true; });
          try { await AD.core.addBench(projectId, it.dataset.addid); closePick(true); t.refresh(); }
          catch (err) { say((err && err.message) || "Não consegui adicionar a bancada.", true); }
        });
        pick.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); closePick(true); } });
      }
    }

    /* descoberta em fases: "Fase atual: Design system · tarefa · esperando você" (b.fase vem do núcleo) */
    function faseLine(b) {
      const f = b.fase; if (!f || !f.nome) return "";
      const ps = f.passo, bits = [];
      if (ps && ps.tarefa) bits.push("tarefa: " + ps.tarefa);
      if (ps && ps.tipo === "verificar") bits.push("verificador revisando");
      else if (ps && ps.rodada) bits.push("correção " + ps.rodada + " de 2");
      if (b.state === "waiting") bits.push("esperando você");
      return `<span class="cv-fase">${ico("list", 14)}<span>Fase atual: <b>${esc(f.nome)}</b>${bits.length ? " · " + esc(bits.join(" · ")) : ""}</span></span>`;
    }
    function benchCard(b) {
      const [d, n] = [b.progress.done, b.progress.total], st = bview(b), k = b.agents.length;
      if (b.state === "nao_se_aplica") {
        return `<div class="cv-bsec is-na"><div class="cv-bsec__head"><span class="cv-bsec__ico">${ico(b.icon, 20)}</span><span class="cv-bsec__ttl"><b>${esc(b.name)}</b>${pill(st[0], st[1])}</span>${AD.live && AD.core && AD.core.reativarBancada ? `<button type="button" class="cv-mini" data-reativar="${esc(b.id)}">Reativar</button>` : ""}</div>${b.motivoNaoSeAplica ? `<p class="cv-na-why">${esc(b.motivoNaoSeAplica)}</p>` : ""}</div>`;
      }
      const evLine = b.ultimaEvidencia ? `<span class="cv-ev">${ico("check", 12)}<span>${esc(b.ultimaEvidencia)}</span></span>` : "";
      const waitChip = b.esperandoContrato
        ? `<span class="cv-wait is-contract">${ico("clock", 12)}<span>${esc(b.esperandoContrato.rotulo)}</span></span>`
        : b.naFila
          ? `<span class="cv-wait is-queue">${ico("clock", 12)}<span>${esc(b.naFila.motivo)}</span></span>`
          : (Array.isArray(b.desatualizadaPor) && b.desatualizadaPor.length)
            ? `<span class="cv-wait is-stale">${ico("warning", 12)}<span>Contrato atualizado — precisa revisar</span></span>`
            : "";
      const label = `${b.name}, ${st[1].toLowerCase()}, ${d} de ${n} ${n === 1 ? "passo" : "passos"}, ${k} ${k === 1 ? "agente" : "agentes"}${k ? ": " + b.agents.map((a) => a.task + " " + (ACT[agentState(a, b)] || ACT.waiting)[2]).join("; ") : ""}`;
      /* nome e pílula dividem o espaço: lado a lado quando cabe, empilhados (nome inteiro, sem reticências) quando o cartão é estreito */
      return `<button class="cv-bsec" type="button" data-b="${b.id}" aria-label="${esc(label)}"><span class="cv-bsec__head"><span class="cv-bsec__ico">${ico(b.icon, 20)}</span><span class="cv-bsec__ttl"><b>${esc(b.name)}</b>${pill(st[0], st[1])}</span><span class="cv-go-ico">${ico("chevron-right", 16)}</span></span>${faseLine(b)}${waitChip}${b.state === "waiting" && !b.naFila && !b.esperandoContrato ? `<span class="cv-bsec__ask">${ico("chat", 14)}1 pergunta pendente</span>` : ""}${evLine}${ticks(pct(d, n), "Progresso de " + b.name, d + " de " + n + " " + (n === 1 ? "passo" : "passos"))}<span class="cv-prog"><span><b>${d}</b> de ${n} ${n === 1 ? "passo" : "passos"}</span><span class="cv-agrow"><span>${k} ${k === 1 ? "agente" : "agentes"}</span>${b.agents.map((a) => agb(a, b)).join("")}</span></span></button>`;
    }

    /* Decisões e Suposições do projeto (CONT-03 + DESC-04) */
    function renderDecisions(t) {
      let filtro = "todas";
      let adding = false;
      const TIPO_LBL = { decisao: "Decisão", suposicao: "Suposição", termo: "Termo", exclusao: "Fora do escopo", restricao: "Restrição" };
      const ST_DEC = { ativa: ["done", "Ativa"], precisa_confirmar: ["waiting", "Precisa confirmar"], rejeitada: ["error", "Rejeitada"], substituida: ["skipped", "Substituída"] };

      function draw() {
        P = AD.get(projectId) || P;
        const todos = Array.isArray(P.registrosDecisao) ? P.registrosDecisao : [];
        const naoRev = todos.filter((d) => (d.status === "ativa" || d.status === "precisa_confirmar") && !d.revisada && (d.tipo === "suposicao" || d.status === "precisa_confirmar"));
        const lista = todos.filter((d) => {
          if (filtro === "nao_revisadas") return (d.status === "ativa" || d.status === "precisa_confirmar") && !d.revisada && (d.tipo === "suposicao" || d.status === "precisa_confirmar");
          if (filtro === "decisao") return d.tipo === "decisao";
          if (filtro === "suposicao") return d.tipo === "suposicao";
          if (filtro === "restricao") return d.tipo === "restricao" || d.tipo === "exclusao" || d.tipo === "termo";
          return true;
        });
        const filtros = [
          ["todas", `Todas (${todos.length})`],
          ["nao_revisadas", `Não revisadas (${naoRev.length})`],
          ["decisao", "Decisões"],
          ["suposicao", "Suposições"],
          ["restricao", "Restrições e termos"],
        ];
        const addForm = adding
          ? `<form class="cv-decform" data-dec-form>
              <div class="cv-decform__row">
                <input type="text" class="cv-in" name="tema" placeholder="Tema (ex.: autenticacao, plataformas, estilo)" required maxlength="60">
                <select class="cv-in" name="tipo" aria-label="Tipo do registro"><option value="decisao">Decisão</option><option value="restricao">Restrição</option><option value="exclusao">Fora do escopo</option><option value="termo">Termo</option></select>
              </div>
              <textarea class="cv-in" name="texto" rows="2" placeholder="Descreva a decisão ou regra do projeto…" required maxlength="1000"></textarea>
              <div class="cv-decform__acts"><button type="submit" class="cv-mini cv-mini--pri">Registrar</button><button type="button" class="cv-mini" data-dec-cancel>Cancelar</button></div>
            </form>`
          : "";
        const itemHtml = (d) => {
          const st = ST_DEC[d.status] || ["draft", d.status || "Ativa"];
          const tags = [];
          if (d.mudaProduto) tags.push('<span class="cv-dtag is-hi">muda o produto</span>');
          if (d.custoSeErrado === "alto") tags.push('<span class="cv-dtag is-warn">custo alto se errado</span>');
          if (d.bancada) tags.push(`<span class="cv-dtag">${esc(d.bancada)}</span>`);
          const precisaAcao = (d.status === "precisa_confirmar") || (d.tipo === "suposicao" && d.status === "ativa" && !d.revisada);
          return `<li class="cv-decit${d.status === "rejeitada" || d.status === "substituida" ? " is-dim" : ""}">
            <div class="cv-decit__top">
              <span class="cv-decit__id">${esc(d.id || "")}</span>
              <span class="cv-decit__tipo">${esc(TIPO_LBL[d.tipo] || d.tipo)}</span>
              <span class="cv-decit__tema">${esc(d.tema || "geral")}</span>
              ${pill(st[0], st[1])}
            </div>
            <p class="cv-decit__tx">${esc(d.texto || "")}</p>
            ${d.porque ? `<p class="cv-decit__why">Motivo: ${esc(d.porque)}</p>` : ""}
            ${tags.length ? `<div class="cv-decit__tags">${tags.join("")}</div>` : ""}
            ${precisaAcao && AD.live && AD.core && AD.core.atualizarDecisao ? `<div class="cv-decit__acts"><button type="button" class="cv-mini cv-mini--pri" data-dec-ok="${esc(d.id)}">Confirmar</button><button type="button" class="cv-mini" data-dec-no="${esc(d.id)}">Rejeitar</button></div>` : ""}
          </li>`;
        };
        t.panel.innerHTML = `<div class="cv-decs">
          <div class="cv-sechead"><h2>Decisões e suposições</h2>${AD.live && AD.core && AD.core.registrarDecisao ? `<button type="button" class="cv-mini" data-dec-add>${ico("plus", 14)}<span>Nova decisão</span></button>` : ""}</div>
          <div class="cv-dfilt" role="group" aria-label="Filtrar decisões">${filtros.map(([k, l]) => `<button type="button" class="cv-fbtn" data-df="${k}" aria-pressed="${filtro === k}">${esc(l)}</button>`).join("")}</div>
          ${addForm}
          ${lista.length ? `<ul class="cv-declist">${lista.map(itemHtml).join("")}</ul>` : '<p class="cv-empty">Nenhum registro neste filtro ainda.</p>'}
        </div>`;
      }

      t.refresh = () => {
        draw();
        syncTools();
      };
      t.panel.addEventListener("click", (e) => {
        const fb = e.target.closest("[data-df]");
        if (fb) { filtro = fb.dataset.df; draw(); return; }
        if (e.target.closest("[data-dec-add]")) { adding = !adding; draw(); return; }
        if (e.target.closest("[data-dec-cancel]")) { adding = false; draw(); return; }
        const ok = e.target.closest("[data-dec-ok]");
        if (ok && AD.core && AD.core.atualizarDecisao) {
          ok.disabled = true;
          AD.core.atualizarDecisao(projectId, ok.dataset.decOk, { status: "ativa", revisada: true }).then(() => { if (!dead) draw(); }, (err) => { ok.disabled = false; if (g.Hz && g.Hz.toast) g.Hz.toast((err && err.message) || "Não consegui confirmar."); });
          return;
        }
        const no = e.target.closest("[data-dec-no]");
        if (no && AD.core && AD.core.atualizarDecisao) {
          no.disabled = true;
          AD.core.atualizarDecisao(projectId, no.dataset.decNo, { status: "rejeitada", revisada: true }).then(() => { if (!dead) draw(); }, (err) => { no.disabled = false; if (g.Hz && g.Hz.toast) g.Hz.toast((err && err.message) || "Não consegui rejeitar."); });
        }
      });
      t.panel.addEventListener("submit", (e) => {
        const form = e.target.closest("[data-dec-form]");
        if (!form || !AD.core || !AD.core.registrarDecisao) return;
        e.preventDefault();
        const fd = new FormData(form);
        const tema = String(fd.get("tema") || "").trim(), texto = String(fd.get("texto") || "").trim(), tipo = String(fd.get("tipo") || "decisao");
        if (!tema || !texto) return;
        AD.core.registrarDecisao(projectId, { tema, texto, tipo }).then(() => { adding = false; if (!dead) draw(); }, (err) => { if (g.Hz && g.Hz.toast) g.Hz.toast((err && err.message) || "Não consegui registrar a decisão."); });
      });

      draw();
      if (AD.live && AD.core && AD.core.decisoes) {
        AD.core.decisoes(projectId).then(() => { if (!dead) t.refresh(); }).catch(() => {});
      }
    }

    /* Painel Git do projeto (git-view.js) */
    function renderGit(t) {
      if (g.GitView && typeof g.GitView.mount === "function") {
        t.git = g.GitView.mount(t.panel, { projectId });
      } else {
        t.panel.innerHTML = '<p class="cv-empty">O painel Git ainda não está disponível.</p>';
      }
    }

    /* Bancada: sub-abas */
    const SUBTABS = [["plan", "Plano"], ["art", "Artefatos"], ["files", "Arquivos"], ["dec", "Decisões"], ["ag", "Agentes"], ["dg", "Diagramas"], ["cfg", "Configurar"]];
    function renderBench(t, animate) {
      P = AD.get(projectId) || P;
      const b = P.benches.find((x) => x.id === t.benchId); if (!b) return;
      t.sub = t.sub || "plan";
      const st = bview(b), p = pct(b.progress.done, b.progress.total);
      if (!t.panel.querySelector(".cv-bench")) {
        t.panel.innerHTML = `<div class="cv-bench"><header class="cv-phead" data-bh></header>
          <div class="cv-subtabs" role="tablist" aria-label="Áreas da bancada ${esc(b.name)}">${SUBTABS.map(([k, l]) => `<button type="button" role="tab" data-sub="${k}" id="${uid("st")}"><span>${l}</span></button>`).join("")}</div>
          <div class="cv-subpanel" role="tabpanel" tabindex="-1" data-sp></div></div>`;
        const bar = t.panel.querySelector(".cv-subtabs");
        const pick = (k, focus) => { t.sub = k; renderBench(t, true); save(); if (focus) bar.querySelector(`[data-sub="${k}"]`).focus(); };
        bar.addEventListener("click", (e) => { const x = e.target.closest("[data-sub]"); if (x) pick(x.dataset.sub); });
        bar.addEventListener("keydown", (e) => {
          const keys = SUBTABS.map((s) => s[0]), at = keys.indexOf(t.sub);
          const to = { ArrowRight: (at + 1) % keys.length, ArrowLeft: (at - 1 + keys.length) % keys.length, Home: 0, End: keys.length - 1 }[e.key];
          if (to == null) return; e.preventDefault(); pick(keys[to], true);
        });
        t.panel.addEventListener("click", (e) => {
          const del = e.target.closest("[data-rmb]");
          if (del) {
            if (!del.dataset.sure) { del.dataset.sure = "1"; del.classList.add("is-sure"); del.title = "Clique de novo para tirar"; del.setAttribute("aria-label", "Confirmar: tirar a bancada do projeto"); setTimeout(() => { if (del.isConnected) { delete del.dataset.sure; del.classList.remove("is-sure"); del.title = "Tirar do projeto"; } }, 4000); return; }
            del.disabled = true;
            AD.core.removeBench(projectId, t.benchId).then(() => { closeTab(t.id); }).catch((err) => { del.disabled = false; delete del.dataset.sure; del.classList.remove("is-sure"); if (g.Hz && g.Hz.toast) g.Hz.toast((err && err.message) || "Não consegui tirar a bancada."); });
            return;
          }
          if (e.target.closest("[data-cfgb]")) { pick("cfg", false); const sp = t.panel.querySelector("[data-sp]"); if (sp) sp.focus({ preventScroll: true }); return; }
          const f = e.target.closest("[data-file]"); if (f) { openFile(f.dataset.file, true); return; }
          const ar = e.target.closest("[data-art]"); if (ar) { openArtefato(ar.dataset.art, true); return; }
          const d = e.target.closest("[data-dgm]"); if (d) openDiagram(d.dataset.dgm, true);
        });
        t.refresh = () => renderBench(t);
      }
      const runFocus = AD.live && document.activeElement && t.panel.contains(document.activeElement) && document.activeElement.matches("[data-run]");
      t.panel.querySelector("[data-bh]").innerHTML = `<span class="cv-bsec__ico">${ico(b.icon, 20)}</span><div><div class="cv-phead__t"><h2>${esc(b.name)}</h2>${AD.live ? `<button class="cv-cfgb" type="button" data-cfgb aria-label="Configurar a bancada ${esc(b.name)}" title="Configurar a bancada">${ico("settings", 18)}</button>${AD.core && AD.core.removeBench ? `<button class="cv-cfgb cv-cfgb--rm" type="button" data-rmb aria-label="Tirar a bancada ${esc(b.name)} do projeto" title="Tirar do projeto">${ico("trash", 18)}</button>` : ""}` : ""}</div><small>${b.progress.done} de ${b.progress.total} ${b.progress.total === 1 ? "passo" : "passos"}</small></div>${pill(st[0], st[1])}${AD.live ? runHTML(b, t) : ""}`;
      if (AD.live) wireRun(b, t);
      if (runFocus) { const r = t.panel.querySelector("[data-run]"); (r && !r.disabled ? r : t.panel.querySelector("[data-sp]")).focus({ preventScroll: true }); }   // o botão foi redesenhado: o foco não cai no <body>
      t.panel.querySelectorAll("[data-sub]").forEach((x) => { const on = x.dataset.sub === t.sub; x.setAttribute("aria-selected", on); x.tabIndex = on ? 0 : -1; });
      const sp = t.panel.querySelector("[data-sp]");
      const act = t.panel.querySelector(`[data-sub="${t.sub}"]`); if (act) sp.setAttribute("aria-labelledby", act.id);
      let h = "";
      /* Configurar (bench-config.js): monta uma vez e fica (tem formulário); os eventos da bancada não o redesenham */
      if (t.sub === "cfg") {
        if (!t.embed || t.embed.benchId !== b.id || !sp.contains(t.embed.el)) { if (t.embed) t.embed.destroy(); sp.innerHTML = ""; const box = document.createElement("div"); sp.appendChild(box); t.embed = g.BenchConfig ? g.BenchConfig.mount(box, { projectId, benchId: b.id, proposalId: t.proposalId }) : null; t.proposalId = null; }
        else if (t.proposalId) { t.embed.focusProposal(t.proposalId); t.proposalId = null; }
        if (animate && !reduce()) sp.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: EASE });
        return;
      }
      if (t.embed) { t.embed.destroy(); t.embed = null; }
      if (t.sub === "plan" && AD.live && !b.steps.length) {
        h = `<p class="cv-empty">${b.definida === false ? "Esta bancada ainda não tem etapas: falta a definição dela na biblioteca do Armes." : "Esta bancada ainda não tem etapas."}</p>`;
      } else if (t.sub === "plan") {
        const next = b.steps.findIndex((s) => !s.done);
        h = `<div class="cv-card">${faseLine(b)}${ticks(p, "Progresso de " + b.name, b.progress.done + " de " + b.progress.total + " passos")}<span class="cv-prog"><span><b>${b.progress.done}</b> feitos · <b>${b.progress.total - b.progress.done}</b> faltam</span><span>${p}%</span></span>
          <ul class="cv-subs">${b.steps.map((s, k) => `<li class="${s.done ? "is-done" : k === next ? "is-next" : ""}"><i>${s.done ? ico("check", 12) : ""}</i><span>${esc(s.t)}${sr(s.done ? ", feito" : k === next ? ", próximo" : ", falta")}</span></li>`).join("")}</ul></div>`;
      } else if (t.sub === "art") {
        /* artefatos que a bancada apresentou: o mais recente primeiro; clicar reabre no painel (também depois de fechar a aba) */
        const quando = (ms) => { try { return new Date(+ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; } };
        const arts = ((P && P.artefatos) || []).filter((a) => a.benchId === b.id).sort((x, y) => (+y.atualizadoEm || 0) - (+x.atualizadoEm || 0));
        h = arts.length ? `<ul class="cv-list">${arts.map((a) => `<li><button type="button" data-art="${esc(a.id)}"><span aria-hidden="true">${ico("monitor", 18)}</span><span class="cv-list__t">${esc(a.titulo || a.id)}<small>Versão ${+a.versao || 1}${a.atualizadoEm ? " · " + quando(a.atualizadoEm) : ""}</small></span><span class="cv-go-ico">${ico("chevron-right", 16)}</span></button></li>`).join("")}</ul>` : '<p class="cv-empty">Esta bancada ainda não apresentou nenhum artefato.</p>';
      } else if (t.sub === "files") {
        h = b.files.length ? `<ul class="cv-list">${b.files.map((f) => `<li><button type="button" data-file="${esc(f)}"><span aria-hidden="true">${fico(f, 18)}</span><span class="cv-list__t">${esc(f)}</span><span class="cv-go-ico">${ico("chevron-right", 16)}</span></button></li>`).join("")}</ul>` : '<p class="cv-empty">Esta bancada ainda não gerou arquivos.</p>';
      } else if (t.sub === "dec") {
        const pend = b.state === "waiting" ? `<li class="cv-qa cv-qa--open"><span class="cv-qa__q">${ico("chat", 14)}Pergunta pendente</span><span>Responda no chat para a bancada continuar.</span></li>` : "";
        h = (b.decisions.length || pend) ? `<ul class="cv-qalist">${pend}${b.decisions.map((d) => `<li class="cv-qa"><span class="cv-qa__q">${esc(d.q)}</span><span class="cv-qa__a">${ico("check", 14)}${esc(d.a)}</span></li>`).join("")}</ul>` : '<p class="cv-empty">Nenhuma decisão registrada nesta bancada.</p>';
      } else if (t.sub === "ag") {
        if (AD.live) {   // modo real: o custo da bancada está no topo (Custo por bancada); aqui só quem trabalha e no quê
          h = b.agents.length ? `<ul class="cv-agents">${b.agents.map((a) => { const s = ACT[agentState(a, b)] || ACT.waiting; return `<li class="cv-agent">${agb(a, b, 40)}<div><b>${esc(a.task || "Agente")}</b><small>${ico(s[0], 12)}${s[2]}</small></div></li>`; }).join("")}</ul>` : '<p class="cv-empty">Nenhum agente nesta bancada agora. Inicie a bancada para um agente começar.</p>';
        } else
        h = b.agents.length ? `<ul class="cv-agents">${b.agents.map((a, i) => { const s = ACT[agentState(a, b)] || ACT.waiting, tk = 12 + i * 9 + b.progress.done * 4; return `<li class="cv-agent">${agb(a, b, 40)}<div><b>${esc(a.task)}</b><small>${ico(s[0], 12)}${s[2]}</small></div><span class="cv-num">${tk} mil · US$ ${(tk * 0.0085).toFixed(2).replace(".", ",")}</span></li>`; }).join("")}</ul><p class="cv-note">Tokens e custo de exemplo <span class="tag tag--mock">mock</span></p>` : '<p class="cv-empty">Nenhum agente nesta bancada agora.</p>';
      } else {
        h = b.diagrams.length ? `<ul class="cv-list">${b.diagrams.map((d) => `<li><button type="button" data-dgm="${esc(d.id)}"><span aria-hidden="true">${ico("layout", 18)}</span><span class="cv-list__t">${esc(d.title)}<small>${KIND_LBL[d.kind] || "Diagrama"}</small></span><span class="cv-go-ico">${ico("chevron-right", 16)}</span></button></li>`).join("")}</ul>` : '<p class="cv-empty">Nenhum diagrama nesta bancada. Peça um à IA no chat.</p>';
      }
      const fa = sp.contains(document.activeElement) ? document.activeElement : null, fk = fa && (fa.dataset.file ? ["data-file", fa.dataset.file] : fa.dataset.art ? ["data-art", fa.dataset.art] : fa.dataset.dgm ? ["data-dgm", fa.dataset.dgm] : null);
      sp.innerHTML = h;
      if (fk) { const n = sp.querySelector(`[${fk[0]}="${CSS.escape(fk[1])}"]`); (n || sp).focus({ preventScroll: true }); } else if (fa) sp.focus({ preventScroll: true });
      /* trocou de sub-aba: o conteúdo novo entra com a mesma animação curta dos painéis */
      if (animate && !reduce()) sp.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: EASE });
    }

    /* modo real: iniciar a bancada (POST /benches/:bid/start). Sem definição na biblioteca do núcleo, o botão explica por que não dá. */
    function runHTML(b, t) {
      const busy = b.state === "running" || b.state === "waiting" || t.starting;
      const label = t.starting ? "Iniciando" : b.state === "running" ? "Rodando" : b.state === "waiting" ? "Esperando você" : b.state === "done" ? "Rodar de novo" : "Iniciar bancada";
      const why = b.definida === false ? "Esta bancada ainda não tem definição na biblioteca do Armes, então não dá para iniciar." : "";
      const err = t.startErr ? `<p class="cv-runerr" role="alert">${ico("warning", 14)}<span>${esc(t.startErr)}</span></p>` : "";
      return `<div class="cv-run"><button class="cv-go cv-run__b" type="button" data-run${busy || why ? " disabled" : ""}${why ? ` aria-describedby="${t.panel.id}-why"` : ""}>${ico(busy ? "clock" : "play", 14)}<span>${label}</span></button>${why ? `<span class="cv-run__why" id="${t.panel.id}-why">${why}</span>` : ""}${err}</div>`;
    }
    function wireRun(b, t) {
      const btn = t.panel.querySelector("[data-run]"); if (!btn) return;
      btn.onclick = () => {
        if (btn.disabled) return;
        t.starting = true; t.startErr = null; renderBench(t);
        AD.core.startBench(projectId, b.id).then(() => { t.starting = false; if (!dead) renderBench(t); },
          (err) => { t.starting = false; t.startErr = (err && err.message) || "Não consegui iniciar a bancada."; if (!dead) { renderBench(t); const r = t.panel.querySelector("[data-run]"); if (r) r.focus({ preventScroll: true }); } });
      };
    }

    /* ── abrir abas ── */
    function openBench(id, activate) {
      const b = P.benches.find((x) => x.id === id); if (!b) return null;
      return addTab({ id: "b:" + id, kind: "bench", title: b.name, icon: b.icon, closable: true, benchId: id }, activate !== false);
    }
    function openDiagram(did, activate) {
      const d = AD.allDiagrams(projectId).find((x) => x.id === did); if (!d) return null;
      return addTab({ id: "d:" + did, kind: "diagram", title: d.title, icon: "layout", closable: true, diagram: d, benchId: d.benchId }, activate !== false);
    }
    function openArtefato(aid, activate, ref) {
      const a = ref || ((P && P.artefatos) || []).find((x) => x.id === aid); if (!a) return null;
      const art = Object.assign({ projectId }, a);
      if (AD.artefatoVisto) AD.artefatoVisto(projectId, art);   // aberto (sozinho ou por você): sai da fila
      return addTab({ id: "a:" + aid, kind: "artefato", title: art.titulo || "Artefato", icon: "monitor", closable: true, artefato: art, benchId: art.benchId }, activate !== false);
    }
    function openFile(path, activate) {
      return addTab({ id: "f:" + path, kind: "file", title: path.split("/").pop(), icon: imageOf(path) ? "image" : "file", closable: true, path }, activate !== false);
    }
    function openSummary(activate) { return addTab({ id: "summary", kind: "summary", title: "Resumo", icon: "project", closable: true }, activate !== false); }
    function openDecisions(activate) { return addTab({ id: "decisions", kind: "decisions", title: "Decisões", icon: "list", closable: true }, activate !== false); }
    function openTree(activate) { return addTab({ id: "tree", kind: "tree", title: "Arquivos", icon: "folder", closable: true }, activate !== false); }
    function openGit(activate) { return addTab({ id: "git", kind: "git", title: "Git", icon: "code", closable: true }, activate !== false); }
    function openAgents(activate) { return P.modo === "conversa" ? addTab({ id: "agents", kind: "agents", title: "Agentes", icon: "agent", closable: true }, activate !== false) : null; }
    function openTab(id) {
      if (!id) return;
      if (id === "summary") return openSummary(true);
      if (id === "decisions") return openDecisions(true);
      if (id === "tree") return openTree(true);
      if (id === "git") return openGit(true);
      if (id === "agents") return openAgents(true);
      if (id.startsWith("b:")) return openBench(id.slice(2), true);
      if (id.startsWith("d:")) return openDiagram(id.slice(2), true);
      if (id.startsWith("f:")) return openFile(id.slice(2), true);
      if (id.startsWith("a:")) return openArtefato(id.slice(2), true);
      return openDiagram(id, true) || openBench(id, true);
    }

    /* ── árvore de arquivos ── */
    let selPath = saved && saved.sel || null;
    /* pastas abertas: as que o usuário deixou (P._tabs.tree) ou, na 1ª vez, só src e referencias; sem nenhuma das duas, as do 1º nível */
    const open = new Set();
    if (saved && Array.isArray(saved.tree)) saved.tree.forEach((x) => open.add(x));
    else {
      const top = (P.tree || []).filter((n) => n.type === "dir"), pick = top.filter((n) => n.name === "src" || n.name === "referencias");
      (pick.length ? pick : top).forEach((n) => open.add(n.name));
    }
    function nodeHTML(n, base, level) {
      const path = base ? base + "/" + n.name : n.name, dir = n.type === "dir", isOpen = open.has(path);
      return `<li role="treeitem" class="cv-titem${dir ? " is-dir" : ""}${isOpen ? " is-open" : ""}" style="--lvl:${level}" data-path="${esc(path)}" data-type="${n.type}" aria-level="${level}"${dir ? ` aria-expanded="${isOpen}"` : ""} aria-selected="${path === selPath}" tabindex="-1"><div class="cv-trow" role="presentation"><span class="cv-twist" aria-hidden="true">${dir ? ico("chevron-right", 14) : ""}</span><span class="cv-ticon" aria-hidden="true">${dir ? fdico(n.name, 18) : fico(path, 18)}</span><span class="cv-tname" title="${esc(n.name)}">${esc(n.name)}</span></div>${dir ? `<div class="cv-tkids"><ul role="group">${(n.children || []).map((c) => nodeHTML(c, path, level + 1)).join("")}</ul></div>` : ""}</li>`;
    }
    function renderTree() {
      treeEl.innerHTML = (P.tree || []).length ? P.tree.map((n) => nodeHTML(n, "", 1)).join("") : '<li class="cv-empty" role="none">Nenhum arquivo ainda.</li>';
      const f = treeEl.querySelector("[role=treeitem]"); if (f) f.tabIndex = 0;
    }
    const visibleItems = () => [...treeEl.querySelectorAll("[role=treeitem]")].filter((li) => { let p = li.parentElement.closest("[role=treeitem]"); while (p) { if (p.getAttribute("aria-expanded") !== "true") return false; p = p.parentElement.closest("[role=treeitem]"); } return true; });
    function focusItem(li) { treeEl.querySelectorAll("[role=treeitem][tabindex='0']").forEach((x) => (x.tabIndex = -1)); li.tabIndex = 0; li.focus({ preventScroll: true }); li.querySelector(":scope > .cv-trow").scrollIntoView({ block: "nearest" }); }
    function setOpen(li, v) {
      if (!li.classList.contains("is-dir")) return;
      li.setAttribute("aria-expanded", v); li.classList.toggle("is-open", v);
      v ? open.add(li.dataset.path) : open.delete(li.dataset.path);
      save();
    }
    function selectItem(li) {
      treeEl.querySelectorAll("[aria-selected=true]").forEach((x) => x.setAttribute("aria-selected", "false"));
      li.setAttribute("aria-selected", "true"); selPath = li.dataset.path;
    }
    /* a aba de arquivo ativa aparece selecionada na árvore (abre as pastas até ela) */
    function revealInTree(path) {
      const li = [...treeEl.querySelectorAll("[role=treeitem]")].find((x) => x.dataset.path === path); if (!li) return;
      let opened = false;
      for (let p = li.parentElement.closest("[role=treeitem]"); p; p = p.parentElement.closest("[role=treeitem]")) if (p.getAttribute("aria-expanded") !== "true") { setOpen(p, true); opened = true; }
      selectItem(li);
      const row = li.querySelector(":scope > .cv-trow");
      later(() => row.scrollIntoView({ block: "nearest" }), opened && !reduce() ? 220 : 0);   // espera a pasta terminar de abrir
    }
    function activate(li) {
      selectItem(li);
      if (li.classList.contains("is-dir")) setOpen(li, li.getAttribute("aria-expanded") !== "true");
      else openFile(li.dataset.path, true);   // o arquivo abre numa aba ao lado da aba Arquivos
    }
    treeEl.addEventListener("click", (e) => { const r = e.target.closest(".cv-trow"); if (!r) return; const li = r.parentElement; focusItem(li); activate(li); });
    treeEl.addEventListener("keydown", (e) => {
      const li = e.target.closest("[role=treeitem]"); if (!li || e.target !== li) return;
      const vis = visibleItems(), at = vis.indexOf(li), dir = li.classList.contains("is-dir"), isOpen = li.getAttribute("aria-expanded") === "true";
      let handled = true;
      if (e.key === "ArrowDown") focusItem(vis[Math.min(vis.length - 1, at + 1)]);
      else if (e.key === "ArrowUp") focusItem(vis[Math.max(0, at - 1)]);
      else if (e.key === "Home") focusItem(vis[0]);
      else if (e.key === "End") focusItem(vis[vis.length - 1]);
      else if (e.key === "ArrowRight") { if (dir && !isOpen) setOpen(li, true); else if (dir) { const c = li.querySelector("[role=treeitem]"); if (c) focusItem(c); } }
      else if (e.key === "ArrowLeft") { if (dir && isOpen) setOpen(li, false); else { const p = li.parentElement.closest("[role=treeitem]"); if (p) focusItem(p); } }
      else if (e.key === "Enter" || e.key === " ") activate(li);
      else handled = false;
      if (handled) e.preventDefault();
    });

    /* ── atalhos do chat e botão de fechar o painel ── */
    el.addEventListener("click", (e) => {
      const add = e.target.closest("[data-add]"), menu = el.querySelector("[data-addmenu]");
      if (add) { const open = menu.hidden; menu.hidden = !open; add.setAttribute("aria-expanded", String(open)); if (open) { const f = menu.querySelector("button"); if (f) f.focus({ preventScroll: true }); } return; }
      if (menu && !menu.hidden) { menu.hidden = true; el.querySelector("[data-add]").setAttribute("aria-expanded", "false"); }
      if (e.target.closest("[data-veil]")) { showPanel(false, true); return; }   // tela estreita: a faixa escurecida do chat fecha o painel
      if (e.target.closest("[data-open], [data-toggle]")) makeRoom();
      const o = e.target.closest("[data-open]");
      if (o) {   // Resumo / Decisões / Arquivos / Git: abre a aba; se já é a aba à vista, fecha o painel
        if (o.closest("[data-addmenu]")) {   // o menu fechou com o foco num item dele: o foco vai para a aba aberta
          const t = ({ summary: openSummary, decisions: openDecisions, git: openGit, agents: openAgents, tree: openTree })[o.dataset.open](true);
          const b = t && byId(t.id) && tabBtn(t); if (b) b.focus({ preventScroll: true });
          return;
        }
        if (panelOpen && active === o.dataset.open) showPanel(false);
        else if (o.dataset.open === "summary") openSummary(true);
        else if (o.dataset.open === "decisions") openDecisions(true);
        else if (o.dataset.open === "git") openGit(true);
        else openTree(true);
        return;
      }
      if (e.target.closest("[data-toggle]")) { showPanel(!panelOpen, true); return; }
      if (e.target.closest("[data-hide]")) showPanel(false, true);
    });
    /* janela estreita: o painel fica por cima do chat; Esc dentro dele o fecha */
    el.addEventListener("keydown", (e) => {   // Esc fecha o menu "+" do painel antes de tudo
      const menu = el.querySelector("[data-addmenu]");
      if (e.key === "Escape" && menu && !menu.hidden) { e.stopPropagation(); e.preventDefault(); menu.hidden = true; const b = el.querySelector("[data-add]"); b.setAttribute("aria-expanded", "false"); b.focus({ preventScroll: true }); }
    });
    el.addEventListener("keydown", (e) => { if (e.key === "Escape" && panelOpen && narrow() && sideEl.contains(e.target) && !e.defaultPrevented) { e.stopPropagation(); showPanel(false, true); } });
    /* a visão mudou de largura (janela, barra lateral, painel do Armes): estreitou com o painel aberto → ele fecha sozinho
       (o chat nunca some); alargou depois disso → ele reabre */
    function onSize() {
      const n = cvW() < NARROW;
      if (n && !isNarrow && Date.now() < settleUntil) return;   // a tela ainda está alargando depois de o Armes fechar (makeRoom)
      if (n !== isNarrow) {
        isNarrow = n; el.classList.toggle("is-narrow", n);
        if (!booting && !dead) {
          if (n && panelOpen) { const inSide = sideEl.contains(document.activeElement); showPanel(false, inSide); autoHid = true; save(); }
          else if (!n && autoHid && tabs.length) showPanel(true);
        }
      }
      applyW();
      if (panelOpen) { const t = byId(active); if (t) reveal(tabBtn(t).parentNode); edges(); }
    }
    const roCv = g.ResizeObserver ? new ResizeObserver(() => onSize()) : null;
    if (roCv) { roCv.observe(el); cleanups.push(() => roCv.disconnect()); }
    onSize();

    /* ── divisor: arrastar ou setas mudam a largura do painel (guardada no projeto) ── */
    (function () {
      const setW = (w) => { sideW = w; applyW(); edges(); };
      splitEl.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return; e.preventDefault();
        const right = el.getBoundingClientRect().right; splitEl.setPointerCapture(e.pointerId); el.classList.add("is-resizing");
        const move = (ev) => setW(right - ev.clientX);
        const up = () => { splitEl.removeEventListener("pointermove", move); el.classList.remove("is-resizing"); sideW = sideEl.getBoundingClientRect().width; save(); };
        splitEl.addEventListener("pointermove", move); splitEl.addEventListener("pointerup", up, { once: true }); splitEl.addEventListener("pointercancel", up, { once: true });
      });
      splitEl.addEventListener("keydown", (e) => {
        const d = { ArrowLeft: 32, ArrowRight: -32 }[e.key]; if (!d && e.key !== "Home" && e.key !== "End") return;
        e.preventDefault();
        const cur = sideEl.getBoundingClientRect().width;
        setW(e.key === "Home" ? 1e5 : e.key === "End" ? 0.1 : cur + d); sideW = sideEl.getBoundingClientRect().width; save();
      });
      splitEl.addEventListener("dblclick", () => { sideW = 0; applyW(); edges(); save(); });   // duplo clique: volta à largura padrão
      const onResize = () => { if (sideW) applyW(); };
      g.addEventListener("resize", onResize); cleanups.push(() => g.removeEventListener("resize", onResize));
    })();

    /* ── eventos do app ── */
    const offs = [];
    offs.push(AD.on("diagram", (ev) => { if (!ev || ev.projectId !== projectId) return; P = AD.get(projectId); openDiagram(ev.diagram.id, true); tabs.forEach((x) => { if (x.built && x.refresh && (x.kind === "summary" || x.benchId === ev.benchId)) x.refresh(); }); }));
    /* o Armes abriu com o painel por cima do chat (tela estreita): o painel fecha, como em janela larga quando o Armes estreita
       a tela; vale o último que você abriu. O botão do painel mostra a contagem; ele não reabre sozinho por cima do chat. */
    offs.push(AD.on("armes", (ev) => { if (!ev || !ev.open || dead || !panelOpen || !narrow()) return; showPanel(false, sideEl.contains(document.activeElement)); autoHid = true; save(); }));
    offs.push(AD.on("open-diagram", (ev) => { if (!ev || ev.projectId !== projectId) return; makeRoom(); openDiagram(ev.diagramId, true); }));
    offs.push(AD.on("open-tab", (ev) => { if (!ev || ev.projectId !== projectId || dead) return; makeRoom(); openTab(ev.id); }));   // arquivo, bancada ou agentes citados no chat (a pedido: abre espaço como o botão do painel)
    /* artefato HTML: o novo abre como aba (como o diagrama); versão nova de um aberto atualiza a própria aba; "Ver artefato" no chat foca a aba */
    offs.push(AD.on("artefato", (ev) => { if (!ev || ev.projectId !== projectId || !ev.artefato) return; P = AD.get(projectId) || P; if (AD.artefatosNaFila) return drenarFila(); if (!byId("a:" + ev.artefato.id)) openArtefato(ev.artefato.id, true, ev.artefato); }));
    offs.push(AD.on("open-artefato", (ev) => { if (!ev || ev.projectId !== projectId || dead) return; makeRoom(); if (openArtefato(ev.id, true, ev.artefato)) ev.handled = true; }));
    /* "Editar" no cartão de proposta: abre a bancada na aba Configurar, com a proposta em foco */
    offs.push(AD.on("open-proposal", (ev) => { if (!ev || ev.projectId !== projectId || !ev.benchId) return; const t = openBench(ev.benchId, true); if (!t) return; t.sub = "cfg"; t.proposalId = ev.proposalId; if (t.refresh) t.refresh(); else renderBench(t, true); }));
    /* a IA registrou uma decisão (e a bancada pode ter voltado a andar): Resumo e abas de bancada refletem na hora */
    offs.push(AD.on("decision", (ev) => { if (!ev || ev.projectId !== projectId) return; tabs.forEach((x) => { if (x.built && x.refresh && (x.kind === "summary" || x.kind === "decisions" || x.benchId === ev.benchId)) x.refresh(); }); syncTools(); }));

    /* modo real (core-link.js): bancada atualizada pelo SSE e árvore relida depois de um arquivo gravado */
    offs.push(AD.on("bench", (ev) => { if (!ev || ev.projectId !== projectId) return; P = AD.get(projectId) || P; tabs.forEach((x) => { if (x.built && x.refresh && (x.kind === "summary" || !ev.benchId || x.benchId === ev.benchId)) x.refresh(); }); }));
    offs.push(AD.on("tree", (ev) => {
      if (!ev || ev.projectId !== projectId) return;
      P = AD.get(projectId) || P;
      const f = treeEl.contains(document.activeElement) ? document.activeElement.dataset.path : null;
      renderTree();
      const a = tabs.find((x) => x.id === active); if (a && a.kind === "file") revealInTree(a.path);
      if (f) { const li = [...treeEl.querySelectorAll("[role=treeitem]")].find((x) => x.dataset.path === f); if (li) focusItem(li); }
    }));

    const trustBtn = el.querySelector("[data-trust-ok]");
    if (trustBtn) {
      trustBtn.addEventListener("click", async () => {
        if (!AD.core || !AD.core.confiarPasta || trustBtn.disabled) return;
        trustBtn.disabled = true;
        try { await AD.core.confiarPasta(projectId); P = AD.get(projectId) || P; syncTools(); }
        catch (x) { if (g.Hz && g.Hz.toast) g.Hz.toast(esc((x && x.message) || "Não foi possível confirmar confiança.")); }
        finally { if (trustBtn.isConnected) trustBtn.disabled = false; }
      });
    }
    /* renomear o projeto atualiza o título oculto da visão (leitor de tela) */
    offs.push(AD.on("projects", () => { const p = AD.get(projectId); if (p) { P = p; const h = $("[data-h1]"); if (h) h.textContent = p.name; syncTools(); drenarFila(); } }));
    /* fila de artefatos (app-data.js): o que foi apresentado enquanto você não estava neste chat abre agora no painel, o mais recente na frente */
    function drenarFila() {
      if (dead || booting || !AD.artefatosNaFila) return;
      tabs.forEach((x) => { if (x.kind === "bench" && x.sub === "art" && x.refresh) x.refresh(); });   // a lista de Artefatos da bancada acompanha
      const l = AD.artefatosNaFila(projectId); if (!l.length) return;
      holdPanel = narrow() && !panelOpen;   // tela estreita: o que estava na fila não cobre o chat sozinho; o botão do painel mostra a contagem
      try { l.forEach((a, i) => openArtefato(a.id, i === l.length - 1, a)); } finally { const held = holdPanel; holdPanel = false; if (held) { autoHid = true; syncTools(); save(); } else { showPanel(true); save(); } }
    }

    /* ── início: só o chat. Reabre as abas e o painel como estavam (P._tabs); diagrama que chegou enquanto estava no whiteboard abre no painel ── */
    renderTree();
    let show = false, last = null;
    if (saved) {
      saved.open.forEach((id) => { const t = id === "summary" ? openSummary(false) : id === "decisions" ? openDecisions(false) : id === "tree" ? openTree(false) : id === "git" ? openGit(false) : id === "agents" ? openAgents(false) : id.startsWith("b:") ? openBench(id.slice(2), false) : id.startsWith("d:") ? openDiagram(id.slice(2), false) : id.startsWith("f:") ? openFile(id.slice(2), false) : id.startsWith("a:") ? openArtefato(id.slice(2), false) : null; if (t && t.kind === "bench" && saved.subs && saved.subs[id]) t.sub = saved.subs[id]; });
      const seen = new Set(saved.seen || []);
      AD.allDiagrams(projectId).forEach((d) => { if (!seen.has(d.id) && openDiagram(d.id, false)) last = "d:" + d.id; });
      show = saved.panel === true || !!last;
    }
    if (tabs.length) select(last || (byId(saved.active) ? saved.active : tabs[0].id));
    showPanel(show && !narrow());
    if (show && narrow() && tabs.length) autoHid = true;   // tela estreita: entra no chat; o painel fica lembrado e reabre quando couber ao lado
    booting = false; save();
    drenarFila();

    return {
      el, chat: chatApi, openTab,
      /* janela estreita: o painel cobre o chat; o "C" e "Perguntar sobre isto" chamam isto antes de focar a caixa de mensagem */
      showChat() { if (narrow() && panelOpen) showPanel(false); },
      /* botão do painel (fora do chat): sem nada aberto, abre Arquivos */
      togglePanel() { makeRoom(); if (!panelOpen && !tabs.length) openTree(true); else showPanel(!panelOpen, true); },
      panelOpen: () => panelOpen,
      destroy() {
        if (dead) return; dead = true;
        offs.forEach((f) => f && f()); cleanups.forEach((f) => f()); timers.forEach(clearTimeout); timers.length = 0;
        if (ro) ro.disconnect();
        tabs.forEach((t) => { if (t.embed && t.embed.destroy) t.embed.destroy(); if (t.git && t.git.destroy) t.git.destroy(); if (t.agentes) t.agentes.destroy(); if (t.code) t.code.destroy(); });
        if (ownChat && chatApi && chatApi.destroy) chatApi.destroy();
        el.classList.remove("cv"); el.innerHTML = "";
      }
    };
  }

  g.ChatView = { mount };
})(window);
