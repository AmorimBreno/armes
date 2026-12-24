/* Armes · Rascunho: guarda o whiteboard solto (tela #/rascunho) até a pessoa apagar. Global: ArmesDraft.
   Um quadro só. No app de desktop vai para %APPDATA%\Armes\rascunho.json pela ponte window.armesDesktop.draft (o caminho é fixo no processo principal);
   no navegador (demonstração) cai no localStorage ("armes-draft"). O conteúdo é o mesmo { v:1, items, folders, objs, ... } que o BoardApp
   serializa; o quadro vive em AppData.draft.board (objeto à parte, que NUNCA entra em AppData.projects).

   Salvar: o BoardApp grava no objeto a cada ~350 ms de mudança e avisa com AppData 'board-saved'; aqui o disco recebe depois de uma pausa curta
   (0,6 s sem mudar, no máximo 4 s seguidos mexendo) e na hora ao sair da tela, ao esconder a janela e ao fechar (pagehide/beforeunload, de forma síncrona).
   Fotos: ficam dentro do arquivo como data URL, reduzidas a no máximo 1600 px (prepareImage). Teto do arquivo: 40 MB (4 milhões de caracteres no navegador). */
(function (g) {
  "use strict";
  const AD = g.AppData;
  const ID = "__rascunho", KEY = "armes-draft";
  const DELAY = 600, MAXWAIT = 4000, RETRY = 5000;
  const CAP_DISK = 40 * 1024 * 1024, CAP_LOCAL = 4000000, ROOM = 256 * 1024;
  const MAX_SIDE = 1600, KEEP_BYTES = 600 * 1024, ASIS_MAX = 2 * 1024 * 1024, JPEG_Q = 0.85;

  const hasDisk = () => !!(g.armesDesktop && g.armesDesktop.draft);
  let forceLocal = false;                       // gancho de teste: usa o localStorage mesmo dentro do Electron
  const viaDisk = () => hasDisk() && !forceLocal;
  const cap = () => (viaDisk() ? CAP_DISK : CAP_LOCAL);

  /* ───────── conferência do formato (o arquivo é de fora: nunca confie nele) ───────── */
  const num = (v) => typeof v === "number" && isFinite(v);
  const obj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const KINDS = ["doc", "note", "photo", "text", "copy", "diagram", "page", "cal"];
  const SHAPES = ["rect", "ellipse", "diamond", "line", "arrow"];
  const COLORS = ["ink", "blue", "green", "orange", "red", "violet", "yellow"];
  const okItem = (q) => obj(q) && typeof q.id === "string" && KINDS.indexOf(q.kind) > -1 && obj(q.spec) && num(q.w) && num(q.x) && num(q.y) && num(q.rot)
    && (q.spec.src === undefined || typeof q.spec.src === "string");
  const okObj = (o) => obj(o) && obj(o.p) && obj(o.g0) && num(o.dx) && num(o.dy) && num(o.p.width) && COLORS.indexOf(o.p.color) > -1
    && (o.type === "pencil" ? Array.isArray(o.pts) && o.pts.length > 0 && o.pts.every((p) => Array.isArray(p) && num(p[0]) && num(p[1]))
      : o.type === "shape" && SHAPES.indexOf(o.p.shape) > -1 && num(o.g0.x0) && num(o.g0.y0) && num(o.g0.x1) && num(o.g0.y1));
  const okFolder = (f) => obj(f) && typeof f.id === "string" && typeof f.titulo === "string" && num(f.sw) && num(f.bx) && num(f.by) && Array.isArray(f.items) && f.items.every(okItem)
    && (f.objs === undefined || (Array.isArray(f.objs) && f.objs.every(okObj)));
  function validBoard(b) {
    return obj(b) && b.v === 1 && obj(b.n) && num(b.n.idN) && num(b.n.folderN) && num(b.n.objN) && obj(b.n.cnt)
      && obj(b.pan) && num(b.pan.x) && num(b.pan.y) && num(b.z) && b.z > 0
      && Array.isArray(b.items) && b.items.every(okItem) && Array.isArray(b.folders) && b.folders.every(okFolder) && Array.isArray(b.objs) && b.objs.every(okObj);
  }

  /* tamanho aproximado em caracteres (o JSON gravado fica muito perto disto): anda pela árvore e soma os textos, sem copiar nada */
  function sizeOf(v) {
    if (typeof v === "string") return v.length + 2;
    if (v === null || typeof v !== "object") return 8;
    let n = 2;
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) n += sizeOf(v[i]) + 1; return n; }
    for (const k in v) n += k.length + 4 + sizeOf(v[k]);
    return n;
  }

  /* "nada mudou": compara o quadro de agora com o que está no disco, campo a campo. Os textos (fotos em data URL) são os MESMOS objetos nos dois lados, então a comparação custa
     o número de nós, não o tamanho das fotos. O contador de ids dos traços (n.objN) sobe a cada montagem sem que nada tenha mudado: não conta. */
  function eq(a, b) {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!eq(a[i], b[i])) return false; return true; }
    const ka = Object.keys(a); if (ka.length !== Object.keys(b).length) return false;
    for (const k of ka) if (!(k in b) || !eq(a[k], b[k])) return false;
    return true;
  }
  function sameBoard(a, b) {
    if (a === b) return true;
    if (!a || !b) return false;
    const strip = (n) => { const c = Object.assign({}, n); delete c.objN; return c; };
    if (!eq(strip(a.n), strip(b.n))) return false;
    for (const k of Object.keys(a)) if (k !== "n" && !eq(a[k], b[k])) return false;
    return Object.keys(a).length === Object.keys(b).length;
  }
  const isEmpty = (b) => !b.items.length && !b.folders.length && !b.objs.length;

  /* ───────── estado ───────── */
  /* hold: a última gravação falhou por um motivo que só uma edição da pessoa muda ("cheio"): não tenta de novo sozinho.
     clearing: apagando ou descartando agora: nada é gravado até terminar. copy: nome da cópia de recuperação guardada ao abrir. */
  const S = { loaded: null, board: null, saved: null, dirty: false, hold: false, clearing: false, t: 0, tMax: 0, running: null, gen: 0, flusher: null, status: "ok", reason: "", locked: false, notice: null, copy: "", bytes: 0, subs: [] };
  const notify = () => S.subs.slice().forEach((f) => { try { f({ state: S.status, reason: S.reason }); } catch (e) { console.error(e); } });
  /** não deu para ler (ou guardar a cópia do arquivo ruim): o que está no disco pode ser a única versão, então nada é gravado por cima */
  function lock(reason) { S.locked = true; S.status = "failed"; S.reason = reason || "disco"; notify(); return { ok: false, reason: S.reason }; }
  const FINAL = ["cheio", "formato", "origem"];

  /* ───────── armazenamento ───────── */
  function localLoad() {
    let raw = null;
    try { raw = g.localStorage.getItem(KEY); } catch (e) { return { ok: true, data: null }; }   // armazenamento bloqueado: o quadro funciona, mas não grava (o aviso sai no primeiro salvamento)
    if (raw == null) return { ok: true, data: null };
    try {
      const data = JSON.parse(raw);
      if (!obj(data) || data.v !== 1) throw new Error("formato");
      return { ok: true, data, bytes: raw.length };
    } catch (e) {
      try { g.localStorage.setItem(KEY + "-bak", raw); g.localStorage.removeItem(KEY); }   // só tira o original depois de a cópia existir
      catch (e2) { return { ok: false, reason: "disco" }; }
      return { ok: true, data: null, recovered: "corrompido" };
    }
  }
  function localSave(board) {
    try {
      const json = JSON.stringify(board);
      if (json.length > CAP_LOCAL) return { ok: false, reason: "cheio" };
      g.localStorage.setItem(KEY, json);
      return { ok: true, bytes: json.length };
    } catch (e) { return { ok: false, reason: /quota/i.test((e && e.name) + " " + (e && e.message)) ? "cheio" : "disco" }; }
  }
  async function send(board) {
    if (sizeOf(board) > cap() + ROOM) return { ok: false, reason: "cheio" };   // claramente acima do teto: nem manda os 40 MB pela ponte
    if (viaDisk()) { try { return await g.armesDesktop.draft.save(board); } catch (e) { return { ok: false, reason: "ipc" }; } }
    return localSave(board);
  }

  /* ───────── fotos que vieram de outro quadro (blob:) ─────────
     Copiar uma foto de um projeto e colar no Rascunho traz um endereço blob:, que morre quando o app fecha. No que vai para o disco, cada blob: vira data URL
     (convertido uma vez só; o quadro vivo continua com o blob: enquanto a sessão durar). */
  const blobMap = new Map(), blobWork = new Map();
  const blobsOf = (b) => { const out = new Set(), add = (q) => { const s = q && q.spec && q.spec.src; if (typeof s === "string" && s.slice(0, 5) === "blob:") out.add(s); }; (b.items || []).forEach(add); (b.folders || []).forEach((f) => (f.items || []).forEach(add)); return out; };
  function blobsReady(b) {
    const ps = [];
    blobsOf(b).forEach((u) => {
      if (blobMap.has(u)) return;
      if (!blobWork.has(u)) blobWork.set(u, fromUrl(u).then((d) => { blobMap.set(u, d); }, () => { blobMap.set(u, null); }).then(() => { blobWork.delete(u); }));
      ps.push(blobWork.get(u));
    });
    return ps.length ? Promise.all(ps) : null;
  }
  function withBlobs(b) {
    const m = blobsOf(b); if (!m.size) return b;
    const fix = (q) => { const d = q && q.spec && blobMap.get(q.spec.src); return d ? Object.assign({}, q, { spec: Object.assign({}, q.spec, { src: d }) }) : q; };
    return Object.assign({}, b, { items: b.items.map(fix), folders: b.folders.map((f) => Object.assign({}, f, { items: f.items.map(fix) })) });
  }

  /* ───────── gravar ───────── */
  function cancel() { clearTimeout(S.t); clearTimeout(S.tMax); S.t = S.tMax = 0; }
  function touch() {
    S.dirty = true; S.hold = false; clearTimeout(S.t); S.t = setTimeout(run, DELAY);   // uma edição da pessoa: vale tentar de novo
    if (!S.tMax) S.tMax = setTimeout(run, MAXWAIT);
  }
  function settle(r) {
    if (r && r.ok) { S.bytes = r.bytes || 0; S.hold = false; if (S.status !== "ok") { S.status = "ok"; S.reason = ""; notify(); } return; }
    S.dirty = true;
    const reason = (r && r.reason) || "disco";
    S.hold = FINAL.indexOf(reason) > -1;   // "cheio" só muda com uma edição da pessoa: sem tentar de novo, sem mandar 40 MB pela ponte a cada 0,6 s
    if (S.status !== "failed" || S.reason !== reason) { S.status = "failed"; S.reason = reason; notify(); }
    if (!S.hold && !S.t) S.t = setTimeout(run, RETRY);   // disco ocupado ou sem espaço: tenta de novo
  }
  /** o quadro vivo já é o que está no disco (ou é vazio e não há arquivo): não há o que gravar. Só abrir e olhar o rascunho nunca mexe no arquivo. */
  const unchanged = (b) => (S.saved === null ? isEmpty(b) : sameBoard(b, S.saved));
  function run() {
    cancel();
    if (S.running) return S.running;
    if (!S.dirty || !S.board || S.locked || S.hold || S.clearing) return Promise.resolve();
    const gen = S.gen;
    S.running = (async () => {
      try {
        S.dirty = false;
        const w = blobsReady(S.board); if (w) await w;
        if (gen !== S.gen) return;
        const live = S.board;   // o mais novo na hora de enviar
        if (!live || unchanged(live)) return;
        const r = await send(withBlobs(live));
        if (gen !== S.gen) return;
        if (r && r.ok) S.saved = live;
        settle(r);
      } catch (e) { console.error(e); if (gen === S.gen) settle({ ok: false, reason: "ipc" }); }
    })().then(() => { S.running = null; if (S.dirty && !S.t && !S.locked && !S.hold && !S.clearing) S.t = setTimeout(run, DELAY); }, () => { S.running = null; });
    return S.running;
  }
  /** descarrega agora, esperando a gravação terminar (ao sair da tela, ao esconder a janela) */
  async function flush() {
    if (S.flusher) { try { S.flusher(); } catch (e) { console.error(e); } }
    cancel();
    if (S.running) await S.running;
    if (S.dirty && !S.locked && !S.hold && !S.clearing) await run();
  }
  /** descarrega agora e sem esperar ninguém (ao fechar a janela: não há "depois") */
  function flushSync() {
    if (S.flusher) { try { S.flusher(); } catch (e) { console.error(e); } }
    cancel();
    if (!S.dirty || !S.board || S.locked || S.hold || S.clearing) return;
    if (unchanged(S.board)) { S.dirty = false; return; }
    const board = withBlobs(S.board);
    let r = null;
    if (viaDisk()) { try { r = g.armesDesktop.draft.flush(board); } catch (e) { r = null; } } else r = localSave(board);
    if (r && r.ok) { S.dirty = false; S.saved = S.board; }
  }
  g.addEventListener("pagehide", flushSync);
  g.addEventListener("beforeunload", flushSync);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
  if (AD) AD.on("board-saved", (e) => { if (!e || e.projectId !== ID || !e.board) return; S.board = e.board; if (S.locked || unchanged(e.board)) return; touch(); const w = blobsReady(e.board); if (w) w.catch(() => {}); });

  /* ───────── abrir e apagar ───────── */
  function load() {
    if (S.loaded) return S.loaded;
    const p = (async () => {
      let r = null;
      if (viaDisk()) { try { r = await g.armesDesktop.draft.load(); } catch (e) { r = { ok: false, reason: "ipc" }; } } else r = localLoad();
      if (!r || !r.ok) return lock(r && r.reason);   // não deu para ler: não grava por cima do que pode estar lá
      let board = r.data || null, recovered = r.recovered || null, copy = r.copy || "";
      if (board && !validBoard(board)) {
        board = null; recovered = "formato";
        const q = await keepBad(r.data);
        if (!q.ok) return lock(q.reason);   // o arquivo ruim continua no lugar e sem cópia: não grava por cima
        copy = q.copy || "";
      }
      S.locked = false; S.hold = false; S.board = board; S.saved = board; AD.draft.board = board; S.notice = recovered; S.copy = copy; S.bytes = r.bytes || 0;
      if (S.status !== "ok") { S.status = "ok"; S.reason = ""; notify(); }
      return { ok: true };
    })();
    S.loaded = p;
    p.then((r) => { if (!r.ok && S.loaded === p) S.loaded = null; });   // falhou: a próxima visita tenta de novo
    return p;
  }
  /** guarda o arquivo ruim como cópia de recuperação e o tira do lugar. { ok:true, copy } só depois de a cópia existir; { ok:false } deixa tudo como está.
      `raw` (opcional) é o conteúdo já lido, para o localStorage. */
  async function keepBad(raw) {
    if (viaDisk()) {
      let q = null; try { q = await g.armesDesktop.draft.quarantine(); } catch (e) { q = null; }
      return q && q.ok ? { ok: true, copy: q.copy || "" } : { ok: false, reason: (q && q.reason) || "disco" };
    }
    try {
      const txt = raw !== undefined ? JSON.stringify(raw) : g.localStorage.getItem(KEY);
      if (txt) g.localStorage.setItem(KEY + "-bak", txt);   // a cópia primeiro; só então o original sai
      g.localStorage.removeItem(KEY);
      return { ok: true, copy: "" };
    } catch (e) { return { ok: false, reason: "disco" }; }
  }
  /** o quadro salvo não montou (arquivo de formato válido, mas com algo que o quadro não entende): guarda a cópia e começa vazio. Sem cópia, trava e não grava por cima. */
  async function discard() {
    cancel(); S.gen++;
    if (S.running) { try { await S.running; } catch (e) { /* ignora */ } }
    cancel(); S.dirty = false; S.clearing = true;
    let q = null;
    try { q = await keepBad(); } finally { S.clearing = false; }
    S.board = null; S.saved = null; S.dirty = false; S.hold = false; AD.draft.board = null;
    if (!q.ok) { lock(q.reason); return; }
    S.notice = "formato"; S.copy = q.copy || "";
  }
  async function clear() {
    cancel(); S.gen++;
    if (S.running) { try { await S.running; } catch (e) { /* ignora */ } }
    cancel(); S.dirty = false; S.clearing = true;   // enquanto apaga, nenhuma gravação sai (o quadro velho não pode voltar depois de apagado)
    let r = null;
    try {
      if (viaDisk()) { try { r = await g.armesDesktop.draft.clear(); } catch (e) { r = { ok: false, reason: "ipc" }; } }
      else { try { g.localStorage.removeItem(KEY); g.localStorage.removeItem(KEY + "-bak"); r = { ok: true }; } catch (e) { r = { ok: false, reason: "disco" }; } }
    } finally { S.clearing = false; }
    if (!r || !r.ok) { if (S.board) touch(); return { ok: false, reason: (r && r.reason) || "disco" }; }   // não apagou: o quadro continua valendo
    cancel();
    S.board = null; S.saved = null; S.dirty = false; S.hold = false; S.locked = false; S.notice = null; S.copy = ""; S.bytes = 0; AD.draft.board = null; blobMap.clear();
    S.loaded = Promise.resolve({ ok: true });
    if (S.status !== "ok") { S.status = "ok"; S.reason = ""; notify(); }
    return { ok: true };
  }

  /* ───────── fotos: reduzir antes de guardar ───────── */
  const r4 = (n) => Math.round(n * 10000) / 10000;
  const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp", svg: "image/svg+xml" };
  const readDataURL = (f) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => rej(fr.error); fr.readAsDataURL(f); });
  /** desenha a imagem no tamanho pedido: PNG se tiver transparência de verdade, JPEG (0,85) se não */
  function raster(source, w, h, mayAlpha) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: !!mayAlpha });
    x.imageSmoothingQuality = "high"; x.drawImage(source, 0, 0, w, h);
    if (mayAlpha) { const d = x.getImageData(0, 0, w, h).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return c.toDataURL("image/png"); }
    return c.toDataURL("image/jpeg", JPEG_Q);
  }
  async function fromUrl(u) {
    const im = new Image(); im.src = u; await im.decode();
    const w0 = im.naturalWidth, h0 = im.naturalHeight, k = Math.min(1, MAX_SIDE / Math.max(w0, h0));
    const out = raster(im, Math.max(1, Math.round(w0 * k)), Math.max(1, Math.round(h0 * k)), true);
    if (out.length < 8) throw new Error("vazio");
    return out;
  }
  /** Prepara uma imagem para ir dentro do arquivo. Devolve { src, ratio, w, h } ou { error: "grande"|"ilegivel", name }.
      ratio = largura ÷ altura da imagem ORIGINAL (a proporção não muda com a redução). */
  async function prepareImage(file) {
    const name = (file && file.name) || "imagem";
    const type = String(file.type || MIME[(name.split(".").pop() || "").toLowerCase()] || "").toLowerCase();
    try {
      if (type === "image/gif" || type === "image/svg+xml") {   // GIF animado e SVG não passam por canvas (perderiam o movimento e o vetor): ficam como estão, se forem pequenos
        if (file.size > ASIS_MAX) return { error: "grande", name };
        const src = await readDataURL(file), im = new Image(); im.src = src;
        let w = 0, h = 0; try { await im.decode(); w = im.naturalWidth; h = im.naturalHeight; } catch (e) { /* SVG sem tamanho próprio: o quadro mede ao carregar */ }
        return { src, ratio: w > 0 && h > 0 ? r4(w / h) : 0, w, h };
      }
      const bmp = await createImageBitmap(file);   // respeita a orientação do EXIF
      const w0 = bmp.width, h0 = bmp.height, k = Math.min(1, MAX_SIDE / Math.max(w0, h0));
      const keepable = /^image\/(png|jpeg|webp|avif)$/.test(type);
      let src;
      if (k === 1 && keepable && file.size <= KEEP_BYTES) { bmp.close(); src = await readDataURL(file); }   // já é pequena: sem recompressão, sem perda
      else {
        const out = raster(bmp, Math.max(1, Math.round(w0 * k)), Math.max(1, Math.round(h0 * k)), !/jpe?g/.test(type)); bmp.close();
        if (out.length < 8) return { error: "ilegivel", name };
        src = out;
        if (k === 1 && keepable && file.size * 1.4 <= out.length) src = await readDataURL(file);   // recomprimir não ajudou: fica o original
      }
      return { src, ratio: r4(w0 / h0), w: w0, h: h0 };
    } catch (e) { return { error: "ilegivel", name }; }
  }

  g.ArmesDraft = {
    ID, load, flush, flushSync, clear, discard, prepareImage,
    /** o BoardApp registra o que grava o quadro agora (flusher) ao montar e remove ao desmontar */
    attach(fn) { S.flusher = fn; }, detach() { S.flusher = null; },
    /** aviso único do que aconteceu ao abrir: "corrompido" | "grande" | "formato" (o arquivo ruim foi guardado como rascunho.bak.json) ou null */
    takeNotice() { const n = S.notice; S.notice = null; return n; },
    /** nome da cópia de recuperação do aviso acima (no navegador não há nome de arquivo: devolve "") */
    noticeCopy: () => S.copy,
    status: () => ({ state: S.status, reason: S.reason, where: viaDisk() ? "computador" : "navegador", locked: S.locked }),
    onStatus(fn) { S.subs.push(fn); return () => { S.subs = S.subs.filter((f) => f !== fn); }; },
    size: sizeOf, cap, fits: (used, add) => used + add + ROOM <= cap(), validBoard,
    /** só para testes: usar o localStorage mesmo no Electron */
    _forceLocal(on) { forceLocal = !!on; S.loaded = null; },
  };
})(window);
