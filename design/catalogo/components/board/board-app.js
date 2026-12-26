/* Armes · board-app.js: BoardApp, o whiteboard completo como módulo montável.
   BoardApp.mount(el, { projectId, onEvent, onState, holder, label }) -> { el, destroy(), save(), addDiagramTile(diagram), focusDiagram(id) }
   holder: objeto { board } que guarda o quadro no lugar de AppData.get(projectId) (é o Rascunho, #/rascunho: não é projeto, sem diagramas, sem chat;
   imagens importadas viram data URL reduzida em vez de blob: e cada salvamento avisa AppData 'board-saved' para o draft-store.js gravar no disco).
   Preenche 100% do contêiner. Sem IDs globais (várias montagens possíveis); destroy() remove listeners e peças.
   Depende (globais, carregados antes): ArmesMotion, ArmesIcons, ArmesBlackhole, WCards, WStacks; opcionais: AppData, DiagramEmbed.
   Estado por projeto: AppData.get(projectId).board (o app carrega e grava no núcleo: core-link.js, GET/PUT /api/projects/:id/board;
   cada salvamento avisa AppData 'board-saved' { projectId, board, draft }). Eventos: ouve AppData 'diagram' e 'open-diagram';
   emite AppData 'board-selection' {projectId, items:[{id,title}]}. Barra de ferramentas embaixo, cantos de cima livres.
   Barra de ferramentas = a de components/chrome/toolbar-blob-menu.html (cópia, prefixo bt-). Sem rede, sem IA. */
