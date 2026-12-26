/* Armes · ChatView: visão de chat do projeto. Chat do chefe no meio; o que se abre vira aba num painel à direita.
   Requer: shared/icons.js, harness/project-art.js, harness/harness.js (Hz), app/app-data.js (AppData).
   Opcionais (de outros módulos): GlobalChat, DiagramEmbed.
   API: ChatView.mount(el, { projectId, chat, enxuto, onPanel }) -> { el, openTab(id), togglePanel(), panelOpen(), destroy(), chat }
   enxuto (app com barra lateral): o chat não tem cabeçalho nem os atalhos Resumo, Arquivos e Git; quem monta põe o botão
   do painel onde quiser (togglePanel) e recebe onPanel({ open, n }). Os atalhos ficam no "+" da barra de abas do painel.
   ids de aba: 'summary' | 'tree' | 'git' | 'agents' | 'd:<diagramId>' | 'f:<caminho>' | 'a:<artefatoId>'. openTab também aceita um id de diagrama.
   Escuta AppData: 'diagram' (abre/cria a aba), 'open-diagram' (foca a aba) e 'projeto' / 'decision' (atualizam o Resumo). */
(function (g) {
  const { ico, esc } = g.Hz;
  const AD = g.AppData;
  /* ícone do arquivo por tipo (file-icons.js); sem o módulo, o ícone genérico */
  const fico = (path, size) => (g.FileIcons ? g.FileIcons.html(path, size) : ico("file", size));
  const fdico = (name, size) => (g.FileIcons ? g.FileIcons.folder(name, size) : ico("folder", size));
  const reduce = () => g.matchMedia && g.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
  const GHOST_MS = 60;   // tempo da cópia da aba fechada; as vizinhas esperam esse tempo para deslizar

  const KIND_LBL = { architecture: "Arquitetura", flow: "Fluxo", graph: "Plano" };
  /* o que esta conversa criou, o mais recente antes: artefatos, diagramas e os arquivos gravados por inteiro (write_file) que ainda existem.
     Os arquivos de dentro da pasta de um artefato já mostrado são parte dele. resto = a pasta tem arquivo além desses */
  const CRIADOS_MAX = 8;
  const caminhoDe = (e) => String(e.path || "").replace(/\\/g, "/").replace(/^\.\//, "");
  /* hora da última gravação da página, ou de um arquivo da pasta dela, depois da versão guardada; 0 = nada mudou. Assim uma versão
     restaurada fica até a página ser gravada de novo. Página na raiz ou solta em artefatos/ só conta com ela mesma */
  function paginaMudou(p, a) {
    if (!a.fonte || a.origem !== "arquivo") return 0;
    const pasta = a.fonte.slice(0, a.fonte.lastIndexOf("/") + 1), junto = pasta && pasta !== "artefatos/";
    return ((p._chat && p._chat.ev) || []).reduce((m, e) => {
      if (e.kind !== "tool" || e.status !== "ok" || (e.name !== "write_file" && e.name !== "edit_file")) return m;
      const c = caminhoDe(e); return (c === a.fonte || (junto && c.startsWith(pasta))) && e.ts > (a.atualizadoEm || 0) ? Math.max(m, e.ts) : m;
    }, 0);
  }
  function criadosNoChat(p, diagramas) {
    const arts = ((p && p.artefatos) || []).slice().sort((a, b) => (+b.atualizadoEm || 0) - (+a.atualizadoEm || 0)), ids = new Set(arts.map((a) => a.id));
    const fontes = new Set(arts.map((a) => a.fonte).filter(Boolean));
    const doArtefato = (c) => {
      if (fontes.has(c)) return true;
      const m = /^artefatos\/([^/]+)\/(.+)$/.exec(c); if (!m) return false;
      const pg = /^([^/]+)\.html?$/i.exec(m[2]);   // index.html tem o id da pasta; outra página tem o dela: <pasta>-<arquivo>
      return pg ? ids.has(pg[1].toLowerCase() === "index" ? m[1] : m[1] + "-" + pg[1].toLowerCase()) : [...ids].some((i) => i === m[1] || i.startsWith(m[1] + "-"));
    };
    const naPasta = new Set();
    (function anda(l, base) { (l || []).forEach((n) => { const c = base + n.name; if (n.type === "dir") { if (n.truncated) naPasta.add(c + "/…"); anda(n.children, c + "/"); } else naPasta.add(c); }); })(p && p.tree, "");
    const gravados = new Map();
    ((p && p._chat && p._chat.ev) || []).forEach((e) => {
      if (e.kind !== "tool" || e.name !== "write_file" || e.status !== "ok" || !e.path) return;
      const c = caminhoDe(e); gravados.delete(c); gravados.set(c, 1);
    });
    const arqs = [...gravados.keys()].reverse().filter((c) => (naPasta.has(c) || (p && p.treeTruncated)) && !doArtefato(c));
    const itens = arts.map((a) => ({ id: "a:" + a.id, nome: a.titulo || "Artefato", tipo: "Artefato" }))
      .concat((diagramas || []).slice().reverse().map((d) => ({ id: "d:" + d.id, nome: d.title || "Diagrama", tipo: "Diagrama" })))
      .concat(arqs.map((c) => ({ id: "f:" + c, nome: c.split("/").pop(), tipo: c.split("/").slice(0, -1).join("/") })));
    return { itens, resto: [...naPasta].some((c) => !gravados.has(c) && !doArtefato(c)) };
  }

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
      <section class="cv-col cv-col--chat" aria-label="Conversa"><h1 class="hz-sr cv-sr" data-h1>${esc(P.name)}</h1><div class="cv-trust" data-trust-bar hidden role="status"><span>Esta pasta está em modo somente leitura. Confirme a confiança para permitir edições e comandos.</span><button type="button" data-trust-ok>Confirmar confiança</button></div><div class="cv-chat" data-chat></div></section>
      <div class="cv-veil" data-veil aria-hidden="true"></div>
      <div class="cv-split" role="separator" aria-orientation="vertical" aria-controls="${sideId}" aria-label="Largura do painel" tabindex="0" title="Arraste para mudar a largura do painel" data-split></div>
      <section class="cv-col cv-col--side" id="${sideId}" aria-label="Painel do projeto" data-side>
        <div class="cv-tabsbar"><div class="cv-tabs-wrap" data-wrap><div class="cv-tabs" role="tablist" aria-label="Abas do painel" data-tabs></div></div><span class="cv-addw" data-morew hidden><button class="cv-hide" type="button" data-more aria-haspopup="menu" aria-expanded="false" aria-label="Todas as abas" title="Todas as abas (algumas não cabem na barra)">${ico("chevron-down", 16)}</button><span class="cv-addmenu cv-moremenu" role="menu" aria-label="Todas as abas" data-moremenu hidden></span></span><span class="cv-addw"><button class="cv-hide" type="button" data-add aria-haspopup="menu" aria-expanded="false" aria-label="Abrir no painel" title="Abrir no painel">${ico("plus", 16)}</button><span class="cv-addmenu" role="menu" aria-label="Abrir no painel" data-addmenu hidden><button type="button" role="menuitem" data-open="tree">${ico("folder", 16)}Arquivos</button><button type="button" role="menuitem" data-open="agents">${ico("agent", 16)}Agentes</button><button type="button" role="menuitem" data-open="git">${ico("code", 16)}Git</button><button type="button" role="menuitem" data-open="summary">${ico("project", 16)}Resumo</button></span></span><button class="cv-hide" type="button" data-hide aria-label="Fechar o painel" title="Fechar o painel (as abas continuam abertas)">${ico("close", 16)}</button></div>
        <div class="cv-panels" data-panels></div>
      </section>`;
    const $ = (s) => el.querySelector(s);
    const tabsEl = $("[data-tabs]"), wrapEl = $("[data-wrap]"), panelsEl = $("[data-panels]"), sideEl = $("[data-side]"), splitEl = $("[data-split]");
    /* a árvore de arquivos vive na aba "Arquivos" do painel; o elemento existe desde o início (a aba pode abrir depois) */
    const treeEl = document.createElement("ul");
    treeEl.className = "cv-tree"; treeEl.setAttribute("role", "tree"); treeEl.setAttribute("aria-label", "Arquivos e pastas do projeto");
    /* em cima dela, o que o chat criou (criadosNoChat): artefatos, diagramas e arquivos. A pasta só aparece quando tem algo além disso */
    const criadosEl = document.createElement("section"), pastaEl = document.createElement("section");
    criadosEl.className = "cv-criados"; criadosEl.setAttribute("aria-label", "Criados no chat"); pastaEl.className = "cv-pasta";
    pastaEl.innerHTML = '<h3 class="cv-files__h">Pasta</h3>'; pastaEl.appendChild(treeEl);

    const tabs = [];   // { id, kind, title, icon, closable, panel, diagram, path, embed, built, refresh }
    let active = null;

    /* abas abertas e aba ativa ficam no projeto (P._tabs): ao voltar do whiteboard a visão reabre do mesmo jeito.
       open = ids na ordem; active = id; seen = diagramas que já existiam (o que chegou depois, abre); tree = pastas abertas; sel = item selecionado na árvore */
    const saved = P._tabs && Array.isArray(P._tabs.open) ? P._tabs : null;
    function save() {
      if (booting || dead) return;
      P._tabs = { open: tabs.map((t) => t.id), active, seen: AD.allDiagrams(projectId).map((d) => d.id), tree: [...open], sel: selPath, panel: panelOpen || autoHid, w: sideW };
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
      else { const c = el.querySelector("[data-chat] [data-input]"); if (c) c.focus({ preventScroll: true }); }
    }
    function syncTools() {
      el.querySelectorAll("[data-open]").forEach((b) => b.setAttribute("aria-pressed", String(panelOpen && active === b.dataset.open)));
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
    const ctxFn = () => ({ projectId, selection: [] });
    (function () {
      const c = opts.chat, box = $("[data-chat]");
      const GC = (c && typeof c.mount === "function") ? c : g.GlobalChat;
      if (c && c.el && typeof c.mount !== "function") { box.appendChild(c.el); chatApi = c; }
      else if (GC && GC.mount) { chatApi = GC.mount(box, { mode: "docked", getContext: ctxFn, projectId, noBlob: true, noHead: !!opts.enxuto }); ownChat = true; if (chatApi && chatApi.setProject) chatApi.setProject(projectId); }
      else box.innerHTML = `<p class="cv-empty">O Armes ainda não está disponível.</p>`;
      /* atalhos do painel no cabeçalho do chat (à direita do título); sem cabeçalho, ficam no topo da coluna */
      const tools = document.createElement("div");
      tools.className = "cv-tools"; tools.setAttribute("role", "group"); tools.setAttribute("aria-label", "Abrir no painel da direita");
      /* Resumo | Arquivos | Git num controle segmentado; o botão do painel fica à parte, só ícone, com a contagem de abas num selo */
      tools.innerHTML = `<div class="cv-seg"><button class="cv-tool" type="button" data-open="summary" aria-pressed="false" title="Visão geral do projeto">${ico("project", 16)}<span class="cv-tool__l">Resumo</span></button><button class="cv-tool" type="button" data-open="tree" aria-pressed="false" title="Arquivos e pastas do projeto">${ico("folder", 16)}<span class="cv-tool__l">Arquivos</span></button><button class="cv-tool" type="button" data-open="git" aria-pressed="false" title="Branches, alterações e commits Git">${ico("code", 16)}<span class="cv-tool__l">Git</span></button></div><button class="cv-tool cv-tool--panel" type="button" data-toggle aria-controls="${sideId}" aria-expanded="false" hidden><span class="cv-tool__flip">${ico("sidebar", 16)}</span><span class="cv-tool__n" data-n aria-hidden="true"></span></button>`;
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
      });
      if (!t.built) { t.built = true; build(t); }
      else if (t.kind === "summary" && t.refresh) t.refresh();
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
      else if (t.kind === "git") renderGit(t);
      else if (t.kind === "agents") {   // a árvore das delegações, por mensagem (agentes-view.js)
        if (g.AgentesView) t.agentes = g.AgentesView.mount(t.panel, { projectId });
        else t.panel.innerHTML = `<p class="cv-empty">A aba Agentes ainda não está disponível.</p>`;
      }
      else if (t.kind === "tree") {
        t.panel.classList.add("cv-panel--tree");
        t.panel.innerHTML = `<div class="cv-files"></div>`;   // sem título: a aba já diz "Arquivos"
        t.panel.querySelector(".cv-files").append(criadosEl, pastaEl);
      }
      else if (t.kind === "diagram") renderDiagram(t);
      else if (t.kind === "file") renderFile(t);
      else if (t.kind === "artefato") {   // artefato HTML isolado (artefato-embed.js): página interativa + Versões, Copiar, Exportar, Abrir no navegador
        t.panel.classList.add("cv-panel--artefato");
        if (g.ArtefatoEmbed) t.embed = g.ArtefatoEmbed.panel(t.panel, t.artefato, { onCode: (caminho) => openFile(caminho, true) });
        else t.panel.innerHTML = `<p class="cv-empty">O módulo de artefatos ainda não está disponível.</p>`;
      }
    }

    function renderDiagram(t) {
      const d = t.diagram;
      t.panel.classList.add("cv-panel--diagram");
      t.panel.innerHTML = `<div class="cv-diagram" data-dg></div><p class="cv-pmeta">${esc(KIND_LBL[d.kind] || "Diagrama")} · ${esc(d.title)}</p>`;   // sem título: o nome está na aba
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
      if (g.ArmesCode) { t.code = g.ArmesCode.mount(host, { path: t.path, text, label: "Conteúdo de " + name, onInfo, render: md, view: md ? "preview" : "code", onPage: AD.live && AD.core && AD.core.ehPagina && AD.core.ehPagina(t.path) ? () => AD.core.abrirPagina(projectId, t.path).then((erro) => { if (erro && g.Hz && g.Hz.toast) g.Hz.toast(esc(erro[0].toUpperCase() + erro.slice(1))); }) : null }); return; }
      host.innerHTML = `<pre class="cv-code${/\.(md|markdown|txt)$/i.test(name) ? " cv-code--wrap" : ""}" tabindex="0" aria-label="Conteúdo de ${esc(name)}"></pre>`;
      host.querySelector("pre").textContent = text;
    }

    /* Resumo: plataformas, gasto, nível do chat e cartões esperando resposta */
    function renderSummary(t) {
      const usd = (n) => "US$ " + (+n || 0).toFixed(AD.live && n > 0 && n < 0.01 ? 4 : 2).replace(".", ",");
      t.panel.innerHTML = '<div class="cv-sum"><section class="cv-card cv-ov" aria-label="Visão geral do projeto" data-ov></section></div>';
      const ovEl = t.panel.querySelector("[data-ov]");
      const comNiveis = () => !!(AD.core && AD.core.temNiveis && AD.core.temNiveis() && P.niveis && P.niveis.length);
      const nivelHTML = () => {
        const fora = P.niveis.filter((n) => !n.disponivel);
        return `<div class="cv-ov__ver">
            <span class="cv-ov__lbl">Nível</span>
            <div class="cv-vseg" role="group" aria-label="Nível do projeto no chat">${P.niveis.map((n) => `<button type="button" class="cv-vbtn" data-nv="${esc(n.id)}" aria-pressed="${P.nivel === n.id}" title="${esc(n.disponivel ? n.paraQue : n.motivo || "")}"${n.disponivel ? "" : " disabled"}>${esc(n.nome)}</button>`).join("")}</div>
          </div>${fora.length ? `<p class="cv-ov__fora">${fora.length === P.niveis.length ? "Nenhum nível pode ser escolhido ainda." : `Ainda não dá para escolher: ${fora.map((n) => esc(n.nome)).join(", ")}.`}</p>` : ""}`;
      };
      const overviewHTML = () => {
        const pm = AD.PLAT_MAP || {}, pls = Array.isArray(P.plataformas) ? P.plataformas : [];
        const platChips = pls.length
          ? pls.map((id) => `<span class="cv-chip">${ico((pm[id] && pm[id].icone) || "monitor", 13)}${esc((pm[id] && pm[id].curto) || id)}</span>`).join("")
          : '<span class="cv-chip is-muted">Plataformas a definir</span>';
        const dsChip = P.designSystemCompartilhado ? `<span class="cv-chip is-accent">${ico("sparkle", 13)}Design System compartilhado</span>` : "";
        const abertos = (P.messages || []).filter((m) => m.ask && !m.ask.picked && m.ask.kind !== "menu").length;
        return `<div class="cv-ov__row"><div class="cv-chips">${platChips}${dsChip}</div><span class="cv-ov__cost" title="Gasto acumulado do projeto">${esc(usd(P.cost && P.cost.total))}</span></div>
          ${comNiveis() ? nivelHTML() : ""}
          <div class="cv-ov__meta">
            <span>${abertos ? `<b>${abertos}</b> ${abertos === 1 ? "cartão espera" : "cartões esperam"} a sua resposta` : "Sem cartões pendentes"}</span>
          </div>`;
      };
      t.refresh = () => { P = AD.get(projectId) || P; ovEl.innerHTML = overviewHTML(); syncTools(); };
      t.refresh();
      ovEl.addEventListener("click", (e) => {
        const nb = e.target.closest("[data-nv]"); if (!nb) return;
        const id = nb.dataset.nv, fim = () => { if (dead) return; t.refresh(); const b = ovEl.querySelector(`[data-nv="${id}"]`); if (b) b.focus({ preventScroll: true }); };
        if (id !== P.nivel) AD.core.setNivel(projectId, id).then(fim, (err) => { fim(); if (g.Hz && g.Hz.toast) g.Hz.toast(esc((err && err.message) || "Não consegui trocar o nível.")); });
      });
    }

    /* Painel Git do projeto (git-view.js) */
    function renderGit(t) {
      if (g.GitView && typeof g.GitView.mount === "function") {
        t.git = g.GitView.mount(t.panel, { projectId });
      } else {
        t.panel.innerHTML = '<p class="cv-empty">O painel Git ainda não está disponível.</p>';
      }
    }

    /* ── abrir abas ── */
    function openDiagram(did, activate) {
      const d = AD.allDiagrams(projectId).find((x) => x.id === did); if (!d) return null;
      return addTab({ id: "d:" + did, kind: "diagram", title: d.title, icon: "layout", closable: true, diagram: d }, activate !== false);
    }
    function openArtefato(aid, activate, ref) {
      const a = ref || ((P && P.artefatos) || []).find((x) => x.id === aid); if (!a) return null;
      const art = Object.assign({ projectId }, a);
      if (AD.artefatoVisto) AD.artefatoVisto(projectId, art);   // aberto (sozinho ou por você): sai da fila
      return addTab({ id: "a:" + aid, kind: "artefato", title: art.titulo || "Artefato", icon: "monitor", closable: true, artefato: art }, activate !== false);
    }
    /* a pedido da pessoa: página abre como página, o resto como código */
    function abrirArquivo(path) {
      if (AD.live && AD.core && AD.core.abrirArquivo) AD.core.abrirArquivo(projectId, path).then((erro) => { if (erro && g.Hz && g.Hz.toast) g.Hz.toast(esc(erro)); });
      else openFile(path, true);
    }
    function openFile(path, activate) {
      return addTab({ id: "f:" + path, kind: "file", title: path.split("/").pop(), icon: imageOf(path) ? "image" : "file", closable: true, path }, activate !== false);
    }
    function openSummary(activate) { return addTab({ id: "summary", kind: "summary", title: "Resumo", icon: "project", closable: true }, activate !== false); }
    function openTree(activate) { return addTab({ id: "tree", kind: "tree", title: "Arquivos", icon: "folder", closable: true }, activate !== false); }
    function openGit(activate) { return addTab({ id: "git", kind: "git", title: "Git", icon: "code", closable: true }, activate !== false); }
    function openAgents(activate) { return addTab({ id: "agents", kind: "agents", title: "Agentes", icon: "agent", closable: true }, activate !== false); }
    function openTab(id) {
      if (!id) return;
      if (id === "summary") return openSummary(true);
      if (id === "tree") return openTree(true);
      if (id === "git") return openGit(true);
      if (id === "agents") return openAgents(true);
      if (id.startsWith("d:")) return openDiagram(id.slice(2), true);
      if (id.startsWith("f:")) return openFile(id.slice(2), true);
      if (id.startsWith("a:")) return openArtefato(id.slice(2), true);
      return openDiagram(id, true);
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
      treeEl.innerHTML = (P.tree || []).map((n) => nodeHTML(n, "", 1)).join("");
      const f = treeEl.querySelector("[role=treeitem]"); if (f) f.tabIndex = 0;
      renderCriados();
    }
    let todos = false, criadosSig = null;
    function renderCriados() {
      const c = criadosNoChat(P, AD.allDiagrams(projectId)), sig = JSON.stringify([c, todos]); if (sig === criadosSig) return; criadosSig = sig;
      const foco = criadosEl.contains(document.activeElement) ? document.activeElement.dataset.criado : null;
      const l = todos || c.itens.length <= CRIADOS_MAX + 1 ? c.itens : c.itens.slice(0, CRIADOS_MAX);
      pastaEl.hidden = !c.resto; criadosEl.hidden = !c.itens.length && c.resto; pastaEl.firstChild.hidden = !c.itens.length;
      criadosEl.innerHTML = !c.itens.length ? '<p class="cv-empty">Nada criado ainda.</p>' : `<h3 class="cv-files__h"${c.resto ? "" : " hidden"}>Criados no chat</h3><ul>` +
        l.map((x) => `<li><button type="button" class="cv-trow" data-criado="${esc(x.id)}" title="${esc(x.id.startsWith("f:") ? x.id.slice(2) : x.nome)}"><span class="cv-ticon" aria-hidden="true">${x.id.startsWith("f:") ? fico(x.id.slice(2), 16) : ico(x.id.startsWith("a:") ? "monitor" : "layout", 16)}</span><span class="cv-tname">${esc(x.nome)}</span><span class="cv-criados__k">${esc(x.tipo)}</span></button></li>`).join("") +
        (l.length < c.itens.length ? `<li><button type="button" class="cv-trow" data-criado="todos"><span class="cv-tname">Mostrar os outros ${c.itens.length - l.length}</span></button></li>` : "") + "</ul>";
      if (foco) { const b = [...criadosEl.querySelectorAll("[data-criado]")].find((x) => x.dataset.criado === foco); if (b) b.focus({ preventScroll: true }); }
    }
    criadosEl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-criado]"); if (!b) return; const id = b.dataset.criado;
      if (id === "todos") { todos = true; renderCriados(); const n = criadosEl.querySelectorAll("[data-criado]")[CRIADOS_MAX]; if (n) n.focus({ preventScroll: true }); return; }
      if (id.startsWith("f:")) abrirArquivo(id.slice(2));   // página de artefatos/ abre como página
      else openTab(id);
    });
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
      else abrirArquivo(li.dataset.path);   // o arquivo abre numa aba ao lado da aba Arquivos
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
      if (o) {   // Resumo / Arquivos / Git: abre a aba; se já é a aba à vista, fecha o painel
        if (o.closest("[data-addmenu]")) {   // o menu fechou com o foco num item dele: o foco vai para a aba aberta
          const t = ({ summary: openSummary, git: openGit, agents: openAgents, tree: openTree })[o.dataset.open](true);
          const b = t && byId(t.id) && tabBtn(t); if (b) b.focus({ preventScroll: true });
          return;
        }
        if (panelOpen && active === o.dataset.open) showPanel(false);
        else if (o.dataset.open === "summary") openSummary(true);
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
    offs.push(AD.on("diagram", (ev) => { if (!ev || ev.projectId !== projectId) return; P = AD.get(projectId); openDiagram(ev.diagram.id, true); tabs.forEach((x) => { if (x.built && x.refresh) x.refresh(); }); }));
    /* o Armes abriu com o painel por cima do chat (tela estreita): o painel fecha, como em janela larga quando o Armes estreita
       a tela; vale o último que você abriu. O botão do painel mostra a contagem; ele não reabre sozinho por cima do chat. */
    offs.push(AD.on("armes", (ev) => { if (!ev || !ev.open || dead || !panelOpen || !narrow()) return; showPanel(false, sideEl.contains(document.activeElement)); autoHid = true; save(); }));
    offs.push(AD.on("open-diagram", (ev) => { if (!ev || ev.projectId !== projectId) return; makeRoom(); openDiagram(ev.diagramId, true); }));
    offs.push(AD.on("open-tab", (ev) => { if (!ev || ev.projectId !== projectId || dead) return; makeRoom(); openTab(ev.id); }));   // arquivo ou agentes citados no chat (a pedido: abre espaço como o botão do painel)
    /* artefato HTML: o novo abre como aba (como o diagrama); versão nova de um aberto atualiza a própria aba; "Ver artefato" no chat foca a aba */
    offs.push(AD.on("artefato", (ev) => { if (!ev || ev.projectId !== projectId || !ev.artefato) return; P = AD.get(projectId) || P; if (AD.artefatosNaFila) return drenarFila(); if (!byId("a:" + ev.artefato.id)) openArtefato(ev.artefato.id, true, ev.artefato); }));
    offs.push(AD.on("open-artefato", (ev) => { if (!ev || ev.projectId !== projectId || dead) return; makeRoom(); if (openArtefato(ev.id, true, ev.artefato)) ev.handled = true; }));
    /* cartão respondido ou estado do projeto mudou (core-link.js): o Resumo reflete na hora */
    ["decision", "projeto"].forEach((n) => offs.push(AD.on(n, (ev) => { if (!ev || ev.projectId !== projectId) return; P = AD.get(projectId) || P; tabs.forEach((x) => { if (x.built && x.refresh) x.refresh(); }); syncTools(); })));
    /* o que o chat criou muda com um artefato, um diagrama ou um arquivo gravado (as ações do histórico chegam uma a uma ao abrir) */
    let criadosT = 0;
    ["artefato", "diagram", "act", "projects"].forEach((n) => offs.push(AD.on(n, (ev) => { if (dead || criadosT || (ev && ev.projectId && ev.projectId !== projectId)) return; criadosT = setTimeout(() => { criadosT = 0; if (dead) return; P = AD.get(projectId) || P; renderCriados(); }, 120); })));
    /* página aberta a partir de um arquivo: quando a conversa para, a que mudou depois da última versão é relida */
    const lidas = new Map();   // artefato -> hora da última gravação já relida
    ["tree", "projeto"].forEach((n) => offs.push(AD.on(n, (ev) => {
      if (dead || !ev || ev.projectId !== projectId || !AD.live || !AD.core || !AD.core.lerPagina) return;
      if (AD.core.busy(projectId)) return;
      P = AD.get(projectId) || P;
      tabs.filter((t) => t.kind === "artefato").forEach((t) => {
        const a = (P.artefatos || []).find((x) => "a:" + x.id === t.id), ts = a ? paginaMudou(P, a) : 0;
        if (!ts || lidas.get(a.id) === ts) return;
        lidas.set(a.id, ts); AD.core.lerPagina(projectId, a.fonte).catch(() => { /* apagada ou inválida agora: fica a última versão boa */ });
      });
    })));
    /* árvore relida depois de um arquivo gravado */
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
      const l = AD.artefatosNaFila(projectId); if (!l.length) return;
      holdPanel = narrow() && !panelOpen;   // tela estreita: o que estava na fila não cobre o chat sozinho; o botão do painel mostra a contagem
      try { l.forEach((a, i) => openArtefato(a.id, i === l.length - 1, a)); } finally { const held = holdPanel; holdPanel = false; if (held) { autoHid = true; syncTools(); save(); } else { showPanel(true); save(); } }
    }

    /* ── início: só o chat. Reabre as abas e o painel como estavam (P._tabs); diagrama que chegou enquanto estava no whiteboard abre no painel ── */
    renderTree();
    let show = false, last = null;
    if (saved) {
      saved.open.forEach((id) => { id === "summary" ? openSummary(false) : id === "tree" ? openTree(false) : id === "git" ? openGit(false) : id === "agents" ? openAgents(false) : id.startsWith("d:") ? openDiagram(id.slice(2), false) : id.startsWith("f:") ? openFile(id.slice(2), false) : id.startsWith("a:") ? openArtefato(id.slice(2), false) : null; });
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

  g.ChatView = { mount, criadosNoChat, paginaMudou };
})(window);
