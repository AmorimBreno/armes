/* Armes · board-send.js: leva itens de um quadro para outro (projeto → projeto, rascunho → projeto, projeto → rascunho) sem abrir o de destino.
   Global: ArmesQuadros.
     destinos(menosId) → [{ id, nome, rascunho }]
     enviar(peças, paraId) → Promise<{ n }>    peças = { items, folders, objs } no formato da área de transferência do quadro (board-app.js, srcOf)
     doQuadro(board) → peças                   um quadro salvo inteiro
     imagens(peças, paraId) → Promise<peças>   as imagens que moram em outro projeto (ou dentro do rascunho) são copiadas para o destino
     estranhas(peças, paraId) → bool           há imagem que o destino não alcança sozinho?
   O original nunca muda. Grava pelo mesmo caminho do quadro aberto ('board-saved'): núcleo no projeto, disco no rascunho. */
(function (g) {
  "use strict";
  const AD = g.AppData, clone = (v) => JSON.parse(JSON.stringify(v));
  const DRAFT = () => AD.draft.id;
  const cada = (s, fn) => { s.items.forEach(fn); s.folders.forEach((f) => f.items.forEach(fn)); };
  const srcDe = (q) => (q && q.spec && typeof q.spec.src === "string" ? q.spec.src : "");
  /* de quem é a imagem: "blob" (desta sessão), "dado" (dentro do quadro), o id do projeto, ou "" (não é imagem de ninguém) */
  function dono(s) {
    if (s.slice(0, 5) === "blob:") return "blob";
    if (s.slice(0, 5) === "data:") return "dado";
    const b = AD.core && AD.core.boards, e = b ? b.fromUrl(s) : s, m = /^armes-asset:([^/]+)\//.exec(e); return m ? m[1] : "";
  }
  const estranha = (s, para) => { const d = s && dono(s); return !!d && d !== "blob" && (para === DRAFT() ? d !== "dado" : d !== para); };
  const estranhas = (p, para) => { let e = false; cada(p, (q) => { if (estranha(srcDe(q), para)) e = true; }); return e; };
  const lerDados = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(f); });

  async function imagens(p, para) {
    if (!estranhas(p, para)) return p;
    const s = clone(p), feito = new Map(), lista = []; cada(s, (q) => lista.push(q));
    for (const q of lista) {
      const u = srcDe(q); if (!estranha(u, para)) continue;
      if (!feito.has(u)) {
        const nome = q.spec.title || q.spec.alt || "imagem", r = await fetch(u); if (!r.ok) throw new Error("Não consegui copiar a imagem " + nome + ".");
        const f = new File([await r.blob()], nome, { type: r.headers.get("content-type") || "" });
        if (para === DRAFT()) { const x = await g.ArmesDraft.prepareImage(f); if (x.error) throw new Error("Não consegui copiar a imagem " + nome + "."); feito.set(u, x.src); }
        else {
          const dados = u.slice(0, 5) === "data:" ? u : await lerDados(f);
          try { const x = await AD.core.anexarReferencia(para, nome, dados); feito.set(u, AD.core.boards.toUrl("armes-asset:" + para + "/" + x.caminho)); }
          catch (e) { if (e.status === 400 || e.status === 413 || e.status === 415) feito.set(u, dados); else throw e; }   // formato que a pasta não aceita (SVG, por exemplo): vai dentro do quadro
        }
      }
      q.spec.src = feito.get(u);
    }
    return s;
  }

  function doQuadro(b) {
    b = clone(b);
    return { items: b.items.filter((q) => q.kind !== "cal"), objs: b.objs, folders: b.folders.map((f) => ({ titulo: f.titulo, codigo: f.codigo, tint: f.tint, rot: f.rot || 0, sw: f.sw, x: f.bx + (f.ox || 0), y: f.by + (f.oy || 0), items: f.items, objs: f.objs || [] })) };
  }
  function caixa(p) {
    let l = 1e9, t = 1e9, r = -1e9, b = -1e9; const add = (x, y, w, h) => { l = Math.min(l, x); t = Math.min(t, y); r = Math.max(r, x + w); b = Math.max(b, y + h); };
    p.items.forEach((q) => add(q.x, q.y, q.w, q.ah || q.h || q.w * 1.25));
    p.folders.forEach((f) => add(f.x, f.y, f.sw, f.sw * 20 / 17));
    p.objs.forEach((o) => { const k = o.g0, xs = o.pts ? o.pts.map((q) => q[0]) : [k.x0, k.x1], ys = o.pts ? o.pts.map((q) => q[1]) : [k.y0, k.y1], x = Math.min.apply(null, xs), y = Math.min.apply(null, ys); add(x + o.dx, y + o.dy, Math.max.apply(null, xs) - x, Math.max.apply(null, ys) - y); });
    return { l, t, r, b };
  }
  const vazio = () => ({ v: 1, seeded: true, n: { idN: 0, folderN: 0, objN: 0, cnt: {} }, pan: { x: 0, y: 0 }, z: 1, dismissedDiagrams: [], items: [], folders: [], objs: [] });
  const conta = (p) => p.items.length + p.folders.length + p.objs.length;
  /* põe as peças à direita do que já existe, com ids novos, e deixa a vista do quadro de destino em cima delas */
  function junta(board, p) {
    const b = clone(board || vazio()), k = caixa(p), ha = b.items.length + b.folders.length + b.objs.length, e = ha ? caixa(doQuadro(b)) : null;
    const dx = e ? e.r + 80 - k.l : -k.l, dy = e ? e.t - k.t : -k.t;
    const item = (q, solto) => { const c = clone(q); delete c.h; c.id = "it-" + (++b.n.idN); if (solto) { c.x += dx; c.y += dy; } c.packed = !!c.packed; return c; };
    p.items.forEach((q) => { if (q.kind !== "cal") b.items.push(item(q, true)); });
    p.folders.forEach((f) => { const n = ++b.n.folderN, s = String(n).padStart(2, "0"); b.folders.push({ id: "pst-" + s, codigo: "PST-" + s, titulo: f.titulo, sw: f.sw, bx: f.x + dx, by: f.y + dy, ox: 0, oy: 0, capa: n, tint: f.tint || null, rot: f.rot || 0, items: f.items.filter((q) => q.kind !== "cal").map((q) => item(q, false)), objs: clone(f.objs || []) }); });
    p.objs.forEach((o) => { const c = clone(o); c.dx += dx; c.dy += dy; b.objs.push(c); });
    const w = Math.max(1, k.r - k.l), h = Math.max(1, k.b - k.t); b.z = Math.max(0.2, Math.min(1, 900 / w, 560 / h));
    b.pan = { x: k.l + dx - 560 / b.z, y: k.t + dy - 130 / b.z };
    return b;
  }

  async function enviar(p, para) {
    if (!conta(p)) return { n: 0 };
    const ras = para === DRAFT(), core = AD.core;
    if (ras) { const r = await g.ArmesDraft.load(); if (!r.ok) throw new Error("Não consegui abrir o rascunho."); }
    else { await core.boards.flush(para); const r = await core.boards.load(para); if (!r.ok) throw new Error(r.error || "Não consegui abrir o quadro do projeto."); }
    const alvo = ras ? AD.draft : AD.get(para); if (!alvo) throw new Error("Projeto não encontrado.");
    const pecas = await imagens(p, para);
    const antes = alvo.board, b = junta(antes, pecas);
    if (ras && !g.ArmesDraft.fits(g.ArmesDraft.size(b), 0)) throw new Error("O rascunho está cheio. Apague algo para continuar.");
    alvo.board = b;
    let erro = ""; const off = AD.on("board-status", (e) => { if (e.projectId === para) erro = e.state === "failed" ? e.error || "Não consegui salvar o quadro." : ""; });
    AD.emit("board-saved", { projectId: para, board: b, draft: ras });
    try { if (ras) { await g.ArmesDraft.flush(); const s = g.ArmesDraft.status(); if (s.state === "failed") erro = "Não consegui salvar o rascunho."; } else await core.boards.flush(para); } finally { off(); }
    if (erro) { alvo.board = antes; throw new Error(erro); }
    return { n: conta(p) };
  }
  function destinos(menos) {
    const l = AD.core && AD.core.boards ? AD.projects.filter((p) => !p.archived && !p.draft && p.id !== menos && (!p.tipo || p.tipo === "projeto")).map((p) => ({ id: p.id, nome: p.name })) : [];
    if (g.ArmesDraft && menos !== DRAFT()) l.push({ id: DRAFT(), nome: "Rascunho", rascunho: true });
    return l;
  }
  g.ArmesQuadros = { destinos, enviar, doQuadro, imagens, estranhas, caixa, junta, link: (id) => (id === DRAFT() ? "#/rascunho" : "#/p/" + encodeURIComponent(id) + "/board") };
})(window);