(function () {
  'use strict';
  const M = window.ArmesMotion;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ico = (n, s) => window.ArmesIcons.svg(n, { size: s || 20 });
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  /* cópia profunda de dados simples (objetos, listas, textos, números). Os textos são compartilhados, não copiados: uma foto em data URL de 1 MB não custa 1 MB a cada salvamento. */
  const clone = (o) => {
    if (o === null || typeof o !== 'object') return o;
    if (Array.isArray(o)) { const a = new Array(o.length); for (let i = 0; i < o.length; i++) { const v = o[i]; a[i] = v === undefined || typeof v === 'function' ? null : clone(v); } return a; }
    const r = {}; for (const k in o) { if (k === '__proto__') continue; const v = o[k]; if (v !== undefined && typeof v !== 'function') r[k] = clone(v); }   // "__proto__" vindo de arquivo adulterado trocaria o protótipo da cópia
    return r;
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NS = 'http://www.w3.org/2000/svg';

  const KIND = { doc: ['Documento', 'file', 164], note: ['Post-it', 'note', 176], photo: ['Foto', 'image', 150], text: ['Texto', 'text', 176], copy: ['Link', 'link', 156], diagram: ['Diagrama', 'fit', 300], page: ['Anotação', 'file', 220], cal: ['Calendário', 'calendar', 230] };
  const ARTE = { helmet: 1, meadow: 3, mono: 2, cat: 0 };
  const ROT = [-2, 1.5, -1, 2.5, 0.8, -2.5, 1.8, -0.8];
  /* baralho: deslocamento (px) e rotação (graus) de cada carta, da de cima para baixo */
  const DECK = [{ x: 0, y: 0, r: 0 }, { x: -9, y: 6, r: -4 }, { x: 10, y: 12, r: 4.5 }, { x: -14, y: 18, r: -7 }, { x: 15, y: 24, r: 7 }, { x: -6, y: 30, r: -3 }];
  const DECK_SCALE = 0.82;
  const FLY = 220;   /* voo para a pasta: 220 ms + até 60 ms de cascata = no máximo 280 ms */
  const FMT = { retrato: '4 / 5', quadrado: '1 / 1', paisagem: '5 / 4' };
  const CORNER = { reto: 'var(--s-1)', redondo: 'var(--r-sheet)' };

  /* ── propriedades (blob): por ferramenta e por item ── */
  const COLORS = ['ink', 'blue', 'green', 'orange', 'red', 'violet', 'yellow'];
  const CNAME = { ink: 'Tinta', blue: 'Azul', green: 'Verde', orange: 'Laranja', red: 'Vermelho', violet: 'Violeta', yellow: 'Amarelo' };
  const cv = (k) => (k === 'ink' ? 'var(--ink)' : 'var(--a-' + k + ')');
  const ORDER = ['shape', 'size', 'scale', 'color', 'width', 'border', 'fill', 'rotation', 'format', 'corners'];
  const TOOL_PROPS = { select: [], hand: [], pencil: ['color', 'width'], eraser: ['width'], shape: ['shape', 'color', 'width', 'border', 'fill'], note: ['color'], text: ['size', 'color'] };
  const ITEM_PROPS = {
    doc: ['color', 'scale', 'rotation', 'format', 'corners'], note: ['color', 'scale', 'rotation', 'format', 'corners'], text: ['color', 'scale', 'rotation', 'corners'],
    photo: ['scale', 'rotation', 'format', 'corners'], copy: ['scale', 'rotation'], diagram: ['scale'], page: ['color', 'scale', 'rotation', 'format', 'corners'], cal: ['scale'], folder: ['color'], pencil: ['color', 'width'], shape: ['shape', 'color', 'width', 'border', 'fill'],
  };
  const LABEL = { shape: 'Forma', size: 'Tamanho do texto', scale: 'Tamanho', color: 'Cor', width: 'Espessura', border: 'Borda', fill: 'Preenchimento', rotation: 'Rotação', format: 'Proporção', corners: 'Cantos' };
  const OPTS = {
    color: COLORS, width: [2, 4, 8, 14], shape: ['rect', 'ellipse', 'diamond', 'line', 'arrow'], border: ['solid', 'dashed', 'dotted'], fill: ['none', 'solid', 'soft'], size: [14, 20, 28, 40],
    scale: [0.75, 1, 1.4, 1.9], rotation: [-6, -3, 0, 3, 6], format: ['auto', 'retrato', 'quadrado', 'paisagem'], corners: ['padrao', 'reto', 'redondo'],
  };
  const OLABEL = { rect: 'Retângulo', ellipse: 'Elipse', diamond: 'Losango', line: 'Linha', arrow: 'Seta', solid: 'Sólida', dashed: 'Tracejada', dotted: 'Pontilhada', none: 'Nenhum', soft: 'Suave', auto: 'Automática', livre: 'Livre', retrato: 'Retrato', quadrado: 'Quadrado', paisagem: 'Paisagem', padrao: 'Padrão', reto: 'Retos', redondo: 'Redondos' };
  const dashArr = (d, w) => (d === 'dashed' ? w * 3 + 4 + ' ' + (w * 2 + 3) : d === 'dotted' ? '0.1 ' + (w * 2 + 3) : 'none');
  const nearest = (arr, v) => arr.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  /* ── fotos: proporção original ──
     spec.ratio = largura ÷ altura da imagem (medida ao importar ou, em quadros antigos e no exemplo, ao carregar). Sem ela, o cartão fica quadrado
     até a imagem carregar; depois toma a proporção real e a altura acompanha (a largura it.w continua mandando). Um formato escolhido (retrato,
     quadrado, paisagem) recorta de propósito com object-fit: cover; "Automática" (fmt nulo) é a proporção original e não recorta. */
  const RATIO_NAMES = [[16, 9], [9, 16], [4, 3], [3, 4], [3, 2], [2, 3], [1, 1], [5, 4], [4, 5], [16, 10], [10, 16], [21, 9], [9, 21], [2, 1], [1, 2], [3, 1], [1, 3], [4, 1], [1, 4]];
  function ratioLabel(r) {
    for (const [a, b] of RATIO_NAMES) if (Math.abs(r / (a / b) - 1) < 0.02) return a + ':' + b;
    const f = (n) => (Math.round(n * 100) / 100).toString().replace('.', ',');
    return r >= 1 ? f(r) + ':1' : '1:' + f(1 / r);
  }
  /* largura inicial de uma foto que entra: área parecida com a de sempre, lado maior até ~320 px e o menor de pelo menos ~110 px, sem mexer na proporção */
  function photoW(r) {
    let w = Math.sqrt(150 * 187 * 1.5 * r), h = w / r;
    if (Math.max(w, h) > 300) { const k = 300 / Math.max(w, h); w *= k; h *= k; }
    if (Math.min(w, h) < 110) { const k = Math.min(110 / Math.min(w, h), 320 / Math.max(w, h)); if (k > 1) { w *= k; h *= k; } }
    return Math.round(w);
  }
  /* mede uma imagem pelo endereço (só carrega; não decodifica para a tela); 0 se não der */
  function measureUrl(src) {
    return new Promise((res) => {
      const im = new Image(); let t = 0;
      const end = (v) => { clearTimeout(t); im.onload = im.onerror = null; res(v); };
      im.onload = () => end(im.naturalWidth > 0 && im.naturalHeight > 0 ? im.naturalWidth / im.naturalHeight : 0); im.onerror = () => end(0);
      t = setTimeout(() => end(0), 6000); im.src = src;
    });
  }
  function iconFor(prop, v, ratio) {
    if (prop === 'color') return '<span class="bt-swatch" style="--sw:' + cv(v) + '"></span>';
    if (prop === 'width') { const t = { 2: 2, 4: 3.6, 8: 6, 14: 9 }[v] || 3; return '<svg class="bt-i" viewBox="0 0 24 24"><rect x="3" y="' + (12 - t / 2) + '" width="18" height="' + t + '" rx="' + t / 2 + '" stroke-width="0"/></svg>'; }
    if (prop === 'shape') return ArmesIcons.svg('shape-' + v, { size: 24 });
    if (prop === 'border') return '<svg class="bt-i"><use href="#bt-i-bd-' + v + '"/></svg>';
    if (prop === 'fill') return '<svg class="bt-i"><use href="#bt-i-fill-' + v + '"/></svg>';
    if (prop === 'size') return '<span class="bt-aa" style="font-size:' + (8 + v * 0.34) + 'px">A</span>';
    if (prop === 'scale') return '<span class="bt-aa" style="font-size:' + (9 + v * 9) + 'px">A</span>';
    if (prop === 'rotation') return '<svg class="bt-i" viewBox="0 0 24 24"><rect x="6.5" y="5" width="11" height="14" rx="2.4" stroke-width="0" transform="rotate(' + (Math.abs(v) <= 6 ? v * 2.4 : v) + ' 12 12)"/></svg>';
    if (prop === 'format' && v === 'livre') return '<svg class="bt-i" viewBox="0 0 24 24"><path fill-rule="evenodd" stroke-width="0" d="M4 9.5V7a3 3 0 0 1 3-3h2.5v2H7a1 1 0 0 0-1 1v2.5zM14.500 4H17a3 3 0 0 1 3 3v2.5h-2V7a1 1 0 0 0-1-1h-2.500zM20 14.500V17a3 3 0 0 1-3 3h-2.500v-2H17a1 1 0 0 0 1-1v-2.500zM9.500 20H7a3 3 0 0 1-3-3v-2.500h2V17a1 1 0 0 0 1 1h2.500z"/></svg>';
    if (prop === 'format') {
      if (v === 'auto' && ratio > 0) {   /* foto: o retângulo na proporção real e a razão por extenso */
        const w = ratio >= 1 ? 20 : 20 * ratio, h = ratio >= 1 ? 20 / ratio : 20;
        return '<svg class="bt-i" style="height:20px" viewBox="0 0 24 20"><rect x="' + (12 - w / 2).toFixed(1) + '" y="' + (10 - h / 2).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" stroke-width="0"/></svg><span class="bt-aa" style="font-size:11px">' + ratioLabel(ratio) + '</span>';
      }
      if (v === 'auto') return '<span class="bt-aa" style="font-size:12px">Auto</span>'; const d = { retrato: [10, 14], quadrado: [13, 13], paisagem: [16, 11] }[v]; return '<svg class="bt-i" viewBox="0 0 24 24"><rect x="' + (12 - d[0] / 2) + '" y="' + (12 - d[1] / 2) + '" width="' + d[0] + '" height="' + d[1] + '" rx="2" stroke-width="0"/></svg>'; }
    if (prop === 'corners') { const r = { padrao: 4, reto: 1, redondo: 7 }[v]; return '<svg class="bt-i" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="' + r + '" stroke-width="0"/></svg>'; }
    return '';
  }

  let MOUNTS = 0;
  const BLOBS = new Map();   /* endereços blob: das imagens importadas (endereço -> arquivo; core-link.js lê o arquivo daqui para gravar a imagem na pasta do projeto): revogados quando nenhuma peça os usa mais */
  let CLIP = null;   /* área de transferência do quadro (Ctrl+C / Ctrl+X): vale entre quadros e projetos */
  function ensureSprite() {
    if (document.getElementById('ba-sprite')) return;
    const d = document.createElement('div'); d.id = 'ba-sprite'; d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    d.innerHTML = '<svg width="0" height="0"><symbol id="bt-i-shapes" viewBox="0 0 24 24"><rect x="4" y="4" width="9.6" height="9.6" rx="2.4"/><circle cx="16.2" cy="16.2" r="4.6"/></symbol>' +
      '<symbol id="bt-i-bd-solid" viewBox="0 0 24 24"><rect x="3" y="10.4" width="18" height="3.2" rx="1.6" stroke-width="0"/></symbol>' +
      '<symbol id="bt-i-bd-dashed" viewBox="0 0 24 24"><rect x="2.5" y="10.4" width="5" height="3.2" rx="1.6" stroke-width="0"/><rect x="9.5" y="10.4" width="5" height="3.2" rx="1.6" stroke-width="0"/><rect x="16.5" y="10.4" width="5" height="3.2" rx="1.6" stroke-width="0"/></symbol>' +
      '<symbol id="bt-i-bd-dotted" viewBox="0 0 24 24"><circle cx="4.5" cy="12" r="1.9" stroke-width="0"/><circle cx="9.8" cy="12" r="1.9" stroke-width="0"/><circle cx="15.1" cy="12" r="1.9" stroke-width="0"/><circle cx="20.4" cy="12" r="1.9" stroke-width="0"/></symbol>' +
      '<symbol id="bt-i-fill-none" viewBox="0 0 24 24"><path fill-rule="evenodd" stroke-width="0" d="M7.5 4.5h9a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3zm0 2a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1z"/></symbol>' +
      '<symbol id="bt-i-fill-solid" viewBox="0 0 24 24"><rect x="4.5" y="4.5" width="15" height="15" rx="3" stroke-width="0"/></symbol>' +
      '<symbol id="bt-i-fill-soft" viewBox="0 0 24 24"><rect x="4.5" y="4.5" width="15" height="15" rx="3" stroke-width="0" opacity=".38"/><path fill-rule="evenodd" stroke-width="0" d="M7.5 4.5h9a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3zm0 2a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1z"/></symbol></svg>';
    document.body.appendChild(d);
  }

  function mount(rootEl, opts) {
    opts = opts || {};
    ensureSprite();
    const projectId = opts.projectId || null;
    const holder = opts.holder || null, isDraft = !!holder;   /* Rascunho: o quadro mora em holder.board; não há projeto, diagramas nem chat */
    const gooId = 'bt-goo-' + (++MOUNTS);
    const win = mk('div', 'bf-win'); rootEl.appendChild(win);
    rootEl.classList.add('ba-root'); if (getComputedStyle(rootEl).position === 'static') rootEl.style.position = 'relative';
    const $ = (s, r) => (r || win).querySelector(s);
    const $$ = (s, r) => Array.from((r || win).querySelectorAll(s));
    const AD = window.AppData || null, proj = () => holder || (AD && projectId ? AD.get(projectId) : null);
    let dead = false; const offs = [], timers = new Set();
    const onDoc = (t, fn, o) => { document.addEventListener(t, fn, o); offs.push(() => document.removeEventListener(t, fn, o)); };
    const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms); timers.add(t); return t; };
    const unlater = (t) => { if (t) { clearTimeout(t); timers.delete(t); } };
    /* adiar algo que muda o quadro (o fim de uma animação): se a tela sair antes, o destroy() executa o que faltava e o estado salvo fica completo */
    const musts = new Set();
    const laterMust = (fn, ms) => { const m = { fn, t: 0 }; m.t = setTimeout(() => { musts.delete(m); timers.delete(m.t); if (!dead) fn(); }, ms); timers.add(m.t); musts.add(m); return m.t; };
    const wait = (fn, ms) => (reduce() ? (fn(), 0) : laterMust(fn, ms));
    /* termina já o que está pendente (fim de animação): desfazer, refazer e destroy() começam sempre de um estado assentado */
    const flushMusts = () => { for (let n = 0; musts.size && n < 50; n++) Array.from(musts).forEach((m) => { clearTimeout(m.t); timers.delete(m.t); musts.delete(m); if (!dead) { try { m.fn(); } catch (err) { console.error(err); } } }); };
  /* dados de exemplo (mock) para os botões de teste e as janelas de estado */
  const POOL = {
    doc: [{ title: 'Brief do lançamento', sub: 'Resumo para o time', lines: ['Meta: [[publicar a primeira versão]] até sexta.', 'Quem usa: equipes pequenas, sem designer.'], footer: 'Brief', tag: '2 págs' }],
    note: [{ color: 'yellow', title: 'Fazer hoje', lines: [{ t: 'Revisar o brief', done: true }, { t: 'Escolher as fotos' }, { t: 'Enviar para a Ana' }] }],
    photo: [{ kind: 'helmet', alt: 'Capacete de referência' }, { kind: 'meadow', alt: 'Campo ao fim do dia' }, { kind: 'mono', alt: 'Marca em preto' }, { kind: 'cat', alt: 'Gato de óculos' }],
    text: [{ name: 'Rascunho de texto', paragraphs: ['O quadro guarda tudo o que o projeto reúne: [[imagens, notas e arquivos]].'], items: [{ t: 'Escrever a abertura', done: true }, { t: 'Cortar o segundo parágrafo' }] }],
    copy: [{ label: 'Referência de rotas', sub: 'api-docs.exemplo.dev' }],
  };
  const cnt = { doc: 0, note: 0, photo: 0, text: 0, copy: 0 };
  let idN = 0, folderN = 0, objN = 0;
  const winZoom = () => clamp((win.clientWidth || 1200) / 1200, 1, 1.6);

  function newItem(kind, spec, over) {
    const p = spec ? clone(spec) : clone(POOL[kind][cnt[kind]++ % POOL[kind].length]);
    over = over || {};
    const it = { id: 'it-' + (++idN), kind, spec: p, w: Math.round((over.w || KIND[kind][2]) * winZoom()), h: 0, x: 0, y: 0, rot: over.rot != null ? over.rot : ROT[idN % ROT.length], el: null, packed: false, color: over.color || null, fmt: over.fmt || null, corner: over.corner || null, ah: over.ah || null, nr: over.nr || null };
    it.title = titleOf(it);
    return it;
  }
  /* forma livre: ah = altura escolhida pela pessoa (sem ela, o cartão usa a proporção do tipo) e nr = razão largura ÷ altura natural, medida quando a forma
     foi solta pela 1ª vez. O texto acompanha o lado que aperta: num cartão mais largo ou mais alto que o natural a letra não muda, sobra papel. */
  const GROW = { note: 1, text: 1 };   /* a altura escolhida é um mínimo: linhas novas nunca ficam escondidas */
  function freeStyle(it, el) {
    el.classList.add('is-free'); el.style.aspectRatio = 'auto';
    if (GROW[it.kind]) { el.style.height = 'auto'; el.style.minHeight = it.ah + 'px'; } else el.style.height = it.ah + 'px';
    el.style.setProperty('--wc-u', (Math.min(it.w, it.ah * (it.nr || 1)) / 100).toFixed(4) + 'px');
  }
  /* caixa reta que contém uma caixa girada (x, y, w, h sem giro) */
  function aabb(x, y, w, h, rot) {
    if (!rot) return { x, y, w, h };
    const a = rot * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), W = w * c + h * s, H = w * s + h * c;
    return { x: x + (w - W) / 2, y: y + (h - H) / 2, w: W, h: H };
  }
  let CALH = null;   /* ganchos do calendário da montagem atual (o widget muda o próprio spec por aqui) */
  const titleOf = (it) => { const p = it.spec; if (it.kind === 'page') return WCards.pageTitle(p) || 'Anotação'; return p.title || p.alt || p.name || p.label || KIND[it.kind][0]; };
  function build(it) {
    const s = it.spec, o = { w: it.w, rot: it.rot };
    let el;
    if (it.kind === 'doc') { el = WCards.doc(Object.assign({}, s, o)); if (it.color && it.color !== 'ink') el.style.setProperty('--wc-paper', 'color-mix(in srgb, var(--a-' + it.color + ') 16%, var(--surface))'); }
    else if (it.kind === 'note') el = WCards.note(Object.assign({}, s, o, it.color ? { color: it.color } : {}));
    else if (it.kind === 'photo') el = WCards.photo(Object.assign({}, s, o));
    else if (it.kind === 'copy') el = WCards.copy(Object.assign({}, s, o));
    else if (it.kind === 'page') { el = WCards.page(Object.assign({}, s, o)); if (it.color && it.color !== 'ink') el.style.setProperty('--wc-paper', 'color-mix(in srgb, var(--a-' + it.color + ') 16%, var(--surface))'); }
    else if (it.kind === 'cal') { el = WCards.cal(o); if (window.WCal) WCal.fill(el, s, CALH ? CALH(it) : null); }
    else if (it.kind === 'diagram') el = buildDiagram(it);
    else { el = WCards.text(Object.assign({}, s, o, { label: 'Texto: ' + (s.name || 'novo') })); if (it.color && it.color !== 'ink') el.style.color = 'var(--a-' + it.color + ')'; }
    if (it.ah) freeStyle(it, el);
    else if (it.fmt && FMT[it.fmt]) el.style.aspectRatio = FMT[it.fmt];
    if (it.corner && CORNER[it.corner]) el.style.borderRadius = CORNER[it.corner];
    el.dataset.id = it.id;
    return el;
  }
  /* nome curto da foto para a legenda do leque, tirado do nome do arquivo ("01-blob-toolbar.png" vira "Blob toolbar"); sem nome útil (blob:, data:), a legenda é o título */
  function fileCaption(src) {
    if (/^(blob|data):/i.test(src)) return undefined;
    let nm = src.split(/[?#]/)[0].split('/').pop() || ''; try { nm = decodeURIComponent(nm); } catch (err) { /* mantém */ }
    nm = nm.replace(/\.[a-z0-9]+$/i, '').replace(/^\d+[-_ ]+/, '').replace(/[-_]+/g, ' ').trim();
    return nm ? nm.charAt(0).toUpperCase() + nm.slice(1) : undefined;
  }
  /* foto com src: o leque e a face da pasta mostram a imagem de verdade (src, alt e legenda seguem junto); sem src, a arte gerada de sempre */
  const stackItem = (it) => {
    const photo = it.kind === 'photo', src = photo && typeof it.spec.src === 'string' ? it.spec.src : '';
    return { id: it.id, titulo: it.title, tipo: photo ? 'imagem' : it.kind === 'note' ? 'nota' : 'doc', arte: photo && it.spec.kind ? ARTE[it.spec.kind] : undefined, src: src || undefined, alt: src ? (it.spec.alt || '') : undefined, ratio: src && it.spec.ratio > 0 ? it.spec.ratio : undefined, legenda: src && !it.spec.title ? fileCaption(src) : undefined };
  };
  const hit = (ax, ay, aw, ah, bx, by, bw, bh, g) => ax < bx + bw + g && bx < ax + aw + g && ay < by + bh + g && by < ay + ah + g;

  /* edição de texto: seletores dos nós editáveis por tipo e leitura do texto com marca-texto */
  const EDIT_SEL = {
    doc: ['.wc-doc__title', '.wc-doc__sub', '.wc-doc__body p'], note: ['.wc-note__title', '.wc-note__list li > span'],
    text: ['.wc-text > p', '.wc-checks li > span'], copy: ['.wc-copy__label', '.wc-copy__sub'],
  };
  function readRich(n) {
    let out = '';
    n.childNodes.forEach((c) => { if (c.nodeType === 3) out += c.textContent; else if (c.classList && c.classList.contains('wc-hl')) out += '[[' + c.textContent + ']]'; else out += readRich(c); });
    return out.replace(/ /g, ' ');
  }
  function readSpec(it, card) {
    const s = clone(it.spec), q = (sel) => $$(sel, card);
    const t = (sel, fallback) => { const n = q(sel)[0]; if (!n) return fallback; const v = readRich(n).trim(); return v || fallback; };
    if (it.kind === 'doc') { s.title = t('.wc-doc__title', s.title); s.sub = t('.wc-doc__sub', s.sub); const ps = q('.wc-doc__body p'); if (ps.length) s.lines = ps.map(readRich).filter((x) => x.trim()); }
    else if (it.kind === 'note') { s.title = t('.wc-note__title', s.title); s.lines = q('.wc-note__list li').map((li) => ({ t: readRich($('span', li)).trim(), done: li.classList.contains('is-done') })).filter((l) => l.t); }
    else if (it.kind === 'text') { const ps = q('.wc-text > p').map(readRich).filter((x) => x.trim()); if (ps.length) s.paragraphs = ps; s.items = q('.wc-checks li').map((li) => ({ t: readRich($('span', li)).trim(), done: li.classList.contains('is-done') })).filter((l) => l.t); }
    else if (it.kind === 'copy') { s.label = t('.wc-copy__label', s.label); s.sub = t('.wc-copy__sub', s.sub); }
    return s;
  }

  /* caixa de um traço/forma sem o deslocamento (guardada; renderObj e o lápis a invalidam): getBBox força geometria, então não repete a cada quadro */
  const objBox = (o) => o.bb || (o.bb = o.vis.getBBox());

  /* ── Cena: um canvas com itens, traços, pastas, pan e zoom (raiz ou dentro de uma pasta) ── */
  const SLOTS = [[.5, .4], [.06, .06], [.34, .02], [.62, .08], [.9, .04], [.1, .52], [.38, .46], [.66, .5], [.94, .44], [.22, .26], [.5, .24], [.78, .27], [.02, .3]]
    /* os itens novos nascem primeiro no centro da vista (o chat flutuante cobre a esquerda e o topo fica sob o menu) */
    .sort((p, q) => Math.hypot(p[0] - .5, p[1] - .4) - Math.hypot(q[0] - .5, q[1] - .4));
  function createScene(cfg) {
    const s = { root: !!cfg.root, vp: cfg.vp, world: cfg.world, draw: cfg.draw, items: [], folders: [], objs: [], selObj: null, pan: { x: 0, y: 0 }, z: 1 };
    let down = null, flyT = 0, crispT = 0, moveT = 0, rasterZ = 1, bbVer = 0, bbAt = -1, bbCache = null, moving = false;
    const byEl = (c) => s.items.find((i) => i.el === c);
    s.byEl = byEl;
    s.vpSize = () => ({ w: s.vp.clientWidth / s.z, h: s.vp.clientHeight / s.z });
    /* limites do canvas: o centro da vista fica na caixa do conteúdo alargada de meia tela (sobra uma faixa do conteúdo à vista); sem conteúdo, ±6000 */
    s.touch = () => { bbVer++; };
    s.cbounds = () => { if (bbAt !== bbVer) { bbCache = s.bounds(); bbAt = bbVer; } return bbCache; };
    s.clampPan = (x, y, z) => {
      const vw = s.vp.clientWidth / z, vh = s.vp.clientHeight / z, bb = s.cbounds();
      const l = bb ? bb.l : -6000, t = bb ? bb.t : -6000, r = bb ? bb.r : 6000, b = bb ? bb.b : 6000;
      const mx = Math.max(0, vw / 2 - 100 / z), my = Math.max(0, vh / 2 - 100 / z);
      const cx = clamp(x + vw / 2, l - mx, r + mx), cy = clamp(y + vh / 2, t - my, b + my);
      return [cx - vw / 2, cy - vh / 2];
    };
    /* o mundo é uma camada própria (will-change) para o pan não repintar; depois de mudar a escala ela é re-rasterizada
       na escala final, senão o texto fica borrado para sempre */
    const crisp = () => {
      crispT = 0; if (rasterZ === s.z) return;
      rasterZ = s.z; s.world.style.willChange = 'auto';
      cfg.later(() => cfg.later(() => { s.world.style.willChange = ''; }, 32), 0);
    };
    const motion = () => {
      if (!moving) { moving = true; s.vp.classList.add('is-moving'); if (cfg.onMotion) cfg.onMotion(1); }
      cfg.unlater(moveT); moveT = cfg.later(() => { moving = false; s.vp.classList.remove('is-moving'); if (cfg.onMotion) cfg.onMotion(-1); }, 220);
    };
    s.setView = (x, y, z, fly) => {
      z = clamp(z, 0.2, 4); const c = s.clampPan(x, y, z); x = c[0]; y = c[1];
      if (x === s.pan.x && y === s.pan.y && z === s.z && !fly) return;
      const zoomed = z !== s.z;
      s.pan = { x, y }; s.z = z; cfg.unlater(flyT); flyT = 0;
      if (fly && !reduce()) { s.world.classList.add('is-fly'); flyT = cfg.later(() => { s.world.classList.remove('is-fly'); if (cfg.onPan) cfg.onPan(s); }, 340); } else s.world.classList.remove('is-fly');
      s.world.style.transform = 'scale(' + z + ') translate(' + (-x) + 'px,' + (-y) + 'px)';
      if (zoomed || rasterZ !== z) { cfg.unlater(crispT); crispT = cfg.later(crisp, fly && !reduce() ? 400 : 170); }
      motion();
      if (cfg.onPan) cfg.onPan(s);
    };
    s.setPan = (x, y, fly) => s.setView(x, y, s.z, fly);
    s.zoomAt = (f, cx, cy, fly) => {
      const r = s.vp.getBoundingClientRect(); if (cx == null) { cx = r.width / 2; cy = r.height / 2; }
      const nz = clamp(s.z * f, 0.2, 4), wx = cx / s.z + s.pan.x, wy = cy / s.z + s.pan.y;
      s.setView(wx - cx / nz, wy - cy / nz, nz, fly);
    };
    s.bounds = () => {
      let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
      s.items.forEach((i) => { if (!i.el) return; const k = aabb(i.x, i.y, i.w, i.h, i.rot); l = Math.min(l, k.x); t = Math.min(t, k.y); r = Math.max(r, k.x + k.w); b = Math.max(b, k.y + k.h); });
      s.folders.forEach((f) => { const x = f.bx + f.ox, y = f.by + f.oy; l = Math.min(l, x); t = Math.min(t, y); r = Math.max(r, x + f.sw); b = Math.max(b, y + f.sw * 20 / 17); });
      s.objs.forEach((o) => { const q = objBox(o), k = aabb(q.x + o.dx, q.y + o.dy, q.width, q.height, o.rot); l = Math.min(l, k.x); t = Math.min(t, k.y); r = Math.max(r, k.x + k.w); b = Math.max(b, k.y + k.h); });
      return l > r ? null : { l, t, r, b };
    };
    /* faixa da esquerda tomada pelo chat flutuante aberto (px da vista): o enquadramento automático usa só a área livre ao lado dele */
    const inset = () => (cfg.inset ? cfg.inset() : 0);
    s.fit = (instant) => {
      const bb = s.bounds(), cw = s.vp.clientWidth, ch = s.vp.clientHeight, L = inset(), fw = cw - L;
      if (!bb) { s.setView(0, 0, 1, !instant); return; }
      const bw = Math.max(40, bb.r - bb.l), bh = Math.max(40, bb.b - bb.t), pad = s.root ? { x: 120, t: 80, b: 130 } : { x: 60, t: 60, b: 60 };
      const z = clamp(Math.min((fw - pad.x) / bw, (ch - pad.t - pad.b) / bh, 1.5), 0.2, 4);
      s.setView((bb.l + bb.r) / 2 - (L + fw / 2) / z, (bb.t + bb.b) / 2 - (pad.t + (ch - pad.t - pad.b) / 2) / z, z, !instant);
    };
    s.selected = () => s.items.filter((i) => i.el && i.el.classList.contains('is-selected'));
    s.selFolders = () => s.folders.filter((f) => f.el && f.el.classList.contains('is-selected'));
    s.clear = (except) => {
      s.items.forEach((i) => { if (i.el && i.el !== except) WCards.select(i.el, false); });
      s.folders.forEach((f) => f.el && f.el.classList.remove('is-selected'));
      if (s.selObj) cfg.onObj(s, null);
    };
    s.selectAll = () => { if (s.selObj) cfg.onObj(s, null); s.items.forEach((i) => i.el && !i.el.classList.contains('is-selected') && WCards.select(i.el, true)); s.folders.forEach((f) => f.el && f.el.classList.add('is-selected')); cfg.onSel(); };
    s.count = () => s.items.length + s.folders.length;
    s.spawnPos = (w, h) => {
      const z = s.z, cw = s.vp.clientWidth, ch = s.vp.clientHeight, m = s.root ? { l: 48, r: 48, t: 72, b: 150 } : { l: 24, r: 24, t: 24, b: 24 };
      m.l = Math.max(m.l, inset());   /* itens novos nascem na área livre, não debaixo do chat aberto */
      const aw = Math.max(0, cw - m.l - m.r - w * z), ah = Math.max(0, ch - m.t - m.b - h * z);
      const free = (x, y) => !s.items.some((o) => o.el && hit(x, y, w, h, o.x, o.y, o.w, o.h, 10)) &&
        !s.folders.some((f) => f.el && hit(x, y, w, h, f.bx + f.ox, f.by + f.oy, f.sw, f.sw * 20 / 17, 10));
      for (let k = 0; k < SLOTS.length; k++) {
        const x = s.pan.x + (m.l + SLOTS[k][0] * aw) / z, y = s.pan.y + (m.t + SLOTS[k][1] * ah) / z;
        if (free(x, y)) return { x, y };
      }
      /* sem vaga nos lugares fixos: varre a área visível e depois segue para a direita, sempre fora dos itens */
      const x0 = s.pan.x + m.l / z, y0 = s.pan.y + m.t / z, x1 = s.pan.x + (cw - m.r) / z - w, y1 = s.pan.y + (ch - m.b) / z - h;
      for (let y = y0; y <= Math.max(y0, y1); y += 40 / z) for (let x = x0; x <= Math.max(x0, x1); x += 40 / z) if (free(x, y)) return { x, y };
      const bb = s.bounds();
      if (bb) {
        const cx0 = s.pan.x + cw / 2 / z, cy0 = s.pan.y + ch / 2 / z, c = [];
        for (let y = Math.min(y0, bb.t); y <= Math.max(y1, bb.b) + h + 40; y += 60 / z) for (let x = Math.min(x0, bb.l); x <= Math.max(x1, bb.r) + w + 40; x += 60 / z) c.push([x, y, Math.hypot(x + w / 2 - cx0, y + h / 2 - cy0)]);
        c.sort((a, b) => a[2] - b[2]);
        for (const q of c) if (free(q[0], q[1])) return { x: q[0], y: q[1] };
      }
      const k = s.items.length % SLOTS.length;
      return { x: s.pan.x + (m.l + SLOTS[k][0] * aw + (k % 3) * 18) / z, y: s.pan.y + (m.t + SLOTS[k][1] * ah + (k % 4) * 14) / z };
    };
    s.pack = () => {
      const L = inset() / s.z, r = { w: s.vpSize().w - L }, colW = Math.round(180 * winZoom()), cols = Math.max(1, Math.min(s.items.length, Math.floor((r.w - 40) / colW))), hs = new Array(cols).fill(32);
      const x0 = L + Math.max(12, (r.w - cols * colW) / 2);   /* na área livre ao lado do chat aberto */
      s.items.forEach((it) => {
        const c = hs.indexOf(Math.min.apply(null, hs));
        it.x = x0 + c * colW + (colW - it.w) / 2; it.y = hs[c]; it.packed = true; hs[c] += it.h + 28;
        it.el.style.left = it.x + 'px'; it.el.style.top = it.y + 'px';
      });
      bbVer++;
    };
    const readPos = (it) => { it.x = parseFloat(it.el.style.left) || 0; it.y = parseFloat(it.el.style.top) || 0; bbVer++; };
    /* montar em duas fases: criar e inserir tudo (escritas) e só depois medir (uma leitura de layout), para o navegador
       não refazer o layout a cada item. s.mount faz um item; s.mountAll faz uma lista de itens com posição já conhecida. */
    const mountEl = (it) => {
      const el = build(it); it.el = null; s.world.appendChild(el);
      attachEmbed(it, el);
      if (it.kind === 'photo' && cfg.photo) cfg.photo(it, el);   /* proporção da foto antes de medir a altura */
      return el;
    };
    s.mountAll = (list, o) => {
      const els = list.map((it) => { const el = mountEl(it); el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; return el; });
      list.forEach((it, i) => { it.w = els[i].offsetWidth; it.h = els[i].offsetHeight; });
      list.forEach((it, i) => finishMount(it, els[i], Object.assign({ keep: true }, o)));
    };
    s.mount = (it, o) => { o = o || {}; const el = mountEl(it); it.w = el.offsetWidth; it.h = el.offsetHeight; return finishMount(it, el, o); };
    const finishMount = (it, el, o) => {
      if (o.at) { it.x = o.at.x - it.w / 2; it.y = o.at.y - it.h / 2; }
      else if (!o.keep) { const p = s.spawnPos(it.w, it.h); it.x = p.x; it.y = p.y; }
      it.el = el; bbVer++;
      it.el.style.left = it.x + 'px'; it.el.style.top = it.y + 'px';
      if (o.drop) {
        it.el.style.setProperty('--bf-delay', (o.delay || 0) + 'ms'); it.el.classList.add('is-drop');
        it.el.addEventListener('animationend', () => it.el.classList.remove('is-drop'), { once: true });
      }
      WCards.draggable(it.el, {
        container: s.world, clamp: false, scale: () => s.z, deselectOthers: (c) => s.clear(c),
        onSelect: (c) => {
          const m = byEl(c);
          if (m && down && down.it === m && !down.shift && down.wasSel && down.multi) { s.clear(c); WCards.select(c, true); }
        },
        onMove: (c) => { const m = byEl(c); if (m) { readPos(m); cfg.onMoveLive(); } },
        onDragStart: (c, e) => cfg.onDragStart(s, byEl(c), e),
        onDragMove: (c, e) => cfg.onDragMove(s, byEl(c), e),
        onDrop: (c, e) => { const m = byEl(c); if (m) { readPos(m); cfg.onDrop(s, m, e); } },
      });
      return it;
    };

    /* captura o início do gesto (clique num item já selecionado de uma seleção múltipla) */
    s.world.addEventListener('pointerdown', (e) => {
      if (s.selObj && !e.target.closest('.bt-obj')) cfg.onObj(s, null);
      const c = e.target.closest('.wc-card'); if (!c || e.button) { down = null; return; }
      const it = byEl(c); if (!it) { down = null; return; }
      const sel = s.selected();
      down = { it, shift: e.shiftKey, wasSel: sel.indexOf(it) > -1, multi: sel.length > 1 };
      if (!s.snap || Date.now() - s.snap.t > 500 || sel.length > 1) s.snap = { t: Date.now(), list: sel.slice() };
    }, true);
    s.world.addEventListener('pointerup', () => cfg.onSel());
    s.world.addEventListener('pointercancel', () => cfg.onSel());
    s.world.addEventListener('keydown', (e) => { if (e.target.closest('.wc-card')) cfg.onSel(); });
    /* Shift e clique numa pilha soma à seleção em vez de abrir o leque */
    s.world.addEventListener('click', (e) => {
      const st = e.target.closest('.ws-stack'); if (!st || !e.shiftKey) return;
      e.stopPropagation(); e.preventDefault(); st.classList.toggle('is-selected'); cfg.onSel();
    }, true);

    /* roda: Ctrl (ou pinça do trackpad) dá zoom no cursor; sem Ctrl a roda e o trackpad movem o canvas (o quadro ocupa a tela toda) */
    s.vp.addEventListener('wheel', (e) => {
      e.preventDefault();
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? s.vp.clientHeight : 1, dx = e.deltaX * k, dy = e.deltaY * k;
      if (e.ctrlKey) { const r = s.vp.getBoundingClientRect(); s.zoomAt(Math.exp(-dy * 0.0022), e.clientX - r.left, e.clientY - r.top); return; }
      s.setPan(s.pan.x + (e.shiftKey && !dx ? dy : dx) / s.z, s.pan.y + (e.shiftKey ? 0 : dy) / s.z);
    }, { passive: false });
    /* mover o canvas com Espaço + arrasto ou com o botão do meio (vale em cima de itens também) */
    s.vp.addEventListener('pointerdown', (e) => {
      if (!(e.button === 1 || (e.button === 0 && cfg.space()))) return;
      e.preventDefault(); e.stopImmediatePropagation(); cfg.spaceUsed();
      const sx = e.clientX, sy = e.clientY, ox = s.pan.x, oy = s.pan.y, id = e.pointerId;
      s.vp.classList.add('is-pan'); s.vp.classList.toggle('is-meio', e.button === 1); try { s.vp.setPointerCapture(id); } catch (x) { /* ignora */ }
      const mv = (m) => { if (m.pointerId === id) s.setPan(ox - (m.clientX - sx) / s.z, oy - (m.clientY - sy) / s.z); };
      const up = (m) => { if (m.pointerId !== id) return; s.vp.classList.remove('is-pan', 'is-meio'); s.vp.removeEventListener('pointermove', mv); s.vp.removeEventListener('pointerup', up); s.vp.removeEventListener('pointercancel', up); };
      s.vp.addEventListener('pointermove', mv); s.vp.addEventListener('pointerup', up); s.vp.addEventListener('pointercancel', up);
    }, true);
    s.dispose = () => { cfg.unlater(flyT); cfg.unlater(crispT); cfg.unlater(moveT); };
    return s;
  }

  /* ── Marcação da barra de ferramentas e da barra da seleção (usadas também nas janelas de estado) ── */
  const TOOLS = [
    ['select', 'v', 'Selecionar (V)', 'Selecionar', 'select'], ['hand', 'h', 'Mão (H)', 'Mão', 'hand'], ['pencil', 'p', 'Lápis (P)', 'Lápis', 'pencil'],
    ['eraser', 'e', 'Borracha (E)', 'Borracha', 'eraser'], ['shape', 'r', 'Formas (R)', 'Formas', null], ['note', 'n', 'Post-it (N)', 'Post-it', 'note'], ['text', 't', 'Texto (T)', 'Texto', 'text'],
  ];
  const PAGE_SVG = '<svg class="armes-icon" width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="M7.2 3h9.6A3.2 3.2 0 0 1 20 6.2v11.6a3.2 3.2 0 0 1-3.2 3.2H7.2A3.2 3.2 0 0 1 4 17.8V6.2A3.2 3.2 0 0 1 7.2 3ZM8.5 7.2a1.1 1.1 0 0 0 0 2.2h7a1.1 1.1 0 0 0 0-2.2ZM8.3 11.1a.9.9 0 0 0 0 1.8h7.4a.9.9 0 0 0 0-1.8ZM8.3 14.6a.9.9 0 0 0 0 1.8h4a.9.9 0 0 0 0-1.8Z"/></svg>';
  const ACTS = [['image', 'Imagem', 'Adicionar imagem', 'image'], ['page', 'Anotação (A)', 'Adicionar anotação', 'page'], ['cal', 'Calendário', 'Adicionar calendário', 'calendar'], ['folder', 'Pasta', 'Adicionar pasta', 'folder'], ['file', 'Arquivo', 'Adicionar arquivo', 'file'], ['link', 'Link', 'Adicionar link', 'link']];
  function centralHTML(tip) {
    const t = (x) => (tip ? ' data-tip="' + x + '"' : '');
    return TOOLS.map(([id, key, tp, lab, ic]) => '<button class="bt-btn" data-tool="' + id + '" data-key="' + key + '"' + t(tp) + ' aria-label="' + lab + '" aria-pressed="' + (id === 'select') + '" type="button">' +
      (ic ? ico(ic, 24) : '<svg class="bt-i"><use href="#bt-i-shapes"/></svg>') + '</button>').join('') +
      '<span class="bt-gap"></span>' +
      ACTS.map(([id, tp, lab, ic]) => '<button class="bt-btn" data-act="' + id + '"' + t(tp) + ' aria-label="' + lab + '"' + (id === 'link' ? ' aria-haspopup="true" aria-expanded="false"' : '') + ' type="button">' + (id === 'page' ? PAGE_SVG : ico(ic, 24)) + '</button>').join('');
  }
  /* c: { label, edit, rename, editing, lines, cards, dup } */
  function barHTML(c) {
    const b = (a, ic, l, x) => { x = x || {}; return '<button class="bf-sa__b' + (x.cls || '') + '" data-a="' + a + '" type="button" aria-label="' + (x.aria || l) + '"' + (x.title ? ' title="' + x.title + '"' : '') + (x.attrs || '') + '>' + ico(ic, 18) + '<span class="bf-sa__l">' + l + '</span></button>'; };
    let g1 = '', g2 = '', g3 = '';
    if (c.editing) {
      return (c.lines ? b('addline', 'plus', 'Linha', { aria: 'Adicionar linha', title: 'Adicionar linha (Shift+Enter)' }) + b('rmline', 'minus', 'Tirar linha', { aria: 'Remover a linha do cursor' }) + '<i class="bf-sa__sep"></i>' : '')
        + b('hl', 'brush', 'Destaque', { aria: 'Marca-texto na seleção', title: 'Marca-texto na seleção' }) + '<i class="bf-sa__sep"></i>' + b('edit', 'check', 'Pronto', { title: 'Guardar e voltar (Enter)' });
    }
    if (c.open) g1 += b('open', 'expand', 'Abrir', { title: 'Abrir (Enter)' });
    if (c.link) g1 += b('link', 'link', 'Abrir link', { title: 'Abrir no navegador' });
    if (c.view) g1 += b('view', 'expand', 'Ver', { aria: 'Ver em tamanho grande', title: 'Ver em tamanho grande (Enter)' });
    if (c.page) g1 += b('edit', 'text', 'Editar', { aria: 'Editar anotação', title: 'Editar anotação (Enter)' });
    if (c.edit) g1 += b('edit', 'text', 'Editar texto', { title: 'Editar texto (Enter)' });
    if (c.rename) g1 += b('rename', 'text', 'Renomear', { title: c.photo ? 'Mudar o nome da imagem (Enter)' : 'Renomear a pasta (F2)' });
    if (c.out) g2 += b('out', 'arrow-up-right', 'Tirar da pasta', { title: 'Levar de volta para o quadro' });
    if (c.ungroup) g2 += b('ungroup', 'layout', 'Soltar itens', { title: 'Desfazer a pasta: os itens voltam para o quadro' });
    if (c.cards) g2 += b('folder', 'folder', 'Pasta', { aria: 'Pasta: guardar a seleção numa pasta nova', title: 'Guardar a seleção numa pasta nova' });
    if (c.move) g2 += '<span class="bf-sa__mw"><button class="bf-sa__b" data-a="move" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Mover para pasta" title="Mover para uma pasta existente">' + ico(c.out ? 'folder' : 'arrow-up-right', 18) + '<span class="bf-sa__l">' + (c.out ? 'Outra pasta…' : 'Mover para pasta…') + '</span></button><div class="bf-sa__menu" role="menu" aria-label="Pastas"></div></span>';
    if (c.dup) g3 += b('dup', 'copy', 'Duplicar', { title: 'Duplicar (Ctrl+D)' });
    g3 += b('del', 'trash', 'Apagar', { cls: ' bf-sa__b--danger', title: 'Apagar (Delete)' });
    return '<span class="bf-sa__count">' + esc(c.label || '') + '</span>' + [g1, g2, g3].filter(Boolean).join('<i class="bf-sa__sep"></i>');
  }

  /* ════════════════ Protótipo principal ════════════════ */
  /* ── peça de diagrama: cartão com título e prévia ao vivo (DiagramEmbed, sem interação) ── */
  let api = null;
  const diagOf = (it) => {
    const sp = it.spec, all = window.AppData && projectId ? AppData.allDiagrams(projectId) : [];
    return all.find((d) => d.id === sp.diagramId) || sp.diagram || { id: sp.diagramId, title: sp.title, kind: sp.kind || 'architecture' };
  };
  /* peça de artefato HTML (artefato-embed.js): a mesma peça do diagrama (kind 'diagram', spec.artefato), com a prévia do iframe isolado */
  function buildArtefato(it) {
    const a = it.spec.artefato, c = mk('div', 'wc-card wc-diagram wc-artefato');
    c.tabIndex = 0; c.setAttribute('role', 'button'); c.setAttribute('aria-pressed', 'false');
    c.setAttribute('aria-label', 'Artefato: ' + (a.titulo || 'sem título') + '. Duplo clique ou Enter abre.');
    c.style.setProperty('--wc-w', it.w + 'px'); c.style.setProperty('--wc-rot', (it.rot || 0) + 'deg');
    const head = mk('div', 'ba-dg__head'), ic = mk('span', 'ba-dg__ic'); ic.setAttribute('aria-hidden', 'true'); ic.innerHTML = ico('monitor', 16);
    head.appendChild(ic); head.appendChild(mk('h3', 'ba-dg__title', a.titulo || 'Artefato'));
    const view = mk('div', 'ba-dg__view'); view.setAttribute('aria-hidden', 'true');
    c.appendChild(head); c.appendChild(view);
    return c;
  }
  function buildDiagram(it) {
    if (it.spec && it.spec.artefato) return buildArtefato(it);
    const d = diagOf(it), c = mk('div', 'wc-card wc-diagram');
    c.tabIndex = 0; c.setAttribute('role', 'button'); c.setAttribute('aria-pressed', 'false');
    c.setAttribute('aria-label', 'Diagrama: ' + (d.title || 'sem título') + '. Duplo clique ou Enter abre.');
    c.style.setProperty('--wc-w', it.w + 'px'); c.style.setProperty('--wc-rot', (it.rot || 0) + 'deg');
    const head = mk('div', 'ba-dg__head'), ic = mk('span', 'ba-dg__ic'); ic.setAttribute('aria-hidden', 'true'); ic.innerHTML = ico('play', 16);
    head.appendChild(ic); head.appendChild(mk('h3', 'ba-dg__title', d.title || 'Diagrama'));
    const view = mk('div', 'ba-dg__view'); view.setAttribute('aria-hidden', 'true');
    c.appendChild(head); c.appendChild(view);
    return c;
  }
  /* Montar a prévia custa ~25 ms por peça (layout do grafo e trajetos dos pontos). Várias peças de uma vez formavam uma tarefa de 100 ms
     ao entrar no quadro; agora cada peça monta na sua tarefa, as que estão à vista primeiro, e esperam enquanto o quadro se mexe. */
  const embQ = []; let embT = 0;
  function attachEmbed(it, el) {
    if (it.kind !== 'diagram') return;
    const view = $('.ba-dg__view', el); if (!view) return;
    if (it.spec && it.spec.artefato) {   // prévia ao vivo do artefato, sem interação (só carrega quando a peça aparece na tela)
      if (!window.ArtefatoEmbed) { view.appendChild(mk('span', 'ba-dg__ph', 'Prévia indisponível')); return; }
      if (!el.__embed) el.__embed = ArtefatoEmbed.mount(view, it.spec.artefato, { interactive: false, fit: true });
      return;
    }
    if (!window.DiagramEmbed) { view.appendChild(mk('span', 'ba-dg__ph', 'Prévia indisponível')); return; }
    embQ.push({ it, el, view }); if (!embT) embT = later(runEmbed, 0);
  }
  function runEmbed() {
    embT = 0; if (dead) return;
    while (embQ.length && !embQ[0].el.isConnected) embQ.shift();
    if (!embQ.length) return;
    if (dgf.mv || dgf.deck) { embT = later(runEmbed, 160); return; }
    const vr = $('[data-id="vp"]').getBoundingClientRect(); let k = 0;
    for (let i = 0; i < embQ.length; i++) { const r = embQ[i].el.getBoundingClientRect(); if (embQ[i].el.isConnected && r.right > vr.left && r.left < vr.right && r.bottom > vr.top && r.top < vr.bottom) { k = i; break; } }
    const j = embQ.splice(k, 1)[0];
    if (j.el.isConnected && !j.el.__embed) {
      try { j.el.__embed = DiagramEmbed.mount(j.view, diagOf(j.it), { interactive: false, fit: true }); } catch (err) { console.error(err); }
      if (dgKey && j.el.__embed) later(() => { const v = j.el.__embed && j.el.__embed.viewer; if (v && dgWants(j.el)) v.setPaused(true); }, 120);
    }
    if (embQ.length) embT = later(runEmbed, 40);
  }
  function killEl(n) { if (n && n.__embed) { try { n.__embed.destroy(); } catch (err) { /* ignora */ } n.__embed = null; } }
  /* As prévias andam por Web Animations (os pontos do tráfego), que o CSS não alcança. Param enquanto o quadro se mexe
     (pan, zoom, baralho) e com a janela sem foco; ao voltar, continuam de onde estavam. */
  /* cov: algo cobre o quadro (leque, anotação, ver de perto, modal do diagrama); sub: uma pasta está aberta (as peças da raiz ficam atrás dela) */
  const dgf = { mv: 0, deck: 0, bg: 0, far: 0, cov: 0, sub: 0 }; let dgKey = 0;
  const dgWants = (c) => !!(dgf.mv || dgf.deck || dgf.bg || dgf.far || dgf.cov || (dgf.sub && !c.closest('.bf-sub')));
  function dgSync() {
    const k = (dgf.mv || dgf.deck || dgf.bg || dgf.far ? 1 : 0) | (dgf.cov ? 2 : 0) | (dgf.sub ? 4 : 0); if (k === dgKey) return; dgKey = k;
    win.querySelectorAll('.wc-diagram').forEach((c) => { const v = c.__embed && c.__embed.viewer; if (v) { try { v.setPaused(dgWants(c)); } catch (err) { /* ignora */ } } });
  }

  /* moldura da seleção: bordas e cantos esticam (x, y = lado que anda; ângulo da seta do cursor), a bolinha do canto inferior direito gira */
  const FR_Z = [['n', 0, -1, 90], ['s', 0, 1, 90], ['w', -1, 0, 0], ['e', 1, 0, 0], ['nw', -1, -1, 45], ['ne', 1, -1, 135], ['sw', -1, 1, 135]];
  function main() {
    win.innerHTML =
      '<div class="bf-vp" data-id="vp" tabindex="-1" role="group" aria-label="' + esc(opts.label || 'Quadro do projeto') + '"><div class="bf-world" data-id="world"><svg class="bt-draw" data-id="draw" aria-hidden="true"></svg></div>' +
      '<div class="bf-hint" data-id="hint"><span class="bf-hint__ic" aria-hidden="true">' + ico('select', 28) + '</span><b>Quadro vazio</b><p>Escolha uma ferramenta embaixo e comece: post-it, texto, imagem, pasta ou um traço de lápis.</p></div></div>' +
      '<div class="bf-sub" data-id="sub" hidden role="group" aria-label="Canvas da pasta"><div class="bf-vp" data-id="subvp" tabindex="-1"><div class="bf-world" data-id="subworld"><svg class="bt-draw" data-id="subdraw" aria-hidden="true"></svg></div>' +
      '<div class="bf-hint" data-id="subhint" hidden><span class="bf-hint__ic" aria-hidden="true">' + ico('folder', 28) + '</span><b>Pasta vazia</b><p>Não há itens aqui. Crie um com as ferramentas.</p></div></div></div>' +
      '<svg class="bt-blob" data-id="bt-blob" aria-hidden="true"><defs><filter id="' + gooId + '" filterUnits="userSpaceOnUse" x="-300" y="-300" width="3400" height="2000" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="6.5"/><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -12"/></filter></defs><g data-id="bt-blob-goo" filter="url(#' + gooId + ')"><path data-id="bt-neck"/><g data-id="bt-blob-g"><path data-id="bt-body"/></g></g></svg>' +
      '<div class="bt-menu" data-id="bt-menu" role="group" aria-label="Opções da propriedade"></div>' +
      '<div class="bt-lf" data-id="bt-lf"><div class="bt-lf__pill lf__pill">' + ico('link', 20) + '<input type="text" inputmode="url" placeholder="Cole um endereço" aria-label="Endereço do link" autocomplete="off"></div><button class="bt-lf__add lf__add" type="button"><span>Adicionar</span></button></div>' +
      '<div class="bt-dock" data-id="bt-dock"><div class="bt-pill bt-props" data-id="bt-props" role="toolbar" aria-label="Propriedades" data-empty="true"></div>' +
      '<div class="bt-pill bt-central" data-id="bt-central" role="toolbar" aria-label="Ferramentas do whiteboard">' + centralHTML(true) + '</div></div>' +
      '<input type="file" data-id="bt-f-image" accept="image/*" hidden><input type="file" data-id="bt-f-file" hidden>' +
      '<div class="bf-view" data-id="view" role="toolbar" aria-label="Histórico e vista">' +
      '<button class="bf-zbtn" data-z="undo" type="button" aria-label="Desfazer (Ctrl+Z)" title="Desfazer (Ctrl+Z)" disabled>' + ico('undo', 20) + '</button>' +
      '<button class="bf-zbtn" data-z="redo" type="button" aria-label="Refazer (Ctrl+Shift+Z)" title="Refazer (Ctrl+Shift+Z)" disabled>' + ico('redo', 20) + '</button><i class="bf-zsep"></i>' +
      '<button class="bf-zbtn" data-z="out" type="button" aria-label="Afastar" title="Afastar">' + ico('minus', 20) + '</button>' +
      '<button class="bf-zpct" data-z="reset" type="button" aria-label="Voltar a 100%" title="Voltar a 100%">100%</button>' +
      '<button class="bf-zbtn" data-z="in" type="button" aria-label="Aproximar" title="Aproximar">' + ico('plus', 20) + '</button>' +
      '<button class="bf-zbtn" data-z="fit" type="button" aria-label="Voltar ao conteúdo" title="Ajustar ao conteúdo">' + ico('fit', 20) + '</button></div>' +
      '<div class="bf-map" data-id="map" hidden aria-hidden="true"></div>' +
      '<div class="bf-fr" data-id="fr">' + FR_Z.map((z) => '<i data-z="' + z[0] + '"></i>').join('') + '<button class="bf-handle" data-id="handle" type="button" aria-label="Girar o item: setas para os lados giram, para cima e para baixo mudam o tamanho" title="Girar (Shift encaixa de 15 em 15 graus; duplo clique endireita)"></button></div><div class="bf-val" data-id="val" aria-hidden="true"></div>' +
      '<nav class="bf-crumbs" data-id="crumbs" aria-label="Caminho do quadro" hidden><button type="button" class="bf-back" aria-label="Voltar para o quadro" title="Voltar (Esc)">' + ico('chevron-left', 18) + 'Voltar</button>' +
      '<button type="button" class="bf-crumb" data-id="cr-root">Início</button><span class="bf-sep" aria-hidden="true">' + ico('chevron-right', 16) + '</span><button type="button" class="bf-crumb is-cur" data-id="cr-cur" aria-current="page" title="Renomear a pasta"></button></nav>' +
      '<div class="bf-sa" data-id="bar" role="toolbar" aria-label="Ações para os itens selecionados"></div>' +
      '<div class="bf-toast" data-id="toast" role="status"></div><p class="bf-sr" data-id="live" role="status" aria-live="polite"></p>';

    const vp = $('[data-id="vp"]'), world = $('[data-id="world"]'), hint = $('[data-id="hint"]'), sub = $('[data-id="sub"]'), subvp = $('[data-id="subvp"]'), subworld = $('[data-id="subworld"]'), subhint = $('[data-id="subhint"]');
    const stage = win, central = $('[data-id="bt-central"]'), props = $('[data-id="bt-props"]'), menu = $('[data-id="bt-menu"]');
    const bar = $('[data-id="bar"]'), toast = $('[data-id="toast"]'), crumbs = $('[data-id="crumbs"]'), crBack = $('.bf-back', crumbs), handle = $('[data-id="handle"]'), fr = $('[data-id="fr"]'), val0 = $('[data-id="val"]'), map = $('[data-id="map"]'), viewEl = $('[data-id="view"]');

    let state = 'vazio', last = '', scope = 'raiz', curFolder = null, pendingLeave = null, fanOpen = false, drag = null, layer = null;
    let dotsRaf = 0; const dotMap = new Map(); let editing = null, fedit = null, pageEd = null, fx = null, spaceDown = false, spaceUsed = false, spaceTarget = null, modalH = null, chatEl = null;
    const sceneCfg = (root, el, w, d, h) => ({ root, vp: el, world: w, draw: d, hint: h, later, unlater, inset: () => leftInset(), photo: (it, el) => photoWatch(it, el), space: () => spaceDown, spaceUsed: () => { spaceUsed = true; }, onSel: (live) => sync(live), onChange: () => changed(), onMoveLive: () => { schedBar(); schedMap(); }, onMotion: (d) => { dgf.mv = Math.max(0, dgf.mv + d); dgSync(); },
      onPan: () => { schedBar(); updateHint(); viewUI(); schedMap(); }, onObj: (sc, o) => selectObj(sc, o),
      onDragStart: (sc, it, e) => dragStart(sc, it, e), onDragMove: (sc, it, e) => dragMove(sc, it, e), onDrop: (sc, it, e) => dragEnd(sc, it, e) });
    const R = createScene(sceneCfg(true, vp, world, $('[data-id="draw"]'), hint));
    const S = createScene(sceneCfg(false, subvp, subworld, $('[data-id="subdraw"]'), subhint));
    const cur = () => (scope === 'pasta' ? S : R);
    const sceneOf = (it) => (R.items.indexOf(it) > -1 ? R : S);
    [R, S].forEach((c) => { c.selbox = document.createElementNS(NS, 'rect'); c.selbox.setAttribute('class', 'bt-selbox'); c.selbox.style.display = 'none'; c.draw.appendChild(c.selbox); });

    /* corpo do projeto que contém o quadro (#main): os modais (anotação, ver de perto, fotos) montam nele, no mesmo nível do chat flutuante,
       para ficarem por cima dele (dentro do quadro o chat, que tem z-index maior, ficaria sobre o modal) */
    const hostBody = () => rootEl.closest('.pbody');
    const modalHost = () => hostBody() || win;
    /* estado em palavras (derivado) */
    const NAME = { vazio: 'vazio', livre: 'livre', selecao: 'seleção', arrastando: 'arrastando', alvo: 'sobre a pasta', leque: 'leque', editando: 'editando' };
    function recompute(evt) {
      const c = cur(), sel = c.selected().length + c.selFolders().length + (c.selObj ? 1 : 0);
      const next = fanOpen ? 'leque' : editing || fedit || pageEd ? 'editando' : drag && drag.moved ? (drag.target ? 'alvo' : 'arrastando') : sel ? 'selecao' : c.count() || c.objs.length ? 'livre' : 'vazio';
      if (next !== state) { last = NAME[state] + ' → ' + NAME[next] + ' por ' + evt; state = next; } else if (evt && evt !== 'sync') last = evt + ' (mantém)';
      if (opts.onState) opts.onState({ state: NAME[state], scope: scope === 'raiz' ? 'raiz' : 'pasta ' + (curFolder ? curFolder.codigo : ''), last: last || 'nenhuma transição ainda' });
      coverSync();
    }
    /* o que está coberto (leque, anotação, ver de perto, modal do diagrama, pasta aberta) não anima: pausa as prévias dos diagramas e deixa o chat flutuante inerte sob os modais */
    function coverSync() {
      dgf.cov = fanOpen || pageEd || fx || modalH ? 1 : 0; dgf.sub = scope === 'pasta' ? 1 : 0; dgSync();
      const fl = chatEl && chatEl.closest('.fl'), m = !!(pageEd || fx);
      if (fl && fl.inert !== m) fl.inert = m;
    }
    function say(text, tag) { if (opts.onEvent) opts.onEvent(text, tag === 'prop' ? 'prop' : 'mock'); }
    let toastT = 0;
    /* desfaz: o comando recém-feito; o aviso ganha o botão "Desfazer" e some se outra ação entrar no histórico */
    let toastCmd = null;
    function flash(t, desfaz) {
      toast.textContent = t; toast.classList.add('is-on'); toastCmd = desfaz || null; toast.classList.toggle('has-act', !!desfaz);
      if (desfaz) { const b = mk('button', 'bf-toast__b', 'Desfazer'); b.type = 'button'; b.addEventListener('click', () => { const ok = toastCmd && hist.u[hist.u.length - 1] === toastCmd; toastOff(); if (ok) undo(); }); toast.appendChild(b); }
      unlater(toastT); toastT = later(toastOff, desfaz ? 7000 : 2600); $('[data-id="live"]').textContent = t; }

    /* ════════ Histórico (desfazer / refazer) ════════
       Uma pilha por cena: o quadro e cada visita a uma pasta têm a sua; ao voltar da pasta a pilha do quadro continua de onde parou. */
    const histRoot = { u: [], r: [] };
    let hist = histRoot;
    function histUI() { $('[data-z="undo"]', viewEl).disabled = !hist.u.length; $('[data-z="redo"]', viewEl).disabled = !hist.r.length; }
    const toastOff = () => { toast.classList.remove('is-on'); toastCmd = null; };
    /* c.raiz: feito de dentro de uma pasta mas muda também o quadro (tirar da pasta, mover para outra, renomear); fica nas duas pilhas, para ainda dar para desfazer depois de sair */
    function raizTira(c) { if (c.raiz && hist !== histRoot) { const k = histRoot.u.lastIndexOf(c); if (k > -1) histRoot.u.splice(k, 1); } }
    function raizPoe(c) { if (c.raiz && hist !== histRoot) { histRoot.u.push(c); if (histRoot.u.length > 100) histRoot.u.shift(); histRoot.r.length = 0; } }
    function pushCmd(c) { saveSoon(); if (toastCmd) toastOff(); raizPoe(c); hist.u.push(c); if (hist.u.length > 100) hist.u.shift(); hist.r.length = 0; histUI(); }
    function histUse(h) { hist = h; histUI(); }
    function undo() { if (pageEd || drag) return; if (fx) closeFx(true); if (editing) commitEdit(); if (fedit) commitFolderEdit(); flushMusts(); WStacks.closeAll(); fanOpen = false; const c = hist.u.pop(); if (!c) { flash('Nada para desfazer.'); return; } try { c.undo(); } catch (err) { console.error(err); } if (toastCmd) toastOff(); raizTira(c); hist.r.push(c); histUI(); say('desfazer', 'prop'); afterHist(); }
    function redo() { if (pageEd || drag) return; if (fx) closeFx(true); if (editing) commitEdit(); if (fedit) commitFolderEdit(); flushMusts(); WStacks.closeAll(); fanOpen = false; const c = hist.r.pop(); if (!c) { flash('Nada para refazer.'); return; } try { c.redo(); } catch (err) { console.error(err); } raizPoe(c); hist.u.push(c); histUI(); say('refazer', 'prop'); afterHist(); }
    function afterHist() { changed(); sync(); schedMap(); }

    /* operações de cena usadas pelo histórico */
    function addNow(sc, it) { if (it.el) { killEl(it.el); it.el.remove(); } it.el = null; if (sc.items.indexOf(it) < 0) sc.items.push(it); sc.mount(it, { keep: true }); sc.touch(); }
    /* vários de uma vez (desfazer de apagar muitos): cria tudo e mede depois, uma leitura de layout só, em vez de uma por peça */
    function addMany(sc, list) { if (list.length < 2) { list.forEach((it) => addNow(sc, it)); return; } list.forEach((it) => { it.el = null; if (sc.items.indexOf(it) < 0) sc.items.push(it); }); sc.mountAll(list, {}); sc.touch(); }
    function dropNow(sc, list) { list.forEach((it) => { if (it.el) { killEl(it.el); it.el.remove(); } it.el = null; const k = sc.items.indexOf(it); if (k > -1) sc.items.splice(k, 1); }); sc.touch(); }
    function addFolderNow(f) { world.appendChild(f.el); if (R.folders.indexOf(f) < 0) R.folders.push(f); R.touch(); }
    function dropFolderNow(f) { f.el.remove(); const k = R.folders.indexOf(f); if (k > -1) R.folders.splice(k, 1); R.touch(); }
    /* devolve a posição de onde saiu; addObjNow(sc, o, posição) recoloca no mesmo lugar da ordem de desenho */
    function addObjNow(sc, o, at) {
      if (sc.objs.indexOf(o) > -1) return;
      const ref = at != null && sc.objs[at] ? sc.objs[at].g : sc.selbox;
      sc.draw.insertBefore(o.g, ref); sc.objs.splice(at != null ? Math.min(at, sc.objs.length) : sc.objs.length, 0, o); sc.touch();
    }
    function dropObjNow(sc, o) { if (sc.selObj === o) selectObj(sc, null); o.g.remove(); const k = sc.objs.indexOf(o); if (k > -1) sc.objs.splice(k, 1); sc.touch(); return k; }
    function rebuild(sc, it) {
      const old = it.el, sel = old && old.classList.contains('is-selected'); if (old) { killEl(old); old.remove(); } it.el = null;
      sc.mount(it, { keep: true }); if (sel) WCards.select(it.el, true); it.title = titleOf(it); fxAdopt(it); schedBar(); saveSoon(); emitSel();
    }
    /* foto: a cada montagem do cartão (antes de medir a altura) aplica a proporção; sem ela, mede ao carregar (ver ratioLabel) */
    function photoWatch(it, el) {
      const s = it.spec; if (typeof s.src !== 'string' || !s.src) return;
      const crop = !!(it.ah || (it.fmt && FMT[it.fmt]));
      el.classList.toggle('wc-photo--orig', !crop);
      if (!crop) { if (s.ratio > 0) el.style.aspectRatio = String(s.ratio); else el.classList.add('wc-photo--pending'); }
      if (s.ratio > 0) return;
      const img = el.querySelector(':scope > img'); if (!img) return;
      const done = () => { if (!dead && img.naturalWidth > 0 && img.naturalHeight > 0) ratioKnown(it, el, img.naturalWidth / img.naturalHeight); };
      if (img.complete && img.naturalWidth > 0) done(); else img.addEventListener('load', done, { once: true });
    }
    function ratioKnown(it, el, r) {
      r = Math.round(r * 10000) / 10000; if (!(r > 0) || !isFinite(r)) return;
      if (it.spec.ratio !== r) { it.spec.ratio = r; saveSoon(); }
      if (!it.ah && !(it.fmt && FMT[it.fmt])) { el.classList.remove('wc-photo--pending'); el.style.aspectRatio = String(r); }
      if (it.el === el) remeasure(it);
    }
    /* a altura de um cartão mudou depois de montado (a foto carregou): refaz o que depende dela. Dentro de uma pasta ainda no arranjo automático, reempacota uma vez. */
    let packAuto = false, packT = 0;
    function remeasure(it) {
      if (dead || !it.el) return;
      const h = it.el.offsetHeight; if (h === it.h) return;
      it.h = h; const sc = sceneOf(it); sc.touch();
      if (sc === S && scope === 'pasta' && packAuto) { unlater(packT); packT = later(() => { packT = 0; if (scope === 'pasta' && packAuto) { S.pack(); schedBar(); schedMap(); } }, 90); }
      const t = target(); if (t && t.type === 'card' && t.it === it) { refreshIcons(); syncPanes(); }
      schedBar(); schedMap();
    }
    /* as fotos das pastas (que só montam ao entrar) são medidas em segundo plano, uma de cada vez, para a pasta abrir já com as alturas certas */
    function warmRatios() {
      const todo = []; R.folders.forEach((f) => f.items.forEach((q) => { if (q.kind === 'photo' && typeof q.spec.src === 'string' && q.spec.src && !(q.spec.ratio > 0) && !/^(blob|data):/i.test(q.spec.src)) todo.push(q); }));
      let i = 0;
      const next = () => {
        if (dead) return;
        if (i >= todo.length) { R.folders.forEach((f) => { if (f.el && scope === 'raiz') f.el.wsUpdate({ itens: f.items.map(stackItem), bump: false }); }); return; }   /* leque e fatias passam a saber a proporção */
        const q = todo[i++];
        measureUrl(q.spec.src).then((r) => { if (r > 0 && !dead && !(q.spec.ratio > 0)) { q.spec.ratio = Math.round(r * 10000) / 10000; saveSoon(); } }).then(() => { if (!dead) later(next, 40); });
      };
      if (todo.length) later(next, 800);
    }
    function setPos(list) { list.forEach(([q, x, y]) => { q.x = x; q.y = y; if (q.el) { q.el.style.left = x + 'px'; q.el.style.top = y + 'px'; } }); R.touch(); S.touch(); schedBar(); schedMap(); }
    function moveCmd(list, before) {
      const after = list.map((q) => [q, q.x, q.y]);
      if (before.every((b, i) => Math.abs(b[1] - after[i][1]) < 0.5 && Math.abs(b[2] - after[i][2]) < 0.5)) return;
      pushCmd({ undo: () => setPos(before), redo: () => setPos(after) });
    }

    /* ════════ Barra de ferramentas (cópia de toolbar-blob-menu.html) ════════ */
    let openState = false, menuProp = null, curH = 1, lastTarget = 0, baseT = 0;
    const bodyP = $('[data-id="bt-body"]'), neckP = $('[data-id="bt-neck"]'), blobG = $('[data-id="bt-blob-g"]');
    const ST = {
      tool: 'select',
      v: { pencil: { color: 'ink', width: 4 }, eraser: { width: 14 }, shape: { shape: 'rect', color: 'ink', width: 2, border: 'solid', fill: 'none' }, note: { color: 'yellow' }, text: { size: 20, color: 'ink' } },
    };

    /* contexto das propriedades: o item selecionado (select) ou a ferramenta */
    function target() {
      const sc = cur(), cs = sc.selected(), fs = sc.selFolders(), n = cs.length + fs.length + (sc.selObj ? 1 : 0);
      if (ST.tool !== 'select' || n !== 1) return null;
      if (cs.length) return { type: 'card', it: cs[0], sc };
      if (fs.length) return { type: 'folder', f: fs[0], sc };
      return { type: 'obj', o: sc.selObj, sc };
    }
    const kindOf = (t) => (t.type === 'card' ? t.it.kind : t.type === 'folder' ? 'folder' : t.o.type);
    const propList = () => { const t = target(); return t ? ITEM_PROPS[kindOf(t)] : TOOL_PROPS[ST.tool]; };
    function val(p) {
      const t = target();
      if (!t) return (ST.v[ST.tool] || {})[p];
      if (t.type === 'obj') return t.o.p[p];
      if (t.type === 'folder') return p === 'color' ? t.f.tint || 'ink' : undefined;
      const it = t.it;
      if (p === 'color') return it.color || (it.kind === 'note' ? it.spec.color : null) || 'ink';
      if (p === 'scale') return nearest(OPTS.scale, it.w / (KIND[it.kind][2] * winZoom()));
      if (p === 'rotation') { const n = nearest(OPTS.rotation, it.rot || 0); return Math.abs(n - (it.rot || 0)) < 1.6 ? n : Math.round(it.rot); }
      if (p === 'format') return it.ah ? 'livre' : it.fmt || 'auto';
      if (p === 'corners') return it.corner || 'padrao';
      return undefined;
    }
    function snapshot(t) {
      if (t.type === 'card') { const i = t.it; return { color: i.color, w: i.w, rot: i.rot, fmt: i.fmt, corner: i.corner, ah: i.ah || null, nr: i.nr || null }; }
      if (t.type === 'folder') return { tint: t.f.tint || null };
      return clone(t.o.p);
    }
    function applySnap(t, st) {
      if (t.type === 'card') { Object.assign(t.it, st); rebuild(t.sc, t.it); }
      else if (t.type === 'folder') { t.f.tint = st.tint; tintFolder(t.f); }
      else { Object.assign(t.o.p, st); renderObj(t.o); updateSelbox(t.sc); }
      refreshProps(true); schedBar(); schedMap();
    }
    function runPatch(t, before, after) {
      if (JSON.stringify(before) === JSON.stringify(after)) return;
      applySnap(t, after); pushCmd({ undo: () => applySnap(t, before), redo: () => applySnap(t, after) });
      say('PUT /api/projects/:id/board · propriedade de ' + (t.type === 'card' ? t.it.id : t.type === 'folder' ? t.f.id : t.o.id), 'prop');
    }
    function setVal(p, v) {
      const t = target();
      if (!t) { ST.v[ST.tool][p] = v; tintaCursor(); syncPanes(); refreshIcons(); say('propriedade ' + LABEL[p].toLowerCase() + ': ' + (OLABEL[v] || CNAME[v] || v), 'prop'); return; }
      const before = snapshot(t), after = clone(before);
      if (t.type === 'card') {
        if (p === 'color') after.color = v; else if (p === 'scale') { after.w = Math.round(KIND[t.it.kind][2] * winZoom() * v); if (after.ah) after.ah = Math.round(after.ah * after.w / before.w); }
        else if (p === 'rotation') after.rot = v; else if (p === 'format') { after.fmt = v === 'auto' ? null : v; after.ah = after.nr = null; } else if (p === 'corners') after.corner = v === 'padrao' ? null : v;
      } else if (t.type === 'folder') after.tint = v === 'ink' ? null : v;
      else after[p] = v;
      runPatch(t, before, after);
    }
    function tintFolder(f) {
      if (f.tint) { f.el.dataset.tint = f.tint; f.el.style.setProperty('--ws-tint', cv(f.tint)); } else { delete f.el.dataset.tint; f.el.style.removeProperty('--ws-tint'); }
    }

    /* faixa de propriedades (pool de botões com mola) */
    const pbs = {}, vs = {};
    ORDER.forEach((p) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'bt-btn bt-pb'; b.dataset.prop = p; b.dataset.tip = LABEL[p];
      b.setAttribute('aria-label', LABEL[p]); b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
      b.innerHTML = '<span class="bt-pb__i"></span>'; b.inert = true; b.setAttribute('aria-hidden', 'true');
      props.appendChild(b); pbs[p] = b;
      vs[p] = M.springValue(0, { stiffness: 260, damping: 20 }, (v) => { b.style.setProperty('--v', Math.max(0, v)); const hid = v < 0.04; if (b.inert !== hid) { b.inert = hid; b.setAttribute('aria-hidden', hid); } if (openState) drawBlob(); });
    });
    const pv = M.springValue(0, { stiffness: 260, damping: 24 }, (v) => { props.style.setProperty('--pv', clamp(v, 0, 1)); props.dataset.empty = v < 0.02; if (openState) drawBlob(); });
    /* foto com imagem: o "automático" da proporção é a proporção original (-1 = ainda não medida) */
    const photoRatio = () => { const t = target(); return t && t.type === 'card' && t.it.kind === 'photo' && t.it.spec.src ? (t.it.spec.ratio > 0 ? t.it.spec.ratio : -1) : 0; };
    const origLabel = (r) => 'Original' + (r > 0 ? ' · ' + ratioLabel(r) : '');
    function refreshIcons() {
      const pr = photoRatio();
      ORDER.forEach((p) => { const v = val(p); if (v !== undefined) $('.bt-pb__i', pbs[p]).innerHTML = iconFor(p, v, p === 'format' ? pr : 0); });
      const fl = pr && val('format') === 'auto' ? 'Proporção: ' + origLabel(pr) : pr ? 'Proporção: ' + (OLABEL[val('format')] || '') : LABEL.format;
      pbs.format.setAttribute('aria-label', fl); pbs.format.dataset.tip = fl;
    }
    let propSig = ''; const pt = {};
    function refreshProps(force) {
      const t = target(), list = propList();
      const sig = (t ? t.type + ':' + (t.it ? t.it.id : t.f ? t.f.id : t.o.id) : 'tool:' + ST.tool) + '|' + list.join();
      if (sig !== propSig) {
        propSig = sig; let i = 0;
        ORDER.forEach((p) => { const on = list.includes(p); const d = on ? i++ * 35 : 0; unlater(pt[p]); pt[p] = 0; if (d) pt[p] = later(() => vs[p].to(1), d); else vs[p].to(on ? 1 : 0); });
        pv.to(list.length ? 1 : 0);
        if (openState && !list.includes(menuProp)) closeMenu();
      } else if (!force) return;
      refreshIcons(); syncPanes();
    }

    /* painéis do blob (uma propriedade por vez) */
    const panes = {};
    ORDER.forEach((p) => {
      const pane = document.createElement('div'); pane.className = 'bt-pane'; pane.dataset.pane = p; pane.setAttribute('role', 'radiogroup'); pane.setAttribute('aria-label', LABEL[p]);
      OPTS[p].forEach((o) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'bt-op'; b.setAttribute('role', 'radio'); b.dataset.value = o;
        b.setAttribute('aria-label', p === 'color' ? CNAME[o] : p === 'width' || p === 'size' ? o + ' pixels' : p === 'rotation' ? o + ' graus' : p === 'scale' ? 'Escala ' + o : OLABEL[o] || o);
        b.title = b.getAttribute('aria-label'); b.innerHTML = iconFor(p, o);
        b.addEventListener('click', () => { const v = typeof OPTS[p][0] === 'number' ? +o : o; setVal(p, v); });
        pane.appendChild(b);
      });
      menu.appendChild(pane); panes[p] = pane;
    });
    function syncPanes() {
      { const pr = photoRatio(), ab = $('.bt-op[data-value="auto"]', panes.format), lab = pr ? origLabel(pr) : OLABEL.auto;
        if (ab.getAttribute('aria-label') !== lab) { ab.setAttribute('aria-label', lab); ab.title = lab; ab.innerHTML = iconFor('format', 'auto', pr); } }
      ORDER.forEach((p) => { const c = val(p); $$('.bt-op', panes[p]).forEach((b) => { const on = c !== undefined && String(c) === b.dataset.value; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }); });
    }
    menu.addEventListener('keydown', (e) => {
      const b = e.target.closest('.bt-op'); if (!b) return;
      const arr = $$('.bt-op', b.parentNode), i = arr.indexOf(b); let n = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = arr[(i + 1) % arr.length]; else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = arr[(i - 1 + arr.length) % arr.length];
      if (n) { e.preventDefault(); n.focus(); n.click(); }
    });

    /* molas do blob */
    function Sp(initial) {
      let x = initial, v = 0, ctl = null;
      return {
        get x() { return x; }, get v() { return v; },
        to(t, o, kick) { if (ctl) ctl.stop(); ctl = M.spring(x, t, Object.assign({}, o, { velocity: v + (kick || 0) }), (nx, nv) => { x = nx; v = nv; drawBlob(); }); },
        jump(n) { if (ctl) ctl.stop(); x = n; v = 0; },
      };
    }
    const yS = Sp(0), hS = Sp(0), wS = Sp(0), cb = Sp(0), cm = Sp(0);
    const P = { open: { y: [170, 10.5], h: [210, 14], w: [150, 12], cb: [260, 22], cm: [140, 12] }, close: { y: [260, 26], h: [300, 30], w: [300, 30] } };
    const slow = { checked: false };
    const sc = (a) => { const k = slow.checked ? 0.4 : 1; return { stiffness: a[0] * k * k, damping: a[1] * k }; };
    const G = 26;
    const cx = (b) => { const sr = stage.getBoundingClientRect(), r = b.getBoundingClientRect(); return r.left - sr.left + r.width / 2; };
    function showPane(p) { Object.entries(panes).forEach(([k, el]) => { el.classList.toggle('is-on', k === p); el.inert = k !== p; }); }
    function setExpanded() { ORDER.forEach((p) => pbs[p].setAttribute('aria-expanded', openState && menuProp === p)); }
    function openMenu(prop) {
      const pane = panes[prop]; menu.style.display = 'block'; showPane(prop); syncPanes();
      const W = pane.offsetWidth, H = pane.offsetHeight, c = cx(pbs[prop]);
      curH = H; lastTarget = c;
      if (!openState) {
        openState = true; menuProp = prop; cb.jump(c); baseT = c; cm.jump(c);
        hS.to(H, sc(P.open.h)); wS.to(W, sc(P.open.w)); yS.to(1, sc(P.open.y), 1.6);
      } else {
        menuProp = prop; baseT = c; cb.to(c, sc(P.open.cb)); cm.to(c, sc(P.open.cm)); hS.to(H, sc(P.open.h)); wS.to(W, sc(P.open.w)); yS.to(1, sc(P.open.y));
      }
      setExpanded();
    }
    function closeMenu() {
      if (!openState) return;
      openState = false; setExpanded();
      yS.to(0, sc(P.close.y)); hS.to(0, sc(P.close.h)); wS.to(0, sc(P.close.w));
    }
    function rr(l, t, w, h, r) {
      return 'M' + (l + r) + ' ' + t + 'H' + (l + w - r) + 'A' + r + ' ' + r + ' 0 0 1 ' + (l + w) + ' ' + (t + r) + 'V' + (t + h - r) + 'A' + r + ' ' + r + ' 0 0 1 ' + (l + w - r) + ' ' + (t + h) +
        'H' + (l + r) + 'A' + r + ' ' + r + ' 0 0 1 ' + l + ' ' + (t + h - r) + 'V' + (t + r) + 'A' + r + ' ' + r + ' 0 0 1 ' + (l + r) + ' ' + t + 'Z';
    }
    const NODES = 9, NECK = 11, ROOT = 15;
    const circ = (x, y, rad) => 'M' + (x - rad) + ' ' + y + 'a' + rad + ' ' + rad + ' 0 1 0 ' + 2 * rad + ' 0a' + rad + ' ' + rad + ' 0 1 0 ' + -2 * rad + ' 0Z';
    const ss = (t) => t * t * (3 - 2 * t);
    function drawBlob() {
      if (dead) return;
      const sr = stage.getBoundingClientRect(), br = props.getBoundingClientRect();
      const pl = br.left - sr.left, pt = br.top - sr.top, pw = br.width, ph = br.height, SW = sr.width;
      const y = Math.max(0, yS.x), h = Math.max(0, hS.x), w = Math.max(0, wS.x);
      if (!openState && h < 0.8 && y < 0.03) { bodyP.removeAttribute('d'); neckP.removeAttribute('d'); menu.style.display = 'none'; return; }
      if (openState && menuProp) {
        const c = cx(pbs[menuProp]);
        if (Math.abs(c - baseT) > 0.5) { baseT = c; cb.to(c, sc(P.open.cb)); }
        if (Math.abs(c - lastTarget) > 2) { lastTarget = c; cm.to(c, sc(P.open.cm)); }
      }
      const dist = G * y, bot = pt - dist, top = bot - h;
      const lo = Math.min(dockL, Math.max(8, SW - 8 - w)), left = clamp(cm.x - w / 2, lo, Math.max(lo, SW - 8 - w));
      const r = Math.min(26, w / 2, h / 2);
      const rot = clamp(cm.v * -0.003, -6, 6), pivX = left + w / 2;
      blobG.setAttribute('transform', 'rotate(' + rot + ' ' + pivX + ' ' + bot + ')');
      bodyP.setAttribute('d', rr(left, top, w, h, r));
      let d = rr(pl, pt, pw, ph, Math.min(ph / 2, pw / 2));
      const ax = cb.x, bx = clamp(cm.x, left + r + 8, left + Math.max(r + 8, w - r - 8));
      const grow = clamp(dist / (G * 0.5), 0, 1) * clamp(Math.min(w, h) / 34, 0, 1);
      if (grow > 0.02 && dist > 1) {
        const neck = NECK * (1 - 0.6 * clamp((dist - G) / (G * 0.8), 0, 1)) * grow, end = ROOT * grow;
        const swing = clamp(cm.v * -0.02, -14, 14), y0 = pt + 5, y1 = bot - 5;
        for (let i = 0; i <= NODES; i++) {
          const t = i / NODES, bump = 1 - Math.sin(Math.PI * t), rad = neck + (end - neck) * bump * bump;
          d += circ(ax + (bx - ax) * ss(t) + swing * Math.sin(Math.PI * t), y0 + (y1 - y0) * t, Math.max(0.5, rad));
        }
      }
      neckP.setAttribute('d', d);
      menu.style.left = left + 'px'; menu.style.top = top + 'px'; menu.style.width = w + 'px'; menu.style.height = h + 'px';
      menu.style.borderRadius = r + 'px'; menu.style.transform = 'rotate(' + rot + 'deg)';
      menu.style.opacity = clamp((h / curH - 0.6) / 0.35, 0, 1);
      menu.style.pointerEvents = openState && h > curH * 0.7 ? 'auto' : 'none';
    }
    /* posição da barra central: as propriedades abrem à direita dela; o painel de vista e o minimapa ficam no canto inferior direito.
       A barra nunca cobre o chat aberto (à esquerda) nem passa por cima do painel de vista e do minimapa (à direita):
       1) sem espaço ao lado do painel de vista, ele fica compacto (sem a porcentagem);
       2) ainda sem espaço, painel e minimapa sobem para cima da barra e ela pode ir até a borda direita;
       3) ainda sem espaço (janela muito estreita), os botões encolhem (40 px, depois 36 px);
       4) ainda sem espaço (chat aberto num cartão estreito), a barra quebra em linhas iguais e cabe entre o chat e a borda direita;
       5) se a faixa ao lado do chat fica estreita demais (menos de STACK_FREE: a barra viraria uma coluna e o painel de vista cairia sob o chat),
          barra e painel de vista vão para a largura toda, embaixo, e o chat termina acima deles (--gc-bottom, variável do chat flutuante).
       Sem espaço para as propriedades à direita da barra, elas sobem para cima dela.
       A dica de quadro vazio fica no meio da área livre ao lado do chat, não atrás dele.
       O chat é medido pelo DESTINO (offsetLeft + offsetWidth, que ignora o transform da animação): a barra sai da frente junto com a abertura do chat. */
    let dockL = 8, dockSeen = false;
    const STACK_FREE = 260;
    const chatOpen = () => !!(chatEl && chatEl.isConnected && chatEl.classList.contains('is-open'));
    /* caixa do chat aberto em coordenadas do quadro, pelo DESTINO (offsets ignoram o transform da animação de entrada e saída) */
    function chatBox() {
      if (!chatOpen()) return null;
      const wr = win.getBoundingClientRect(), op = chatEl.offsetParent, o = op ? op.getBoundingClientRect() : wr;
      const l = o.left - wr.left + chatEl.offsetLeft, t = o.top - wr.top + chatEl.offsetTop;
      return { l, t, r: l + chatEl.offsetWidth, b: t + chatEl.offsetHeight };
    }
    /* faixa da esquerda que o chat aberto ocupa (com respiro), em px da vista; nunca deixa menos de 280 px livres */
    function leftInset() { const cb = chatBox(); return cb ? Math.max(0, Math.min(cb.r + 16, win.clientWidth - 280)) : 0; }
    /* quadro recém-criado ou semeado e ainda intocado: o 1º enquadramento automático espera o chat ser conhecido e usa só a área livre ao lado dele */
    let fresh = false;
    function frameFresh() { if (!fresh || dead || scope !== 'raiz') return; fresh = false; R.fit(true); }
    /* área livre para o leque da pasta, em coordenadas da janela: abaixo da barra do topo, acima do dock e à direita do chat aberto */
    function fanArea() {
      const wr = win.getBoundingClientRect(), top = document.querySelector('.top'), dk = $('[data-id="bt-dock"]'), cb = chatBox();
      let l = wr.left + 16, t = wr.top + 16, r = wr.right - 16, b = wr.bottom - 16;
      if (top) t = Math.max(t, top.getBoundingClientRect().bottom + 12);
      if (dk) { const d = dk.getBoundingClientRect(); if (d.width) b = Math.min(b, d.top - 12); }
      if (cb) l = Math.max(l, wr.left + cb.r + 16);
      return { l, t, r, b };
    }
    function layoutDock(instant) {
      if (dead || !win.clientWidth) return;
      const dock = $('[data-id="bt-dock"]'), W = win.clientWidth;
      dock.classList.remove('is-tight', 'is-tighter', 'is-wrap'); dock.style.width = ''; props.style.left = ''; props.style.maxWidth = ''; props.classList.remove('is-wrap');
      let cw = dock.offsetWidth;
      const btn = ($('.bt-btn', central) || {}).offsetWidth || 48, pad = parseFloat(getComputedStyle(props).paddingLeft) || 0;
      const propsW = 5 * (btn + 4) - 4 + 2 * pad;
      let L = 16, stack = false;
      const cbx = chatBox(); if (cbx) L = Math.max(16, cbx.r + 16);
      { /* dica de quadro vazio: centro e largura da área livre (sem chat, volta ao CSS); estreita demais para o título, some */
        const free = W - L - 16;
        hint.style.left = cbx ? Math.round(L + free / 2) + 'px' : ''; hint.style.maxWidth = cbx ? Math.max(0, free) + 'px' : '';
        hint.classList.toggle('is-narrow', !!cbx && free < 300);
        hint.classList.toggle('is-tiny', !!cbx && free < 180);
        if (cbx && free < STACK_FREE) { stack = true; L = 16; }   /* 5) a barra e o painel de vista ficam embaixo, na largura toda */
      }
      win.classList.toggle('is-stack', stack);
      const RF = W - 16, viewR = () => RF - Math.max(viewEl.offsetWidth, 168) - 16;
      dockL = L; viewEl.classList.remove('is-compact');
      let R = viewR(), raised = false;
      if (R - L < cw) { viewEl.classList.add('is-compact'); R = viewR(); }
      if (R - L < cw) { viewEl.classList.remove('is-compact'); raised = true; R = RF; if (RF - viewEl.offsetWidth < L) viewEl.classList.add('is-compact'); }
      if (R - L < cw) { dock.classList.add('is-tight'); cw = dock.offsetWidth; }
      if (R - L < cw) { dock.classList.add('is-tighter'); cw = dock.offsetWidth; }
      if (R - L < cw) {
        /* quebra em linhas: o mínimo de linhas que cabe, com o mesmo número de botões em cada uma */
        dock.classList.remove('is-tighter'); dock.classList.add('is-wrap');
        const n = central.querySelectorAll('.bt-btn').length, b = ($('.bt-btn', central) || {}).offsetWidth || 40, cp = parseFloat(getComputedStyle(central).paddingLeft) || 0;
        const step = b + 4, fit = Math.max(1, Math.floor((R - L - 2 * cp + 4) / step)), per = Math.ceil(n / Math.ceil(n / fit));
        dock.style.width = Math.round(per * step - 4 + 2 * cp) + 'px'; cw = dock.offsetWidth;
      }
      const need = cw + 14 + propsW, nat = (W - cw) / 2;
      let x0 = Math.max(nat, L), above = false;
      if (x0 + need > R) { if (R - L >= need) x0 = R - need; else { above = true; x0 = clamp(x0, L, Math.max(L, R - cw)); } }
      /* sobe o painel de vista e o minimapa até logo acima da barra */
      let lift = 0;
      if (raised) { const dcs = getComputedStyle(dock), vcs = getComputedStyle(viewEl); lift = Math.round(dock.offsetHeight + (parseFloat(dcs.bottom) || 0) - (parseFloat(vcs.bottom) || 0) + 12); }
      props.classList.toggle('is-above', above);
      /* propriedades em cima de uma barra estreita: não passam da borda direita nem entram sob o chat; sem largura, quebram em linhas.
         Se elas ficam sob o painel de vista já erguido, ele (e o minimapa) sobe mais, só enquanto as propriedades aparecem (CSS :has). */
      let liftP = 0;
      if (above) {
        const b2 = ($('.bt-btn', central) || {}).offsetWidth || btn; let pw = 5 * (b2 + 4) - 4 + 2 * pad, pl = x0, rows = 1;
        if (x0 + pw > RF) {
          pl = Math.max(L - 16, RF - pw); props.style.left = Math.round(pl - x0) + 'px';
          if (RF - pl < pw) { props.classList.add('is-wrap'); props.style.maxWidth = Math.round(RF - pl) + 'px'; rows = Math.ceil(pw / (RF - pl)); pw = RF - pl; }
        }
        if (raised && pl + pw > RF - viewEl.offsetWidth) liftP = Math.round(rows * b2 + (rows - 1) * 4 + 2 * pad + 14);
      }
      const dx = (x0 - nat).toFixed(1) + 'px';
      /* a 1ª medida (e o redimensionar da janela) aplica sem transição: a barra nasce no lugar, sem deslizar */
      const snap = instant === true || !dockSeen; dockSeen = true;
      if (snap) win.classList.add('is-snap');
      dock.style.setProperty('--dx', dx); win.style.setProperty('--bf-lift', lift + 'px'); win.style.setProperty('--bf-lift-p', liftP + 'px'); win.classList.toggle('is-raised', raised);
      if (snap) { void dock.offsetWidth; win.classList.remove('is-snap'); }
      /* 5) chat empilhado: termina acima da barra, do painel de vista erguido e das propriedades (quando sobem) */
      if (chatEl) {
        if (stack) {
          const db = parseFloat(getComputedStyle(dock).bottom) || 0; let used = db + dock.offsetHeight;
          if (raised) used = Math.max(used, (parseFloat(getComputedStyle(viewEl).bottom) || 0) + lift + viewEl.offsetHeight);
          if (above) used = Math.max(used, db + dock.offsetHeight + 14 + btn + 2 * pad);
          const op = chatEl.offsetParent, ob = op ? op.getBoundingClientRect().bottom : win.getBoundingClientRect().bottom;
          chatEl.style.setProperty('--gc-bottom', Math.round(used + 12 + ob - win.getBoundingClientRect().bottom) + 'px');
        } else chatEl.style.removeProperty('--gc-bottom');
      }
      if (openState) drawBlob();
    }
    /* o chat flutuante abre e fecha por classe: observa só ele (sem laço de tempo) e reacomoda a barra junto com a animação dele */
    {
      let chatWas = false, chatMo = null, hostMo = null;
      const chatCheck = (instant) => { const o = chatOpen(); if (o !== chatWas) { chatWas = o; if (openState) closeMenu(); layoutDock(instant === true); if (o && instant === true) frameFresh(); } };
      const hostEl = () => rootEl.closest('.pbody') || rootEl.parentElement;
      const findChat = () => {
        const h = hostEl(), el = h && h.querySelector('.gchat--floating'); if (!el) return false;
        chatEl = el; chatMo = new MutationObserver(() => chatCheck()); chatMo.observe(el, { attributes: true, attributeFilter: ['class'] }); chatCheck(true); return true;
      };
      const boot = () => {   /* o hospedeiro monta o chat logo depois do quadro, na mesma tarefa: acha antes do primeiro quadro pintado */
        if (dead || findChat()) return; const h = hostEl(); if (!h) return;
        hostMo = new MutationObserver(() => { if (findChat()) { hostMo.disconnect(); hostMo = null; } }); hostMo.observe(h, { childList: true, subtree: true });
        later(() => { if (hostMo) { hostMo.disconnect(); hostMo = null; } }, 3000);
      };
      Promise.resolve().then(boot);
      offs.push(() => { if (chatMo) chatMo.disconnect(); if (hostMo) hostMo.disconnect(); if (chatEl) chatEl.style.removeProperty('--gc-bottom'); });
    }
    const ro = new ResizeObserver(() => {
      if (openState && menuProp) { const c = cx(pbs[menuProp]); cb.jump(c); cm.jump(c); lastTarget = baseT = c; }
      if (!dead) { layoutDock(true); drawBlob(); } schedBar(); schedMap();
    }); ro.observe(stage); offs.push(() => ro.disconnect());
    if (window.WCal) offs.push(WCal.onChange(() => { if (!dead) refreshCals(); }));

    /* ferramentas */
    function clearAllSel(c) { c.clear(); }
    /* a cor escolhida aparece na ponta do cursor (lápis e post-it) */
    function tintaCursor() { const k = (ST.v[ST.tool] || {}).color; [vp, subvp].forEach((x) => { if (k) x.style.setProperty('--cur-tint', cv(k)); else x.style.removeProperty('--cur-tint'); }); }
    function setTool(t, quiet) {
      if (editing) commitEdit(); if (fedit) commitFolderEdit();
      ST.tool = t; vp.dataset.tool = t; subvp.dataset.tool = t;
      $$('.bt-btn[data-tool]', central).forEach((x) => x.setAttribute('aria-pressed', x.dataset.tool === t));
      if (t !== 'select') { clearAllSel(R); clearAllSel(S); sync(); }
      closeLink(); closeMoveMenu();
      refreshProps(true); tintaCursor();
      if (!quiet) say('ferramenta: ' + $('.bt-btn[data-tool="' + t + '"]', central).getAttribute('aria-label').toLowerCase(), 'prop');
    }
    props.addEventListener('click', (e) => {
      const b = e.target.closest('.bt-pb'); if (!b) return;
      const p = b.dataset.prop;
      if (openState && menuProp === p) closeMenu(); else openMenu(p);
    });

    /* ════════ Traços e formas desenhados (objetos selecionáveis) ════════ */
    /* traço suave: curvas quadráticas pelos pontos médios; o texto do caminho cresce só com os pontos novos (O(1) por ponto) */
    function pencilD(o) {
      const p = o.pts;
      if (!o.dc || o.dc.pts !== p || o.dc.n > p.length) o.dc = { pts: p, n: 1, d: 'M' + p[0][0] + ' ' + p[0][1] };
      const c = o.dc;
      for (; c.n < p.length - 1; c.n++) { const i = c.n, mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2; c.d += 'Q' + p[i][0] + ' ' + p[i][1] + ' ' + (+mx.toFixed(2)) + ' ' + (+my.toFixed(2)); }
      const l = p[p.length - 1]; return c.d + 'L' + l[0] + ' ' + l[1];
    }
    function setGeom(el, o) {
      const g = o.g0;
      if (o.type === 'pencil') { el.setAttribute('d', pencilD(o)); return; }
      const l = Math.min(g.x0, g.x1), t = Math.min(g.y0, g.y1), w = Math.abs(g.x1 - g.x0), h = Math.abs(g.y1 - g.y0), k = o.p.shape;
      if (k === 'rect') { el.setAttribute('x', l); el.setAttribute('y', t); el.setAttribute('width', w); el.setAttribute('height', h); el.setAttribute('rx', Math.min(12, w / 4, h / 4)); }
      else if (k === 'ellipse') { el.setAttribute('cx', l + w / 2); el.setAttribute('cy', t + h / 2); el.setAttribute('rx', w / 2); el.setAttribute('ry', h / 2); }
      else if (k === 'diamond') el.setAttribute('points', (l + w / 2) + ',' + t + ' ' + (l + w) + ',' + (t + h / 2) + ' ' + (l + w / 2) + ',' + (t + h) + ' ' + l + ',' + (t + h / 2));
      else {
        let d = 'M' + g.x0 + ' ' + g.y0 + 'L' + g.x1 + ' ' + g.y1;
        if (k === 'arrow') { const a = Math.atan2(g.y1 - g.y0, g.x1 - g.x0), hh = 12 + o.p.width * 1.5; d += 'M' + (g.x1 - hh * Math.cos(a - 0.5)) + ' ' + (g.y1 - hh * Math.sin(a - 0.5)) + 'L' + g.x1 + ' ' + g.y1 + 'L' + (g.x1 - hh * Math.cos(a + 0.5)) + ' ' + (g.y1 - hh * Math.sin(a + 0.5)); }
        el.setAttribute('d', d);
      }
    }
    const tagOf = (o) => (o.type === 'pencil' ? 'path' : o.p.shape === 'diamond' ? 'polygon' : o.p.shape === 'line' || o.p.shape === 'arrow' ? 'path' : o.p.shape);
    function styleObj(el, o) {
      const p = o.p, open = o.type === 'pencil' || p.shape === 'line' || p.shape === 'arrow';
      el.style.stroke = cv(p.color); el.style.strokeWidth = p.width; el.style.strokeDasharray = o.type === 'pencil' ? 'none' : dashArr(p.border || 'solid', p.width);
      el.setAttribute('stroke-linecap', 'round'); el.setAttribute('stroke-linejoin', 'round');
      el.style.fill = o.type !== 'pencil' && p.fill && p.fill !== 'none' && !open ? cv(p.color) : 'none'; el.style.fillOpacity = p.fill === 'soft' ? 0.18 : 1;
    }
    /* lugar do desenho: deslocamento e giro em volta do centro da própria caixa */
    function objPut(o) { let t = 'translate(' + o.dx + ' ' + o.dy + ')'; if (o.rot) { const k = objBox(o); t += ' rotate(' + o.rot + ' ' + (k.x + k.width / 2) + ' ' + (k.y + k.height / 2) + ')'; } o.g.setAttribute('transform', t); }
    function renderObj(o) {
      const tag = tagOf(o);
      if (!o.vis || o.tag !== tag) {
        o.g.textContent = ''; o.tag = tag;
        o.vis = document.createElementNS(NS, tag); o.hit = document.createElementNS(NS, tag); o.hit.setAttribute('class', 'bt-hit');
        o.g.appendChild(o.vis); o.g.appendChild(o.hit);
      }
      o.bb = null; setGeom(o.vis, o); setGeom(o.hit, o); styleObj(o.vis, o); o.hit.style.strokeWidth = Math.max(o.p.width, 14);
      objPut(o); if (o.sc) o.sc.touch();
    }
    function makeObj(c, type, p, g) {
      const o = { id: 'ob-' + (++objN), type, p, pts: g.pts || null, g0: g, dx: 0, dy: 0, sc: c, g: document.createElementNS(NS, 'g') };
      o.g.setAttribute('class', 'bt-obj'); renderObj(o); c.draw.insertBefore(o.g, c.selbox); c.objs.push(o); c.touch(); return o;
    }
    function updateSelbox(c) {
      const o = c.selObj; if (!o) { c.selbox.style.display = 'none'; return; }
      const k = objBox(o), pad = o.p.width / 2 + 6;
      c.selbox.setAttribute('x', k.x + o.dx - pad); c.selbox.setAttribute('y', k.y + o.dy - pad); c.selbox.setAttribute('width', k.width + pad * 2); c.selbox.setAttribute('height', k.height + pad * 2);
      c.selbox.setAttribute('rx', 8); c.selbox.setAttribute('transform', o.rot ? 'rotate(' + o.rot + ' ' + (k.x + o.dx + k.width / 2) + ' ' + (k.y + o.dy + k.height / 2) + ')' : ''); c.selbox.style.display = '';
    }
    function selectObj(c, o) {
      if (o) { c.items.forEach((i) => i.el && WCards.select(i.el, false)); c.folders.forEach((f) => f.el && f.el.classList.remove('is-selected')); }
      c.selObj = o; updateSelbox(c); sync();
    }

    /* quadro: pan, desenho, borracha, cartões ao clicar */
    const wpt = (e, c) => { const r = c.vp.getBoundingClientRect(); return [(e.clientX - r.left) / c.z + c.pan.x, (e.clientY - r.top) / c.z + c.pan.y]; };
    function bindBoard(c) {
      const el = c.vp; let curD = null, panD = null, objD = null;
      /* borracha: apaga o que a ponta cruza (também entre dois eventos, para um arrasto rápido não pular traços); o gesto todo vira um só passo do histórico */
      const eraseAt = (x, y) => {
        const t = document.elementFromPoint(x, y), og = t && t.closest && t.closest('.bt-obj');
        const o = og && c.objs.find((q) => q.g === og); if (!o) return;
        curD.erased.push([o, dropObjNow(c, o)]);
      };
      const eraseTo = (x, y) => {
        const a = curD.last || [x, y], n = Math.max(1, Math.ceil(Math.hypot(x - a[0], y - a[1]) / 6)), had = curD.erased.length;
        for (let i = 1; i <= n; i++) eraseAt(a[0] + (x - a[0]) * i / n, a[1] + (y - a[1]) * i / n);
        curD.last = [x, y]; if (curD.erased.length !== had) { updateHint(); schedMap(); }
      };
      /* lápis: usa os eventos agrupados do navegador (mais pontos por quadro) e descarta pontos a menos de 1,4 px da tela */
      const addPts = (e, o) => {
        const r = el.getBoundingClientRect(), co = e.getCoalescedEvents ? e.getCoalescedEvents() : null, list = co && co.length ? co : [e], p = o.pts, min = 1.4 / c.z;
        list.forEach((ev) => {
          const x = (ev.clientX - r.left) / c.z + c.pan.x, y = (ev.clientY - r.top) / c.z + c.pan.y, l = p[p.length - 1];
          if (Math.hypot(x - l[0], y - l[1]) >= min) p.push([+x.toFixed(1), +y.toFixed(1)]);
        });
      };
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const t = ST.tool;
        const og = e.target.closest && e.target.closest('.bt-obj');
        if (og && t === 'select') {
          const o = c.objs.find((q) => q.g === og); if (!o) return;
          el.focus({ preventScroll: true }); closeMoveMenu(); if (editing) commitEdit();
          c.items.forEach((i) => i.el && WCards.select(i.el, false)); c.folders.forEach((f) => f.el && f.el.classList.remove('is-selected'));
          selectObj(c, o);
          objD = { o, sx: e.clientX, sy: e.clientY, ox: o.dx, oy: o.dy, moved: false }; el.setPointerCapture(e.pointerId); e.preventDefault(); return;
        }
        if (e.target !== el && e.target !== c.world) return;
        el.focus({ preventScroll: true }); closeMoveMenu();
        const [x, y] = wpt(e, c);
        if (t === 'select') { lasso(c, e); return; }
        if (t === 'hand') { panD = { sx: e.clientX, sy: e.clientY, ox: c.pan.x, oy: c.pan.y }; el.classList.add('is-pan'); el.setPointerCapture(e.pointerId); return; }
        if (t === 'note') { e.preventDefault(); const k = ST.v.note.color; const it = newItem('note', { color: k, title: 'Nota', lines: [] }); createAt(c, it, x, y, true); setTool('select', true); return; }
        if (t === 'text') { e.preventDefault(); const it = newItem('text', { name: 'Texto novo', paragraphs: ['Texto novo'] }, { w: { 14: 170, 20: 220, 28: 290, 40: 370 }[ST.v.text.size], color: ST.v.text.color }); it.color = ST.v.text.color === 'ink' ? null : ST.v.text.color; setTool('select', true); createAt(c, it, x, y, true); return; }   // volta a Selecionar ANTES de criar: setTool() confirma a edição aberta, e o texto novo nasce já em edição (como o post-it)
        el.setPointerCapture(e.pointerId);
        if (t === 'eraser') { curD = { kind: 'erase', erased: [], last: null }; eraseTo(e.clientX, e.clientY); return; }
        const px = +x.toFixed(1), py = +y.toFixed(1);
        if (t === 'pencil') { const o = makeObj(c, 'pencil', clone(ST.v.pencil), { pts: [[px, py]] }); o.pts.push([px, py]); renderObj(o); curD = { kind: 'obj', o }; }
        else if (t === 'shape') { const o = makeObj(c, 'shape', clone(ST.v.shape), { x0: x, y0: y, x1: x, y1: y }); curD = { kind: 'obj', o, shape: true }; }
        updateHint();
      });
      el.addEventListener('pointermove', (e) => {
        if (objD) {
          const dx = (e.clientX - objD.sx) / c.z, dy = (e.clientY - objD.sy) / c.z;
          if (!objD.moved && Math.hypot(dx, dy) * c.z < 4) return; objD.moved = true;
          objD.o.dx = objD.ox + dx; objD.o.dy = objD.oy + dy; objPut(objD.o); c.touch(); updateSelbox(c); schedBar(); schedMap(); return;
        }
        if (panD) { c.setPan(panD.ox - (e.clientX - panD.sx) / c.z, panD.oy - (e.clientY - panD.sy) / c.z); return; }
        if (!curD) return;
        if (curD.kind === 'erase') { (e.getCoalescedEvents ? e.getCoalescedEvents() : [e]).forEach((ev) => eraseTo(ev.clientX, ev.clientY)); return; }
        const o = curD.o;
        if (o.type === 'pencil') { addPts(e, o); o.bb = null; o.vis.setAttribute('d', pencilD(o)); }
        else { const [x, y] = wpt(e, c); o.g0.x1 = x; o.g0.y1 = y; renderObj(o); }
      });
      const end = (e) => {
        if (objD) {
          const d = objD; objD = null;
          if (d.moved) { const o = d.o, a = [d.ox, d.oy], b = [o.dx, o.dy]; const mv = (v) => { o.dx = v[0]; o.dy = v[1]; renderObj(o); updateSelbox(c); schedBar(); schedMap(); }; pushCmd({ undo: () => mv(a), redo: () => mv(b) }); say('PUT /api/projects/:id/board · mover ' + o.id, 'prop'); }
          return;
        }
        if (panD) { panD = null; el.classList.remove('is-pan'); }
        if (curD) {
          const d = curD; curD = null;
          if (d.kind === 'erase') {
            if (d.erased.length) {
              const list = d.erased.slice(); pushCmd({ undo: () => list.slice().reverse().forEach(([o, i]) => addObjNow(c, o, i)), redo: () => list.forEach(([o]) => dropObjNow(c, o)) });
              say('PUT /api/projects/:id/board · borracha (' + plural(list.length, 'traço', 'traços') + ')', 'prop');
            }
          } else {
            const o = d.o, g = o.g0, tiny = d.shape && Math.abs(g.x1 - g.x0) < 4 && Math.abs(g.y1 - g.y0) < 4;
            if (!tiny && o.type === 'pencil' && e && e.type === 'pointerup') addPts(e, o);
            if (tiny) dropObjNow(c, o);
            else { renderObj(o); c.touch(); pushCmd({ undo: () => dropObjNow(c, o), redo: () => addObjNow(c, o) }); say('PUT /api/projects/:id/board · ' + (o.type === 'pencil' ? 'traço' : 'forma'), 'prop'); }
          }
          updateHint(); recompute('desenho'); schedMap();
        }
      };
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    }
    bindBoard(R); bindBoard(S);
    /* foco por teclado (Tab) numa peça que está sob o chat flutuante: a vista anda o mínimo para trazê-la à área livre */
    [R, S].forEach((c) => c.vp.addEventListener('focusin', (e) => {
      const el = e.target.closest && e.target.closest('.wc-card, .ws-stack'), cb = el && chatBox();
      if (!cb || !el.matches(':focus-visible')) return;
      const wr = win.getBoundingClientRect(), r = el.getBoundingClientRect(), l = r.left - wr.left, t = r.top - wr.top;
      if (!(l < cb.r && l + r.width > cb.l && t < cb.b && t + r.height > cb.t)) return;
      c.setPan(c.pan.x - (cb.r + 16 - l) / c.z, c.pan.y, true);
    }));

    /* laço de seleção em área vazia (ferramenta Selecionar): cartões e pastas */
    function lasso(c, e) {
      const r = c.vp.getBoundingClientRect(), sx = e.clientX, sy = e.clientY; let box = null, moved = false;
      if (editing) commitEdit(); if (fedit) commitFolderEdit();
      /* Shift soma à seleção que já existia; o teste de interseção usa a geometria do modelo (sem ler o DOM a cada movimento) */
      const base = new Set(e.shiftKey ? c.selected().map((q) => q.el).concat(c.selFolders().map((f) => f.el)) : []);
      const hitR = (x, y, w, h, l, t, rr, bb) => x < rr && x + w > l && y < bb && y + h > t;
      const mv = (m) => {
        const dx = m.clientX - sx, dy = m.clientY - sy;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        if (!moved) { moved = true; box = mk('div', 'bf-lasso'); c.vp.appendChild(box); c.vp.classList.add('is-lasso'); try { c.vp.setPointerCapture(e.pointerId); } catch (x) { /* ignora */ } if (c.selObj) selectObj(c, null); }
        const l = Math.min(sx, m.clientX), t = Math.min(sy, m.clientY), w = Math.abs(dx), h = Math.abs(dy);
        box.style.transform = 'translate(' + (l - r.left) + 'px,' + (t - r.top) + 'px)'; box.style.width = w + 'px'; box.style.height = h + 'px';
        /* retângulo do lasso no mundo */
        const wl = (l - r.left) / c.z + c.pan.x, wt = (t - r.top) / c.z + c.pan.y, wr = wl + w / c.z, wb = wt + h / c.z;
        c.items.forEach((it) => { if (!it.el) return; const k = aabb(it.x, it.y, it.w, it.h, it.rot), on = base.has(it.el) || hitR(k.x, k.y, k.w, k.h, wl, wt, wr, wb); if (on !== it.el.classList.contains('is-selected')) WCards.select(it.el, on); });
        c.folders.forEach((f) => { if (!f.el) return; const on = base.has(f.el) || hitR(f.bx + f.ox, f.by + f.oy, f.sw, f.sw * 20 / 17, wl, wt, wr, wb); f.el.classList.toggle('is-selected', on); });
        sync(true);
      };
      const up = () => {
        c.vp.removeEventListener('pointermove', mv); c.vp.removeEventListener('pointerup', up); c.vp.removeEventListener('pointercancel', up);
        if (box) box.remove(); c.vp.classList.remove('is-lasso'); if (!moved && !e.shiftKey) c.clear(); sync();
      };
      c.vp.addEventListener('pointermove', mv); c.vp.addEventListener('pointerup', up); c.vp.addEventListener('pointercancel', up);
    }

    /* ════════ Edição em destaque ════════
       Editar qualquer item (duplo clique, Enter, F2 ou o botão) traz ele para a frente, como a anotação, e a edição acontece ali. Enter, Esc ou clicar fora
       guarda e devolve o item ao lugar. Shift+Enter abre outra linha do mesmo tipo (bolinha no post-it, item na lista, parágrafo no texto). */
    const LINHA = '.wc-note__list li, .wc-checks li, .wc-text > p, .wc-doc__body p';
    const campoDe = (l) => (l.tagName === 'LI' ? $(':scope > span', l) : l);
    function editItem(it, focusEl) {
      if (!it || !it.el || dead) return;
      if (it.kind === 'page') { openPage(it); return; }
      if (!(fx && fx.kind === 'one' && fx.it === it)) { if (fx) closeFx(true); openFocus(it, true); }
      if (!fx) return;
      if (fx.nome) fx.nome.focus(); else enterEdit(it, focusEl && it.el.contains(focusEl) ? focusEl : null);
    }
    const caret = (n, fim) => { n.focus({ preventScroll: true }); const r = document.createRange(); r.selectNodeContents(n); r.collapse(!fim); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
    function campoOn(n) { n.contentEditable = 'true'; n.spellcheck = false; n.setAttribute('role', 'textbox'); n.setAttribute('aria-label', 'Editar texto'); }
    const camposDe = () => (editing ? $$(EDIT_SEL[editing.it.kind].join(','), editing.card) : []);
    function enterEdit(it, focusEl) {
      if (fedit) commitFolderEdit();
      if (editing) { if (editing.it === it) { (focusEl || editing.nodes[0]).focus(); return; } commitEdit(); }
      const sels = EDIT_SEL[it.kind], card = it.el, sc0 = sceneOf(it);
      if (!sels || !card) { flash('Este item não tem texto para editar.'); return; }
      const nodes = $$(sels.join(','), card);
      if (!nodes.length) return;
      WCards.select(card, true);
      card.classList.add('is-editing');
      nodes.forEach(campoOn);
      const stopPd = (e) => { if (e.target.closest('[contenteditable],.wc-bullet,.wc-box')) e.stopPropagation(); };
      const key = (e) => {
        if (e.isComposing) return;
        e.stopPropagation();
        const n = e.target.closest('[contenteditable]'), mod = e.ctrlKey || e.metaKey;
        if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); novaLinha(n); return; }
        if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); fimEdit(); return; }
        if (!n) return;
        if (e.key === 'Tab') { e.preventDefault(); const l = camposDe(), k = l.indexOf(n) + (e.shiftKey ? -1 : 1); caret(l[(k + l.length) % l.length], true); return; }
        const s = getSelection(); if (mod || !s.rangeCount || !s.isCollapsed) return;
        if (e.key === 'Backspace' && noInicio(n, s.getRangeAt(0))) { if (juntaLinha(n)) e.preventDefault(); return; }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          const up = e.key === 'ArrowUp', q = s.getRangeAt(0).getBoundingClientRect(), b = n.getBoundingClientRect();
          if (q.height && (up ? q.top - b.top > q.height * 0.8 : b.bottom - q.bottom > q.height * 0.8)) return;   /* ainda há linha de texto acima ou abaixo dentro do mesmo campo */
          const l = camposDe(), t = l[l.indexOf(n) + (up ? -1 : 1)]; if (t) { e.preventDefault(); caret(t, true); }
        }
      };
      /* colar entra como texto puro; várias linhas viram várias linhas do item */
      const paste = (e) => { e.preventDefault(); e.stopPropagation(); const tx = (e.clipboardData && e.clipboardData.getData('text/plain')) || ''; tx.replace(/\r/g, '').split('\n').filter((l, k) => k === 0 || l.trim()).slice(0, 200).forEach((l, k) => { if (k && !novaLinha(document.activeElement)) l = ' ' + l; if (l) document.execCommand('insertText', false, l); }); cresceu(); };
      const click = (e) => { const b = e.target.closest('.wc-bullet,.wc-box'); if (b) { e.stopPropagation(); b.closest('li').classList.toggle('is-done'); } };
      const fout = () => later(() => { if (editing && editing.card === card && !card.contains(document.activeElement) && document.hasFocus()) commitEdit(); }, 0);
      card.addEventListener('pointerdown', stopPd, true); card.addEventListener('keydown', key, true); card.addEventListener('click', click, true); card.addEventListener('focusout', fout); card.addEventListener('paste', paste, true); card.addEventListener('input', cresceu);
      editing = { it, card, sc: sc0, nodes, before: clone(it.spec), off: () => { card.removeEventListener('pointerdown', stopPd, true); card.removeEventListener('keydown', key, true); card.removeEventListener('click', click, true); card.removeEventListener('focusout', fout); card.removeEventListener('paste', paste, true); card.removeEventListener('input', cresceu); } };
      /* clicou num trecho: o cursor vai para o fim dele. Sem trecho (item novo, F2): o primeiro campo inteiro selecionado, pronto para escrever por cima */
      if (focusEl && nodes.indexOf(focusEl) > -1) caret(focusEl, true);
      else { nodes[0].focus({ preventScroll: true }); const rg = document.createRange(); rg.selectNodeContents(nodes[0]); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(rg); }
      cresceu(); barKey = ''; schedBar(); recompute('editar');
    }
    /* o cartão em destaque continua no centro enquanto o texto cresce */
    function cresceu() { if (fx && fx.kind === 'one' && fx.it.el && fx.it.el.offsetHeight !== fx.h) { fxPlace(fx.it.el, fx.it); schedBar(); } }
    function fimEdit() { if (fx) { closeFx(); return; } const it = editing && editing.it; commitEdit(); if (it && it.el) it.el.focus({ preventScroll: true }); }
    function commitEdit() {
      if (!editing) return;
      const { it, card, sc: sc0, before, off } = editing; editing = null; off(); card.classList.remove('is-editing');
      const after = readSpec(it, card);
      it.spec = after; rebuild(sc0, it);
      if (JSON.stringify(after) !== JSON.stringify(before)) {
        const set = (s) => { it.spec = clone(s); rebuild(sceneOf(it), it); };
        pushCmd({ undo: () => set(before), redo: () => set(after) });
        say('PUT /api/projects/:id/board · texto de ' + it.id, 'prop');
      }
      barKey = ''; schedBar(); recompute('confirmar edição'); refreshProps(true);
    }
    const noInicio = (n, r) => { const q = document.createRange(); q.selectNodeContents(n); q.setEnd(r.startContainer, r.startOffset); return !q.toString(); };
    /* uma linha vazia do mesmo tipo de `l`; sem modelo, cria a primeira do cartão */
    function linhaVazia(l) {
      const kind = editing.it.kind, tag = l ? l.tagName : kind === 'note' ? 'LI' : 'P', n = mk(tag.toLowerCase());
      if (tag === 'LI') { const i = mk('i', kind === 'note' ? 'wc-bullet' : 'wc-box'); if (kind !== 'note') i.innerHTML = ico('check', 12); n.appendChild(i); n.appendChild(mk('span')); }
      const c = campoDe(n); campoOn(c); editing.nodes.push(c); return n;
    }
    /* abre uma linha abaixo de onde está o cursor; o que vinha depois dele desce junto */
    function novaLinha(n) {
      if (!editing || !n || !n.closest) return false; const { card, it } = editing, l = n.closest(LINHA), s = getSelection();
      if (!l) {   /* do título: a primeira linha */
        const ul = $('.wc-note__list, .wc-doc__body', card); if (!ul) { const t = camposDe(), k = t[t.indexOf(n) + 1]; if (k) caret(k, true); return !!k; }
        const m = $('li, p', ul), v = linhaVazia(m); ul.insertBefore(v, m); caret(campoDe(v)); cresceu(); return true;
      }
      const v = linhaVazia(l), c = campoDe(l);
      if (s.rangeCount && c.contains(s.anchorNode)) { const r = s.getRangeAt(0); r.deleteContents(); const q = document.createRange(); q.selectNodeContents(c); q.setStart(r.endContainer, r.endOffset); campoDe(v).appendChild(q.extractContents()); }
      l.after(v); caret(campoDe(v)); cresceu(); barKey = ''; schedBar();
      return it.kind !== 'copy';
    }
    /* Backspace no começo de uma linha: junta com a de cima (vazia, some) */
    function juntaLinha(n) {
      const l = n.closest(LINHA); if (!l || !editing) return false;
      const p = l.previousElementSibling, tit = !p && $('.wc-note__title, .wc-doc__title', editing.card), alvo = p && p.matches(LINHA) ? campoDe(p) : null;
      if (!alvo) { if (n.textContent.trim() || !tit) return false; const f = l.nextElementSibling; l.remove(); caret(tit || campoDe(f), true); cresceu(); return true; }
      caret(alvo, true); const r = getSelection().getRangeAt(0).cloneRange(); while (n.firstChild) alvo.appendChild(n.firstChild); l.remove();
      const s = getSelection(); s.removeAllRanges(); s.addRange(r); cresceu(); return true;
    }
    /* botões Linha + e Linha −: iguais ao teclado. Num cartão de texto, Linha + cria um item de lista */
    function lineOp(add) {
      if (!editing) return; const { it, card } = editing, a = document.activeElement, n = a && card.contains(a) ? a.closest('[contenteditable]') : null, li = n && n.closest('li');
      if (add) {
        let ul = $('.wc-note__list, .wc-checks', card); if (!ul) { ul = mk('ul', it.kind === 'note' ? 'wc-note__list' : 'wc-checks'); card.appendChild(ul); }
        const m = li || ul.lastElementChild, v = linhaVazia(m || { tagName: 'LI' }); if (li) li.after(v); else ul.appendChild(v); caret(campoDe(v)); cresceu(); return;
      }
      const alvo = li || $$('.wc-note__list li, .wc-checks li', card).pop(); if (!alvo) { flash('Não há linha para remover.'); return; }
      const viz = alvo.previousElementSibling || alvo.nextElementSibling; alvo.remove(); const c = viz ? campoDe(viz) : camposDe()[0]; if (c) caret(c, true); cresceu();
    }
    function toggleHighlight() {
      if (!editing) return; const sl = getSelection(); if (!sl.rangeCount) return; const r = sl.getRangeAt(0), nd = r.commonAncestorContainer, host = nd.nodeType === 1 ? nd : nd.parentElement, hl = host.closest('.wc-hl');
      if (hl && editing.card.contains(hl)) { const p = hl.parentNode; while (hl.firstChild) p.insertBefore(hl.firstChild, hl); hl.remove(); p.normalize(); return; }
      if (r.collapsed) { flash('Selecione um trecho para destacar.'); return; }
      if (r.startContainer === r.endContainer && r.startContainer.nodeType === 3 && editing.nodes.some((n) => n.contains(r.startContainer))) { const sp = mk('span', 'wc-hl'); r.surroundContents(sp); sl.removeAllRanges(); }
      else flash('Selecione o trecho dentro de uma só linha.');
    }
    /* campo de nome sob o item em destaque (foto e pasta não têm texto editável nelas mesmas) */
    function fxCampo(ov, campos, muda) {
      const box = mk('div', 'bf-fx__form'); const ins = campos.map(([lab, val]) => { const w = mk('label'), i = mk('input'); w.append(mk('span', '', lab), i); i.type = 'text'; i.value = val || ''; i.maxLength = 120; i.addEventListener('input', () => muda && muda(ins.map((x) => x.value))); box.appendChild(w); return i; });
      box.addEventListener('keydown', (e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); closeFx(); } });
      ov.appendChild(box);
      return { box, ler: () => ins.map((x) => x.value.trim()), focus: () => { ins[0].focus({ preventScroll: true }); ins[0].select(); } };
    }
    /* renomear a pasta: uma cópia dela sobe para o centro e mostra o nome enquanto a pessoa escreve */
    function enterFolderEdit(f) {
      if (dead || pageEd) return; if (fx) closeFx(true);
      if (editing) commitEdit(); closeTransient(); closeLink(); closeMenu(); closeMoveMenu(); WStacks.closeAll();
      const st = f.el, wr = win.getBoundingClientRect(), r = st.getBoundingClientRect(), before = { titulo: f.titulo, codigo: f.codigo };
      const ov = fxCamada('Renomear a pasta ' + f.titulo), cl = st.cloneNode(true); cl.classList.remove('is-selected', 'is-pop'); cl.setAttribute('aria-hidden', 'true'); cl.tabIndex = -1; cl.inert = true; cl.style.rotate = '0deg';
      ov.appendChild(cl);
      const tit = st.wsParts.title.className.split(' ')[0], cod = st.wsParts.code.className.split(' ')[0], pt = (c, v) => { const n = c && cl.querySelector('.' + c); if (n) { n.textContent = v; n.hidden = !v; } };
      const form = fxCampo(ov, [['Nome', f.titulo], ['Código', f.codigo]], ([a, b]) => { pt(tit, a || before.titulo); pt(cod, b); });
      const w = cl.offsetWidth, h = cl.offsetHeight, k = clamp(Math.min((wr.width - 80) / w, (wr.height - 330) / h), 0.5, 1.9), cx = wr.width / 2, cy = 84 + (h * k) / 2 + 20;
      const ir = (x, y, z) => { cl.style.left = '0'; cl.style.top = '0'; cl.style.translate = (x - w / 2) + 'px ' + (y - h / 2) + 'px'; cl.style.scale = String(z); };
      const casa = [r.left - wr.left + r.width / 2, r.top - wr.top + r.height / 2, R.z];
      cl.style.transition = 'none'; ir.apply(null, reduce() ? [cx, cy, k] : casa); void cl.offsetWidth; cl.style.transition = ''; ir(cx, cy, k);
      form.box.style.top = Math.min(wr.height - 150, cy + h * k / 2 + 24) + 'px';
      st.style.visibility = 'hidden';
      fx = { kind: 'folder', f, ov, volta: () => ir.apply(null, casa) }; fedit = { f, form, before };
      form.focus(); barKey = ''; schedBar(); recompute('renomear');
    }
    function commitFolderEdit() {
      if (!fedit) return; const { f, form, before } = fedit; fedit = null;
      const [t, c] = form.ler(); nameFolder(f, before, { titulo: t || before.titulo, codigo: c });
      barKey = ''; schedBar(); recompute('confirmar nome');
      if (fx && fx.kind === 'folder') closeFx(true);
    }
    function nameFolder(f, before, after) {
      const set = (v) => { f.titulo = v.titulo; f.codigo = v.codigo; f.el.wsUpdate({ titulo: v.titulo, codigo: v.codigo, bump: false }); crumbsUpdate(); };
      set(after);
      if (after.titulo !== before.titulo || after.codigo !== before.codigo) { pushCmd({ raiz: true, undo: () => set(before), redo: () => set(after) }); say('PUT /api/projects/:id/board · renomear ' + f.id, 'prop'); }
    }
    /* campo de nome no lugar de um texto (o nome da pasta no caminho, o nome da foto na barra): Enter ou sair confirma, Esc desiste */
    function nameField(host, valor, label, ok, fim) {
      const i = mk('input', 'bf-name'); i.type = 'text'; i.value = valor; i.maxLength = 120; i.setAttribute('aria-label', label); let acabou = false;
      const end = (salva) => { if (acabou) return; acabou = true; const v = i.value.trim(); i.remove(); if (salva && v && v !== valor) ok(v); fim(); };
      i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); end(e.key === 'Enter'); } });
      i.addEventListener('blur', () => end(true));
      host.appendChild(i); i.focus({ preventScroll: true }); i.select();
    }
    [R, S].forEach((c) => c.world.addEventListener('dblclick', (e) => {
      if (ST.tool !== 'select') return;
      const card = e.target.closest('.wc-card'), it = card && c.byEl(card);
      /* os dois cliques do duplo clique alternam a seleção: quem abre deixa o item selecionado */
      if (it && (it.kind === 'diagram' || it.kind === 'page' || it.kind === 'cal') && !card.classList.contains('is-selected')) { c.clear(card); WCards.select(card, true); sync(); }
      if (it && it.kind === 'diagram') { openDiagram(it); return; }
      if (it && it.kind === 'page') { openPage(it); return; }
      if (it && it.kind === 'cal') { openCal(it); return; }
      /* texto, post-it, documento e link: o duplo clique traz para a frente já em edição, com o cursor no trecho clicado */
      if (it && EDIT_SEL[it.kind]) { e.preventDefault(); const p = document.elementFromPoint(e.clientX, e.clientY) || e.target;   /* o arrasto captura o ponteiro: e.target pode ser o cartão inteiro */ editItem(it, p.closest(EDIT_SEL[it.kind].join(','))); return; }
      if (it) {
        const sn = c.snap;
        if (sn && Date.now() - sn.t < 700 && sn.list.length > 1 && sn.list.indexOf(it) > -1 && isPhotos(sn.list)) { openGrid(sn.list); return; }
        openFocus(it); return;
      }
    }));

    /* Enter numa peça de diagrama selecionada abre o modal (em vez de alternar a seleção) */
    [R, S].forEach((c) => c.world.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.target.closest('[contenteditable],.wc-cal__seg')) return;
      const card = e.target.closest && e.target.closest('.wc-card'), it = card && c.byEl(card);
      if (!it) return;
      if (!card.classList.contains('is-selected')) {
        /* diagrama e anotação dizem "Enter abre": abrem já no primeiro Enter, mesmo sem seleção (a peça vira a selecionada) */
        if (it.kind !== 'diagram' && it.kind !== 'page' && it.kind !== 'cal') return;
        c.clear(card); WCards.select(card, true); sync();
      }
      const sel = c.selected();
      if (it.kind === 'diagram') openDiagram(it); else if (it.kind === 'page') openPage(it); else if (it.kind === 'cal') openCal(it);
      else if (sel.length > 1 && isPhotos(sel)) openGrid(sel); else if (sel.length === 1) editItem(it); else return;
      e.preventDefault(); e.stopPropagation();
    }, true));

    /* criar itens */
    function createAt(c, it, x, y, edit) {
      c.items.push(it); c.mount(it, { at: x != null ? { x, y } : null, drop: true }); if (c === S) it.packed = true;
      pushCmd({ undo: () => { dropNow(c, [it]); changed(); sync(); }, redo: () => { addNow(c, it); changed(); } });
      say('PUT /api/projects/:id/board · +1 ' + KIND[it.kind][0].toLowerCase() + ' (' + it.id + ')', 'prop');
      changed(); schedMap();
      if (edit && it.el) { WCards.select(it.el, false); later(() => editItem(it), 0); }
      return it;
    }

    /* ════════ Anotação: editor em painel centrado (NotionEditor + NotionFormat) ════════ */
    const emptyPageDoc = () => (window.NotionEditor && NotionEditor.emptyDoc ? NotionEditor.emptyDoc() : { blocks: [{ id: 'b-' + Date.now().toString(36), type: 'p', html: '' }] });
    function createPage() {
      if (pageEd) return;
      if (editing) commitEdit(); if (fedit) commitFolderEdit();
      const c = cur(), v = c.vpSize();
      const it = newItem('page', { title: '', doc: emptyPageDoc() }, { rot: 0 });
      createAt(c, it, c.pan.x + v.w / 2, c.pan.y + v.h / 2 - (c.root ? 30 / c.z : 0));
      WCards.select(it.el, true); sync();
      openPage(it, true);
    }
    function openPage(it) {
      if (pageEd || dead) return;
      if (editing) commitEdit(); if (fedit) commitFolderEdit();
      closeTransient(); closeLink(); closeMenu();
      const opener = document.activeElement, before = clone(it.spec);
      const back = mk('div', 'bf-pg'), dlg = mk('div', 'bf-pg__panel');
      dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-label', 'Editar anotação');
      const head = mk('div', 'bf-pg__head'), ti = mk('input', 'bf-pg__title'), cl = mk('button', 'bf-pg__close');
      ti.type = 'text'; ti.value = it.spec.title || ''; ti.placeholder = 'Título da anotação'; ti.setAttribute('aria-label', 'Título da anotação'); ti.autocomplete = 'off'; ti.maxLength = 120;
      cl.type = 'button'; cl.setAttribute('aria-label', 'Fechar anotação'); cl.title = 'Fechar (Esc)'; cl.innerHTML = ico('close', 20);
      head.appendChild(ti); head.appendChild(cl);
      const body = mk('div', 'bf-pg__body'), host = mk('div', 'bf-pg__editor');
      body.appendChild(host); dlg.appendChild(head); dlg.appendChild(body); back.appendChild(dlg); modalHost().appendChild(back);
      pageEd = { it, before, back, opener, ed: null, t: 0 };
      let ed = null;
      const flush = () => { if (!pageEd) return; it.title = titleOf(it); if (it.el) WCards.pageFill(it.el, it.spec); schedBar(); schedMap(); saveSoon(); emitSel(); };
      const soon = () => { if (!pageEd) return; unlater(pageEd.t); pageEd.t = later(flush, 120); };
      if (window.NotionEditor) {
        ed = NotionEditor.mount(host, { doc: clone(it.spec.doc), placeholder: 'Escreva aqui. Digite / para ver os blocos.', onChange: (d) => { it.spec.doc = clone(d); soon(); } });
        if (window.NotionFormat && NotionFormat.attach) { try { NotionFormat.attach(ed.el); } catch (err) { console.error(err); } }
      } else host.appendChild(mk('p', 'bf-pg__off', 'O editor de anotações não está carregado.'));
      pageEd.ed = ed;
      ti.addEventListener('input', () => { it.spec.title = ti.value; soon(); });
      ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (ed) ed.focus(); } });
      cl.addEventListener('click', () => closePage());
      back.addEventListener('pointerdown', (e) => { if (e.target === back) closePage(); });
      const focusables = () => $$('button, input, [contenteditable="true"], [tabindex]:not([tabindex="-1"]), a[href]', dlg).filter((n) => !n.disabled && !n.closest('[hidden],[inert]') && n.getClientRects().length);
      back.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); closePage(); e.stopPropagation(); return; }   /* menus do editor já param o Esc antes de chegar aqui */
        if (e.key === 'Tab') {
          const f = focusables(); if (f.length) {
            const a = document.activeElement, i = f.indexOf(a);
            if (e.shiftKey && (i <= 0 || !dlg.contains(a))) { e.preventDefault(); f[f.length - 1].focus(); }
            else if (!e.shiftKey && (i === f.length - 1 || !dlg.contains(a))) { e.preventDefault(); f[0].focus(); }
          }
        }
        e.stopPropagation();
      });
      bar.classList.remove('is-on'); fr.classList.remove('is-on');
      requestAnimationFrame(() => back.classList.add('is-on'));
      if (ed) ed.focus(); else ti.focus();
      say('abrir anotação ' + it.id + ' no editor', 'mock'); recompute('editar anotação');
    }
    /* ════════ Calendário: widget do quadro (mês de hoje). Duplo clique abre o modal; fora da tela vira uma bolinha na borda direita ════════ */
    /* contas que OUTROS calendários do quadro já usam (cada conta só pode ter um calendário) */
    const calUsed = (except) => {
      const u = new Set(), all = [].concat(R.items, S.items, ...R.folders.map((f) => f.items));
      all.forEach((q) => { if (q.kind === 'cal' && q !== except && q.spec && q.spec.account) u.add(q.spec.account); });
      return u;
    };
    const refillCal = (it) => { if (it.el && window.WCal) WCal.fill(it.el, it.spec, calHooks(it)); };
    const calHooks = (it) => ({ onSpec: (patch) => setCalSpec(it, patch) });
    CALH = calHooks;
    /* o widget e o modal mudam o mesmo spec: o que muda num aparece no outro. No modal, o fechar junta tudo num desfazer só */
    function setCalSpec(it, patch) {
      const before = clone(it.spec); Object.assign(it.spec, patch); refillCal(it);
      if (!pageEd) {
        const after = clone(it.spec);
        pushCmd({ undo: () => { it.spec = clone(before); refillCal(it); changed(); }, redo: () => { it.spec = clone(after); refillCal(it); changed(); } });
      }
      changed(); schedDots();
    }
    function refreshCals() { [R, S].forEach((c) => c.items.forEach((q) => { if (q.kind === 'cal') refillCal(q); })); R.folders.forEach((f) => f.items.forEach((q) => { if (q.kind === 'cal') refillCal(q); })); schedDots(); }
    function createCal() {
      if (pageEd || dead || !window.WCal) return;
      if (editing) commitEdit(); if (fedit) commitFolderEdit();
      closeTransient(); closeLink(); closeMenu();
      const c = cur(), v = c.vpSize(), at = { x: c.pan.x + v.w / 2, y: c.pan.y + v.h / 2 - (c.root ? 30 / c.z : 0) };
      WCal.pickAccount(modalHost(), { used: Array.from(calUsed(null)) }, (id) => {
        if (dead) return;
        const it = newItem('cal', { account: id, view: 'month', date: '' }, { rot: 0 });
        createAt(c, it, at.x, at.y);
        WCards.select(it.el, true); sync();
      });
    }
    function openCal(it) {
      if (pageEd || dead || !window.WCal) return;
      if (editing) commitEdit(); if (fedit) commitFolderEdit();
      closeTransient(); closeLink(); closeMenu();
      const opener = document.activeElement;
      const back = mk('div', 'bf-pg bf-cal__back'), dlg = mk('div', 'bf-pg__panel bf-cal__panel');
      dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-label', 'Calendário');
      back.appendChild(dlg); modalHost().appendChild(back);
      const m = WCal.mountModal(dlg, { spec: it.spec, used: () => Array.from(calUsed(it)), onSpec: (patch) => setCalSpec(it, patch), close: () => closePage() });
      pageEd = { it, before: clone(it.spec), back, opener, ed: null, t: 0, destroy: m.destroy };
      back.addEventListener('pointerdown', (e) => { if (e.target === back) closePage(); });
      back.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); closePage(); e.stopPropagation(); return; }
        if (e.key === 'Tab') {
          const f = $$('button, input, select, textarea', dlg).filter((n) => !n.disabled && !n.closest('[hidden]') && n.getClientRects().length), a = document.activeElement, i = f.indexOf(a);
          if (f.length && e.shiftKey && (i <= 0 || !dlg.contains(a))) { e.preventDefault(); f[f.length - 1].focus(); }
          else if (f.length && !e.shiftKey && (i === f.length - 1 || !dlg.contains(a))) { e.preventDefault(); f[0].focus(); }
        }
        e.stopPropagation();
      });
      bar.classList.remove('is-on'); fr.classList.remove('is-on');
      requestAnimationFrame(() => back.classList.add('is-on'));
      m.focus();
      say('abrir calendário ' + it.id, 'mock'); recompute('abrir calendário');
    }
    /* a câmera vai até o calendário e o deixa no centro da área livre; só seleciona (não abre) */
    function goCal(it) {
      if (!it || !it.el || dead || pageEd) return;
      R.clear(); WCards.select(it.el, true); sync();
      const v = R.vpSize(), L = leftInset() / R.z;
      R.setPan(it.x + it.w / 2 - (L + (v.w - L) / 2), it.y + (it.h || it.el.offsetHeight) / 2 - v.h / 2, true);
      it.el.focus({ preventScroll: true });
      it.el.classList.remove('is-pulse'); void it.el.offsetWidth; it.el.classList.add('is-pulse');
      const el = it.el; later(() => el.classList.remove('is-pulse'), 500);
    }
    function schedDots() { if (!dotsRaf && !dead) dotsRaf = requestAnimationFrame(updateDots); }
    function updateDots() {
      dotsRaf = 0; if (dead) return;
      const vw = vp.clientWidth, vh = vp.clientHeight, show = scope === 'raiz' && !pageEd && !fx;
      const list = show ? R.items.filter((q) => q.kind === 'cal' && q.el && q.el.isConnected) : [];
      const live = new Set();
      list.forEach((q) => {
        const h = q.h || q.el.offsetHeight, cx = (q.x + q.w / 2 - R.pan.x) * R.z, cy = (q.y + h / 2 - R.pan.y) * R.z;
        if (cx > 0 && cx < vw && cy > 0 && cy < vh) return;   /* o centro do calendário está à vista: sem bolinha */
        live.add(q.id);
        let d = dotMap.get(q.id);
        if (!d) {
          d = mk('button', 'bf-cdot'); d.type = 'button'; d.innerHTML = ico('calendar', 22);
          d.setAttribute('aria-label', 'Calendário fora da tela. Clique para ir até ele; duplo clique para abrir.');
          const pop = mk('div', 'bf-cdot__pop'), card = WCards.cal({ w: 230, rot: 0 }); if (window.WCal) WCal.fill(card, q.spec, null); card.tabIndex = -1; card.removeAttribute('role'); card.removeAttribute('aria-pressed'); card.setAttribute('aria-hidden', 'true');
          pop.appendChild(card); d.appendChild(pop);
          const fresh = () => { if (card.isConnected) { if (window.WCal) WCal.fill(card, q.spec, null); else WCards.calFill(card); } card.removeAttribute('aria-label'); };
          d.addEventListener('pointerenter', fresh); d.addEventListener('focus', fresh);
          d.addEventListener('click', () => goCal(q));
          d.addEventListener('dblclick', (e) => { e.preventDefault(); goCal(q); openCal(q); });
          dotsEl.appendChild(d); dotMap.set(q.id, d);
          requestAnimationFrame(() => d.classList.add('is-on'));
        }
        d.style.top = clamp(cy, 72, Math.max(72, vh - 120)) + 'px';
        const ac = window.WCal && WCal.account(q.spec.account); d.style.background = ac ? WCal.cv(ac.color) : '';
      });
      dotMap.forEach((d, id) => { if (!live.has(id)) { dotMap.delete(id); d.classList.remove('is-on'); setTimeout(() => d.remove(), 200); } });
    }

    function closePage(quiet) {
      const g = pageEd; if (!g) return; pageEd = null; unlater(g.t); if (g.destroy) { try { g.destroy(); } catch (err) { /* ignora */ } }
      const it = g.it, ed = g.ed;
      if (ed) { try { it.spec.doc = clone(ed.getDoc()); } catch (err) { /* mantém o último doc */ } try { ed.destroy(); } catch (err) { /* ignora */ } }
      const after = clone(it.spec);
      it.title = titleOf(it);
      const finish = () => {
        g.back.remove();
        if (it.el) { if (it.kind === 'cal') refillCal(it); else WCards.pageFill(it.el, it.spec); }
        if (JSON.stringify(after) !== JSON.stringify(g.before)) {
          const set = (sp) => { it.spec = clone(sp); rebuild(sceneOf(it), it); };
          pushCmd({ undo: () => set(g.before), redo: () => set(after) });
          say('PUT /api/projects/:id/board · anotação ' + it.id, 'prop');
        }
        if (dead) return;
        changed(); schedBar(); schedMap(); recompute('fechar anotação');
        if (!quiet) { const t = it.el || (g.opener && g.opener.isConnected ? g.opener : null); if (t) t.focus({ preventScroll: true }); }
      };
      if (quiet || reduce()) finish(); else { g.back.classList.remove('is-on'); g.back.style.pointerEvents = 'none'; laterMust(finish, 160); }
    }

    /* ════════ Ver de perto: o item sobe para o centro (duplo clique / Enter / "Ver"); várias fotos abrem em grade ════════ */
    const isPhotos = (l) => l.length > 0 && l.every((q) => q.kind === 'photo');
    const FXMS = 220;
    function fxRect() { const wr = win.getBoundingClientRect(); return { wr, top: 84, bottom: 130, side: 40 }; }
    function fxPlace(card, it, instant, from) {
      /* estado final: centro da vista, em escala que cabe, sem rotação */
      const { wr, top, bottom, side } = fxRect(), w = card.offsetWidth, h = card.offsetHeight;
      const k = clamp(Math.min((wr.width - side * 2) / w, (wr.height - top - bottom) / h), 0.5, it.kind === 'photo' ? 3.2 : 2.4);
      const cx = wr.width / 2, cy = top + (wr.height - top - bottom) / 2;
      card.style.left = '0'; card.style.top = '0'; card.style.zIndex = '1';
      if (from) {
        card.style.transition = 'none'; card.style.translate = (from.x - w / 2) + 'px ' + (from.y - h / 2) + 'px'; card.style.scale = String(from.z); void card.offsetWidth; card.style.transition = '';
      } else if (instant) { card.style.transition = 'none'; }
      card.style.translate = (cx - w / 2) + 'px ' + (cy - h / 2) + 'px'; card.style.scale = String(k); card.style.setProperty('--wc-rot', '0deg');
      if (!from && instant) { void card.offsetWidth; card.style.transition = ''; }
      it.h = h; if (fx) fx.h = h;
      const pe = fx && (fx.dica || (fx.nome && fx.nome.box)); if (pe) pe.style.top = Math.min(wr.height - (fx.nome ? 90 : 44), cy + h * k / 2 + (fx.nome ? 20 : 16)) + 'px';
    }
    function homeOf(it) {
      const sc0 = sceneOf(it), vr = sc0.vp.getBoundingClientRect(), wr = win.getBoundingClientRect();
      return { x: vr.left - wr.left + (it.x + it.w / 2 - sc0.pan.x) * sc0.z, y: vr.top - wr.top + (it.y + it.h / 2 - sc0.pan.y) * sc0.z, z: sc0.z };
    }
    /* camada escura do destaque: fecha com Esc ou clique fora e prende o Tab */
    function fxCamada(label) {
      const ov = mk('div', 'bf-fx'); ov.tabIndex = -1; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', label);
      modalHost().appendChild(ov);
      ov.addEventListener('pointerdown', (e) => { if (e.target !== ov) e.stopPropagation(); else { e.preventDefault(); closeFx(); } }, true);
      ov.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
      ov.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { if (!e.defaultPrevented) { e.preventDefault(); closeFx(); } e.stopPropagation(); return; }
        if (e.key === 'Tab') { const f = $$('button, input, [contenteditable="true"], [tabindex="0"]', ov).filter((n) => n.getClientRects().length); if (f.length) { const i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } } }
      });
      requestAnimationFrame(() => ov.classList.add('is-on'));
      return ov;
    }
    function openFocus(it, edit) {
      if (fx || pageEd || dead || !it || !it.el || it.kind === 'diagram' || it.kind === 'page' || it.kind === 'cal') return;
      if (editing) commitEdit(); if (fedit) commitFolderEdit();
      closeTransient(); closeLink(); closeMenu(); closeMoveMenu();
      const card = it.el, sc0 = sceneOf(it), wr = win.getBoundingClientRect(), r = card.getBoundingClientRect();
      const ov = fxCamada((edit ? 'Editar ' : 'Ver ') + KIND[it.kind][0].toLowerCase() + (edit ? '' : ' em destaque'));
      fx = { kind: 'one', it, ov, opener: card }; ov.appendChild(bar);   /* a barra de ações sobe junto, por cima do fundo escuro */
      WCards.select(card, true); sc0.items.forEach((q) => { if (q !== it && q.el) WCards.select(q.el, false); });
      const from = { x: r.left - wr.left + r.width / 2, y: r.top - wr.top + r.height / 2, z: sc0.z };
      ov.addEventListener('dblclick', (e) => {
        const c2 = e.target.closest('.wc-card'); if (!c2 || !EDIT_SEL[it.kind] || editing) return;
        enterEdit(it, e.target.closest('[contenteditable],' + EDIT_SEL[it.kind].join(',')));
      });
      if (it.kind === 'photo') fx.nome = fxCampo(ov, [['Nome', it.title]]);
      else if (EDIT_SEL[it.kind]) { const d = mk('p', 'bf-fx__dica'); d.innerHTML = '<kbd>Shift</kbd><kbd>Enter</kbd> ' + (it.kind === 'copy' ? 'próximo campo' : 'nova linha') + '<i></i><kbd>Enter</kbd> pronto'; fx.dica = d; ov.appendChild(d); }
      ov.appendChild(card);
      fxPlace(card, it, false, reduce() ? null : from);
      if (reduce()) fxPlace(card, it, true);
      card.focus({ preventScroll: true }); schedBar(); later(schedBar, FXMS + 40);
      say('ver ' + it.id + ' em destaque', 'mock'); recompute('ver de perto');
    }
    function fxAdopt(it) {   /* o cartão foi reconstruído (edição, cor, tamanho): põe o novo de volta no destaque */
      if (!fx || fx.kind !== 'one' || fx.it !== it || !it.el) return;
      fx.ov.appendChild(it.el); fxPlace(it.el, it, true); it.el.focus({ preventScroll: true }); schedBar();
    }
    function closeFx(quiet) {
      const g = fx; if (!g) return;
      if (g.kind === 'grid') { closeGrid(quiet); return; }
      if (g.kind === 'one') { bar.classList.remove('is-on'); win.appendChild(bar); }
      if (g.kind === 'folder') {
        fx = null; if (fedit) commitFolderEdit();
        const fim = () => { g.f.el.style.visibility = ''; g.ov.remove(); if (g.f.el.isConnected && !quiet) g.f.el.focus({ preventScroll: true }); schedBar(); schedMap(); };
        if (quiet || reduce()) { fim(); return; }
        g.ov.classList.remove('is-on'); g.ov.style.pointerEvents = 'none'; g.volta(); laterMust(fim, FXMS); return;
      }
      if (editing) commitEdit();
      if (g.nome) { const [v] = g.nome.ler(), q = g.it; if (v && v !== q.title) { const a = q.spec.title, set = (t) => { if (t == null) delete q.spec.title; else q.spec.title = t; q.title = titleOf(q); saveSoon(); emitSel(); }; set(v); pushCmd({ undo: () => set(a), redo: () => set(v) }); say('PUT /api/projects/:id/board · renomear ' + q.id, 'prop'); } }
      fx = null;
      const it = g.it, card = it.el, sc0 = sceneOf(it);
      const back = () => {
        card.style.transition = 'none'; card.style.translate = ''; card.style.scale = ''; card.style.setProperty('--wc-rot', (it.rot || 0) + 'deg');
        card.style.left = it.x + 'px'; card.style.top = it.y + 'px'; card.style.zIndex = '';
        const prox = sc0.items.slice(sc0.items.indexOf(it) + 1).find((q) => q.el && q.el.parentNode === sc0.world); sc0.world.insertBefore(card, prox ? prox.el : null);
        g.ov.remove(); void card.offsetWidth; card.style.transition = '';
        WCards.select(card, true); card.focus({ preventScroll: true }); schedBar(); schedMap(); recompute('voltar ao lugar');
      };
      if (!card) { g.ov.remove(); return; }
      if (quiet || reduce()) { back(); return; }
      const h = homeOf(it), w = card.offsetWidth, hh = card.offsetHeight;
      g.ov.classList.remove('is-on'); g.ov.style.pointerEvents = 'none';
      card.style.translate = (h.x - w / 2) + 'px ' + (h.y - hh / 2) + 'px'; card.style.scale = String(h.z); card.style.setProperty('--wc-rot', (it.rot || 0) + 'deg');
      laterMust(back, FXMS);
    }

    /* grade de fotos: toque amplia, setas navegam, Esc volta */
    function openGrid(list) {
      list = list.filter((q) => q.el && q.kind === 'photo');
      if (fx || pageEd || dead || !list.length) return;
      if (list.length === 1) { openFocus(list[0]); return; }
      if (editing) commitEdit(); if (fedit) commitFolderEdit();
      closeTransient(); closeLink(); closeMenu(); closeMoveMenu();
      const n = list.length, opener = document.activeElement;
      const ov = mk('div', 'bf-fx bf-fx--grid'); ov.tabIndex = -1; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Fotos selecionadas: ' + n);
      const grid = mk('div', 'bf-fx__grid'), big = mk('div', 'bf-fx__big'), cap = mk('p', 'bf-fx__cap');
      const cl = mk('button', 'bf-fx__btn bf-fx__close'); cl.type = 'button'; cl.setAttribute('aria-label', 'Fechar as fotos'); cl.title = 'Fechar (Esc)'; cl.innerHTML = ico('close', 20);
      const pv = mk('button', 'bf-fx__btn bf-fx__prev'); pv.type = 'button'; pv.setAttribute('aria-label', 'Foto anterior'); pv.title = 'Anterior (←)'; pv.innerHTML = ico('chevron-left', 22);
      const nx = mk('button', 'bf-fx__btn bf-fx__next'); nx.type = 'button'; nx.setAttribute('aria-label', 'Próxima foto'); nx.title = 'Próxima (→)'; nx.innerHTML = ico('chevron-right', 22);
      const stage = mk('div', 'bf-fx__stage'); big.appendChild(stage); big.appendChild(pv); big.appendChild(nx); big.appendChild(cap); big.hidden = true;
      const cells = list.map((q, i) => {
        const b = mk('button', 'bf-fx__cell'); b.type = 'button'; b.setAttribute('aria-label', 'Ampliar foto ' + (i + 1) + ' de ' + n + (q.spec.alt ? ': ' + q.spec.alt : ''));
        const ph = WCards.photo(Object.assign({}, q.spec)); ['tabindex', 'role', 'aria-pressed', 'aria-label'].forEach((a) => ph.removeAttribute(a)); ph.style.setProperty('--wc-w', '100%'); ph.style.setProperty('--wc-rot', '0deg');
        if (q.fmt && FMT[q.fmt]) ph.style.aspectRatio = FMT[q.fmt];   /* miniatura com a mesma proporção do cartão: original (sem recorte) ou o formato escolhido */
        else if (q.spec.src && q.spec.ratio > 0) { ph.classList.add('wc-photo--orig'); ph.style.aspectRatio = String(q.spec.ratio); }
        b.appendChild(ph); b.addEventListener('click', () => show(i)); grid.appendChild(b); return b;
      });
      ov.appendChild(grid); ov.appendChild(big); ov.appendChild(cl); modalHost().appendChild(ov);
      fx = { kind: 'grid', ov, list, big: -1, opener };
      const show = (i) => {
        i = (i + n) % n; fx.big = i; big.hidden = false; stage.textContent = '';
        const q = list[i];
        if (q.spec.src) { const im = mk('img', 'bf-fx__img'); im.src = q.spec.src; im.alt = q.spec.alt || ''; im.draggable = false; stage.appendChild(im); }
        else { const ph = WCards.photo(Object.assign({}, q.spec)); ['tabindex', 'role', 'aria-pressed', 'aria-label'].forEach((a) => ph.removeAttribute(a)); ph.setAttribute('role', 'img'); ph.setAttribute('aria-label', q.spec.alt || 'Foto'); ph.classList.add('bf-fx__art'); ph.style.setProperty('--wc-rot', '0deg'); stage.appendChild(ph); }
        cap.textContent = (q.spec.alt || 'Foto') + ' · ' + (i + 1) + ' de ' + n;
        $('[data-id="live"]').textContent = cap.textContent;
        requestAnimationFrame(() => big.classList.add('is-on')); pv.focus({ preventScroll: true });
      };
      const hide = () => { const i = fx.big; fx.big = -1; big.classList.remove('is-on'); big.hidden = true; if (cells[i]) cells[i].focus({ preventScroll: true }); };
      pv.addEventListener('click', () => show(fx.big - 1)); nx.addEventListener('click', () => show(fx.big + 1));
      big.addEventListener('pointerdown', (e) => { if (e.target === big || e.target === stage) hide(); });
      cl.addEventListener('click', () => closeGrid());
      ov.addEventListener('pointerdown', (e) => { if (e.target === ov || e.target === grid) closeGrid(); });
      ov.addEventListener('wheel', (e) => { if (!e.target.closest('.bf-fx__grid')) e.preventDefault(); }, { passive: false });
      ov.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (fx.big > -1) hide(); else closeGrid(); return; }
        if (fx.big > -1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); show(fx.big + (e.key === 'ArrowRight' ? 1 : -1)); return; }
        if (e.key === 'Tab') {
          const f = $$('button', ov).filter((b) => !b.disabled && b.getClientRects().length), i = f.indexOf(document.activeElement);
          if (f.length && (e.shiftKey ? i <= 0 : i === f.length - 1)) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
        }
        e.stopPropagation();
      });
      bar.classList.remove('is-on'); fr.classList.remove('is-on');
      requestAnimationFrame(() => ov.classList.add('is-on'));
      cells[0].focus({ preventScroll: true });
      say('grade com ' + plural(n, 'foto', 'fotos'), 'mock'); recompute('ver fotos');
    }
    function closeGrid(quiet) {
      const g = fx; if (!g || g.kind !== 'grid') return; fx = null;
      const done = () => { g.ov.remove(); const t = g.list.find((q) => q.el && q.el.classList.contains('is-selected')); const el = t && t.el; if (el) el.focus({ preventScroll: true }); else if (g.opener && g.opener.isConnected) g.opener.focus({ preventScroll: true }); schedBar(); recompute('fechar fotos'); };
      if (quiet || reduce()) { done(); return; }
      g.ov.classList.remove('is-on'); g.ov.style.pointerEvents = 'none'; later(done, 180);
    }
    /* pastas */
    function stackFor(f) {
      const st = WStacks.stack({ titulo: f.titulo, subtitulo: subtitle(f), codigo: f.codigo, itens: f.items.map(stackItem), arrastavel: true, tirar: true,
        acoes: () => [{ id: 'rename', rotulo: 'Renomear', icone: 'text' }].concat(f.items.length + (f.objs || []).length ? [{ id: 'ungroup', rotulo: 'Desfazer a pasta: os itens voltam para o quadro', icone: 'layout' }] : [], [{ id: 'dup', rotulo: 'Duplicar', icone: 'copy' }, { id: 'del', rotulo: 'Apagar a pasta', icone: 'trash', perigo: true }]), id: f.id, capa: f.capa, escala: () => R.z, area: fanArea });
      st.style.setProperty('--ws-w', f.sw + 'px'); st.style.left = f.bx + 'px'; st.style.top = f.by + 'px'; if (f.rot) st.style.rotate = f.rot + 'deg';
      if (f.tint) { st.dataset.tint = f.tint; st.style.setProperty('--ws-tint', cv(f.tint)); }
      return st;
    }
    function createFolder(o) {
      o = o || {};
      const n = ++folderN, sw = Math.round(176 * winZoom());
      const pos = o.at || R.spawnPos(sw, sw * 20 / 17);
      const f = { id: 'pst-' + String(n).padStart(2, '0'), codigo: 'PST-' + String(n).padStart(2, '0'), titulo: o.titulo || 'Pasta ' + n, items: o.items || [], objs: o.objs || [], sw, bx: pos.x, by: pos.y, ox: 0, oy: 0, capa: n, el: null, tint: o.tint || null, rot: o.rot || 0 };
      if (o.sw) f.sw = o.sw;
      f.el = stackFor(f); f.el.classList.add('is-pop'); f.el.addEventListener('animationend', () => f.el.classList.remove('is-pop'), { once: true });
      world.appendChild(f.el); R.folders.push(f); R.touch();
      say('PUT /api/projects/:id/board · pasta ' + f.codigo, 'prop'); changed(); schedMap();
      return f;
    }
    /* pasta nova pela barra de ferramentas: um passo do histórico */
    function newFolderCmd() {
      const f = createFolder(); recompute('pasta');
      pushCmd({ undo: () => dropFolderNow(f), redo: () => addFolderNow(f) });
      /* pasta nova já nasce com o nome em edição, como num gerenciador de arquivos */
      R.clear(); f.el.classList.add('is-selected'); sync(); enterFolderEdit(f);
      return f;
    }
    const folderById = (id) => R.folders.find((f) => f.id === id);
    function subtitle(f) { return f.items.length ? plural(f.items.length, 'item', 'itens') : (f.objs || []).length ? 'só desenhos' : 'vazia'; }
    const refreshFolder = (f) => f.el.wsUpdate({ itens: f.items.map(stackItem), subtitulo: subtitle(f) });
    /* desenhos (lápis e formas) como dados puros, e de volta para uma cena */
    const serObj = (o) => ({ type: o.type, p: clone(o.p), g0: clone(o.g0), pts: o.pts ? clone(o.pts) : null, dx: o.dx, dy: o.dy, rot: o.rot || 0 });
    function loadObj(c, so, off) { const g = clone(so.g0); if (so.pts) g.pts = clone(so.pts); const o = makeObj(c, so.type, clone(so.p), g); o.dx = so.dx + (off ? off.x : 0); o.dy = so.dy + (off ? off.y : 0); o.rot = graus(so.rot); renderObj(o); return o; }
    const folderObjs = (f) => (scope === 'pasta' && curFolder === f ? S.objs.map(serObj) : f.objs || []);

    /* ════════ Baralho e voo para a pasta ════════ */
    function ensureLayer() { if (!layer) { layer = mk('div', 'bf-deck'); layer.setAttribute('aria-hidden', 'true'); win.appendChild(layer); } return layer; }
    function dropLayer() { if (layer) { layer.remove(); layer = null; } }
    function cloneCard(it) {
      const c = it.el.cloneNode(true);
      c.classList.remove('is-selected', 'is-dragging', 'is-deckout', 'is-drop', 'is-leaving', 'is-editing'); c.classList.add('bf-dk');
      c.removeAttribute('tabindex'); c.removeAttribute('role'); c.removeAttribute('aria-pressed'); c.removeAttribute('aria-label'); c.setAttribute('aria-hidden', 'true');
      c.style.left = '0'; c.style.top = '0'; c.style.animation = 'none'; c.style.zIndex = '';
      return c;
    }
    function record(it) {
      const wr = win.getBoundingClientRect(), r = it.el.getBoundingClientRect(), c = cloneCard(it);
      const rec = { it, clone: c, w: it.el.offsetWidth, h: it.el.offsetHeight, x: r.left - wr.left + r.width / 2, y: r.top - wr.top + r.height / 2, s: sceneOf(it).z, rot: it.rot || 0 };
      place(rec); ensureLayer().appendChild(c);
      return rec;
    }
    function place(rec, tilt) { rec.clone.style.transform = 'translate3d(' + (rec.x - rec.w / 2) + 'px,' + (rec.y - rec.h / 2) + 'px,0) rotate(' + (rec.rot + (tilt || 0)) + 'deg) scale(' + rec.s + ')'; }

    const DECK_MAX = 8;   /* só as primeiras cartas do baralho são desenhadas; as demais acompanham escondidas */
    let flying = 0;       /* voos para a pasta em andamento (desfazer espera acabar) */
    function dragStart(sc0, it, e) {
      if (!it) return false;
      closeMoveMenu(); closeTransient(); if (editing) commitEdit();
      const sel = sc0.selected();
      drag = { sc: sc0, it, list: [it], deck: null, target: null, moved: true, sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, before: null };
      bar.classList.remove('is-on'); fr.classList.remove('is-on');
      if (sel.length > 1 && sel.indexOf(it) > -1) {
        const order = [it].concat(sel.filter((i) => i !== it)); drag.list = order; drag.before = order.map((q) => [q, q.x, q.y]);
        ensureLayer();
        const cards = order.slice(0, DECK_MAX).map((q, k) => { const rec = record(q), o = DECK[Math.min(k, DECK.length - 1)]; Object.assign(rec, { k, ox: o.x, oy: o.y, rr: o.r, tau: 30 + Math.min(k, 6) * 34 }); rec.clone.style.zIndex = order.length - k; return rec; });
        const badge = mk('span', 'bf-badge', String(order.length)); badge.setAttribute('aria-hidden', 'true'); layer.appendChild(badge);
        sel.forEach((q) => q.el.classList.add('is-deckout'));
        drag.deck = { cards, badge, last: performance.now(), raf: 0 };
        vp.classList.add('is-decking'); subvp.classList.add('is-decking'); dgf.deck = 1; dgSync();
        say('baralho: ' + plural(order.length, 'item', 'itens') + ' seguem o cursor', 'mock');
        deckFrame(performance.now());
        recompute('arrastar'); return true;
      }
      drag.before = [[it, it.x, it.y]];
      recompute('arrastar'); return false;
    }
    /* o que vai acontecer ao soltar, para o cursor contar: entrar na pasta, duplicar (Alt), quantos vão junto, ou fora do quadro */
    const foraDoQuadro = (x, y) => { const r = win.getBoundingClientRect(); return x < r.left || x > r.right || y < r.top || y > r.bottom; };
    const copiaveis = (d) => d.list.filter((q) => q.kind !== 'cal');
    function seloDrag() {
      const d = drag, n = d ? d.list.length : 0;
      const s = !d ? '' : d.target || d.fora ? 'down' : foraDoQuadro(d.cx, d.cy) ? 'no' : d.alt && copiaveis(d).length ? 'plus' : n > 1 ? String(n) : '';
      if (s) win.dataset.curBadge = s; else delete win.dataset.curBadge;
    }
    ['keydown', 'keyup'].forEach((t) => onDoc(t, (e) => { if (drag && e.key === 'Alt') { e.preventDefault(); drag.alt = t === 'keydown'; seloDrag(); } }, true));
    function deckFrame(now) {
      const d = drag && drag.deck; if (!d) return;
      const dt = Math.min(64, now - d.last); d.last = now;
      const wr = win.getBoundingClientRect(), px = drag.cx - wr.left, py = drag.cy - wr.top, rd = reduce();
      d.cards.forEach((c) => {
        /* sobre uma pasta, o baralho encolhe e desce um pouco para não esconder o alvo */
        const over = !!drag.target, tx = px + c.ox, ty = py + c.oy + (over ? 96 : 0), ts = over ? 0.6 : DECK_SCALE, a = rd ? 1 : 1 - Math.exp(-dt / c.tau);
        c.x += (tx - c.x) * a; c.y += (ty - c.y) * a; c.s += (ts - c.s) * a; c.rot += (c.rr - c.rot) * a;
        place(c, rd ? 0 : clamp((tx - c.x) * 0.07, -9, 9));
      });
      const t = d.cards[0];
      d.badge.style.transform = 'translate3d(' + (t.x + t.w * t.s / 2 - 12) + 'px,' + (t.y - t.h * t.s / 2 - 14) + 'px,0)';
      d.raf = requestAnimationFrame(deckFrame);
    }
    function dragMove(sc0, it, e) {
      if (!drag) return;
      drag.cx = e.clientX; drag.cy = e.clientY; drag.alt = e.altKey;
      let f = null;
      if (sc0 === R) R.folders.forEach((q) => { if (f || !q.el) return; const r = q.el.getBoundingClientRect(); if (e.clientX >= r.left - 12 && e.clientX <= r.right + 12 && e.clientY >= r.top - 12 && e.clientY <= r.bottom + 12) f = q; });
      setTarget(f);
      /* de dentro da pasta: soltar em cima do caminho (Voltar / Início) leva para o quadro */
      if (sc0 === S) { const r = crumbs.getBoundingClientRect(), on = e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top - 8 && e.clientY <= r.bottom + 8; if (on !== !!drag.fora) { drag.fora = on; crumbs.classList.toggle('is-drop-target', on); if (on) $('[data-id="live"]').textContent = 'Soltar para tirar da pasta'; } }
      seloDrag();
    }
    function setTarget(f) {
      if (!drag || drag.target === f) return;
      if (drag.target) drag.target.el.wsDrop(false);
      drag.target = f;
      if (f) { f.el.wsDrop(true, drag.list.length); $('[data-id="live"]').textContent = 'Soltar para adicionar ' + plural(drag.list.length, 'item', 'itens') + ' na ' + f.titulo; say('alvo de soltar: ' + f.codigo, 'mock'); }
      recompute(f ? 'sobre ' + f.codigo : 'saiu da pasta');
    }
    function dragEnd(sc0, it, e) {
      const d = drag; if (!d) return; drag = null; seloDrag();
      const cancelled = (e && e.type === 'pointercancel') || (!d.target && !d.fora && !!e && foraDoQuadro(e.clientX, e.clientY));   /* soltar fora do quadro desiste: tudo volta ao lugar */
      if (d.target) d.target.el.wsDrop(false);
      if (d.deck) cancelAnimationFrame(d.deck.raf);
      vp.classList.remove('is-decking'); subvp.classList.remove('is-decking'); dgf.deck = 0; dgSync();
      crumbs.classList.remove('is-drop-target');
      if (d.fora && !cancelled) {
        d.before.forEach(([q, x, y]) => { q.x = x; q.y = y; if (q.el) { q.el.style.left = x + 'px'; q.el.style.top = y + 'px'; q.el.classList.remove('is-deckout'); } });
        dropLayer(); moveOut(curFolder, d.list, null); recompute('soltar'); return;
      }
      if (cancelled && !d.deck) { setPos(d.before); recompute('soltar'); schedBar(); schedMap(); return; }
      /* Alt ao soltar: o original volta para o lugar e a cópia fica onde o mouse soltou */
      if (e && e.altKey && !d.target && !cancelled && copiaveis(d).length) {
        const dx = (e.clientX - d.sx) / sc0.z, dy = (e.clientY - d.sy) / sc0.z;
        setPos(d.before); d.list.forEach((q) => q.el && q.el.classList.remove('is-deckout')); if (d.deck) dropLayer();
        const n = spawnCopies(sc0, { items: copiaveis(d).map(serQ), folders: [], objs: [] }, { x: dx, y: dy });
        say('PUT /api/projects/:id/board · duplicar ' + plural(n, 'item', 'itens'), 'prop'); recompute('soltar'); schedBar(); return;
      }
      if (d.target && !cancelled) intoFolder(sc0, d.target, d.list, d.deck ? d.deck.cards : null, d.deck && d.deck.badge, 'soltar');
      else if (d.deck) spread(d, cancelled ? 0 : e.clientX - d.sx, cancelled ? 0 : e.clientY - d.sy);
      else { moveCmd(d.list, d.before); say('PUT /api/projects/:id/board · mover ' + d.it.id, 'prop'); recompute('soltar'); schedBar(); schedMap(); }
    }
    /* soltar em área vazia: o baralho se espalha em volta do ponto solto, mantendo as posições relativas */
    function spread(d, dx, dy) {
      const items = d.list, n = items.length, z = d.sc.z, cards = d.deck.cards, m = cards.length;
      const vr = d.sc.vp.getBoundingClientRect(); let L = 1e9, T = 1e9, Rr = -1e9, B = -1e9;
      items.forEach((q) => { const k = q.el.getBoundingClientRect(); L = Math.min(L, k.left); T = Math.min(T, k.top); Rr = Math.max(Rr, k.right); B = Math.max(B, k.bottom); });
      const bottomPad = scope === 'pasta' ? 16 : 150;
      dx = Math.max(vr.left + 16 - L, Math.min(vr.right - 16 - Rr, dx)) / z; dy = Math.max(vr.top + 16 - T, Math.min(vr.bottom - bottomPad - B, dy)) / z;
      items.forEach((q) => { q.x += dx; q.y += dy; q.el.style.left = q.x + 'px'; q.el.style.top = q.y + 'px'; }); d.sc.touch();
      moveCmd(items, d.before);
      const wr = win.getBoundingClientRect(), rd = reduce();
      d.deck.badge.style.transition = 'opacity var(--dur-1) var(--ease-out)'; d.deck.badge.style.opacity = '0';
      cards.forEach((c, i) => {
        const r = c.it.el.getBoundingClientRect(), tx = r.left - wr.left + r.width / 2, ty = r.top - wr.top + r.height / 2, dl = m > 1 ? Math.round(i * 60 / (m - 1)) : 0;
        c.clone.style.transition = 'transform 200ms var(--ease-out) ' + dl + 'ms';
        c.x = tx; c.y = ty; c.s = z; c.rot = c.it.rot || 0; place(c);
      });
      const done = () => {
        items.forEach((q) => { if (!q.el) return; q.el.style.transition = 'none'; q.el.classList.remove('is-deckout'); void q.el.offsetWidth; q.el.style.transition = ''; });
        dropLayer(); schedBar(); schedMap();
      };
      if (rd) done(); else wait(done, 200 + 60 + 24);
      say('PUT /api/projects/:id/board · mover ' + plural(n, 'item', 'itens'), 'prop');
      recompute('soltar');
    }
    /* os itens voam para dentro da pasta (≤ 300 ms, sem overshoot); a contagem sobe a cada chegada.
       O modelo muda já (então salvar ou desfazer no meio do voo não perde nada); o voo é só a animação por cima. */
    function intoFolder(sc0, f, items, recs, badge, how, created) {
      items = items.filter((q) => q.el);
      if (!items.length) return;
      if (editing) commitEdit();
      const n = items.length, rd = reduce(), before = items.map((q) => [q, q.x, q.y, !!q.packed]), els = items.map((q) => q.el);
      items.forEach((q) => WCards.select(q.el, false)); schedBar(); closeMoveMenu();
      recs = recs || items.slice(0, DECK_MAX).map((q) => record(q));
      if (badge) { badge.style.transition = 'opacity var(--dur-1) var(--ease-out)'; badge.style.opacity = '0'; }
      els.forEach((el) => el.classList.add('is-deckout'));
      const refreshF = () => f.el.wsUpdate({ itens: f.items.map(stackItem), subtitulo: subtitle(f) });
      const inModel = () => items.forEach((q) => { const k = sc0.items.indexOf(q); if (k > -1) sc0.items.splice(k, 1); q.packed = false; q.x = 0; q.y = 0; if (f.items.indexOf(q) < 0) f.items.push(q); });
      inModel(); sc0.touch();
      pushCmd({
        undo: () => { items.forEach((q) => { const k = f.items.indexOf(q); if (k > -1) f.items.splice(k, 1); }); before.forEach(([q, x, y, pk]) => { q.x = x; q.y = y; q.packed = pk; }); items.forEach((q) => addNow(sc0, q)); if (created) dropFolderNow(f); else refreshF(); },
        redo: () => { if (created) addFolderNow(f); dropNow(sc0, items); inModel(); refreshF(); },
      });
      const fr = f.el.getBoundingClientRect(), wr = win.getBoundingClientRect(), tx = fr.left - wr.left + fr.width * 0.5, ty = fr.top - wr.top + fr.height * 0.55;
      if (recs[0]) void recs[0].clone.offsetWidth;
      flying++;
      const gone = (i) => { const q = items[i], el = els[i]; killEl(el); el.remove(); if (q.el === el) q.el = null; };
      const finish = () => {
        flying--; dropLayer(); schedBar(); changed(); sync(); schedMap();
        flash(plural(n, 'item', 'itens') + ' na pasta ' + f.titulo);
        say('PUT /api/projects/:id/board · ' + plural(n, 'item', 'itens') + ' → ' + f.codigo, 'prop'); recompute('entrar na pasta');
      };
      const arrive = (i) => {
        recs[i].clone.remove(); gone(i); refreshF();
        if (i === recs.length - 1) { for (let k = recs.length; k < n; k++) gone(k); finish(); }
      };
      if (rd) { recs.forEach((r) => r.clone.remove()); items.forEach((q, i) => gone(i)); refreshF(); finish(); return; }
      recs.forEach((r, i) => {
        const dl = recs.length > 1 ? Math.round(i * 60 / (recs.length - 1)) : 0;
        r.clone.style.transition = 'transform ' + FLY + 'ms var(--ease-out) ' + dl + 'ms, opacity 160ms var(--ease-out) ' + (dl + 60) + 'ms';
        r.x = tx; r.y = ty; r.s = 0.22; r.rot = 0; place(r); r.clone.style.opacity = '0';
        laterMust(() => arrive(i), dl + FLY + 10);
      });
      recompute('voar');
    }
    /* tira itens da pasta "de" e leva para outra pasta, ou para o quadro (para = null). Vale com a pasta aberta ou só pela prévia. */
    function moveOut(de, its, para, ponto) {
      its = its.filter((q) => de.items.indexOf(q) > -1); if (!its.length) return;
      if (editing) commitEdit(); closeMoveMenu();
      const aberta = () => scope === 'pasta' && curFolder === de;
      const before = its.map((q) => [q, de.items.indexOf(q), q.x, q.y, !!q.packed]).sort((a, b) => a[1] - b[1]); let at = null;
      const go = () => {
        if (aberta()) dropNow(S, its); else its.forEach((q) => { q.el = null; const k = de.items.indexOf(q); if (k > -1) de.items.splice(k, 1); });
        refreshFolder(de);
        its.forEach((q) => { q.packed = false; });
        if (para) { its.forEach((q) => { q.x = 0; q.y = 0; if (para.items.indexOf(q) < 0) para.items.push(q); }); refreshFolder(para); }
        else if (at) { at.forEach(([q, x, y]) => { q.x = x; q.y = y; }); addMany(R, its); }
        else { its.forEach((q) => { R.items.push(q); R.mount(q, { drop: true, at: ponto ? { x: ponto[0], y: ponto[1] } : null }); }); at = its.map((q) => [q, q.x, q.y]); }
        R.touch(); changed(); sync(); schedMap();
      };
      const back = () => {
        if (para) { its.forEach((q) => { const k = para.items.indexOf(q); if (k > -1) para.items.splice(k, 1); }); refreshFolder(para); } else dropNow(R, its);
        before.forEach(([q, i, x, y, pk]) => { q.x = x; q.y = y; q.packed = pk; de.items.splice(Math.min(i, de.items.length), 0, q); if (aberta()) addNow(S, q); });
        refreshFolder(de); changed(); sync(); schedMap();
      };
      go();
      const cmd = { raiz: true, undo: back, redo: go }; pushCmd(cmd);
      say('PUT /api/projects/:id/board · ' + plural(its.length, 'item', 'itens') + ' fora de ' + de.codigo, 'prop');
      flash(plural(its.length, 'item', 'itens') + (para ? ' na pasta ' + para.titulo : ' de volta no quadro'), cmd);
    }
    /* desfaz a pasta: ela some e tudo o que tinha (itens e desenhos) volta para o quadro */
    function ungroupFolder(f) {
      if (!f || scope === 'pasta') return; if (fedit) commitFolderEdit();
      const its = f.items.slice(), sos = (f.objs || []).slice(), before = its.map((q) => [q, q.x, q.y, !!q.packed]); let at = null, objs = null;
      const go = () => {
        dropFolderNow(f); f.items.length = 0; f.objs = []; its.forEach((q) => { q.packed = false; });
        if (at) { at.forEach(([q, x, y]) => { q.x = x; q.y = y; }); addMany(R, its); }
        else { its.forEach((q) => { q.el = null; R.items.push(q); R.mount(q, { drop: true }); }); at = its.map((q) => [q, q.x, q.y]); }
        if (objs) objs.forEach((o) => addObjNow(R, o));
        else { const bb = sos.length ? srcBox({ items: [], folders: [], objs: sos }) : null; objs = sos.map((so) => loadObj(R, so, { x: f.bx + f.ox - bb.l, y: f.by + f.oy - bb.t })); }
        R.touch(); changed(); sync(); schedMap();
      };
      const back = () => { dropNow(R, its); objs.forEach((o) => dropObjNow(R, o)); before.forEach(([q, x, y, pk]) => { q.x = x; q.y = y; q.packed = pk; f.items.push(q); }); f.objs = sos.slice(); addFolderNow(f); refreshFolder(f); changed(); sync(); schedMap(); };
      go(); its.forEach((q) => WCards.select(q.el, true)); sync();
      const cmd = { undo: back, redo: go }; pushCmd(cmd);
      flash('Pasta “' + f.titulo + '” desfeita: ' + (its.length ? plural(its.length, 'item', 'itens') : 'os desenhos') + ' no quadro', cmd);
      say('PUT /api/projects/:id/board · desfazer ' + f.codigo, 'prop');
    }
    function folderFromSelection(sel) {
      if (scope === 'pasta') return;
      sel = sel.filter((q) => q.el); if (!sel.length) return;
      const cx0 = sel.reduce((a, q) => a + q.x + q.w / 2, 0) / sel.length, cy0 = sel.reduce((a, q) => a + q.y + q.h / 2, 0) / sel.length, sw = Math.round(176 * winZoom());
      const f = createFolder({ at: { x: cx0 - sw / 2, y: Math.max(R.pan.y + 84 / R.z, cy0 - sw * 10 / 17) } });
      say('barra da seleção: Pasta com ' + plural(sel.length, 'item', 'itens'), 'mock');
      intoFolder(R, f, sel, null, null, 'criar', true);
    }

    /* ════════ Barra de ações da seleção (padrão de selection-actions.html) ════════ */
    let raf = 0, barKey = '', barFit = '';
    const mm = () => $('.bf-sa__menu', bar), mb = () => $('[data-a="move"]', bar);
    function selInfo() {
      const c = cur(), cards = c.selected().filter((q) => q.el), folders = c.selFolders(), obj = c.selObj;
      return { c, cards, folders, obj, n: cards.length + folders.length + (obj ? 1 : 0) };
    }
    function barCfg(i) {
      const one = i.n === 1, kind = one ? (i.cards[0] ? i.cards[0].kind : i.folders[0] ? 'folder' : i.obj.type) : null;
      const label = one ? ({ folder: 'Pasta', pencil: 'Traço', shape: 'Forma' }[kind] || KIND[kind][0]) : i.n + ' selecionados';
      return { label, link: kind === 'copy' && !!linkOf(i.cards[0]), photo: kind === 'photo', out: scope === 'pasta' && i.cards.length > 0, move: i.cards.length > 0 && (scope === 'raiz' || R.folders.length > 1), ungroup: kind === 'folder' && i.folders[0].items.length + (i.folders[0].objs || []).length > 0, open: one && (kind === 'diagram' || kind === 'cal' || kind === 'folder'), edit: one && !!i.cards[0] && !!EDIT_SEL[kind], page: one && kind === 'page', view: (one && !!i.cards[0] && kind !== 'diagram' && kind !== 'page' && kind !== 'cal') || (i.n > 1 && !i.folders.length && !i.obj && isPhotos(i.cards)), rename: one && (kind === 'folder' || kind === 'photo'), editing: !!editing && one, lines: one && (kind === 'note' || kind === 'text'), cards: i.cards.length > 0 && scope === 'raiz', dup: true };
    }
    function placeBar() {
      raf = 0; if (dead) return; const i = selInfo();
      if (!i.n || drag || fanOpen || scopeSwitching || (fx && (fx.kind !== 'one' || fx.nome)) || pageEd) { bar.classList.remove('is-on'); closeMoveMenu(); fr.classList.remove('is-on'); return; }
      const cfg = barCfg(i), key = JSON.stringify(cfg);
      const wr = win.getBoundingClientRect(), livre = Math.round(wr.width - leftInset() - 16);
      if (key !== barKey ) { barKey = key; bar.innerHTML = barHTML(cfg); barFit = ''; }
      /* sem espaço ao lado do chat para os nomes, a barra fica só com os ícones (o nome continua na dica) */
      if (barFit !== livre) { barFit = livre; bar.classList.remove('is-compact'); bar.classList.toggle('is-compact', wr.width < 980 || bar.offsetWidth > livre); }
      let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
      const add = (k) => { l = Math.min(l, k.left); t = Math.min(t, k.top); r = Math.max(r, k.right); b = Math.max(b, k.bottom); };
      i.cards.forEach((q) => add(q.el.getBoundingClientRect())); i.folders.forEach((f) => add(f.el.getBoundingClientRect())); if (i.obj) add(i.obj.g.getBoundingClientRect());
      bar.classList.add('is-on'); const bw = bar.offsetWidth, bh = bar.offsetHeight;
      let x = (l + r) / 2 - wr.left - bw / 2, y = t - wr.top - bh - 16;
      const SAFE_TOP = 84; /* o topo do app (modo e custo) flutua sobre o quadro */
      if (y < SAFE_TOP) y = b - wr.top + 16;
      x = Math.max(8, Math.min(Math.max(x, leftInset(), 8), wr.width - bw - 8));   /* nunca atrás do chat aberto */ y = clamp(y, 8, Math.max(8, wr.height - bh - 8));
      bar.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
      placeFrame(i, wr);
    }
    const schedBar = () => { if (!raf) raf = requestAnimationFrame(placeBar); };
    let scopeSwitching = false;
    function closeMoveMenu() { const m = mm(); if (!m || !m.classList.contains('is-on')) return; m.classList.remove('is-on'); mb().setAttribute('aria-expanded', 'false'); }
    function openMoveMenu() {
      const m = mm(), fs = R.folders.filter((f) => f !== curFolder);
      m.innerHTML = fs.length ? '<div class="hd">Guardar em</div>' + fs.map((f) => '<button role="menuitem" type="button" data-f="' + f.id + '">' + esc(f.titulo) + '<small>' + plural(f.items.length, 'item', 'itens') + '</small></button>').join('')
        : '<div class="hd">Nenhuma pasta ainda. Use Pasta para criar uma.</div>';
      const bt = bar.getBoundingClientRect(), wr = win.getBoundingClientRect();
      m.classList.toggle('is-down', bt.top - wr.top < 280);
      m.classList.add('is-on'); mb().setAttribute('aria-expanded', 'true'); const b = $('button', m); if (b) b.focus({ preventScroll: true });
    }
    bar.addEventListener('mousedown', (e) => { if (editing && e.target.closest('button')) e.preventDefault(); });
    bar.addEventListener('click', (e) => {
      const mi = e.target.closest('[data-f]');
      if (mi) {
        const f = folderById(mi.dataset.f), c = cur(), sel = c.selected();
        closeMoveMenu(); const m = mb(); if (m) m.focus({ preventScroll: true });
        if (f && sel.length && scope === 'pasta') moveOut(curFolder, sel, f);
        else if (f && sel.length) { say('barra da seleção: Mover para ' + f.codigo, 'mock'); intoFolder(c, f, sel, null, null, 'mover'); }
        return;
      }
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, i = selInfo();
      if (a === 'folder') folderFromSelection(i.cards);
      else if (a === 'move') { mm().classList.contains('is-on') ? closeMoveMenu() : openMoveMenu(); }
      else if (a === 'del') deleteSel();
      else if (a === 'dup') dupSel();
      else if (a === 'out') moveOut(curFolder, i.cards, null);
      else if (a === 'ungroup') ungroupFolder(i.folders[0]);
      else if (a === 'link') openUrl(i.cards[0]);
      else if (a === 'open') { if (i.folders[0]) i.folders[0].el.wsOpen(); else if (i.cards[0]) { if (i.cards[0].kind === 'cal') openCal(i.cards[0]); else openDiagram(i.cards[0]); } }
      else if (a === 'view') { if (i.cards.length > 1) openGrid(i.cards); else if (i.cards[0]) openFocus(i.cards[0]); }
      else if (a === 'edit') { if (i.cards[0] && i.cards[0].kind === 'page') openPage(i.cards[0]); else if (editing) fimEdit(); else if (i.cards[0]) editItem(i.cards[0]); }
      else if (a === 'rename') { if (i.folders[0]) enterFolderEdit(i.folders[0]); else if (i.cards[0]) editItem(i.cards[0]); }
      else if (a === 'addline') lineOp(true);
      else if (a === 'rmline') lineOp(false);
      else if (a === 'hl') toggleHighlight();
    });
    bar.addEventListener('keydown', (e) => {
      const m = mm();
      if (m && m.contains(e.target)) {
        if (e.key === 'Escape') { e.stopPropagation(); closeMoveMenu(); mb().focus(); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const bs = $$('button', m), k = bs.indexOf(document.activeElement); if (bs.length) bs[(k + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus(); }
      }
    });
    onDoc('pointerdown', (e) => { if (!e.target.closest('.bf-sa__mw')) closeMoveMenu(); });

    /* apagar e duplicar (com histórico) */
    function deleteSel() {
      if (fx) closeFx(true);
      const i = selInfo(); if (!i.n || pageEd) return;
      if (editing) commitEdit(); if (fedit) commitFolderEdit();
      const c = i.c, cards = i.cards.slice(), fs = i.folders.slice(), ob = i.obj; closeMoveMenu();
      c.clear();
      let obAt = null;
      /* diagramas apagados (soltos ou dentro de pastas apagadas) ficam registrados: o quadro não os recoloca ao ser aberto de novo */
      const dgs = cards.concat.apply(cards, fs.map((f) => f.items)).filter((q) => q.kind === 'diagram').map((q) => q.spec.diagramId);
      const rm = () => { dropNow(c, cards); fs.forEach(dropFolderNow); if (ob) obAt = dropObjNow(c, ob); dgs.forEach((id) => dismissed.add(id)); changed(); sync(); schedMap(); };
      const add = () => { addMany(c, cards); fs.forEach(addFolderNow); if (ob) addObjNow(c, ob, obAt); dgs.forEach((id) => dismissed.delete(id)); changed(); sync(); schedMap(); };
      cards.forEach((it) => it.el.classList.add('is-leaving'));
      if (cards.length) wait(rm, 220); else rm();
      const cmd = { undo: add, redo: rm }; pushCmd(cmd);
      if (fs.length) { const k = fs.reduce((a, f) => a + f.items.length, 0); flash((fs.length === 1 ? 'Pasta “' + fs[0].titulo + '” apagada' : fs.length + ' pastas apagadas') + (k ? ' com ' + plural(k, 'item', 'itens') : ''), cmd); }
      say('PUT /api/projects/:id/board · excluir ' + plural(i.n, 'item', 'itens'), 'prop'); recompute('apagar');
    }
    /* copiar, colar e duplicar: a seleção vira dados puros (CLIP) e cada colagem cria cópias novas, num só passo do histórico */
    const serQ = (q) => ({ kind: q.kind, spec: clone(q.spec), w: q.w, h: q.h || Math.round(q.w * 1.2), rot: q.rot, color: q.color, fmt: q.fmt, corner: q.corner, ah: q.ah || null, nr: q.nr || null, x: q.x, y: q.y, packed: !!q.packed });
    function srcOf(i) {
      return {
        items: i.cards.map(serQ),
        folders: i.folders.map((f) => ({ titulo: f.titulo, tint: f.tint, rot: f.rot || 0, sw: f.sw, x: f.bx + f.ox, y: f.by + f.oy, items: f.items.map(serQ), objs: clone(f.objs || []) })),
        objs: i.obj ? [serObj(i.obj)] : [],
      };
    }
    function srcBox(src) {
      let l = 1e9, t = 1e9, r = -1e9, b = -1e9; const add = (x, y, w, h) => { l = Math.min(l, x); t = Math.min(t, y); r = Math.max(r, x + w); b = Math.max(b, y + h); };
      src.items.forEach((q) => add(q.x, q.y, q.w, q.h)); src.folders.forEach((f) => add(f.x, f.y, f.sw, f.sw * 20 / 17));
      src.objs.forEach((o) => {
        const g = o.g0, xs = o.pts ? o.pts.map((p) => p[0]) : [g.x0, g.x1], ys = o.pts ? o.pts.map((p) => p[1]) : [g.y0, g.y1];
        add(Math.min.apply(null, xs) + o.dx, Math.min.apply(null, ys) + o.dy, Math.max.apply(null, xs) - Math.min.apply(null, xs), Math.max.apply(null, ys) - Math.min.apply(null, ys));
      });
      return { l, t, r, b };
    }
    /* cria as cópias na cena c, deslocadas de off; seleciona o que nasceu */
    function spawnCopies(c, src, off) {
      if (editing) commitEdit();
      const cards = [], folders = [], objs = [];
      const mkCopy = (q) => { const k = newItem(q.kind, q.spec, { w: q.w / winZoom(), rot: q.rot, color: q.color, fmt: q.fmt, corner: q.corner, ah: q.ah, nr: q.nr }); k.w = q.w; k.x = q.x + off.x; k.y = q.y + off.y; k.packed = c === S ? true : q.packed; return k; };
      c.clear();
      src.items.forEach((q) => { if (q.kind !== 'cal') cards.push(mkCopy(q)); });
      cards.forEach((k) => { c.items.push(k); c.mount(k, { keep: true, drop: true }); WCards.select(k.el, true); });
      if (c === R) src.folders.forEach((sf) => {
        const f = createFolder({ titulo: sf.titulo + ' (cópia)', tint: sf.tint, rot: sf.rot, sw: sf.sw, objs: clone(sf.objs || []), items: sf.items.filter((q) => q.kind !== 'cal').map((q) => { const k = mkCopy(q); k.x = 0; k.y = 0; k.packed = false; return k; }), at: { x: sf.x + off.x, y: sf.y + off.y } });
        f.el.classList.add('is-selected'); folders.push(f);
      });
      src.objs.forEach((so) => objs.push(loadObj(c, so, off)));
      if (objs[0] && !cards.length && !folders.length) selectObj(c, objs[0]);
      pushCmd({
        undo: () => { dropNow(c, cards); folders.forEach(dropFolderNow); objs.forEach((o) => dropObjNow(c, o)); changed(); sync(); },
        redo: () => { cards.forEach((k) => addNow(c, k)); folders.forEach(addFolderNow); objs.forEach((o) => addObjNow(c, o)); changed(); sync(); },
      });
      changed(); sync(); schedMap();
      return cards.length + folders.length + objs.length;
    }
    function dupSel() {
      if (fx) closeFx(true);
      const i = selInfo(); if (!i.n || pageEd) return;
      const n = spawnCopies(i.c, srcOf(i), { x: 28, y: 28 });
      say('PUT /api/projects/:id/board · duplicar ' + plural(n, 'item', 'itens'), 'prop');
    }
    function copySel(cut) {
      if (fx || pageEd) return false;
      const i = selInfo(); if (!i.n) return false;
      if (editing) commitEdit();
      CLIP = Object.assign(srcOf(selInfo()), { n: 0, from: gooId + (i.c === R ? 'R' : 'S') });
      { const cl = CLIP, t = i.cards.map((q) => q.title).concat(i.folders.map((f) => f.titulo)).filter(Boolean).join('\n') || 'Desenho do quadro'; cl.txt = null; try { navigator.clipboard.writeText(t).then(() => { cl.txt = t.trim(); }, () => {}); } catch (x) { /* sem permissão: fica só a do quadro */ } }
      flash(plural(i.n, cut ? 'item recortado' : 'item copiado', cut ? 'itens recortados' : 'itens copiados'));
      say((cut ? 'recortar ' : 'copiar ') + plural(i.n, 'item', 'itens'), 'mock');
      if (cut) deleteSel();
      return true;
    }
    /* ponto: onde o menu do botão direito foi aberto. Imagens de outro projeto são copiadas para este antes de os itens nascerem. */
    function pasteClip(ponto) {
      if (!CLIP || fx || pageEd) return false;
      const cl = CLIP;
      if (window.ArmesQuadros && projectId && ArmesQuadros.estranhas(cl, projectId)) {
        flash('Copiando as imagens…');
        ArmesQuadros.imagens(cl, projectId).then((p) => { if (dead) return; if (CLIP === cl) { CLIP = Object.assign({}, cl, p, { n: cl.n }); pasteClip(ponto); } }, (e) => { if (!dead) flash(e.message || 'Não consegui copiar as imagens.'); });
        return true;
      }
      const c = cur(), v = c.vpSize(), bb = srcBox(CLIP), n = ++CLIP.n;
      /* colar perto do original enquanto ele está à vista; senão, no centro da vista */
      const near = CLIP.from === gooId + (c === R ? 'R' : 'S') && bb.r > c.pan.x && bb.l < c.pan.x + v.w && bb.b > c.pan.y && bb.t < c.pan.y + v.h;
      const off = near ? { x: 28 * n, y: 28 * n } : { x: c.pan.x + v.w / 2 - (bb.l + bb.r) / 2 + 20 * (n - 1), y: c.pan.y + v.h / 2 - (bb.t + bb.b) / 2 + 20 * (n - 1) - (c.root ? 30 / c.z : 0) };
      if (ponto) { off.x = ponto[0] - (bb.l + bb.r) / 2; off.y = ponto[1] - (bb.t + bb.b) / 2; }
      const k = spawnCopies(c, CLIP, off);
      say('PUT /api/projects/:id/board · colar ' + plural(k, 'item', 'itens'), 'prop');
      return true;
    }

    /* importar arquivos (botões Imagem e Arquivo, soltar no quadro, colar da área de transferência) */
    const IMG_RE = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
    const fmtSize = (b) => (b < 1024 ? b + ' B' : b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB');
    function createMany(c, its, at) {
      if (!its.length) return;
      if (editing) commitEdit();
      its.forEach((it, k) => { c.items.push(it); c.mount(it, { at: at ? { x: at.x + k * 26, y: at.y + k * 26 } : null, drop: true, delay: Math.min(k, 6) * 40 }); if (c === S) it.packed = true; });
      pushCmd({ undo: () => { dropNow(c, its); changed(); sync(); }, redo: () => { addMany(c, its); changed(); sync(); } });
      say('PUT /api/projects/:id/board · +' + plural(its.length, 'item', 'itens'), 'prop'); changed(); schedMap();
    }
    const blobUrl = (f) => { const u = URL.createObjectURL(f); BLOBS.set(u, f); return u; };
    const MAX_FILES = 24;
    /* announce: diz quantos entraram (o aviso de limite sai sempre que sobrar arquivo) */
    /* Devolve uma promessa com quantos entraram: as dimensões das imagens são lidas ANTES de inserir, e o cartão já nasce com a proporção certa (sem salto de layout). */
    /* Rascunho: a foto vai DENTRO do arquivo salvo, então vira data URL reduzida (no máximo 1600 px; PNG se tiver transparência, senão JPEG; GIF e SVG pequenos ficam como estão).
       Uma de cada vez (decodificar várias fotos grandes juntas estoura a memória) e parando quando o rascunho encher. */
    const FULL_MSG = 'O rascunho está cheio. Apague algo para continuar.';
    async function draftSpecs(list, notes) {
      const DR = window.ArmesDraft, out = [], bad = []; let used = DR ? DR.size(serialize()) : 0;
      for (const f of list) {
        if (dead) break;
        const img = /^image\//.test(f.type) || IMG_RE.test(f.name), ext = (f.name.split('.').pop() || '').toUpperCase();
        if (!img) { out.push({ kind: 'doc', spec: { title: f.name, sub: (f.name.indexOf('.') > 0 ? ext + ' · ' : '') + fmtSize(f.size), lines: [], footer: 'Arquivo', tag: fmtSize(f.size) } }); continue; }
        if (!DR) { bad.push(f.name); continue; }
        const r = await DR.prepareImage(f);
        if (r.error) { bad.push(r.error === 'grande' ? f.name + ': passa de 2 MB (limite para GIF e SVG)' : f.name); continue; }
        if (!DR.fits(used, r.src.length)) { notes.full = true; break; }
        used += r.src.length + 400;
        const spec = { src: r.src, alt: f.name }; if (r.ratio > 0) spec.ratio = r.ratio;
        out.push({ kind: 'photo', spec, w: r.ratio > 0 ? photoW(r.ratio) : null });
      }
      if (bad.length) notes.bad = bad;
      return out;
    }
    let importNoted = false;   /* o último importFiles já avisou sozinho (cheio, imagem recusada): quem chamou não precisa repetir um aviso genérico */
    async function importFiles(files, at, only, announce) {
      const all = Array.from(files || []).filter((f) => f && (!only || only(f))), list = all.slice(0, MAX_FILES); if (!list.length) return 0;
      const c = cur(), inFolder = scope === 'pasta' ? curFolder : null, urls = [], notes = {}; importNoted = false;
      const specs = isDraft ? await draftSpecs(list, notes) : await Promise.all(list.map(async (f) => {
        const img = /^image\//.test(f.type) || IMG_RE.test(f.name), ext = (f.name.split('.').pop() || '').toUpperCase();
        if (!img) return { kind: 'doc', spec: { title: f.name, sub: (f.name.indexOf('.') > 0 ? ext + ' · ' : '') + fmtSize(f.size), lines: [], footer: 'Arquivo', tag: fmtSize(f.size) } };
        const src = blobUrl(f); urls.push(src);
        const r = await measureUrl(src), spec = { src, alt: f.name };
        if (r > 0) spec.ratio = Math.round(r * 10000) / 10000;
        return { kind: 'photo', spec, w: r > 0 ? photoW(r) : null };
      }));
      if (dead) { urls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (err) { /* ignora */ } BLOBS.delete(u); }); return 0; }
      if (isDraft && !specs.length && (notes.full || notes.bad)) { flash(notes.full ? FULL_MSG : notes.bad.length === 1 ? 'Não consegui adicionar a imagem ' + notes.bad[0] + '.' : 'Não consegui adicionar ' + notes.bad.length + ' imagens (formato que não abre ou acima do limite).'); importNoted = true; return 0; }
      const its = specs.map((q) => newItem(q.kind, q.spec, q.w ? { w: q.w } : null));
      if (inFolder && !(scope === 'pasta' && curFolder === inFolder)) {
        /* a pessoa saiu da pasta (ou entrou em outra) durante a leitura: as fotos entram nos dados da pasta de origem e montam na próxima vez que ela abrir */
        its.forEach((it) => { it.el = null; it.packed = false; inFolder.items.push(it); });
        if (scope === 'raiz' && inFolder.el && inFolder.el.wsUpdate) inFolder.el.wsUpdate({ itens: inFolder.items.map(stackItem), subtitulo: subtitle(inFolder) });
        changed(); schedMap();
      } else createMany(c, its, at);
      if (notes.full) { flash(FULL_MSG); importNoted = true; }
      else if (notes.bad) { flash(notes.bad.length === 1 ? 'Não consegui adicionar a imagem ' + notes.bad[0] + '.' : 'Não consegui adicionar ' + notes.bad.length + ' imagens (formato que não abre ou acima do limite).'); importNoted = true; }
      else if (all.length > list.length) flash(list.length + ' de ' + all.length + ' adicionados (limite de ' + MAX_FILES + ' por vez)');
      else if (announce) flash(plural(its.length, 'arquivo adicionado', 'arquivos adicionados') + ' ao quadro');
      return its.length;
    }
    const isImgFile = (f) => /^image\//.test(f.type) || IMG_RE.test(f.name);

    /* ════════ Moldura: girar e esticar ════════
       A moldura é uma camada da vista, do tamanho do item na tela e com o mesmo giro dele: a bolinha fica sempre em cima da linha da seleção, no canto
       inferior direito do próprio item. Esticar é livre (largura e altura separadas); Shift, apertado ou solto a qualquer momento do gesto, prende a
       proporção que o item tinha ao começar. O lado oposto ao que se puxa não sai do lugar, mesmo com o item girado. */
    let xf = null;
    const RAIO = { reto: 4, redondo: 32 }, RAD = Math.PI / 180;
    const cssRot = (g) => Math.round((((g + 180) % 360 + 360) % 360 - 180) * 10) / 10;
    function boxOf(i) {
      if (i.n !== 1) return null;
      const it = i.cards[0], f = i.folders[0], o = i.obj;
      if (it) return { k: 'card', q: it, x: it.x, y: it.y, w: it.w, h: it.h, rot: it.rot || 0, pad: 5, rad: (it.corner ? RAIO[it.corner] : it.kind === 'copy' ? 19 : 14) + 5, prop: it.kind === 'cal', min: [60, 40] };
      if (f) return { k: 'folder', q: f, x: f.bx + f.ox, y: f.by + f.oy, w: f.sw, h: f.sw * 20 / 17, rot: f.rot || 0, pad: 7, rad: 31, prop: true, min: [90, 90] };
      const b = objBox(o); return { k: 'obj', q: o, x: b.x + o.dx, y: b.y + o.dy, w: b.width, h: b.height, rot: o.rot || 0, pad: o.p.width / 2 + 6, rad: 8, prop: false, min: [4, 4] };
    }
    function placeFrame(i, wr) {
      const b = !editing && !fedit && !fx && ST.tool === 'select' ? boxOf(i) : null;
      if (!b) { fr.classList.remove('is-on'); return; }
      const c = i.c, vr = c.vp.getBoundingClientRect(), z = c.z, w = (b.w + b.pad * 2) * z, h = (b.h + b.pad * 2) * z;
      fr.style.width = w.toFixed(1) + 'px'; fr.style.height = h.toFixed(1) + 'px';
      fr.style.transform = 'translate(' + (vr.left - wr.left + (b.x - b.pad - c.pan.x) * z).toFixed(1) + 'px,' + (vr.top - wr.top + (b.y - b.pad - c.pan.y) * z).toFixed(1) + 'px) rotate(' + b.rot + 'deg)';
      /* a linha da seleção tem o canto arredondado: a bolinha entra o que o arco entra, para ficar no meio da linha */
      fr.style.setProperty('--in', (Math.min(b.rad * z, w / 2, h / 2) * (1 - Math.SQRT1_2)).toFixed(1) + 'px');
      fr.classList.toggle('is-prop', !!b.prop); fr.classList.toggle('is-tiny', Math.min(w, h) < 40);
      FR_Z.forEach(([k, , , a]) => { const e = $('[data-z="' + k + '"]', fr), g = ((a + b.rot) % 180 + 180) % 180; e.dataset.ang = Math.round(g); e.style.cursor = g < 22.5 || g >= 157.5 ? 'ew-resize' : g < 67.5 ? 'nwse-resize' : g < 112.5 ? 'ns-resize' : 'nesw-resize'; });
      handle.dataset.ang = Math.round(b.rot);
      fr.classList.add('is-on');
    }
    /* estado completo do que a moldura muda, para desfazer */
    function xfSnap(b) {
      const q = b.q;
      if (b.k === 'card') return { x: q.x, y: q.y, w: q.w, h: q.h, ah: q.ah || null, nr: q.nr || null, rot: q.rot || 0 };
      if (b.k === 'folder') return { x: q.bx + q.ox, y: q.by + q.oy, sw: q.sw, rot: q.rot || 0 };
      return { g0: clone(q.g0), pts: q.pts ? clone(q.pts) : null, dx: q.dx, dy: q.dy, rot: q.rot || 0 };
    }
    function xfApply(b, st) {
      const q = b.q;
      if (b.k === 'card') { Object.assign(q, { x: st.x, y: st.y, w: st.w, ah: st.ah, nr: st.nr, rot: st.rot }); rebuild(sceneOf(q), q); }
      else if (b.k === 'folder') { q.sw = st.sw; q.rot = st.rot; putFolder(q, [st.x, st.y]); }
      else { q.g0 = clone(st.g0); q.pts = st.pts ? clone(st.pts) : null; q.dc = null; q.dx = st.dx; q.dy = st.dy; q.rot = st.rot; renderObj(q); updateSelbox(q.sc); }
      refreshProps(true); schedBar(); schedMap();
    }
    /* desenha a caixa nova sem reconstruir a peça (durante o gesto) */
    function xfLive(b, s0, n) {
      const q = b.q;
      if (b.k === 'card') {
        const el = q.el; q.w = Math.round(n.w); q.rot = n.rot;
        if (n.free) { q.ah = Math.round(n.h); if (!q.nr) q.nr = s0.w / s0.h; if (q.kind === 'photo') { el.classList.remove('wc-photo--orig', 'wc-photo--pending'); } freeStyle(q, el); }
        else if (s0.ah) { q.ah = Math.round(s0.ah * n.k); freeStyle(q, el); }
        else if (q.ah) { q.ah = q.nr = null; ['height', 'min-height', '--wc-u'].forEach((p) => el.style.removeProperty(p)); el.classList.remove('is-free'); el.style.aspectRatio = q.fmt && FMT[q.fmt] ? FMT[q.fmt] : q.kind === 'photo' && q.spec.src && q.spec.ratio > 0 ? String(q.spec.ratio) : ''; if (q.kind === 'photo' && q.spec.src && !q.fmt) el.classList.add('wc-photo--orig'); }
        el.style.setProperty('--wc-w', q.w + 'px'); el.style.setProperty('--wc-rot', q.rot + 'deg'); q.h = el.offsetHeight;
        return [q.w, q.h];
      }
      if (b.k === 'folder') { q.sw = Math.round(n.w); q.rot = n.rot; q.el.style.setProperty('--ws-w', q.sw + 'px'); q.el.style.rotate = q.rot ? q.rot + 'deg' : ''; return [q.sw, q.sw * 20 / 17]; }
      q.rot = n.rot;
      const fx0 = (v) => (b.w > 0.5 ? (v - (b.x - s0.dx)) / b.w : null), fy0 = (v) => (b.h > 0.5 ? (v - (b.y - s0.dy)) / b.h : null), X = b.x - s0.dx, Y = b.y - s0.dy;
      if (q.type === 'pencil') { q.pts = s0.pts.map((p) => { const u = fx0(p[0]), v = fy0(p[1]); return [+(X + (u == null ? 0.5 : u) * n.w).toFixed(1), +(Y + (v == null ? 0.5 : v) * n.h).toFixed(1)]; }); q.dc = null; }
      else { const g = s0.g0, m = (v, u, d) => (u == null ? d : u); q.g0 = Object.assign({}, g, { x0: X + m(0, fx0(g.x0), 0) * n.w, x1: X + m(0, fx0(g.x1), 1) * n.w, y0: Y + m(0, fy0(g.y0), 0) * n.h, y1: Y + m(0, fy0(g.y1), 1) * n.h }); }
      return [n.w, n.h];
    }
    function xfPlace(b, x, y) {
      const q = b.q;
      if (b.k === 'card') { q.x = x; q.y = y; q.el.style.left = x + 'px'; q.el.style.top = y + 'px'; }
      else if (b.k === 'folder') { q.bx = x; q.by = y; q.ox = q.oy = 0; q.el.style.left = x + 'px'; q.el.style.top = y + 'px'; q.el.style.translate = 'none'; }
      else { const s0 = xf.s0; q.dx = s0.dx + x - b.x; q.dy = s0.dy + y - b.y; renderObj(q); updateSelbox(q.sc); }
    }
    function xfMove() {
      const g = xf; if (!g) return; const { b, s0, c } = g, wx = (g.px - g.sx) / c.z, wy = (g.py - g.sy) / c.z;
      if (!g.moved) { if (Math.hypot(g.px - g.sx, g.py - g.sy) < 3) return; g.moved = true; win.classList.add('is-xf'); bar.classList.remove('is-on'); }
      let rot = b.rot, label;
      if (g.z === 'rot') {
        const vr = c.vp.getBoundingClientRect(), cx = vr.left + (b.x + b.w / 2 - c.pan.x) * c.z, cy = vr.top + (b.y + b.h / 2 - c.pan.y) * c.z;
        rot = b.rot + (Math.atan2(g.py - cy, g.px - cx) - Math.atan2(g.sy - cy, g.sx - cx)) / RAD;
        if (g.shift) rot = Math.round(rot / 15) * 15; else if (Math.abs(rot - Math.round(rot / 90) * 90) < 2) rot = Math.round(rot / 90) * 90;   /* perto do reto, encaixa */
        rot = cssRot(rot); xfLive(b, s0, { w: b.w, h: b.h, rot, free: b.k === 'card' && !!s0.ah, k: 1 }); xfPlace(b, b.x, b.y); label = String(rot).replace('.', ',') + '°';
      } else {
        const zn = FR_Z.find((q) => q[0] === g.z), sx = zn[1], sy = zn[2], cs = Math.cos(rot * RAD), sn = Math.sin(rot * RAD), prop = b.prop || g.shift;
        let w = b.w + sx * (wx * cs + wy * sn), h = b.h + sy * (-wx * sn + wy * cs), k = 1;
        if (prop) { k = sx && sy ? (w * b.w + h * b.h) / (b.w * b.w + b.h * b.h || 1) : sx ? w / (b.w || 1) : h / (b.h || 1); k = clamp(k, Math.max(b.min[0] / Math.max(1, b.w), Math.min(1, b.min[1] / Math.max(1, b.h))), 2400 / Math.max(b.w, b.h, 1)); w = b.w * k; h = b.h * k; }
        else { w = clamp(w, Math.min(b.w, b.min[0]), 2400); h = clamp(h, Math.min(b.h, b.min[1]), 2400); }
        const real = xfLive(b, s0, { w, h, rot, free: !prop, k });
        const ox = sx * (real[0] - b.w) / 2, oy = sy * (real[1] - b.h) / 2, mx = b.x + b.w / 2 + ox * cs - oy * sn, my = b.y + b.h / 2 + ox * sn + oy * cs;
        xfPlace(b, mx - real[0] / 2, my - real[1] / 2); label = Math.round(real[0]) + ' × ' + Math.round(real[1]);
      }
      c.touch(); schedMap(); placeFrame(selInfo(), win.getBoundingClientRect());
      const fb = fr.getBoundingClientRect(), wr = win.getBoundingClientRect();
      val0.textContent = label; val0.classList.add('is-on'); val0.style.transform = 'translate(' + ((fb.left + fb.right) / 2 - wr.left).toFixed(1) + 'px,' + Math.min(wr.height - 40, fb.bottom - wr.top + 14).toFixed(1) + 'px) translateX(-50%)';
      fr.dataset.live = g.z === 'rot' ? 'rot' : (b.prop || g.shift) ? 'prop' : 'free';
      if (g.z === 'rot' && g.shift) fr.dataset.curBadge = Math.round(rot) + '°'; else delete fr.dataset.curBadge;
    }
    function xfStart(e) {
      const zEl = e.target.closest('[data-z]'), z = zEl ? zEl.dataset.z : e.target.closest('.bf-handle') ? 'rot' : null, i = selInfo(), b = z && !e.button ? boxOf(i) : null; if (!b || xf) return;
      e.preventDefault(); e.stopPropagation(); if (editing) commitEdit(); if (fedit) commitFolderEdit(); closeMoveMenu();
      xf = { z, b, s0: xfSnap(b), c: i.c, sx: e.clientX, sy: e.clientY, px: e.clientX, py: e.clientY, shift: e.shiftKey, moved: false, id: e.pointerId, el: zEl || handle };
      try { xf.el.setPointerCapture(e.pointerId); } catch (x) { /* ignora */ }
    }
    function xfEnd(cancel) {
      const g = xf; if (!g) return; xf = null; win.classList.remove('is-xf'); val0.classList.remove('is-on'); delete fr.dataset.live; delete fr.dataset.curBadge;
      if (g.moved) {
        const after = xfSnap(g.b), same = JSON.stringify(after) === JSON.stringify(g.s0);
        if (cancel) xfApply(g.b, g.s0);
        else if (!same) { xfApply(g.b, after); pushCmd({ undo: () => xfApply(g.b, g.s0), redo: () => xfApply(g.b, after) }); say('PUT /api/projects/:id/board · ' + (g.z === 'rot' ? 'girar ' : 'tamanho de ') + g.b.q.id, 'prop'); }
      }
      schedBar();
    }
    fr.addEventListener('pointerdown', xfStart);
    fr.addEventListener('pointermove', (e) => { if (!xf || e.pointerId !== xf.id) return; xf.px = e.clientX; xf.py = e.clientY; xf.shift = e.shiftKey; xfMove(); });
    fr.addEventListener('pointerup', (e) => { if (xf && e.pointerId === xf.id) xfEnd(); }); fr.addEventListener('pointercancel', () => xfEnd(true));
    /* Shift no meio do gesto troca na hora, sem esperar o mouse andar; Esc desiste */
    ['keydown', 'keyup'].forEach((t) => onDoc(t, (e) => { if (!xf) return; if (e.key === 'Shift') { xf.shift = t === 'keydown'; xfMove(); } else if (e.key === 'Escape' && t === 'keydown') { e.preventDefault(); e.stopPropagation(); xfEnd(true); } }, true));
    /* a roda sobre a moldura continua movendo o quadro */
    fr.addEventListener('wheel', (e) => { e.preventDefault(); cur().vp.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false });
    const xfCmd = (b, fn) => { const s0 = xfSnap(b); fn(); const s1 = xfSnap(b); if (JSON.stringify(s0) === JSON.stringify(s1)) return; xfApply(b, s1); pushCmd({ undo: () => xfApply(b, s0), redo: () => xfApply(b, s1) }); };
    handle.addEventListener('dblclick', (e) => { e.stopPropagation(); const b = boxOf(selInfo()); if (b) xfCmd(b, () => { b.q.rot = 0; }); });
    handle.addEventListener('keydown', (e) => {
      const b = boxOf(selInfo()); if (!b || !e.key.startsWith('Arrow')) return; e.preventDefault(); e.stopPropagation();
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { xfCmd(b, () => { b.q.rot = cssRot((b.q.rot || 0) + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 15 : 1)); }); return; }
      const k = 1 + (e.key === 'ArrowDown' ? 1 : -1) * (e.shiftKey ? 0.2 : 0.05);
      if (b.k === 'card') xfCmd(b, () => { b.q.w = Math.round(clamp(b.w * k, 60, 2400)); if (b.q.ah) b.q.ah = Math.round(b.q.ah * b.q.w / b.w); });
      else if (b.k === 'folder') xfCmd(b, () => { b.q.sw = Math.round(clamp(b.w * k, 90, 1200)); });
    });

    /* seleção, dica, minimapa, vista */
    function sync(live) {
      const i = selInfo();
      if (editing && !(i.cards.length === 1 && i.cards[0] === editing.it)) commitEdit();
      if (fedit && !(i.folders.length === 1 && i.folders[0] === fedit.f)) commitFolderEdit();
      schedBar(); refreshProps(); recompute('sync'); if (!live) emitSel();
    }
    function updateHint() {
      const hide1 = R.count() > 0 || R.objs.length > 0, hide2 = !(scope === 'pasta' && S.items.length === 0 && S.objs.length === 0);
      if (hint.hidden !== hide1) hint.hidden = hide1;
      if (subhint.hidden !== hide2) subhint.hidden = hide2;
    }
    function changed() { packAuto = false; updateHint(); recompute('sync'); emitSel(); saveSoon(); }
    /* minimapa: uma tela (canvas) para os itens e um só elemento para a janela de vista; só redesenha quando o quadro ou a vista mudam */
    let mraf = 0, mapT = null, mapDrag = false, mvW = '', mvH = '';
    const MW = 168, MH = 104, mcv = mk('canvas', 'bf-map__c'), mview = mk('i', 'is-view'); mcv.setAttribute('aria-hidden', 'true'); map.appendChild(mcv); map.appendChild(mview);
    const mg = mcv.getContext('2d');
    /* o canvas não resolve 'currentColor' de forma confiável (saía preto no tema escuro): lê a cor do elemento e refaz quando o tema muda */
    let mapInk = ''; const inkNow = () => mapInk || (mapInk = getComputedStyle(mcv).color || '#8f8f96');
    { const re = () => { mapInk = ''; if (!dead) schedMap(); };
      const mo = new MutationObserver(re); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null; if (mq && mq.addEventListener) mq.addEventListener('change', re);
      offs.push(() => { mo.disconnect(); if (mq && mq.removeEventListener) mq.removeEventListener('change', re); }); }
    const schedMap = () => { saveSoon(); schedDots(); if (!mraf) mraf = requestAnimationFrame(renderMap); };
    function renderMap() {
      mraf = 0; if (dead) return;
      const show = !!(!semMapa && scope === 'raiz' && (R.count() || R.objs.length)); if (map.hidden === show) map.hidden = !show; if (!show) return;
      const v = R.vpSize();
      if (!(mapDrag && mapT)) {   /* durante o arrasto no minimapa a escala fica congelada: o ponto sob o cursor não foge */
        const bb = R.cbounds() || { l: R.pan.x, t: R.pan.y, r: R.pan.x + v.w, b: R.pan.y + v.h };
        const l = Math.min(bb.l, R.pan.x), t = Math.min(bb.t, R.pan.y), r = Math.max(bb.r, R.pan.x + v.w), b = Math.max(bb.b, R.pan.y + v.h);
        const pad = 8, k = Math.min((MW - pad * 2) / (r - l), (MH - pad * 2) / (b - t));
        mapT = { l, t, k, ox: (MW - (r - l) * k) / 2, oy: (MH - (b - t) * k) / 2 };
      }
      const { l, t, k, ox, oy } = mapT, dpr = Math.min(2, window.devicePixelRatio || 1), cw = Math.round(MW * dpr);
      if (mcv.width !== cw) { mcv.width = cw; mcv.height = Math.round(MH * dpr); }
      mg.setTransform(dpr, 0, 0, dpr, 0, 0); mg.clearRect(0, 0, MW, MH); mg.fillStyle = inkNow(); mg.globalAlpha = 0.7;
      const box = (x, y, w, h) => mg.fillRect(ox + (x - l) * k, oy + (y - t) * k, Math.max(2, w * k), Math.max(2, h * k));
      R.items.forEach((q) => { if (q.el) box(q.x, q.y, q.w, q.h); });
      R.folders.forEach((f) => box(f.bx + f.ox, f.by + f.oy, f.sw, f.sw * 20 / 17));
      R.objs.forEach((o) => { const g = objBox(o); box(g.x + o.dx, g.y + o.dy, g.width, g.height); });
      mview.style.transform = 'translate(' + (ox + (R.pan.x - l) * k).toFixed(1) + 'px,' + (oy + (R.pan.y - t) * k).toFixed(1) + 'px)';
      const mw = Math.max(2, v.w * k).toFixed(1) + 'px', mh = Math.max(2, v.h * k).toFixed(1) + 'px';
      if (mw !== mvW) { mvW = mw; mview.style.width = mw; } if (mh !== mvH) { mvH = mh; mview.style.height = mh; }   /* tamanho só muda com o zoom: no pan fica intacto (sem refazer layout) */
    }
    /* clicar ou arrastar no minimapa centra a vista no ponto (sem voo: acompanha o cursor) */
    const mapTo = (e) => {
      if (!mapT) return; const r = map.getBoundingClientRect(), v = R.vpSize();
      R.setPan((e.clientX - r.left - mapT.ox) / mapT.k + mapT.l - v.w / 2, (e.clientY - r.top - mapT.oy) / mapT.k + mapT.t - v.h / 2);
    };
    const mapEnd = () => { if (!mapDrag) return; mapDrag = false; map.classList.remove('is-drag'); schedMap(); };
    map.addEventListener('pointerdown', (e) => { if (e.button || !mapT || scope !== 'raiz') return; e.preventDefault(); mapDrag = true; map.classList.add('is-drag'); try { map.setPointerCapture(e.pointerId); } catch (x) { /* ignora */ } mapTo(e); });
    map.addEventListener('pointermove', (e) => { if (mapDrag) mapTo(e); });
    map.addEventListener('pointerup', mapEnd); map.addEventListener('pointercancel', mapEnd); map.addEventListener('lostpointercapture', mapEnd);
    let zTxt = '', zBtn = null;
    function viewUI() {
      const z = cur().z, t = Math.round(z * 100) + '%';
      if (t !== zTxt) { zTxt = t; (zBtn || (zBtn = $('[data-z="reset"]', viewEl))).textContent = t; }   /* só escreve quando muda: não suja o layout a cada quadro do pan */
      const far = z < 0.45 ? 1 : 0; if (far !== dgf.far) { dgf.far = far; dgSync(); }   /* tão longe que os pontos da prévia não se distinguem */
    }
    viewEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-z]'); if (!b) return; const z = b.dataset.z, c = cur();
      if (z === 'undo') undo(); else if (z === 'redo') redo();
      else if (z === 'in') c.zoomAt(1.25, null, null, true); else if (z === 'out') c.zoomAt(0.8, null, null, true);
      else if (z === 'reset') c.zoomAt(1 / c.z, null, null, true); else if (z === 'fit') c.fit();
    });

    /* eventos das pilhas (kit board-stacks) */
    world.addEventListener('ws-open', (e) => { fanOpen = true; schedBar(); say('ws-open · ' + e.detail.id); recompute('abrir leque'); });
    world.addEventListener('ws-close', () => { fanOpen = false; schedBar(); recompute('fechar leque'); });
    /* a pilha guarda o deslocamento dela por dentro (translate); para mover por fora (desfazer, restaurar, setas) a peça é recriada já no
       lugar, com a posição absoluta em bx/by e deslocamento zero: assim o próximo arrasto parte do ponto certo */
    function putFolder(f, p) {
      const old = f.el, sel = old.classList.contains('is-selected'), foc = document.activeElement === old;
      f.bx = p[0]; f.by = p[1]; f.ox = 0; f.oy = 0;
      const el = stackFor(f); if (sel) el.classList.add('is-selected');
      world.replaceChild(el, old); f.el = el; R.touch(); schedBar(); schedMap();
      if (foc) el.focus({ preventScroll: true });
    }
    world.addEventListener('ws-move', (e) => {
      const f = folderById(e.detail.id); if (!f) return; const a = [f.bx + f.ox, f.by + f.oy]; f.ox = e.detail.x; f.oy = e.detail.y; const b = [f.bx + f.ox, f.by + f.oy]; say('ws-move · ' + e.detail.id);
      R.touch(); if (a[0] !== b[0] || a[1] !== b[1]) pushCmd({ undo: () => putFolder(f, a), redo: () => putFolder(f, b) }); schedBar(); schedMap();
    });
    /* ações da pasta aberta: valem para ela, sem precisar selecionar antes */
    world.addEventListener('ws-act', (e) => {
      const f = folderById(e.detail.id), a = e.detail.acao; if (!f) return; if (editing) commitEdit(); fanOpen = false;
      R.clear(); f.el.classList.add('is-selected'); sync();
      if (a === 'rename') enterFolderEdit(f); else if (a === 'ungroup') ungroupFolder(f); else if (a === 'dup') dupSel(); else if (a === 'del') deleteSel();
    });
    world.addEventListener('ws-drag', () => bar.classList.remove('is-on'));
    /* arrastar um arquivo da pasta aberta: solto no quadro, fica onde foi solto; solto em outra pasta, muda de pasta. A pasta continua aberta para tirar mais. */
    const pastaEm = (x, y, menos) => R.folders.find((g) => { if (g === menos || !g.el) return false; const r = g.el.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }) || null;
    let foraAlvo = null;
    onDoc('ws-out-move', (e) => {
      const d = e.detail, g = d.x == null ? null : pastaEm(d.x, d.y, folderById(curStackId() || '')); if (g === foraAlvo) return;
      if (foraAlvo) foraAlvo.el.wsDrop(false); foraAlvo = g; if (g) g.el.wsDrop(true, 1);
    });
    onDoc('ws-out', (e) => {
      const f = folderById(curStackId() || ''), q = f && f.items.find((x) => x.id === e.detail.item.id); if (!q) return;
      const prox = e.detail.el.nextElementSibling || e.detail.el.previousElementSibling; e.detail.el.remove();
      const x = e.detail.x, y = e.detail.y; const wr = win.getBoundingClientRect(), visto = x != null && x >= wr.left + leftInset() && x <= wr.right && y >= wr.top && y <= wr.bottom;   /* solto em cima do chat ou fora do quadro: vai para um lugar livre à vista */
      moveOut(f, [q], x == null ? null : pastaEm(x, y, f), visto ? wpt({ clientX: x, clientY: y }, R) : null);
      const b = prox && prox.querySelector('.ws-fanitem__open'); if (f.items.length && b) b.focus({ preventScroll: true }); else if (!f.items.length) WStacks.closeAll();
    });
    /* ════════ Botão direito ════════
       No vazio: colar, selecionar, criar, vista. Num item: seleciona (se ainda não estava na seleção) e mostra o que dá para fazer com ele. */
    let semMapa = false; try { semMapa = localStorage.getItem('armes-quadro-mapa') === '0'; } catch (e) { /* ignora */ }
    /* ordem de desenho: quem vem depois na lista fica por cima */
    function ordem(c, its, frente) {
      const antes = c.items.slice(), resto = antes.filter((q) => its.indexOf(q) < 0), depois = frente ? resto.concat(its) : its.concat(resto);
      const por = (l) => { c.items.length = 0; l.forEach((q) => { c.items.push(q); }); l.forEach((q) => { if (q.el && q.el.parentNode === c.world) c.world.appendChild(q.el); }); saveSoon(); schedMap(); };
      if (depois.every((q, k) => q === antes[k])) return;
      por(depois); pushCmd({ undo: () => por(antes), redo: () => por(depois) });
    }
    function girar(i, fn) { const b = boxOf(i); if (b) xfCmd(b, () => { b.q.rot = cssRot(fn(b.q.rot || 0)); }); }
    async function enviarPara(d, i) {
      const src = srcOf(i); if (editing) commitEdit();
      try { const r = await ArmesQuadros.enviar(src, d.id); if (!dead) avisoIr(plural(r.n, 'item copiado', 'itens copiados') + ' para ' + d.nome, d.id); }
      catch (e) { if (!dead) flash(e.message || 'Não consegui copiar.'); }
    }
    function avisoIr(t, id) { if (window.Hz && Hz.toast) Hz.toast('<span>' + esc(t) + '</span> <a class="toast__a" href="' + ArmesQuadros.link(id) + '">Abrir quadro</a>'); else flash(t); }
    function menuVazio(e) {
      const c = cur(), p = wpt(e, c), nota = ST.v.note.color, imp = (id) => () => $('[data-id="' + id + '"]').click();
      const cria = [
        { label: 'Post-it', icon: 'note', key: 'N', run: () => createAt(c, newItem('note', { color: nota, title: 'Nota', lines: [] }), p[0], p[1], true) },
        { label: 'Texto', icon: 'text', key: 'T', run: () => createAt(c, newItem('text', { name: 'Texto novo', paragraphs: ['Texto novo'] }), p[0], p[1], true) },
        { label: 'Anotação', icon: 'file', key: 'A', run: createPage },
        scope === 'raiz' && { label: 'Pasta', icon: 'folder', run: newFolderCmd },
        { label: 'Calendário', icon: 'calendar', run: createCal }, '-',
        { label: 'Imagem…', icon: 'image', run: imp('bt-f-image') }, { label: 'Arquivo…', icon: 'attach', run: imp('bt-f-file') }, { label: 'Link…', icon: 'link', run: openLink },
      ];
      return [
        { label: 'Colar', icon: 'copy', key: 'Ctrl+V', off: !CLIP, run: () => pasteClip(p) },
        { label: 'Selecionar tudo', icon: 'fit', key: 'Ctrl+A', off: !c.items.length, run: () => c.selectAll() }, '-',
        { label: 'Criar', icon: 'plus', sub: cria }, '-',
        { label: 'Desfazer', icon: 'undo', key: 'Ctrl+Z', off: !hist.u.length, run: undo }, { label: 'Refazer', icon: 'redo', key: 'Ctrl+Y', off: !hist.r.length, run: redo }, '-',
        { label: 'Enquadrar tudo', icon: 'expand', key: '1', off: !c.items.length && !c.folders.length && !c.objs.length, run: () => c.fit() },
        { label: 'Tamanho real', icon: 'zoom-in', key: '0', run: () => c.zoomAt(1 / c.z, null, null, true) },
        scope === 'raiz' && { label: 'Minimapa', icon: 'layout', on: !semMapa, run: () => { semMapa = !semMapa; try { localStorage.setItem('armes-quadro-mapa', semMapa ? '0' : '1'); } catch (x) { /* ignora */ } schedMap(); layoutDock(); } },
        scope === 'pasta' && { label: 'Voltar ao quadro', icon: 'arrow-up-right', key: 'Esc', run: () => leaveFolder() },
      ];
    }
    function menuItem() {
      const i = selInfo(), g1 = barCfg(i), it = i.n === 1 ? i.cards[0] : null, f = i.n === 1 ? i.folders[0] : null, c = i.c, clica = (a) => () => { const b = $('[data-a="' + a + '"]', bar); if (b) b.click(); };
      const cor = (it && ITEM_PROPS[it.kind].indexOf('color') > -1) || f || i.obj, bx = boxOf(i), livres = R.folders.filter((x) => x !== curFolder), dest = window.ArmesQuadros ? ArmesQuadros.destinos(projectId) : [];
      const abre = it && (it.kind === 'diagram' || it.kind === 'cal');
      return [
        abre && { label: 'Abrir', icon: 'expand', key: 'Enter', run: () => (it.kind === 'cal' ? openCal(it) : openDiagram(it)) },
        f && { label: 'Abrir a pasta', icon: 'folder', key: 'Enter', run: () => enterFolder(f) },
        it && !abre && { label: it.kind === 'photo' ? 'Ver e renomear' : 'Editar', icon: it.kind === 'photo' ? 'expand' : 'pencil', key: 'Enter', run: () => editItem(it) },
        f && { label: 'Renomear', icon: 'text', key: 'F2', run: () => enterFolderEdit(f) },
        g1.link && { label: 'Abrir o link', icon: 'arrow-up-right', run: () => openUrl(it) },
        i.n > 1 && g1.view && { label: 'Ver em grade', icon: 'layout', run: () => openGrid(i.cards) }, '-',
        { label: 'Recortar', icon: 'minus', key: 'Ctrl+X', run: () => copySel(true) }, { label: 'Copiar', icon: 'copy', key: 'Ctrl+C', run: () => copySel() }, { label: 'Duplicar', icon: 'plus', key: 'Ctrl+D', run: dupSel }, '-',
        cor && i.n === 1 && { label: 'Cor', icon: 'color', sub: COLORS.map((k) => ({ label: CNAME[k], dot: cv(k), on: val('color') === k, run: () => setVal('color', k) })) },
        bx && { label: 'Girar', icon: 'retry', sub: [{ label: 'Endireitar', off: !bx.rot, run: () => girar(i, () => 0) }, { label: '90° para a direita', run: () => girar(i, (r) => r + 90) }, { label: '90° para a esquerda', run: () => girar(i, (r) => r - 90) }] },
        it && it.ah && { label: 'Voltar ao formato original', icon: 'corner-radius', run: () => setVal('format', 'auto') },
        i.cards.length > 0 && { label: 'Trazer para a frente', icon: 'chevron-up', run: () => ordem(c, i.cards, true) }, i.cards.length > 0 && { label: 'Enviar para trás', icon: 'chevron-down', run: () => ordem(c, i.cards, false) }, '-',
        i.cards.length > 0 && scope === 'raiz' && { label: 'Guardar em', icon: 'folder', sub: [{ label: 'Nova pasta', icon: 'plus', run: () => folderFromSelection(i.cards) }, '-'].concat(livres.map((x) => ({ label: x.titulo, icon: 'folder', run: () => intoFolder(c, x, i.cards, null, null, 'mover') }))) },
        i.cards.length > 0 && scope === 'pasta' && { label: 'Tirar da pasta', icon: 'arrow-up-right', run: () => moveOut(curFolder, i.cards, null) },
        g1.ungroup && { label: 'Soltar os itens', icon: 'layout', run: () => ungroupFolder(f) },
        dest.length > 0 && { label: 'Copiar para o quadro de', icon: 'send', sub: dest.map((d) => ({ label: d.nome, icon: d.rascunho ? 'pencil' : 'layout', run: () => enviarPara(d, i) })) }, '-',
        { label: 'Apagar', icon: 'trash', key: 'Delete', danger: true, run: deleteSel },
      ];
    }
    [R, S].forEach((c) => c.vp.addEventListener('contextmenu', (e) => {
      if (e.target.closest('[contenteditable="true"], input') || !window.ArmesMenu || c !== cur() || drag || xf || fx || pageEd) return;
      e.preventDefault(); e.stopPropagation(); if (editing) commitEdit(); if (ST.tool !== 'select') setTool('select', true);
      WStacks.closeAll(); closeTransient(); closeMoveMenu();
      const el = e.target.closest('.wc-card, .ws-stack'), g = !el && e.target.closest('.bt-obj'), o = g && c.objs.find((q) => q.g === g), it = el && el.classList.contains('wc-card') ? c.byEl(el) : null, f = el && !it ? R.folders.find((q) => q.el === el) : null;
      if (o) { if (c.selObj !== o) { c.clear(); selectObj(c, o); } }
      else if (it || f) { if (!el.classList.contains('is-selected')) { c.clear(); if (f) el.classList.add('is-selected'); else WCards.select(el, true); } }
      else c.clear();
      sync(); ArmesMenu.open({ x: e.clientX, y: e.clientY, label: 'Ações do quadro', items: o || it || f ? menuItem() : menuVazio(e), back: el || c.vp });
    }));
    world.addEventListener('ws-enter', (e) => { const f = folderById(e.detail.id); say('ws-enter · ' + e.detail.id); if (f) enterFolder(f); });
    onDoc('ws-item', (e) => {
      const f = folderById(curStackId() || '');
      say('ws-item · ' + (e.detail.item.titulo || ''));
      if (f) { const k = f.items.findIndex((q) => q.id === e.detail.item.id); WStacks.closeAll(); enterFolder(f, k > -1 ? k : null); }
    });
    const curStackId = () => { const s = $('.ws-stack.is-open', world); return s && s.dataset.id; };

    /* entrar e voltar */
    function enterFolder(f, focusIdx) {
      if (scope === 'pasta') return;
      if (pendingLeave) pendingLeave();
      if (editing) commitEdit(); if (fedit) commitFolderEdit();
      WStacks.closeAll(); fanOpen = false; closeMenu(); closeLink(); closeMoveMenu(); R.clear(); histUse({ u: [], r: [] });
      scopeSwitching = true; bar.classList.remove('is-on'); fr.classList.remove('is-on');
      scope = 'pasta'; curFolder = f; S.items = f.items; S.folders = []; S.objs = []; $$('.wc-card', S.world).forEach((n) => { killEl(n); n.remove(); }); $$('.bt-obj', S.draw).forEach((n) => n.remove()); S.selObj = null; S.setView(0, 0, 1);
      sub.hidden = false; subhint.hidden = true;
      const sr = sub.getBoundingClientRect(), er = f.el.getBoundingClientRect();
      sub.style.transformOrigin = (er.left + er.width / 2 - sr.left) + 'px ' + (er.top + er.height / 2 - sr.top) + 'px';
      const fresh = S.items.every((i) => !i.packed);
      S.items.filter((i) => i.packed || fresh).forEach((it) => { it.el = null; S.mount(it, { keep: true }); });
      if (fresh) S.pack(); else S.items.filter((i) => !i.packed).forEach((it) => { it.el = null; S.mount(it, {}); it.packed = true; });
      (f.objs || []).forEach((so) => loadObj(S, so));
      packAuto = fresh;   /* arranjo automático: se uma foto carregar e mudar de altura, o arranjo é refeito uma vez */
      requestAnimationFrame(() => { sub.classList.add('is-in'); vp.classList.add('is-behind'); });
      if (focusIdx != null && S.items[focusIdx]) WCards.select(S.items[focusIdx].el, true);
      scopeSwitching = false; crumbsUpdate(); updateHint(); sync(); viewUI(); schedMap();
      say('GET /api/projects/:id/board?pasta=' + f.codigo, 'prop');
      subvp.focus({ preventScroll: true });
    }
    function leaveFolder(quick) {
      if (scope !== 'pasta') return;
      if (editing) commitEdit(); if (fedit) commitFolderEdit();
      if (packT) { unlater(packT); packT = 0; if (packAuto) S.pack(); }   /* alturas que chegaram agora entram no arranjo antes de sair */
      packAuto = false;
      const f = curFolder; f.objs = S.objs.map(serObj); scope = 'raiz'; curFolder = null; histUse(histRoot);
      sub.classList.remove('is-in'); vp.classList.remove('is-behind');
      S.clear(); closeMoveMenu(); bar.classList.remove('is-on'); fr.classList.remove('is-on');
      const done = () => {
        pendingLeave = null; sub.hidden = true; $$('.wc-card', S.world).forEach((n) => { killEl(n); n.remove(); }); $$('.bt-obj', S.draw).forEach((n) => n.remove()); S.objs = []; S.items = []; f.items.forEach((it) => { it.el = null; });
        f.el.wsUpdate({ itens: f.items.map(stackItem), subtitulo: subtitle(f) }); changed();
      };
      pendingLeave = done;
      if (quick) done(); else wait(() => { if (pendingLeave === done) done(); }, 220);
      crumbsUpdate(); updateHint(); sync(); viewUI(); schedMap();
      say('Voltar para o quadro', 'mock');
      vp.focus({ preventScroll: true });
    }
    crBack.addEventListener('click', () => leaveFolder());
    $('[data-id="cr-cur"]').addEventListener('click', (e) => {
      const f = curFolder, b = e.currentTarget; if (!f || b.hidden) return; b.hidden = true;
      nameField(crumbs, f.titulo, 'Nome da pasta', (v) => nameFolder(f, { titulo: f.titulo, codigo: f.codigo }, { titulo: v, codigo: f.codigo }), () => { b.hidden = false; });
    });
    $('[data-id="cr-root"]').addEventListener('click', () => { if (scope === 'pasta') leaveFolder(); });
    function crumbsUpdate() {
      const inF = scope === 'pasta'; crumbs.hidden = !inF;
      if (inF) { $('[data-id="cr-cur"]').textContent = curFolder.titulo; crBack.setAttribute('aria-label', 'Voltar para o quadro'); }
      /* não existe pasta dentro de pasta: dentro de uma pasta o botão Pasta fica desativado (e some das ações da seleção) */
      const fb = $('[data-act="folder"]', central); if (fb) { fb.disabled = inF; fb.setAttribute('aria-label', inF ? 'Adicionar pasta (indisponível dentro de uma pasta)' : 'Adicionar pasta'); }
    }

    /* link (motor buraco negro) */
    const lfEl = $('[data-id="bt-lf"]'), linkBtn = $('[data-act="link"]', central);
    const lf = ArmesBlackhole.linkField(lfEl, { onSubmit: (href, host) => { const it = newItem('copy', { label: host, sub: 'Link', url: href }); createAt(cur(), it); closeLink(); } });
    /* endereço de um link: o guardado ou, em links antigos (só tinham o nome do site), o próprio nome quando ele é um endereço */
    function linkOf(it) { const s = (it && it.spec) || {}, u = ArmesBlackhole.parseLink(s.url || s.label); return u ? u.href : ''; }
    function openUrl(it) { const u = linkOf(it); if (u) window.open(u, '_blank', 'noopener'); else flash('Este link não tem um endereço.'); }
    function openLink() {
      closeMenu();
      const sr = stage.getBoundingClientRect(), r = linkBtn.getBoundingClientRect(), cr = central.getBoundingClientRect(), w = 300;
      lfEl.style.left = Math.max(16, Math.min(r.left - sr.left + r.width / 2 - w / 2 - 60, sr.width - w - 170)) + 'px'; lfEl.style.top = (cr.top - sr.top - 52 - 16) + 'px';
      lfEl.classList.add('is-on'); linkBtn.setAttribute('aria-expanded', 'true'); lf.input.focus();
    }
    function closeLink() {
      if (!lfEl.classList.contains('is-on')) return;
      lfEl.classList.remove('is-on'); linkBtn.setAttribute('aria-expanded', 'false'); lf.reset();
    }
    function closeTransient() { WStacks.closeAll(); fanOpen = false; closeMoveMenu(); }

    /* teclado: atalhos das ferramentas, histórico, duplicar, Delete, F2, Esc */
    onDoc('keydown', (e) => {
      if (!e.target.closest) return;
      if (!win.offsetParent && !win.getClientRects().length) return;
      /* só age quando o foco está neste quadro, no corpo da página ou no corpo do projeto (#main, que recebe o foco ao abrir a tela): chat e modais não disparam atalhos.
         Ctrl+A vale também com o foco numa peça do topo do app (botão de modo, voltar...): seleciona os itens do quadro, nunca o texto do app. */
      const own = win.contains(e.target) || e.target === document.body || e.target === hostBody();
      if (!own) {
        if (!((e.ctrlKey || e.metaKey) && !e.altKey && (e.key || '').toLowerCase() === 'a')) return;
        if (isTyping(e.target) || e.target.closest('.fl, .gchat, [role="dialog"], [role="menu"], [aria-modal="true"], dialog') || document.querySelector('.dge-modal, .ws-layer')) return;
      }
      if (fx || pageEd) { if (e.key === 'Escape' && fx && !pageEd) { e.preventDefault(); closeFx(); } return; }
      const tag = (e.target.tagName || '').toLowerCase(), typing = tag === 'input' || tag === 'textarea' || e.target.isContentEditable;
      if (e.key === 'Escape') {
        if (lfEl.classList.contains('is-on')) { closeLink(); linkBtn.focus(); }
        else if (openState) { const b = pbs[menuProp]; closeMenu(); if (menu.contains(document.activeElement)) b.focus(); }
        else if (scope === 'pasta' && !typing && !editing && !fedit && !pageEd) leaveFolder();
        else if (cur().selected().length || cur().selFolders().length || cur().selObj) { cur().clear(); sync(); }
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && !typing) {
        const k = e.key.toLowerCase();
        if (k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
        if (k === 'y') { e.preventDefault(); redo(); return; }
        if (k === 'd') { e.preventDefault(); dupSel(); return; }
        if (k === 'a') { e.preventDefault(); if (editing) commitEdit(); if (fedit) commitFolderEdit(); cur().selectAll(); return; }
        if (k === 'c' || k === 'x') { if (selInfo().n && !e.target.closest('button, [role="menuitem"]')) { e.preventDefault(); copySel(k === 'x'); } return; }
        if (k === '=' || k === '+') { e.preventDefault(); cur().zoomAt(1.25, null, null, true); return; }
        if (k === '-' || k === '_') { e.preventDefault(); cur().zoomAt(0.8, null, null, true); return; }
        if (k === '0') { e.preventDefault(); cur().zoomAt(1 / cur().z, null, null, true); return; }
      }
      if (typing || mod || e.altKey) return;
      if (e.key === '+' || e.key === '=') { e.preventDefault(); cur().zoomAt(1.25, null, null, true); return; }
      if (e.key === '-' || e.key === '_') { e.preventDefault(); cur().zoomAt(0.8, null, null, true); return; }
      if (e.key === '0') { e.preventDefault(); cur().zoomAt(1 / cur().z, null, null, true); return; }
      if (e.key === '1' || e.key === '!') { e.preventDefault(); cur().fit(); return; }
      if (e.key === 'F2') { const i = selInfo(); if (i.n === 1) { e.preventDefault(); if (i.cards[0]) editItem(i.cards[0]); else if (i.folders[0]) enterFolderEdit(i.folders[0]); } return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selInfo().n && !e.target.closest('button, [role="menuitem"]')) { e.preventDefault(); deleteSel(); return; }
      if (e.key.toLowerCase() === 'a' && !e.shiftKey) { e.preventDefault(); createPage(); return; }
      const b = $$('.bt-btn[data-key]', central).find((x) => x.dataset.key === e.key.toLowerCase());
      if (b) { e.preventDefault(); setTool(b.dataset.tool); }
    });
    /* Espaço (segurado) vira a mão; setas movem a seleção (Shift: passo maior) ou, sem seleção, a vista.
       Fase de captura: age antes de o item focado tratar Espaço e setas por conta própria (ele só moveria a si mesmo, sem histórico). */
    const isTyping = (t) => { const tag = (t.tagName || '').toLowerCase(); return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable; };
    const onSurface = (t) => t === document.body || t === hostBody() || t === vp || t === subvp || t === win || !!(t.closest && t.closest('.bf-world .wc-card, .bf-world .bt-obj'));
    const NUDGE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    let nudgeLast = null;
    function nudge(dx, dy) {
      const i = selInfo(); if (!i.n) return false;
      const c = i.c, cards = i.cards, fs = i.folders, ob = i.obj, now = performance.now();
      const key = cards.map((q) => q.id).concat(fs.map((f) => f.id), ob ? [ob.id] : []).join();
      const snap = () => ({ cards: cards.map((q) => [q, q.x, q.y]), fs: fs.map((f) => [f, f.bx + f.ox, f.by + f.oy]), ob: ob ? [ob.dx, ob.dy] : null });
      const put = (s) => { setPos(s.cards); s.fs.forEach(([f, x, y]) => putFolder(f, [x, y])); if (ob && s.ob) { ob.dx = s.ob[0]; ob.dy = s.ob[1]; renderObj(ob); updateSelbox(c); } schedBar(); schedMap(); };
      /* teclas seguidas viram um só passo do histórico */
      let n = nudgeLast; const fresh = !(n && n.key === key && hist.u[hist.u.length - 1] === n.cmd && now - n.t < 900);
      if (fresh) n = nudgeLast = { key, before: snap(), after: null, cmd: null, t: now };
      n.t = now;
      cards.forEach((q) => { q.x += dx; q.y += dy; if (q.el) { q.el.style.left = q.x + 'px'; q.el.style.top = q.y + 'px'; } });
      fs.forEach((f) => putFolder(f, [f.bx + f.ox + dx, f.by + f.oy + dy]));
      if (ob) { ob.dx += dx; ob.dy += dy; renderObj(ob); updateSelbox(c); }
      R.touch(); S.touch(); n.after = snap();
      if (fresh) { n.cmd = { undo: () => put(n.before), redo: () => put(n.after) }; pushCmd(n.cmd); say('PUT /api/projects/:id/board · mover com as setas', 'prop'); }
      schedBar(); schedMap(); return true;
    }
    const spaceOff = () => { if (!spaceDown) return; spaceDown = false; vp.classList.remove('is-space'); subvp.classList.remove('is-space'); };
    onDoc('keydown', (e) => {
      if (!e.target.closest || fx || pageEd || editing || fedit || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!win.offsetParent && !win.getClientRects().length) return;
      const t = e.target; if (!(win.contains(t) || t === document.body || t === hostBody()) || isTyping(t) || !onSurface(t)) return;
      if (e.key === ' ') {
        e.preventDefault(); e.stopPropagation();
        if (!e.repeat && !spaceDown) { spaceDown = true; spaceUsed = false; spaceTarget = t; vp.classList.add('is-space'); subvp.classList.add('is-space'); }
        return;
      }
      const d = NUDGE[e.key]; if (!d) return;
      e.preventDefault(); e.stopPropagation();
      const k = e.shiftKey ? 4 : 1;
      if (selInfo().n) nudge(d[0] * 8 * k / Math.min(1, cur().z), d[1] * 8 * k / Math.min(1, cur().z));
      else { const c = cur(); c.setPan(c.pan.x + d[0] * 80 * k / c.z, c.pan.y + d[1] * 80 * k / c.z); }
    }, true);
    onDoc('keyup', (e) => {
      if (e.key !== ' ' || !spaceDown) return;
      const t = spaceTarget; spaceTarget = null; spaceOff();
      /* sem ter arrastado, Espaço num item focado continua sendo "selecionar ou desmarcar" */
      if (!spaceUsed && t && t.isConnected && t.classList && t.classList.contains('wc-card') && !fx && !pageEd) { WCards.select(t, !t.classList.contains('is-selected')); sync(); }
    });
    /* janela sem foco: solta a mão (Espaço) e congela as prévias dos diagramas, o único laço de animação do quadro (a janela de fundo não gasta CPU à toa) */
    {
      const bg = () => { const off = !document.hasFocus(); win.classList.toggle('is-bg', off); dgf.bg = off ? 1 : 0; dgSync(); };
      const blur = () => { spaceTarget = null; spaceOff(); bg(); };
      window.addEventListener('blur', blur); window.addEventListener('focus', bg); bg();
      offs.push(() => { window.removeEventListener('blur', blur); window.removeEventListener('focus', bg); });
    }

    central.addEventListener('click', (e) => {
      const b = e.target.closest('.bt-btn'); if (!b) return;
      if (b.dataset.tool) { setTool(b.dataset.tool); return; }
      const a = b.dataset.act;
      if (a === 'page') createPage();
      else if (a === 'cal') createCal();
      else if (a === 'image') $('[data-id="bt-f-image"]').click(); else if (a === 'file') $('[data-id="bt-f-file"]').click();
      else if (a === 'folder') {
        if (scope === 'pasta') return;   /* o botão fica desativado dentro de uma pasta: não há pasta dentro de pasta */
        const sc = selInfo().cards; if (sc.length) { folderFromSelection(sc); return; }
        newFolderCmd();
      } else if (a === 'link') { if (lfEl.classList.contains('is-on')) closeLink(); else openLink(); }
    });
    $('[data-id="bt-f-image"]').multiple = true; $('[data-id="bt-f-file"]').multiple = true;
    $('[data-id="bt-f-image"]').addEventListener('change', (e) => { importFiles(e.target.files, null, isImgFile); e.target.value = ''; });
    $('[data-id="bt-f-file"]').addEventListener('change', (e) => { importFiles(e.target.files); e.target.value = ''; });

    /* arquivos soltos no quadro viram itens; soltos fora do quadro (ou com um modal aberto) são ignorados com um aviso, e a janela nunca navega até o arquivo */
    {
      const hasFiles = (e) => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') > -1);
      let depth = 0;
      const inside = (e) => win.contains(e.target) && !fx && !pageEd && !document.querySelector('.dge-modal');
      const clearDrop = () => { depth = 0; win.classList.remove('is-filedrop'); };
      onDoc('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; if (inside(e)) win.classList.add('is-filedrop'); });
      onDoc('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); const ok = inside(e); e.dataTransfer.dropEffect = ok ? 'copy' : 'none'; win.classList.toggle('is-filedrop', ok); });
      onDoc('dragleave', (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth || !e.relatedTarget) clearDrop(); });
      onDoc('dragend', clearDrop);
      onDoc('drop', (e) => {
        if (!hasFiles(e)) return; e.preventDefault(); const ok = inside(e); clearDrop();
        if (!ok) { flash(win.contains(e.target) ? 'Feche a janela aberta para soltar arquivos no quadro.' : 'Solte os arquivos sobre o quadro para adicioná-los.'); return; }
        const c = cur(), files = Array.from(e.dataTransfer.files || []); if (!files.length) return;
        const p = wpt(e, c); c.clear(); sync();
        importFiles(files, { x: p[0], y: p[1] }, null, true).then((n) => { if (!n && !dead && !importNoted) flash('Nenhum arquivo pôde ser adicionado.'); });
      });
    }
    /* colar: imagem da área de transferência, endereço (vira link) ou o que foi copiado no quadro */
    onDoc('paste', (e) => {
      /* o alvo do Ctrl+V é o elemento com foco: o quadro, o corpo da página ou um ancestral dele (a tela do app foca o contêiner ao abrir). Campo de texto fica com o colar normal. */
      if (!e.target.closest || !(win.contains(e.target) || e.target.contains(win)) || isTyping(e.target) || fx || pageEd || editing || fedit) return;
      if (!win.offsetParent && !win.getClientRects().length) return;
      const cd = e.clipboardData; if (!cd) return;
      const imgs = Array.from(cd.files || []).filter(isImgFile);
      if (imgs.length) { e.preventDefault(); importFiles(imgs, null); return; }
      const txt = (cd.getData('text/plain') || '').trim();
      if (/^https?:\/\/[^\s]+$/i.test(txt)) { e.preventDefault(); let host = txt; try { host = new URL(txt).host; } catch (x) { /* mantém o texto */ } createAt(cur(), newItem('copy', { label: host, sub: 'Link', url: txt })); return; }
      /* texto copiado fora do quadro depois do último Ctrl+C daqui: vira um cartão de texto */
      if (txt && !(CLIP && (CLIP.txt == null || CLIP.txt === txt.replace(/\r/g, '')))) { e.preventDefault(); const ps = txt.replace(/\r/g, '').split(/\n+/).slice(0, 200); createAt(cur(), newItem('text', { name: ps[0].slice(0, 60), paragraphs: ps })); return; }
      if (CLIP) { e.preventDefault(); pasteClip(); }
    });
    [central, props, viewEl].forEach((b) => {
      b.addEventListener('keydown', (e) => {
        const all = $$('button:not([disabled])', b).filter((x) => !x.inert), i = all.indexOf(document.activeElement); if (i < 0) return;
        let n = null; if (e.key === 'ArrowRight') n = all[(i + 1) % all.length]; else if (e.key === 'ArrowLeft') n = all[(i - 1 + all.length) % all.length]; else if (e.key === 'Home') n = all[0]; else if (e.key === 'End') n = all[all.length - 1];
        if (n) { e.preventDefault(); n.focus(); }
      });
    });

    setTool('select', true); syncPanes(); refreshIcons(); layoutDock(); drawBlob(); viewUI(); histUI();
    const dotsEl = mk('div', 'bf-cdots'); win.appendChild(dotsEl);
    recompute('início'); crumbsUpdate(); updateHint();
    /* gancho de depuração e de teste (não faz parte da API) */
    rootEl.__bf = { R, S, setTool, openMenu, undo, redo, enterEdit: editItem, pushCmd, get state() { return state; }, get scope() { return scope; }, get drag() { return drag; }, get hist() { return hist; }, newItem, createAt, createFolder,
      get editing() { return editing; }, get modal() { return modalH; }, copySel, pasteClip, dupSel, deleteSel, importFiles, save, serialize, flushMusts };
    /* ════════ Diagramas, seleção, persistência e API ════════ */
    let selSig = '';
    const dismissed = new Set();   /* peças de diagrama que a pessoa apagou do quadro: não voltam sozinhas na próxima montagem */
    function emitSel() {
      if (!AD || !projectId || dead || isDraft) return;   /* o Rascunho não tem chat para receber a seleção */
      const c = cur(), items = c.selected().filter((q) => q.el).map((q) => ({ id: q.id, title: q.title })).concat(c.selFolders().map((f) => ({ id: f.id, title: f.titulo })));
      const sig = JSON.stringify(items); if (sig === selSig) return; selSig = sig;
      AD.emit('board-selection', { projectId, items });
    }
    const findTile = (id) => {
      for (const q of R.items) if (q.kind === 'diagram' && q.spec.diagramId === id) return { it: q };
      for (const f of R.folders) for (const q of f.items) if (q.kind === 'diagram' && q.spec.diagramId === id) return { it: q, folder: f };
      return null;
    };
    function addDiagramTile(d, o) {
      o = o || {};
      if (dead || !d || !d.id) return null;
      if (o.auto && dismissed.has(d.id) && !findTile(d.id)) return null;
      const ex = findTile(d.id); if (ex) return ex.it;
      dismissed.delete(d.id);
      let snap = null; try { snap = clone({ id: d.id, title: d.title, kind: d.kind, data: d.data }); } catch (err) { snap = { id: d.id, title: d.title, kind: d.kind }; }
      const it = newItem('diagram', { diagramId: d.id, title: d.title || 'Diagrama', kind: d.kind, diagram: snap }, { rot: 0 });
      R.items.push(it); R.mount(it, { drop: !o.quiet });
      changed(); schedMap();
      if (!o.quiet) say('diagrama na tela: ' + (d.title || d.id), 'mock');
      return it;
    }
    /* artefato HTML: peça kind 'diagram' com spec.artefato (id 'art:<id>'); duplo clique abre o modal do ArtefatoEmbed */
    function addArtefatoTile(a, o) {
      o = o || {};
      if (dead || !a || !a.id) return null;
      const ex = findTile('art:' + a.id); if (ex) return ex.it;
      const ref = { id: a.id, projectId: a.projectId || projectId, titulo: a.titulo || 'Artefato', versao: +a.versao || 0 };
      const it = newItem('diagram', { diagramId: 'art:' + a.id, title: ref.titulo, artefato: ref }, { rot: 0 });
      R.items.push(it); R.mount(it, { drop: !o.quiet });
      changed(); schedMap();
      return it;
    }
    function openDiagram(it) {
      if (modalH || dead) return;
      if (it.spec && it.spec.artefato) {
        if (!window.ArtefatoEmbed) { flash('O módulo de artefatos não está carregado.'); return; }
        closeTransient(); closeLink(); closeMenu(); closeMoveMenu();
        modalH = ArtefatoEmbed.modal(it.spec.artefato, { onClose: () => { modalH = null; if (dead) return; coverSync(); if (it.el) it.el.focus({ preventScroll: true }); } }); coverSync();
        return;
      }
      const d = diagOf(it);
      if (!window.DiagramEmbed) { flash('O módulo de diagramas não está carregado.'); return; }
      closeTransient(); closeLink(); closeMenu(); closeMoveMenu();
      say('abrir o diagrama ' + d.id + ' em modal interativo', 'mock');
      modalH = DiagramEmbed.modal(d, { onClose: () => { modalH = null; if (dead) return; coverSync(); if (it.el) it.el.focus({ preventScroll: true }); } }); coverSync();
    }
    function focusDiagram(id, d) {
      if (dead) return null;
      let f = findTile(id);
      if (!f) {
        d = d || (AD && projectId ? AD.allDiagrams(projectId).find((x) => x.id === id) : null); if (!d) return null;
        if (scope === 'pasta') leaveFolder(true);
        f = { it: addDiagramTile(d) };
      }
      if (f.folder) { flash('O diagrama "' + f.it.title + '" está na pasta ' + f.folder.titulo + '.'); return f.it; }
      if (scope === 'pasta') leaveFolder(true);
      const it = f.it; if (!it || !it.el) return null;
      R.clear(); WCards.select(it.el, true); sync();
      it.el.focus({ preventScroll: true });
      const v = R.vpSize(), L = leftInset() / R.z;   /* centra na área livre ao lado do chat aberto */
      R.setPan(it.x + it.w / 2 - (L + (v.w - L) / 2), it.y + it.h / 2 - v.h / 2, true);
      it.el.classList.remove('is-pulse'); void it.el.offsetWidth; it.el.classList.add('is-pulse');
      const el = it.el; later(() => el.classList.remove('is-pulse'), 500);
      return it;
    }

    /* estado do quadro em memória (project.board): serializa sem os nós DOM */
    const serItem = (q) => ({ id: q.id, kind: q.kind, spec: clone(q.spec), w: q.w, x: q.x, y: q.y, rot: q.rot, packed: !!q.packed, color: q.color, fmt: q.fmt, corner: q.corner, ah: q.ah || null, nr: q.nr || null });
    function serialize() {
      return {
        v: 1, seeded: true, n: { idN, folderN, objN, cnt: Object.assign({}, cnt) }, pan: { x: R.pan.x, y: R.pan.y }, z: R.z, dismissedDiagrams: Array.from(dismissed),
        items: R.items.filter((q) => q.el).map(serItem),
        folders: R.folders.map((f) => ({ id: f.id, codigo: f.codigo, titulo: f.titulo, sw: f.sw, bx: f.bx, by: f.by, ox: f.ox, oy: f.oy, capa: f.capa, tint: f.tint, rot: f.rot || 0, items: f.items.map(serItem), objs: folderObjs(f) })),
        objs: R.objs.map(serObj),
      };
    }
    /* imagens importadas: ao sair do quadro, revoga os blob: que nenhum quadro salvo nem a área de transferência usa mais (peças apagadas; o histórico some junto com a montagem) */
    function sweepBlobs() {
      if (!BLOBS.size) return;
      const keep = new Set(), add = (q) => { if (q && q.spec && typeof q.spec.src === 'string') keep.add(q.spec.src); };
      ((AD && AD.projects) || []).concat(AD && AD.draft ? [AD.draft] : []).forEach((p) => { const b = p && p.board; if (b) { (b.items || []).forEach(add); (b.folders || []).forEach((f) => (f.items || []).forEach(add)); } });
      if (CLIP) { CLIP.items.forEach(add); CLIP.folders.forEach((f) => f.items.forEach(add)); }
      BLOBS.forEach((_f, u) => { if (!keep.has(u)) { try { URL.revokeObjectURL(u); } catch (err) { /* ignora */ } BLOBS.delete(u); } });
    }
    let saveT = 0;
    function save() {
      clearTimeout(saveT); saveT = 0; const p = proj(); if (!p || dead) return;
      p.board = serialize();
      if (AD) AD.emit('board-saved', { projectId, board: p.board, draft: isDraft });   /* Rascunho: draft-store.js leva para o disco; projeto: core-link.js leva para o núcleo (PUT /api/projects/:id/board) */
    }
    function saveSoon() { if (dead || saveT || !proj()) return; saveT = setTimeout(save, 350); }
    const posNum = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null), graus = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
    const mkItem = (sv) => { const it = { id: sv.id, kind: sv.kind, spec: clone(sv.spec), w: sv.w, h: 0, x: sv.x, y: sv.y, rot: sv.rot, el: null, packed: sv.packed, color: sv.color || null, fmt: sv.fmt || null, corner: sv.corner || null, ah: posNum(sv.ah), nr: posNum(sv.nr) }; it.title = titleOf(it); return it; };
    function restore(b) {
      idN = b.n.idN; folderN = b.n.folderN; objN = b.n.objN; Object.assign(cnt, b.n.cnt);
      (b.dismissedDiagrams || []).forEach((id) => dismissed.add(id));
      const its = b.items.map(mkItem); its.forEach((it) => R.items.push(it)); R.mountAll(its);
      b.folders.forEach((sf) => {
        const f = { id: sf.id, codigo: sf.codigo, titulo: sf.titulo, items: sf.items.map(mkItem), objs: clone(sf.objs || []), sw: sf.sw, bx: sf.bx + (sf.ox || 0), by: sf.by + (sf.oy || 0), ox: 0, oy: 0, capa: sf.capa, el: null, tint: sf.tint || null, rot: graus(sf.rot) };
        f.el = stackFor(f);
        world.appendChild(f.el); R.folders.push(f);
      });
      b.objs.forEach((so) => loadObj(R, so));
      R.setView(b.pan.x, b.pan.y, b.z);
    }
    if (AD && projectId && !isDraft) {
      offs.push(AD.on('diagram', (e) => { if (e && e.projectId === projectId && e.diagram) { const t = addDiagramTile(e.diagram); if (t) focusDiagram(e.diagram.id); } }));
      offs.push(AD.on('open-diagram', (e) => { if (e && e.projectId === projectId) focusDiagram(e.diagramId); }));
      /* artefato HTML novo vira peça (prévia ao vivo); versão nova recarrega a prévia da peça que já existe */
      offs.push(AD.on('artefato', (e) => {
        if (!e || e.projectId !== projectId || !e.artefato) return;
        const a = e.artefato, f = findTile('art:' + a.id);
        if (f) { f.it.spec.artefato = Object.assign({}, f.it.spec.artefato, { versao: +a.versao || 0, titulo: a.titulo || f.it.spec.artefato.titulo }); if (f.it.el && f.it.el.__embed && f.it.el.__embed.setVersion) f.it.el.__embed.setVersion(0); changed(); return; }
        if (addArtefatoTile(Object.assign({ projectId }, a))) focusDiagram('art:' + a.id);
      }));
    }
    const prev = proj(); const seeded = false;   /* sem quadro de exemplo: projeto sem quadro gravado começa vazio */
    if (prev && prev.board && prev.board.v === 1) restore(prev.board);
    if (AD && projectId && !isDraft) AD.allDiagrams(projectId).forEach((d) => addDiagramTile(d, { quiet: true, auto: true }));
    if (seeded) { R.fit(); R.world.classList.remove('is-fly'); }
    /* quadro novo (semeado, ou só com as peças de diagrama do projeto) e ainda sem mão do usuário: o chat, quando aberto, reenquadra uma vez na área livre */
    fresh = seeded || (!(prev && prev.board && prev.board.v === 1) && R.items.some((q) => q.kind === 'diagram'));
    if (fresh) { const touch = () => { fresh = false; }; ['pointerdown', 'wheel', 'keydown'].forEach((t) => win.addEventListener(t, touch, { capture: true, passive: true })); offs.push(() => ['pointerdown', 'wheel', 'keydown'].forEach((t) => win.removeEventListener(t, touch, { capture: true }))); }
    updateHint(); schedMap(); recompute('início');
    warmRatios();
    if (prev) { prev.board = serialize(); }

    api = {
      el: rootEl, addDiagramTile, focusDiagram, save, flash,
      destroy() {
        if (dead) return;
        if (editing) commitEdit(); if (fedit) commitFolderEdit(); if (pageEd) closePage(true); if (fx) closeFx(true);
        if (drag) { const d = drag; drag = null; if (d.target) d.target.el.wsDrop(false); }   /* o quadro de animação do baralho vê drag nulo e para sozinho */
        flushMusts();   /* o que estava no meio de uma animação termina agora: o estado salvo sai completo */
        save(); sweepBlobs();
        const had = selSig && selSig !== '[]'; dead = true;
        { const fl = chatEl && chatEl.closest('.fl'); if (fl && fl.inert) fl.inert = false; }   /* o chat volta a ser clicável */
        offs.forEach((f) => { try { f(); } catch (err) { /* ignora */ } });
        timers.forEach(clearTimeout); timers.clear(); musts.clear(); clearTimeout(saveT);
        if (raf) cancelAnimationFrame(raf); if (mraf) cancelAnimationFrame(mraf); raf = mraf = 0;
        R.dispose(); S.dispose();
        [yS, hS, wS, cb, cm].forEach((s) => s.jump(s.x)); ORDER.forEach((p) => vs[p].jump(vs[p].value)); pv.jump(pv.value);   /* molas do blob */
        dropLayer(); try { lf.destroy(); } catch (err) { /* ignora */ } try { WStacks.closeAll(); } catch (err) { /* ignora */ }
        $$('.wc-card', win).forEach(killEl);
        win.remove(); rootEl.classList.remove('ba-root'); rootEl.__bf = null;
        if (modalH) { const m = modalH; modalH = null; try { m.close(); } catch (err) { /* ignora */ } }
        if (had && AD) AD.emit('board-selection', { projectId, items: [] });
      },
    };

  }
    main();
    return api;
  }

  window.BoardApp = { mount, soltar: (p) => { CLIP = Object.assign({}, p, { n: 0, from: '' }); }, blobFile: (u) => BLOBS.get(u) || null };
})();
