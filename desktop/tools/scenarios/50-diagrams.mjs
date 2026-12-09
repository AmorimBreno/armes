// Diagramas dentro do app (DiagramEmbed + diagram-kit): montagem das três espécies (arquitetura, fluxo, grafo), prévias em repouso
// (1, 3 e 6), abas de diagrama no chat, troca Chat⇄Whiteboard com abas abertas, zoom/pan/seleção, grafo vivo, pedidos ao chat,
// tile da whiteboard e modal por duplo clique. Depois as regras: prévia muda (sem foco nem ponteiro), re-ajuste ao redimensionar,
// pausa fora da tela / janela oculta / movimento reduzido, modal (foco preso, Esc, foco devolvido, abre e fecha simétrico e
// interrompível) e destroy() sem rAF, observador, ouvinte nem temporizador vivo. Por fim o vazamento: 50 prévias montadas e
// desmontadas (duas rodadas), abas vivas, 30 aberturas do modal e voltas de rotas com diagramas.
// O que deve valer: parado = CPU perto de 0 (movimento só por transform/opacity no compositor), montagem sem tarefa longa.
import { line, sleep } from "../harness.mjs";
export const name = "diagrams";

const MOUNT_TASK_MS = 40;      // uma montagem (prévia ou aba) é uma tarefa só: acima disto vira quadro perdido
const EXTRA_IDLE = { 1: 1.0, 3: 1.4, 6: 2.4 }; // % de CPU total em repouso acima da linha de base (janela sem diagramas)
const LIVE_IDLE_MAX = 2.4;     // aba interativa parada (pontos de tráfego correndo)

export async function run(app) {
  const segments = [], growth = [];
  const p = app.page;
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const flag = (seg, msg) => { seg.error = (seg.error ? seg.error + " | " : "") + msg; };
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const r1 = (x) => Math.round(x * 10) / 10;
  const SW = "http://www.w3.org/2000/svg";

  // ───── utilidades dentro da página ─────
  const mountMany = (n, o = {}) => ev(async (n, o) => {
    const kinds = o.kinds || ["architecture", "flow", "graph"], w = o.w || 420, h = o.h || 250, live = !!o.live;
    let host = document.getElementById("dgx-host");
    if (!host) { host = document.createElement("div"); host.id = "dgx-host"; host.style.cssText = "position:fixed;left:8px;top:8px;z-index:99999;display:grid;grid-template-columns:repeat(3," + w + "px);gap:8px;padding:8px;background:var(--bg);border-radius:20px"; document.body.appendChild(host); window.__dgx = []; }
    const times = [];
    for (let i = 0; i < n; i++) {
      const box = document.createElement("div"); box.className = "dgx-box"; box.style.cssText = `width:${w}px;height:${h}px;border-radius:20px;overflow:hidden;background:var(--surface-2);position:relative`; host.appendChild(box);
      const t0 = performance.now();
      const inst = DiagramEmbed.mount(box, { id: "dgx" + Math.random(), title: "Teste", kind: kinds[i % kinds.length] }, { interactive: live, fit: true });
      while (!inst.viewer) await new Promise((r) => setTimeout(r, 0));
      times.push(performance.now() - t0);
      window.__dgx.push({ box, inst });
      await new Promise((r) => setTimeout(r, o.gap || 60));
    }
    return times;
  }, n, o);
  const clearMany = () => ev(() => { (window.__dgx || []).forEach((q) => { q.inst.destroy(); q.box.remove(); }); window.__dgx = []; const h = document.getElementById("dgx-host"); if (h) h.remove(); });
  const tab = (t) => ev((t) => { const b = [...document.querySelectorAll("[role=tab]")].find((x) => x.offsetWidth > 0 && x.textContent.includes(t)); if (b) b.click(); return !!b; }, t);
  const visDg = (sel = ".cv-diagram .dg") => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getBoundingClientRect().width > 0)`;
  const box = (sel) => ev(`(() => { const e = ${visDg(sel)}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; })()`);
  const viewK = () => ev(`(() => { const w = ${visDg(".cv-diagram .dg__world")}; const m = /scale\\(([\\d.]+)\\)/.exec(w ? w.getAttribute("transform") : ""); return m ? +m[1] : null; })()`);
  const sendChat = async (txt) => { await p.click("[data-input]"); await p.keyboard.type(txt); await p.keyboard.press("Enter"); };
  const runningDots = () => ev(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest(".dgx-box")).length);

  // ───── 0. linha de base ─────
  await app.go("#/"); await sleep(500);
  // o aquecimento (montagens invisíveis na ociosidade) termina sozinho em alguns segundos: espera para ele não contaminar a linha de base
  const warmed = await ev(() => Promise.race([DiagramEmbed.warmup, new Promise((r) => setTimeout(() => r("tempo esgotado"), 20000))]));
  console.log(`    aquecimento do kit concluído: ${warmed}`);
  await sleep(500);
  const hidNow = () => ev(() => [...document.body.children].filter((x) => x.getAttribute("aria-hidden") === "true").length);   // irmãos do body escondidos (o modal esconde o app com aria-hidden)
  const base = await app.idle(4), baseCpu = Math.max(1, base.cpuPct);
  console.log(`    linha de base (home, sem diagramas): CPU ${base.cpuPct}% (renderizador ${base.rendererCpuPct}%, gpu ${base.gpuCpuPct}%)`);
  await ev(() => DiagramEmbed.ready()); await sleep(300);

  // ───── 1a. a primeira montagem de cada espécie na sessão (fria): só informativa ─────
  // O desenho de 30 sombras de filtro (drop-shadow) é rasterizado pela primeira vez no processo da GPU: um quadro de 50 a 250 ms que
  // se repete só uma vez por espécie e por sessão (JS da montagem: 3 a 20 ms; provado com document.fonts.load e com aquecimento de
  // filtro: não some). Fica fora dos limites para as montagens seguintes serem medidas limpas; o número aparece aqui.
  {
    const cold = await app.measure("montagem fria (1ª de cada espécie, prévia e aba)", async () => {
      await mountMany(3, { gap: 400 }); await clearMany(); await mountMany(3, { live: true, w: 951, h: 600, gap: 400 }); await clearMany();
    });
    console.log("    (informativo, fora dos limites)  " + line(cold));
    await sleep(500);
  }

  // ───── 1. custo de montar: prévia e aba, três espécies, cada uma é UMA tarefa ─────
  {
    let pv = [], lv = [];
    const seg = await app.measure("montagem: 3 espécies, prévia e aba (6 rodadas)", async () => {
      for (let i = 0; i < 6; i++) {
        pv.push(...(await mountMany(3, { gap: 120 }))); await clearMany();
        lv.push(...(await mountMany(3, { live: true, w: 951, h: 600, gap: 120 }))); await clearMany();
      }
    });
    const mp = med(pv), ml = med(lv), mxp = Math.max(...pv), mxl = Math.max(...lv);
    seg.name += ` · mediana prévia ${r1(mp)} ms (máx ${r1(mxp)}), aba ${r1(ml)} ms (máx ${r1(mxl)})`;
    console.log(`    montagem: prévia mediana ${r1(mp)} ms (máx ${r1(mxp)}) · aba interativa mediana ${r1(ml)} ms (máx ${r1(mxl)}) · tarefas longas ${seg.frames.longTasks}`);
    if (mxp > MOUNT_TASK_MS || mxl > MOUNT_TASK_MS) flag(seg, `montagem passou de ${MOUNT_TASK_MS} ms numa tarefa só: prévia ${r1(mxp)}, aba ${r1(mxl)}`);
    if (seg.frames.longTasks > 0) flag(seg, `${seg.frames.longTasks} tarefa(s) longa(s) (+50 ms) montando diagramas`);
    segments.push(seg);
  }

  // ───── 2. prévias em repouso: 1, 3 e 6 (o alvo é perto da linha de base) ─────
  for (const n of [1, 3, 6]) {
    await mountMany(n, { gap: 150 }); await sleep(2200);
    const idle = await app.idle(5);
    const seg = await app.measure(`${n} prévia(s) em repouso (4 s)`, async () => { await sleep(4000); });
    seg.name += ` · repouso CPU ${idle.cpuPct}% (rend ${idle.rendererCpuPct}%, gpu ${idle.gpuCpuPct}%)`;
    console.log(`    ${n} prévia(s) em repouso: CPU ${idle.cpuPct}% (renderizador ${idle.rendererCpuPct}%, gpu ${idle.gpuCpuPct}%), animações correndo ${await runningDots()}`);
    if (idle.cpuPct > Math.max(2, baseCpu + EXTRA_IDLE[n])) flag(seg, `${n} prévia(s) parada(s) gastam ${idle.cpuPct}% de CPU (linha de base ${baseCpu}% + ${EXTRA_IDLE[n]}%)`);
    if (n <= 3 && (await runningDots()) === 0) flag(seg, "prévia sem nenhuma animação correndo: o loop de vídeo parou");
    segments.push(seg);
    await clearMany(); await sleep(400);
  }

  // ───── 3. abas de diagrama no chat ─────
  await app.go("#/p/p-armes/chat"); await sleep(700);
  segments.push(await app.measure("abas: Camadas e Fluxo de uso do Armes, 4 voltas", async () => {
    for (let i = 0; i < 4; i++) { await tab("Camadas do aplicativo"); await sleep(900); await tab("Fluxo de uso"); await sleep(900); await tab("Resumo"); await sleep(400); }
  }));
  await tab("Camadas do aplicativo"); await sleep(1800);
  {
    const idle = await app.idle(5), k = await viewK();
    const seg = await app.measure("aba de arquitetura parada (3 s)", async () => { await sleep(3000); });
    seg.name += ` · repouso CPU ${idle.cpuPct}% (rend ${idle.rendererCpuPct}%, gpu ${idle.gpuCpuPct}%)`;
    console.log(`    aba arquitetura parada: CPU ${idle.cpuPct}% (renderizador ${idle.rendererCpuPct}%, gpu ${idle.gpuCpuPct}%), zoom ${k}`);
    if (idle.cpuPct > Math.max(LIVE_IDLE_MAX, baseCpu + 1.6)) flag(seg, `aba de arquitetura parada gasta ${idle.cpuPct}% de CPU`);
    segments.push(seg);
  }
  await tab("Fluxo de uso"); await sleep(1800);
  {
    const idle = await app.idle(4);
    const seg = await app.measure("aba de fluxo parada (3 s)", async () => { await sleep(3000); });
    seg.name += ` · repouso CPU ${idle.cpuPct}%`;
    if (idle.cpuPct > Math.max(LIVE_IDLE_MAX, baseCpu + 1.6)) flag(seg, `aba de fluxo parada gasta ${idle.cpuPct}% de CPU`);
    segments.push(seg);
  }

  // ───── 4. troca Chat⇄Whiteboard com abas de diagrama abertas (o caso das quadros longos) ─────
  await tab("Camadas do aplicativo"); await sleep(800);
  segments.push(await app.measure("troca Chat⇄Whiteboard com diagrama aberto (8 voltas)", async () => {
    for (let i = 0; i < 8; i++) { await app.go("#/p/p-armes/board"); await sleep(350); await app.go("#/p/p-armes/chat"); await sleep(350); if (i % 2) await tab("Fluxo de uso"); else await tab("Camadas do aplicativo"); await sleep(300); }
  }));

  // ───── 5. interação na aba: zoom, pan, teclado, seleção, Esc ─────
  await tab("Camadas do aplicativo"); await sleep(1500);
  {
    const seg = await app.measure("aba: zoom, pan, teclado e seleção", async () => {
      const st = await box(".cv-diagram .dg__svg"); if (!st) throw new Error("aba de arquitetura sem .dg__svg visível");
      await ev(() => { window.__sel = []; window.__selOff = AppData.on("board-selection", (d) => window.__sel.push(JSON.parse(JSON.stringify(d)))); });
      await p.mouse.move(st.cx, st.cy);
      for (let i = 0; i < 12; i++) { await p.mouse.wheel({ deltaY: -120 }); await sleep(30); }
      for (let i = 0; i < 12; i++) { await p.mouse.wheel({ deltaY: 120 }); await sleep(30); }
      for (let r = 0; r < 3; r++) { await p.mouse.move(st.x + st.w - 150, st.y + st.h - 120); await p.mouse.down(); await p.mouse.move(st.x + st.w - 300, st.y + st.h - 220, { steps: 14 }); await p.mouse.up(); await sleep(60); }
      await ev(`${visDg(".cv-diagram .dg")}.focus()`);
      for (const k of ["0", "+", "+", "-", "ArrowLeft", "ArrowRight", "0"]) { await p.keyboard.press(k); await sleep(70); }
      await sleep(500);
      const n = await box(".cv-diagram .dgn[data-id='api']");
      if (!n) throw new Error("nó api não encontrado");
      await p.mouse.click(n.cx, n.cy + 10); await sleep(300);
      const last = await ev(() => window.__sel.slice(-1)[0]);
      if (!last || !last.items || last.items[0].id !== "dg:d-armes-camadas:api") throw new Error("seleção não virou referência do chat: " + JSON.stringify(last));
      const chip = await ev(() => [...document.querySelectorAll(".gc-chip")].map((c) => c.textContent.trim()).join("|"));
      if (!/1 item/.test(chip)) throw new Error("chip de contexto não apareceu: " + chip);
      await p.keyboard.press("Escape"); await sleep(300);
      const after = await ev(() => window.__sel.slice(-1)[0].items.length);
      if (after !== 0) throw new Error("Esc não limpou a seleção (" + after + ")");
      await ev(() => { window.__selOff && window.__selOff(); });
    });
    segments.push(seg);
  }

  // ───── 6. grafo vivo (execução do harness): gaveta do agente, aprovar, rodar até o fim ─────
  await app.go("#/p/p-armes/chat"); await sleep(700); await tab("Execução do harness"); await sleep(1800);
  {
    let txt0 = "", txt1 = "", simulated = false;
    const seg = await app.measure("grafo vivo: gaveta, aprovar e executar até o fim (12 s)", async () => {
      const nd = await box(".cv-diagram .dgn[data-id='g-aprova']"); if (!nd) throw new Error("nó de aprovação (g-aprova) não encontrado");
      txt0 = await ev(() => { const e = [...document.querySelectorAll(".dgsum__txt, .dgsum")].find((x) => x.getBoundingClientRect().width > 0); return e ? e.textContent.trim().slice(0, 80) : ""; });
      await p.mouse.click(nd.cx, nd.cy); await sleep(500);
      const ok = await ev(() => { const b = [...document.querySelectorAll("button")].find((x) => x.getBoundingClientRect().width > 0 && x.textContent.trim() === "Aprovar"); if (b) b.click(); return !!b; });
      // o grafo do Armes importado é um retrato (sem simulador): a gaveta abre, mas só um grafo em simulação tem "Aprovar"
      const drawer = await ev(() => [...document.querySelectorAll(".dgdrawer")].some((x) => x.getBoundingClientRect().width > 0));
      if (!drawer) throw new Error("gaveta do nó não abriu");
      simulated = ok;
      if (ok) await sleep(12000); else await sleep(600);
      txt1 = await ev(() => { const e = [...document.querySelectorAll(".dgsum__txt, .dgsum")].find((x) => x.getBoundingClientRect().width > 0); return e ? e.textContent.trim().slice(0, 80) : ""; });
    });
    console.log(`    grafo: antes "${txt0}" | depois "${txt1}"`);
    if (simulated && txt0 === txt1) flag(seg, "o resumo do grafo não mudou depois de aprovar: " + txt1);
    segments.push(seg);
  }

  // ───── 7. pedidos ao chat: peças novas com prévia no chat e aba interativa ─────
  await app.go("#/p/p-armes/chat"); await sleep(700);
  {
    const res = [];
    const seg = await app.measure("pedidos ao chat: arquitetura, fluxo e plano", async () => {
      for (const [phrase, tabHint] of [["mostrar a arquitetura", "Arquitetura de"], ["mostrar o fluxo", "Fluxo de"], ["mostrar o plano de execução", "Plano de execução de"]]) {
        const before = await ev(() => document.querySelectorAll(".gdg__pv .dge--preview, .gc-diagram .dge--preview, .dge--preview").length);
        await sendChat(phrase);
        // a resposta vem do núcleo (modo demo): espera a aba da peça pedida ficar ativa (até 15 s) em vez de um tempo fixo
        await p.waitForFunction((hint) => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].some((t) => t.getBoundingClientRect().width > 0 && t.textContent.includes(hint)), { timeout: 15000, polling: 100 }, tabHint).catch(() => {});
        await sleep(600);
        const st = await ev((hint) => {
          const vis = (e) => e.getBoundingClientRect().width > 0;
          const active = [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].filter(vis).map((t) => t.textContent.trim())[0] || "";
          return { active, prev: [...document.querySelectorAll(".dge--preview")].filter(vis).length, live: [...document.querySelectorAll(".cv-diagram .dge--live .dgn")].filter(vis).length, ok: active.includes(hint) };
        }, tabHint);
        res.push({ phrase, before, ...st });
      }
    });
    console.log("    pedidos ao chat:", JSON.stringify(res.map((r) => ({ p: r.phrase, aba: r.active, prévias: r.prev, nós: r.live }))));
    for (const r of res) {
      if (!r.ok) flag(seg, `"${r.phrase}": aba ativa "${r.active}" não é a peça pedida`);
      if (r.live < 3) flag(seg, `"${r.phrase}": aba interativa sem desenho (${r.live} nós)`);
      if (r.prev < 1) flag(seg, `"${r.phrase}": nenhuma prévia visível no chat`);
    }
    segments.push(seg);
  }

  // ───── 8. whiteboard: tile do diagrama e modal por duplo clique ─────
  await app.go("#/p/p-armes/board"); await sleep(800);
  {
    const seg = await app.measure("whiteboard: tile do diagrama e modal por duplo clique (3x)", async () => {
      const d = await ev(() => AppData.allDiagrams("p-armes").map((x) => ({ id: x.id, benchId: x.benchId })));
      await ev((d) => { AppData.emit("open-diagram", { projectId: "p-armes", benchId: d[0].benchId, diagramId: d[0].id }); }, d);
      await sleep(1500);
      for (let i = 0; i < 3; i++) {
        const tile = await ev(() => { const e = document.querySelector(".wc-diagram"); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, preview: !!e.querySelector(".dge--preview"), nodes: e.querySelectorAll(".dgn").length }; });
        if (!tile) throw new Error("tile .wc-diagram não apareceu na whiteboard");
        if (!tile.preview || tile.nodes < 3) throw new Error("tile sem prévia desenhada: " + JSON.stringify(tile));
        const hid0 = await hidNow();
        await p.mouse.click(tile.x + tile.w / 2, tile.y + tile.h / 2, { clickCount: 2 }); await sleep(900);
        const m = await ev(() => ({ modal: !!document.querySelector(".dge-modal.is-in"), inside: !!(document.activeElement && document.activeElement.closest(".dge-modal")), live: document.querySelectorAll(".dge-modal .dge--live .dgn").length }));
        if (!m.modal || !m.inside || m.live < 3) throw new Error("modal por duplo clique incompleto: " + JSON.stringify(m));
        await p.keyboard.press("Escape"); await sleep(600);
        const c = await ev(() => ({ modal: !!document.querySelector(".dge-modal"), hid: [...document.body.children].filter((x) => x.getAttribute("aria-hidden") === "true").length, ovf: document.documentElement.style.overflow }));
        if (c.modal || c.hid !== hid0 || c.ovf === "hidden") throw new Error("o modal não devolveu o app ao normal: " + JSON.stringify({ ...c, hid0 }));
      }
    });
    segments.push(seg);
  }

  // ───── 9. modal: foco preso, Esc, foco devolvido, botão Fechar, clique no fundo ─────
  {
    const seg = await app.measure("modal: foco, Esc, Fechar, fundo e retorno de foco", async () => {
      const hid0 = await hidNow();
      await ev(() => { let b = document.getElementById("dgx-opener"); if (!b) { b = document.createElement("button"); b.id = "dgx-opener"; b.textContent = "abrir"; b.style.cssText = "position:fixed;left:4px;bottom:4px;z-index:5"; document.body.appendChild(b); } b.focus(); window.__d0 = AppData.allDiagrams("p-armes")[0]; window.__m = DiagramEmbed.modal(window.__d0, {}); });
      await sleep(700);
      const a = await ev(() => { const m = window.__m, r = m.el; return { open: !!r.querySelector(".dge--live .dgn"), role: r.getAttribute("role") || r.querySelector("[role=dialog]")?.getAttribute("role") || "", modalAttr: r.querySelector("[aria-modal]")?.getAttribute("aria-modal") || r.getAttribute("aria-modal"), label: !!(r.getAttribute("aria-label") || r.getAttribute("aria-labelledby") || r.querySelector("[aria-labelledby],[aria-label]")), fundoEscondido: [...document.body.children].filter((x) => x !== r && x.getAttribute("aria-hidden") === "true").length, inert: document.querySelectorAll("[inert]").length }; });
      if (!a.open) throw new Error("modal sem diagrama vivo");
      if (a.fundoEscondido <= hid0) throw new Error("com o modal aberto o fundo não ficou aria-hidden: " + JSON.stringify({ ...a, hid0 }));
      if (a.role !== "dialog") throw new Error("modal sem role=dialog: " + JSON.stringify(a));
      const outside = [];
      const out1 = () => ev(() => !(document.activeElement && document.activeElement.closest(".dge-modal")));
      for (let i = 0; i < 14; i++) { await p.keyboard.press("Tab"); if (await out1()) outside.push(i); }
      await p.keyboard.down("Shift");
      for (let i = 14; i < 26; i++) { await p.keyboard.press("Tab"); if (await out1()) outside.push(i); }
      await p.keyboard.up("Shift");
      if (outside.length) throw new Error("o foco escapou do modal nos passos " + outside.join(","));
      await p.keyboard.press("Escape"); await sleep(500);
      const b = await ev(() => ({ gone: !document.querySelector(".dge-modal"), back: document.activeElement && document.activeElement.id, closed: window.__m.closed }));
      if (!b.gone || b.back !== "dgx-opener") throw new Error("Esc: modal presente ou foco não voltou ao botão que abriu: " + JSON.stringify(b));
      // botão Fechar
      await ev(() => { document.getElementById("dgx-opener").focus(); window.__m = DiagramEmbed.modal(window.__d0, {}); }); await sleep(600);
      await ev(() => document.querySelector(".dge-modal__x").click()); await sleep(500);
      const c = await ev(() => ({ gone: !document.querySelector(".dge-modal"), back: document.activeElement && document.activeElement.id }));
      if (!c.gone || c.back !== "dgx-opener") throw new Error("Fechar: modal presente ou foco não voltou: " + JSON.stringify(c));
      // clique no fundo
      await ev(() => { document.getElementById("dgx-opener").focus(); window.__m = DiagramEmbed.modal(window.__d0, {}); }); await sleep(600);
      await p.mouse.click(6, 300); await sleep(500);
      const d = await ev(() => ({ gone: !document.querySelector(".dge-modal") }));
      if (!d.gone) throw new Error("clique no fundo não fechou o modal");
      await ev(() => document.getElementById("dgx-opener").remove());
    });
    segments.push(seg);
  }

  // ───── 10. modal: abre e fecha com a mesma curva, e dá para interromper nos dois sentidos ─────
  {
    let info = {};
    const seg = await app.measure("modal: abre e fecha simétrico e interrompível", async () => {
      info = await ev(() => new Promise((resolve) => {
        const d = AppData.allDiagrams("p-armes")[0], out = {}, hidN = () => [...document.body.children].filter((x) => x.getAttribute("aria-hidden") === "true").length, sample = (ms, f) => new Promise((r) => { const s = [], t0 = performance.now(); (function tk() { const t = performance.now() - t0; f(s, t); if (t < ms) requestAnimationFrame(tk); else r(s); })(); });
        const op = (root) => root ? +getComputedStyle(root).opacity : null;
        (async () => {
          // curva completa: abre, espera, fecha
          out.hid0 = hidN();
          const m = DiagramEmbed.modal(d, {}); const root = m.el;
          const so = await sample(520, (s, t) => s.push([t, op(root)]));
          const tOpen = (so.find(([t, o]) => o >= 0.99) || [999])[0];
          m.close();
          const sc = await sample(520, (s, t) => s.push([t, op(root.isConnected ? root : null)]));
          const tClose = (sc.find(([t, o]) => o === null || o <= 0.01) || [999])[0];
          const jump = (a) => { let mx = 0; for (let i = 1; i < a.length; i++) if (a[i][1] != null && a[i - 1][1] != null) mx = Math.max(mx, Math.abs(a[i][1] - a[i - 1][1])); return mx; };
          out.tOpen = Math.round(tOpen); out.tClose = Math.round(tClose); out.jumpOpen = +jump(so).toFixed(2); out.jumpClose = +jump(sc).toFixed(2);
          out.monoOpen = so.every((x, i) => i === 0 || x[1] >= so[i - 1][1] - 0.001); out.monoClose = sc.every((x, i) => i === 0 || x[1] == null || sc[i - 1][1] == null || x[1] <= sc[i - 1][1] + 0.001);
          await new Promise((r) => setTimeout(r, 200));
          // interrompido a meio da abertura: fecha sem pular para 1
          const m2 = DiagramEmbed.modal(d, {}), r2 = m2.el; await new Promise((r) => setTimeout(r, 110));
          const oMid = op(r2); m2.close();
          const s2 = await sample(120, (s, t) => s.push([t, op(r2.isConnected ? r2 : null)]));
          out.mid = +oMid.toFixed(2); out.midAfter = s2.slice(0, 4).map((x) => x[1] == null ? null : +x[1].toFixed(2));
          out.midOk = oMid > 0.05 && oMid < 0.99 && s2.slice(0, 4).every((x) => x[1] == null || x[1] <= oMid + 0.12);
          await new Promise((r) => setTimeout(r, 500));
          // interrompido a meio do fechamento: abre outro por cima, sem sobrar um morto
          const m3 = DiagramEmbed.modal(d, {}); await new Promise((r) => setTimeout(r, 450)); m3.close(); await new Promise((r) => setTimeout(r, 90));
          const m4 = DiagramEmbed.modal(d, {}); await new Promise((r) => setTimeout(r, 700));
          out.countOpen = document.querySelectorAll(".dge-modal").length; out.lastIn = !!m4.el.classList.contains("is-in");
          m4.close(); await new Promise((r) => setTimeout(r, 500));
          out.countClosed = document.querySelectorAll(".dge-modal").length;
          out.hid = [...document.body.children].filter((x) => x.getAttribute("aria-hidden") === "true").length; out.ovf = document.documentElement.style.overflow;
          resolve(out);
        })();
      }));
    });
    console.log("    modal:", JSON.stringify(info));
    if (info.tOpen > 450 || info.tClose > 450) flag(seg, `transição lenta: abre ${info.tOpen} ms, fecha ${info.tClose} ms`);
    if (Math.abs(info.tOpen - info.tClose) > 110) flag(seg, `abre (${info.tOpen} ms) e fecha (${info.tClose} ms) não são simétricos`);
    if (info.jumpOpen > 0.45 || info.jumpClose > 0.45) flag(seg, `salto de opacidade entre quadros: abre ${info.jumpOpen}, fecha ${info.jumpClose}`);
    if (!info.monoOpen || !info.monoClose) flag(seg, "a opacidade não é monótona (pisca)");
    if (!info.midOk) flag(seg, "fechar no meio da abertura salta em vez de seguir de onde estava: " + JSON.stringify({ mid: info.mid, depois: info.midAfter }));
    if (info.countOpen !== 1 || !info.lastIn) flag(seg, `abrir durante o fechamento deixou ${info.countOpen} modal(is)`);
    if (info.countClosed !== 0 || info.hid !== info.hid0 || info.ovf === "hidden") flag(seg, "depois de fechar sobrou modal, aria-hidden ou overflow: " + JSON.stringify({ n: info.countClosed, hid: info.hid, hid0: info.hid0, ovf: info.ovf }));
    segments.push(seg);
  }

  // ───── 11. prévia: muda, re-ajusta, pausa fora da tela / janela oculta / movimento reduzido ─────
  await app.go("#/"); await sleep(400);
  {
    const seg = await app.measure("prévia: sem interação, re-ajuste, pausa e movimento reduzido", async () => {
      await mountMany(3, { gap: 100 }); await sleep(900);
      // 11.1 muda: nada focável, nada recebe ponteiro, clique atravessa
      const s1 = await ev(() => { const bx = window.__dgx[0].box, e = bx.querySelector(".dge"); const r = bx.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { pe: getComputedStyle(e).pointerEvents, focus: bx.querySelectorAll("button,a[href],input,textarea,select,[tabindex]:not([tabindex='-1'])").length, hit: !!(top && top.closest(".dge")), role: e.getAttribute("role") }; });
      if (s1.pe !== "none" || s1.focus || s1.hit || s1.role !== "img") throw new Error("prévia não é muda: " + JSON.stringify(s1));
      // 11.2 re-ajuste ao redimensionar (cada espécie): cresce, depois encolhe
      for (const i of [0, 1, 2]) {
        const r = await ev(async (i) => {
          const q = window.__dgx[i], bx = q.box, k = () => q.inst.viewer.view.k, inside = () => { const w = bx.querySelector(".dg__world").getBoundingClientRect(), b = bx.getBoundingClientRect(); return w.left >= b.left - 2 && w.right <= b.right + 2 && w.top >= b.top - 2 && w.bottom <= b.bottom + 2; };
          const wait = () => new Promise((r) => setTimeout(r, 450));
          const k0 = k(), in0 = inside(); bx.style.width = "300px"; bx.style.height = "180px"; await wait(); const k1 = k(), in1 = inside();
          bx.style.width = "480px"; bx.style.height = "300px"; await wait(); const k2 = k(), in2 = inside();
          bx.style.width = "420px"; bx.style.height = "250px"; await wait();
          return { k0, k1, k2, in0, in1, in2 };
        }, i);
        if (!(r.k1 < r.k0 && r.k2 > r.k1) || !r.in0 || !r.in1 || !r.in2) throw new Error(`espécie ${i}: o ajuste não acompanhou o tamanho: ` + JSON.stringify(r));
      }
      // 11.3 pausa: fora da tela, janela oculta
      const run0 = await runningDots(); if (run0 === 0) throw new Error("prévias sem animação correndo no início");
      await ev(() => { document.getElementById("dgx-host").style.left = "-4000px"; }); await sleep(500);
      const offs = await runningDots(); if (offs !== 0) throw new Error(`fora da tela ainda correm ${offs} animações`);
      await ev(() => { document.getElementById("dgx-host").style.left = "8px"; }); await sleep(500);
      const back = await runningDots(); if (back === 0) throw new Error("ao voltar para a tela as animações não retomaram");
      await ev(() => { Object.defineProperty(document, "hidden", { get: () => true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }); await sleep(300);
      const hid = await runningDots();
      await ev(() => { delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); }); await sleep(400);
      const unhid = await runningDots();
      if (hid !== 0) throw new Error(`janela oculta mas correm ${hid} animações`);
      if (unhid === 0) throw new Error("janela de volta mas as animações não retomaram");
      // 11.4 movimento reduzido: nada corre (em novas e nas já montadas)
      await app.cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }); await sleep(500);
      const redOld = await runningDots();
      await clearMany(); await mountMany(3, { gap: 100 }); await sleep(900);
      const redNew = await runningDots();
      await app.cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
      await clearMany();
      if (redOld !== 0 || redNew !== 0) throw new Error(`movimento reduzido mas correm animações: montadas antes ${redOld}, novas ${redNew}`);
    });
    segments.push(seg);
  }

  // ───── 12. destroy() não deixa nada vivo: rAF, observadores, ouvintes, temporizadores ─────
  {
    let delta = {};
    const seg = await app.measure("destroy: sem rAF, observador, ouvinte nem temporizador vivo", async () => {
      await ev(() => {
        if (window.__dgi) return;
        const I = (window.__dgi = { raf: new Set(), ro: 0, io: 0, mo: 0, tm: new Set(), iv: new Set(), ls: {} });
        const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
        window.requestAnimationFrame = (cb) => { const id = raf((t) => { I.raf.delete(id); cb(t); }); I.raf.add(id); return id; };
        window.cancelAnimationFrame = (id) => { I.raf.delete(id); caf(id); };
        const st = window.setTimeout.bind(window), ct = window.clearTimeout.bind(window), si = window.setInterval.bind(window), ci = window.clearInterval.bind(window);
        window.setTimeout = (fn, ms, ...a) => { const id = st((...x) => { I.tm.delete(id); if (typeof fn === "function") fn(...x); }, ms, ...a); I.tm.add(id); return id; };
        window.clearTimeout = (id) => { I.tm.delete(id); ct(id); };
        window.setInterval = (fn, ms, ...a) => { const id = si(fn, ms, ...a); I.iv.add(id); return id; };
        window.clearInterval = (id) => { I.iv.delete(id); ci(id); };
        const wrapObs = (nm, key) => { const O = window[nm]; window[nm] = class extends O { constructor(cb, o) { super(cb, o); this.__n = 0; } observe(...a) { this.__n++; I[key]++; return super.observe(...a); } unobserve(...a) { if (this.__n > 0) { this.__n--; I[key]--; } return super.unobserve(...a); } disconnect() { I[key] -= this.__n; this.__n = 0; return super.disconnect(); } }; };
        wrapObs("ResizeObserver", "ro"); wrapObs("IntersectionObserver", "io"); wrapObs("MutationObserver", "mo");
        const EA = EventTarget.prototype.addEventListener, ER = EventTarget.prototype.removeEventListener;
        const kindOf = (t) => (t === document ? "document" : t === window ? "window" : (typeof MediaQueryList !== "undefined" && t instanceof MediaQueryList) ? "mql" : null);
        EventTarget.prototype.addEventListener = function (type, fn, o) { const k = kindOf(this); if (k && fn) { const s = k + ":" + type; I.ls[s] = (I.ls[s] || 0) + 1; } return EA.call(this, type, fn, o); };
        EventTarget.prototype.removeEventListener = function (type, fn, o) { const k = kindOf(this); if (k && fn) { const s = k + ":" + type; if (I.ls[s] > 0) I.ls[s]--; } return ER.call(this, type, fn, o); };
      });
      const snap = () => ev(() => { const I = window.__dgi; return { raf: I.raf.size, ro: I.ro, io: I.io, mo: I.mo, tm: I.tm.size, iv: I.iv.size, ls: { ...I.ls } }; });
      await sleep(1500); const a = await snap();
      await mountMany(9, { gap: 80 }); await mountMany(3, { live: true, w: 951, h: 600, gap: 120 }); await sleep(900);
      await ev(() => { window.__d0 = AppData.allDiagrams("p-armes")[0]; });
      for (let i = 0; i < 3; i++) { await ev(() => { window.__m = DiagramEmbed.modal(window.__d0, {}); }); await sleep(700); await ev(() => window.__m.close()); await sleep(450); }
      const mid = await snap();
      await clearMany(); await sleep(1800);
      const b = await snap();
      const ls = {}; for (const k of new Set([...Object.keys(a.ls), ...Object.keys(b.ls)])) { const d = (b.ls[k] || 0) - (a.ls[k] || 0); if (d) ls[k] = d; }
      delta = { raf: b.raf - a.raf, ro: b.ro - a.ro, io: b.io - a.io, mo: b.mo - a.mo, tm: b.tm - a.tm, iv: b.iv - a.iv, ls, durante: { ro: mid.ro - a.ro, io: mid.io - a.io, raf: mid.raf - a.raf } };
    });
    console.log("    destroy, saldo depois de montar e desmontar 12 diagramas + 3 modais:", JSON.stringify(delta));
    if (delta.raf > 0) flag(seg, `${delta.raf} rAF pendente(s) depois do destroy`);
    if (delta.ro > 0 || delta.io > 0 || delta.mo > 0) flag(seg, `observadores vivos depois do destroy: ResizeObserver ${delta.ro}, IntersectionObserver ${delta.io}, MutationObserver ${delta.mo}`);
    if (delta.iv > 0) flag(seg, `${delta.iv} setInterval vivo depois do destroy`);
    if (delta.tm > 2) flag(seg, `${delta.tm} setTimeout pendente(s) depois do destroy`);
    if (Object.keys(delta.ls).length) flag(seg, "ouvintes em document/window/matchMedia que sobraram: " + JSON.stringify(delta.ls));
    if (delta.durante.ro < 1) flag(seg, "a medição de observadores não pegou nada (instrumentação quebrada?)");
    segments.push(seg);
  }

  // ───── 13. vazamento: 50 prévias, abas vivas, 30 modais, voltas de rotas ─────
  const cycle = async (n, fn) => { for (let i = 0; i < n; i++) await fn(i); };
  const previewCycle = () => ev(async (n) => {
    const kinds = ["architecture", "flow", "graph"];
    for (let i = 0; i < n; i++) {
      const host = document.createElement("div"); host.style.cssText = "position:fixed;left:8px;top:8px;width:420px;height:250px;z-index:99999"; document.body.appendChild(host);
      const inst = DiagramEmbed.mount(host, { id: "lk" + i, title: "x", kind: kinds[i % 3] }, { interactive: false, fit: true });
      while (!inst.viewer) await new Promise((r) => setTimeout(r, 0));
      await new Promise((r) => setTimeout(r, 40)); inst.destroy(); host.remove();
    }
  }, 50);
  const liveCycle = () => ev(async (n) => {
    const kinds = ["architecture", "flow", "graph"];
    for (let i = 0; i < n; i++) {
      const host = document.createElement("div"); host.style.cssText = "position:fixed;left:8px;top:8px;width:951px;height:700px;z-index:99999"; document.body.appendChild(host);
      const inst = DiagramEmbed.mount(host, { id: "lv" + i, title: "x", kind: kinds[i % 3] }, { interactive: true, fit: true });
      while (!inst.viewer) await new Promise((r) => setTimeout(r, 0));
      await new Promise((r) => setTimeout(r, 120)); inst.destroy(); host.remove();
    }
  }, 18);
  const modalCycle = () => ev(async (n) => {
    const d = AppData.allDiagrams("p-armes")[0];
    for (let i = 0; i < n; i++) { const m = DiagramEmbed.modal(d, {}); await new Promise((r) => setTimeout(r, 380)); m.close(); await new Promise((r) => setTimeout(r, 400)); }
  }, 30);
  const leak = async (title, warm, fn) => {
    await warm(); await sleep(400);
    const heapBefore = await app.heapMB(), nodesBefore = await app.nodeCount();
    const seg = await app.measure(title, fn);
    await sleep(600);
    const g = { name: title, heapBefore, heapAfter: await app.heapMB(), nodesBefore, nodesAfter: await app.nodeCount() };
    growth.push(g); segments.push(seg);
    return g;
  };
  await app.go("#/"); await sleep(400);
  await leak("50 prévias montadas e desmontadas (2 rodadas, 100 no total)", async () => { await previewCycle(); }, async () => { await previewCycle(); await previewCycle(); });
  await leak("18 abas interativas montadas e desmontadas (2 rodadas)", async () => { await liveCycle(); }, async () => { await liveCycle(); await liveCycle(); });
  await app.go("#/p/p-armes/board"); await sleep(600);
  await leak("30 aberturas e fechamentos do modal (2 rodadas, 60 no total)", async () => { await modalCycle(); }, async () => { await modalCycle(); await modalCycle(); });
  await app.go("#/p/p-armes/chat"); await sleep(600); await tab("Camadas do aplicativo"); await sleep(600);
  await leak("12 voltas de rotas chat/whiteboard/home com diagramas", async () => { for (const h of ["#/p/p-armes/chat", "#/p/p-armes/board", "#/"]) { await app.go(h); await sleep(120); } }, async () => {
    for (let i = 0; i < 12; i++) for (const h of ["#/p/p-armes/chat", "#/p/p-armes/board", "#/"]) { await app.go(h); await sleep(100); }
  });

  // ───── fim: nada de diagrama vivo, para o repouso do perf.mjs valer ─────
  await app.go("#/"); await sleep(800);
  const left = await ev(() => ({ dge: document.querySelectorAll(".dge").length, modal: document.querySelectorAll(".dge-modal").length, dots: document.querySelectorAll(".dg__dot").length }));
  if (left.dge || left.modal) segments.push({ ...(await app.measure("fim: nenhum diagrama vivo", async () => { await sleep(300); })), error: "sobrou diagrama ou modal depois de sair das telas: " + JSON.stringify(left) });
  return { segments, growth };
}
