/* Armes · board-calendar.js: contas, eventos e telas do calendário do whiteboard (window.WCal).
   - Contas e eventos moram num armazenamento único (localStorage "armes-calendar"), iguais em todos os quadros e projetos.
   - Uma conta = uma cor. Cada widget de calendário usa UMA conta, e duas peças não podem usar a mesma conta (quem chama passa o que já está em uso).
   - O widget (fill) e o modal (mountModal) leem e gravam o mesmo "spec" { account, view: day|week|month, date }: mudar num muda no outro.
   - Só contas locais por enquanto (provider "local"). O campo provider existe para ligar o Google Calendar depois sem refazer as telas.
   Texto sempre via textContent. */
(function (global) {
  'use strict';
  const KEY = 'armes-calendar';
  const COLORS = ['blue', 'green', 'orange', 'red', 'violet', 'yellow'];
  const CNAME = { blue: 'Azul', green: 'Verde', orange: 'Laranja', red: 'Vermelho', violet: 'Violeta', yellow: 'Amarelo' };
  const VIEWS = ['day', 'week', 'month'];
  const VNAME = { day: 'Dia', week: 'Semana', month: 'Mês' };
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const DIA3 = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  const ico = (n, s) => (global.ArmesIcons ? global.ArmesIcons.svg(n, { size: s || 20 }) : '');
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); if (!m) return null; const d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getMonth() === +m[2] - 1 ? d : null; };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const weekStart = (d) => addDays(d, -d.getDay());
  const cv = (c) => 'var(--a-' + (COLORS.indexOf(c) > -1 ? c : 'blue') + ')';
  const longDay = (d) => DIAS[d.getDay()] + ', ' + d.getDate() + ' de ' + MESES[d.getMonth()];
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const okTime = (t) => t === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

  /* ───────── armazenamento ───────── */
  let data = null;
  const subs = new Set();
  const validEvent = (e) => e && typeof e === 'object' && typeof e.id === 'string' && typeof e.account === 'string' && typeof e.title === 'string' && !!parse(e.date)
    && typeof e.start === 'string' && okTime(e.start) && typeof e.end === 'string' && okTime(e.end);
  function load() {
    if (data) return data;
    let d = null; try { d = JSON.parse(global.localStorage.getItem(KEY)); } catch (err) { d = null; }
    if (!d || d.v !== 1 || !Array.isArray(d.accounts) || !Array.isArray(d.events)) d = { v: 1, accounts: [], events: [] };
    d.accounts = d.accounts.filter((a) => a && typeof a.id === 'string' && typeof a.name === 'string' && a.name.trim())
      .map((a) => ({ id: a.id, name: a.name.trim().slice(0, 40), color: COLORS.indexOf(a.color) > -1 ? a.color : 'blue', provider: 'local' }));
    d.events = d.events.filter(validEvent).map((e) => ({ id: e.id, account: e.account, title: e.title.slice(0, 120), date: e.date, start: e.start, end: e.end, desc: typeof e.desc === 'string' ? e.desc.slice(0, 2000) : '' }));
    data = d; return d;
  }
  function save() {
    try { global.localStorage.setItem(KEY, JSON.stringify(data)); } catch (err) { /* sem espaço ou bloqueado: segue em memória */ }
    subs.forEach((f) => { try { f(); } catch (err) { console.error(err); } });
  }
  const uid = (p) => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const accounts = () => load().accounts.slice();
  const account = (id) => load().accounts.find((a) => a.id === id) || null;
  function freeColor() { const used = new Set(load().accounts.map((a) => a.color)); return COLORS.find((c) => !used.has(c)) || COLORS[load().accounts.length % COLORS.length]; }
  function addAccount(name, color) {
    const a = { id: uid('ac'), name: String(name || '').trim().slice(0, 40) || 'Calendário', color: COLORS.indexOf(color) > -1 ? color : freeColor(), provider: 'local' };
    load().accounts.push(a); save(); return a;
  }
  const byTime = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.start < b.start ? -1 : a.start > b.start ? 1 : a.title.localeCompare(b.title));
  /* eventos de uma conta entre duas datas ISO (inclusive), em ordem */
  const events = (accId, from, to) => load().events.filter((e) => e.account === accId && (!from || e.date >= from) && (!to || e.date <= to)).sort(byTime);
  function cleanEvent(p) {
    return { account: p.account, title: String(p.title || '').trim().slice(0, 120), date: p.date, start: p.start || '', end: p.end || '', desc: String(p.desc || '').slice(0, 2000) };
  }
  function addEvent(p) { const e = Object.assign({ id: uid('ev') }, cleanEvent(p)); if (!validEvent(e) || !e.title) return null; load().events.push(e); save(); return e; }
  function updateEvent(id, p) {
    const d = load(), i = d.events.findIndex((e) => e.id === id); if (i < 0) return null;
    const e = Object.assign({ id }, cleanEvent(Object.assign({}, d.events[i], p))); if (!validEvent(e) || !e.title) return null;
    d.events[i] = e; save(); return e;
  }
  function removeEvent(id) { const d = load(), n = d.events.length; d.events = d.events.filter((e) => e.id !== id); if (d.events.length !== n) save(); }
  function onChange(fn) { subs.add(fn); return () => subs.delete(fn); }
  /* outra janela mudou o armazenamento */
  if (global.addEventListener) global.addEventListener('storage', (e) => { if (e.key === KEY) { data = null; subs.forEach((f) => { try { f(); } catch (err) { console.error(err); } }); } });

  /* ───────── períodos ───────── */
  const focusOf = (spec) => parse(spec && spec.date) || new Date();
  const viewOf = (spec) => (spec && VIEWS.indexOf(spec.view) > -1 ? spec.view : 'month');
  function periodLabel(view, f) {
    if (view === 'month') return MESES[f.getMonth()] + ' de ' + f.getFullYear();
    if (view === 'day') return longDay(f);
    const a = weekStart(f), b = addDays(a, 6);
    return a.getMonth() === b.getMonth() ? a.getDate() + ' – ' + b.getDate() + ' de ' + MES3[b.getMonth()] + ' de ' + b.getFullYear() : a.getDate() + ' ' + MES3[a.getMonth()] + ' – ' + b.getDate() + ' ' + MES3[b.getMonth()] + ' ' + b.getFullYear();
  }
  const range = (view, f) => {
    if (view === 'day') return [iso(f), iso(f)];
    if (view === 'week') { const a = weekStart(f); return [iso(a), iso(addDays(a, 6))]; }
    const s = weekStart(new Date(f.getFullYear(), f.getMonth(), 1)); return [iso(s), iso(addDays(s, 41))];
  };
  const upper1 = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const evLine = (e) => (e.start ? e.start + ' ' : '') + e.title;

  /* ───────── widget (o cartão no quadro) ───────── */
  const SEG = [['day', 'Dia'], ['week', 'Sem'], ['month', 'Mês']];
  function fill(card, spec, hooks) {
    spec = spec || {};
    const acc = account(spec.account), view = viewOf(spec), f = focusOf(spec), today = new Date();
    card.textContent = '';
    card.style.setProperty('--wc-acc', cv(acc && acc.color));
    const head = el('div', 'wc-cal__head');
    const who = el('span', 'wc-cal__who'); who.appendChild(el('i', 'wc-cal__swatch')); who.appendChild(el('span', 'wc-cal__name', acc ? acc.name : 'Sem conta'));
    head.appendChild(who);
    if (hooks && hooks.onSpec) {
      const seg = el('div', 'wc-cal__seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Visão do calendário');
      SEG.forEach(([v, l]) => {
        const b = el('button', 'wc-cal__sb', l); b.type = 'button'; b.setAttribute('aria-pressed', String(v === view)); b.setAttribute('aria-label', VNAME[v]);
        b.addEventListener('click', () => { if (v !== view) hooks.onSpec({ view: v }); });
        seg.appendChild(b);
      });
      /* os botões não arrastam, selecionam nem abrem o cartão */
      ['pointerdown', 'click', 'dblclick', 'keydown'].forEach((t) => seg.addEventListener(t, (e) => e.stopPropagation()));
      head.appendChild(seg);
    }
    card.appendChild(head);
    card.appendChild(el('div', 'wc-cal__period', upper1(periodLabel(view, f))));
    const body = el('div', 'wc-cal__bd wc-cal__bd--' + view); body.setAttribute('aria-hidden', 'true');
    if (!acc) body.appendChild(el('p', 'wc-cal__empty', 'Abra o calendário (duplo clique) para escolher uma conta.'));
    else if (view === 'month') monthMini(body, f, today, acc);
    else if (view === 'week') weekMini(body, f, today, acc);
    else dayMini(body, f, acc);
    card.appendChild(body);
    card.setAttribute('aria-label', 'Calendário' + (acc ? ' ' + acc.name : '') + ', ' + VNAME[view].toLowerCase() + ': ' + periodLabel(view, f) + '. Duplo clique ou Enter abre o calendário.');
    return card;
  }
  function monthMini(body, f, today, acc) {
    const g = el('div', 'wc-cal__grid');
    ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].forEach((l) => g.appendChild(el('span', 'wc-cal__wd', l)));
    const [from, to] = range('month', f), has = new Set(events(acc.id, from, to).map((e) => e.date));
    const start = parse(from);
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i), c = el('span', 'wc-cal__d' + (d.getMonth() !== f.getMonth() ? ' is-out' : '') + (sameDay(d, today) ? ' is-today' : ''), String(d.getDate()));
      if (has.has(iso(d))) c.appendChild(el('i', 'wc-cal__dot'));
      g.appendChild(c);
    }
    body.appendChild(g);
  }
  function weekMini(body, f, today, acc) {
    const a = weekStart(f), [from, to] = range('week', f), all = events(acc.id, from, to);
    for (let i = 0; i < 7; i++) {
      const d = addDays(a, i), list = all.filter((e) => e.date === iso(d));
      const row = el('div', 'wc-cal__row' + (sameDay(d, today) ? ' is-today' : ''));
      row.appendChild(el('span', 'wc-cal__rd', DIA3[d.getDay()] + ' ' + d.getDate()));
      const t = el('span', 'wc-cal__rt' + (list.length ? '' : ' is-none'), list.length ? evLine(list[0]) : '—');
      row.appendChild(t); if (list.length > 1) row.appendChild(el('span', 'wc-cal__rm', '+' + (list.length - 1))); body.appendChild(row);
    }
  }
  function dayMini(body, f, acc) {
    const list = events(acc.id, iso(f), iso(f));
    if (!list.length) { body.appendChild(el('p', 'wc-cal__empty', 'Nenhum evento neste dia.')); return; }
    list.slice(0, 6).forEach((e) => { const r = el('div', 'wc-cal__ev'); r.appendChild(el('span', 'wc-cal__et', e.start || 'Dia todo')); r.appendChild(el('span', 'wc-cal__en', e.title)); body.appendChild(r); });
    if (list.length > 6) body.appendChild(el('p', 'wc-cal__more', '+' + (list.length - 6) + ' eventos'));
  }

  /* ───────── escolha de conta ao criar um calendário ───────── */
  /* host: onde montar; o.used: ids de conta que outros calendários já usam (não aparecem); cb(id) ao escolher/criar; o.cancel() ao fechar sem escolher */
  function pickAccount(host, o, cb) {
    const used = new Set(o.used || []), free = accounts().filter((a) => !used.has(a.id));
    const back = el('div', 'bf-pg bf-cal__pick'), dlg = el('div', 'bf-pg__panel bf-cal__pp');
    dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-label', 'Escolher a conta do calendário');
    const head = el('div', 'bf-pg__head'); head.appendChild(el('h2', 'bf-cal__title', 'Qual conta este calendário vai mostrar?'));
    const cl = el('button', 'bf-pg__close'); cl.type = 'button'; cl.setAttribute('aria-label', 'Cancelar'); cl.innerHTML = ico('close', 20); head.appendChild(cl);
    const body = el('div', 'bf-pg__body bf-cal__pbody');
    dlg.appendChild(head); dlg.appendChild(body); back.appendChild(dlg); host.appendChild(back);
    let done = false;
    const finish = (id) => { if (done) return; done = true; back.classList.remove('is-on'); setTimeout(() => back.remove(), 160); if (id) cb(id); else if (o.cancel) o.cancel(); };
    if (free.length) {
      body.appendChild(el('p', 'bf-cal__hint', 'Cada conta só pode ter um calendário no quadro.'));
      const ul = el('div', 'bf-cal__accs');
      free.forEach((a) => { const b = el('button', 'bf-cal__acc'); b.type = 'button'; const sw = el('i', 'bf-cal__sw'); sw.style.background = cv(a.color); b.appendChild(sw); b.appendChild(el('span', '', a.name)); b.addEventListener('click', () => finish(a.id)); ul.appendChild(b); });
      body.appendChild(ul);
    }
    if (!free.length && accounts().length) body.appendChild(el('p', 'bf-cal__hint', 'Todas as suas contas já têm um calendário neste quadro.'));
    body.appendChild(el('h3', 'bf-cal__sub2', free.length ? 'Ou crie outra conta' : accounts().length ? 'Crie uma conta nova' : 'Crie a primeira conta'));
    body.appendChild(accountForm(null, (a) => finish(a.id), 'Criar e usar'));
    cl.addEventListener('click', () => finish(null));
    back.addEventListener('pointerdown', (e) => { if (e.target === back) finish(null); });
    back.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); } else e.stopPropagation(); });
    requestAnimationFrame(() => { back.classList.add('is-on'); const f = body.querySelector('button, input'); if (f) f.focus(); });
  }
  /* formulário de conta nova: nome, cor e botão (o Google fica desligado até haver credenciais) */
  function accountForm(onCancel, onDone, label) {
    const f = el('form', 'bf-cal__af'); f.noValidate = true;
    const nm = el('input', 'bf-cal__in'); nm.type = 'text'; nm.maxLength = 40; nm.placeholder = 'Nome da conta (ex.: Pessoal, Trabalho)'; nm.setAttribute('aria-label', 'Nome da conta'); nm.autocomplete = 'off';
    if (!accounts().length) nm.value = 'Pessoal';
    let color = freeColor();
    const sw = el('div', 'bf-cal__sws'); sw.setAttribute('role', 'radiogroup'); sw.setAttribute('aria-label', 'Cor da conta');
    const bs = COLORS.map((c) => { const b = el('button', 'bf-cal__swb'); b.type = 'button'; b.style.setProperty('--c', cv(c)); b.setAttribute('role', 'radio'); b.setAttribute('aria-label', CNAME[c]); b.title = CNAME[c]; b.addEventListener('click', () => { color = c; paint(); }); sw.appendChild(b); return [c, b]; });
    const paint = () => bs.forEach(([c, b]) => b.setAttribute('aria-checked', String(c === color)));
    paint();
    const row = el('div', 'bf-cal__arow');
    const ok = el('button', 'bf-cal__btn bf-cal__btn--pri', label || 'Criar conta'); ok.type = 'submit'; row.appendChild(ok);
    if (onCancel) { const c = el('button', 'bf-cal__btn', 'Cancelar'); c.type = 'button'; c.addEventListener('click', onCancel); row.appendChild(c); }
    const g = el('button', 'bf-cal__btn', 'Conectar Google'); g.type = 'button'; g.disabled = true; g.title = 'Ainda não: precisa das credenciais do Google Cloud do Armes'; row.appendChild(g);
    f.appendChild(nm); f.appendChild(sw); f.appendChild(row);
    f.addEventListener('submit', (e) => { e.preventDefault(); if (!nm.value.trim()) { nm.focus(); nm.setAttribute('aria-invalid', 'true'); return; } onDone(addAccount(nm.value, color)); });
    nm.addEventListener('input', () => nm.removeAttribute('aria-invalid'));
    return f;
  }

  /* ───────── modal ───────── */
  /* dlg: o painel já montado pelo quadro; ctx = { spec (vivo), used() → ids usados por OUTROS calendários, onSpec(patch), close() }. Devolve { destroy }. */
  function mountModal(dlg, ctx) {
    const sp = () => ctx.spec;
    let sel = iso(focusOf(sp())), form = null, accOpen = false, delId = '';
    const btn = (cls, label, html) => { const b = el('button', cls); b.type = 'button'; if (label) { b.setAttribute('aria-label', label); b.title = label; } if (html != null) b.innerHTML = html; return b; };

    const head = el('div', 'bf-pg__head bf-cal__head');
    /* menu de contas próprio (botão + lista): bolinha na cor da conta, marca na escolhida e "Nova conta" no fim */
    const accWrap = el('div', 'bf-cal__accwrap');
    const accBtn = el('button', 'bf-cal__accbtn'); accBtn.type = 'button'; accBtn.setAttribute('aria-haspopup', 'listbox'); accBtn.setAttribute('aria-expanded', 'false'); accBtn.setAttribute('aria-label', 'Conta do calendário');
    const accDot = el('i', 'bf-cal__sw'), accName = el('span', 'bf-cal__accname'), accChev = el('span', 'bf-cal__chev'); accChev.setAttribute('aria-hidden', 'true'); accChev.innerHTML = ico('chevron-down', 16);
    accBtn.appendChild(accDot); accBtn.appendChild(accName); accBtn.appendChild(accChev);
    const accMenu = el('div', 'bf-cal__menu'); accMenu.setAttribute('role', 'listbox'); accMenu.setAttribute('aria-label', 'Contas'); accMenu.hidden = true;
    accWrap.appendChild(accBtn); accWrap.appendChild(accMenu);
    let menuOpen = false;
    const ti = el('h2', 'bf-cal__title');
    const nav = el('div', 'bf-cal__nav');
    const prev = btn('bf-cal__b', 'Anterior', ico('chevron-left', 20)), hoje = btn('bf-cal__b bf-cal__today', 'Voltar para hoje', 'Hoje'), next = btn('bf-cal__b', 'Próximo', ico('chevron-right', 20));
    nav.appendChild(prev); nav.appendChild(hoje); nav.appendChild(next);
    const seg = el('div', 'bf-cal__seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Visão');
    const sbs = VIEWS.slice().reverse().map((v) => { const b = el('button', 'bf-cal__sb', VNAME[v]); b.type = 'button'; b.addEventListener('click', () => { ctx.onSpec({ view: v }); sel = iso(focusOf(sp())); render(); }); seg.appendChild(b); return [v, b]; });
    const cl = btn('bf-pg__close', 'Fechar calendário (Esc)', ico('close', 20)); cl.addEventListener('click', () => ctx.close());
    [accWrap, ti, nav, seg, cl].forEach((n) => head.appendChild(n));
    const accBox = el('div', 'bf-cal__newacc'); accBox.hidden = true;
    const main = el('div', 'bf-cal__main'), view = el('section', 'bf-cal__view'), side = el('aside', 'bf-cal__side');
    view.setAttribute('aria-label', 'Calendário'); side.setAttribute('aria-label', 'Detalhes do dia');
    main.appendChild(view); main.appendChild(side);
    dlg.appendChild(head); dlg.appendChild(accBox); dlg.appendChild(main);

    function go(d) {
      const v = viewOf(sp()), f = focusOf(sp());
      const n = v === 'month' ? new Date(f.getFullYear(), f.getMonth() + d, 1) : addDays(f, d * (v === 'week' ? 7 : 1));
      ctx.onSpec({ date: iso(n) }); sel = iso(n); render();
    }
    prev.addEventListener('click', () => go(-1)); next.addEventListener('click', () => go(1));
    hoje.addEventListener('click', () => { ctx.onSpec({ date: '' }); sel = iso(new Date()); render(); });
    const opts = () => Array.from(accMenu.querySelectorAll('[role="option"], [role="menuitem"]'));
    function closeMenu(refocus) { if (!menuOpen) return; menuOpen = false; accMenu.hidden = true; accBtn.setAttribute('aria-expanded', 'false'); if (refocus) accBtn.focus(); }
    function openMenu() {
      if (menuOpen) return; buildMenu(); menuOpen = true; accMenu.hidden = false; accBtn.setAttribute('aria-expanded', 'true');
      const l = opts(), cur = l.find((o) => o.getAttribute('aria-selected') === 'true') || l[0]; if (cur) cur.focus();
    }
    function buildMenu() {
      accMenu.textContent = ''; const acc = account(sp().account), used = new Set(ctx.used());
      accounts().filter((a) => !used.has(a.id) || (acc && a.id === acc.id)).forEach((a) => {
        const o = el('button', 'bf-cal__opt'); o.type = 'button'; o.setAttribute('role', 'option'); o.setAttribute('aria-selected', String(!!acc && a.id === acc.id));
        const d = el('i', 'bf-cal__sw'); d.style.background = cv(a.color); const n = el('span', 'bf-cal__optn', a.name); const ck = el('span', 'bf-cal__ck'); ck.setAttribute('aria-hidden', 'true'); ck.innerHTML = acc && a.id === acc.id ? ico('check', 16) : '';
        o.appendChild(d); o.appendChild(n); o.appendChild(ck);
        o.addEventListener('click', () => { closeMenu(true); if (!acc || a.id !== acc.id) { ctx.onSpec({ account: a.id }); form = null; render(); } });
        accMenu.appendChild(o);
      });
      if (accMenu.firstChild) accMenu.appendChild(el('hr', 'bf-cal__sep'));
      const nw = el('button', 'bf-cal__opt bf-cal__opt--new'); nw.type = 'button'; nw.setAttribute('role', 'menuitem');
      const pl = el('span', 'bf-cal__plus'); pl.setAttribute('aria-hidden', 'true'); pl.innerHTML = ico('plus', 16); nw.appendChild(pl); nw.appendChild(el('span', 'bf-cal__optn', 'Nova conta…'));
      nw.addEventListener('click', () => { closeMenu(false); accOpen = true; renderAcc(); });
      accMenu.appendChild(nw);
    }
    accBtn.addEventListener('click', () => { if (menuOpen) closeMenu(false); else openMenu(); });
    accBtn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); openMenu(); } });
    accMenu.addEventListener('keydown', (e) => {
      const l = opts(), i = l.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); l[(i + 1) % l.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); l[(i - 1 + l.length) % l.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); l[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); e.stopPropagation(); l[l.length - 1].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
      else if (e.key === 'Tab') closeMenu(false);
    });
    dlg.addEventListener('pointerdown', (e) => { if (menuOpen && !accWrap.contains(e.target)) closeMenu(false); });

    function renderAcc() {
      accBox.textContent = ''; accBox.hidden = !accOpen; if (!accOpen) return;
      accBox.appendChild(accountForm(() => { accOpen = false; renderAcc(); accBtn.focus(); }, (a) => { accOpen = false; ctx.onSpec({ account: a.id }); render(); renderAcc(); }, 'Criar e usar'));
      const i = accBox.querySelector('input'); if (i) i.focus();
    }
    function syncHead() {
      const v = viewOf(sp()), f = focusOf(sp()), acc = account(sp().account);
      ti.textContent = upper1(periodLabel(v, f));
      sbs.forEach(([x, b]) => b.setAttribute('aria-pressed', String(x === v)));
      hoje.disabled = !sp().date;
      accName.textContent = acc ? acc.name : 'Escolher conta';
      accDot.style.background = cv(acc && acc.color); dlg.style.setProperty('--acc', cv(acc && acc.color));
    }

    /* — visões — */
    const chip = (e) => { const c = el('span', 'bf-cal__chip', evLine(e)); c.dataset.id = e.id; c.title = evLine(e); return c; };
    function renderView() {
      view.textContent = ''; const v = viewOf(sp()), f = focusOf(sp()), acc = account(sp().account), today = new Date();
      view.className = 'bf-cal__view bf-cal__view--' + v;
      if (!acc) { view.appendChild(el('p', 'bf-cal__hint bf-cal__hint--big', 'Escolha uma conta acima, ou crie uma com +, para ver e criar eventos.')); return; }
      const [from, to] = range(v, f), all = events(acc.id, from, to);
      const forDay = (d) => all.filter((e) => e.date === iso(d));
      if (v === 'month') {
        const g = el('div', 'bf-cal__mgrid');
        DIA3.forEach((n, i) => { const h = el('span', 'bf-cal__wd', n); h.title = DIAS[i]; g.appendChild(h); });
        const start = parse(from);
        for (let i = 0; i < 42; i++) {
          const d = addDays(start, i), list = forDay(d);
          const c = el('button', 'bf-cal__cell' + (d.getMonth() !== f.getMonth() ? ' is-out' : '') + (sameDay(d, today) ? ' is-today' : '') + (iso(d) === sel ? ' is-sel' : '')); c.type = 'button'; c.dataset.date = iso(d);
          c.setAttribute('aria-label', longDay(d) + (list.length ? ', ' + list.length + (list.length === 1 ? ' evento' : ' eventos') : ''));
          c.appendChild(el('span', 'bf-cal__num', String(d.getDate())));
          list.slice(0, 3).forEach((e) => c.appendChild(chip(e)));
          if (list.length > 3) c.appendChild(el('span', 'bf-cal__more', '+' + (list.length - 3) + ' mais'));
          g.appendChild(c);
        }
        view.appendChild(g);
      } else if (v === 'week') {
        const g = el('div', 'bf-cal__wgrid'), a = weekStart(f);
        for (let i = 0; i < 7; i++) {
          const d = addDays(a, i), col = el('div', 'bf-cal__col' + (sameDay(d, today) ? ' is-today' : '') + (iso(d) === sel ? ' is-sel' : ''));
          const h = el('button', 'bf-cal__ch'); h.type = 'button'; h.dataset.date = iso(d); h.setAttribute('aria-label', longDay(d));
          h.appendChild(el('span', 'bf-cal__cd', DIA3[d.getDay()])); h.appendChild(el('span', 'bf-cal__num', String(d.getDate()))); col.appendChild(h);
          const list = forDay(d); if (!list.length) col.appendChild(el('span', 'bf-cal__none', '—'));
          list.forEach((e) => col.appendChild(chip(e)));
          g.appendChild(col);
        }
        view.appendChild(g);
      } else {
        const list = forDay(f), ag = el('div', 'bf-cal__agenda');
        if (!list.length) ag.appendChild(el('p', 'bf-cal__hint bf-cal__hint--big', 'Nenhum evento neste dia.'));
        list.forEach((e) => {
          const r = el('button', 'bf-cal__arow2'); r.type = 'button'; r.dataset.id = e.id; r.appendChild(el('span', 'bf-cal__et', e.start ? e.start + (e.end ? ' – ' + e.end : '') : 'Dia todo'));
          const t = el('span', 'bf-cal__en'); t.appendChild(el('b', '', e.title)); if (e.desc) t.appendChild(el('small', '', e.desc)); r.appendChild(t); ag.appendChild(r);
        });
        view.appendChild(ag);
      }
    }
    view.addEventListener('click', (e) => {
      const c = e.target.closest('.bf-cal__chip[data-id]');
      if (c) { const ev = load().events.find((x) => x.id === c.dataset.id); if (ev) { sel = ev.date; form = { id: ev.id }; renderView(); renderSide(); return; } }
      const r = e.target.closest('.bf-cal__arow2[data-id]');
      if (r) { form = { id: r.dataset.id }; renderSide(); return; }
      const d = e.target.closest('[data-date]');
      if (d) {
        sel = d.dataset.date; form = null;
        const dd = parse(sel), f = focusOf(sp());
        if (viewOf(sp()) === 'month' && dd && (dd.getMonth() !== f.getMonth() || dd.getFullYear() !== f.getFullYear())) { ctx.onSpec({ date: sel }); render(); } else { renderView(); renderSide(); }
      }
    });
    view.addEventListener('dblclick', (e) => { const d = e.target.closest('[data-date]'); if (d && !e.target.closest('.bf-cal__chip') && account(sp().account)) { sel = d.dataset.date; form = { id: '' }; renderView(); renderSide(); } });

    /* — painel do dia — */
    function renderSide() {
      side.textContent = ''; const acc = account(sp().account), d = parse(sel) || new Date();
      side.appendChild(el('h3', 'bf-cal__sd', upper1(longDay(d))));
      if (!acc) { side.appendChild(el('p', 'bf-cal__hint', 'Sem conta escolhida.')); return; }
      if (form) { renderForm(acc, d); return; }
      const list = events(acc.id, sel, sel);
      if (!list.length) side.appendChild(el('p', 'bf-cal__hint', 'Nenhum evento neste dia.'));
      list.forEach((e) => {
        const it = el('div', 'bf-cal__ev');
        it.appendChild(el('span', 'bf-cal__bar'));
        const tx = el('div', 'bf-cal__evt'); tx.appendChild(el('b', '', e.title));
        tx.appendChild(el('span', 'bf-cal__evh', e.start ? e.start + (e.end ? ' – ' + e.end : '') : 'Dia todo'));
        if (e.desc) tx.appendChild(el('p', 'bf-cal__evd', e.desc));
        it.appendChild(tx);
        const ac = el('div', 'bf-cal__evb');
        const ed = el('button', 'bf-cal__link', 'Editar'); ed.type = 'button'; ed.addEventListener('click', () => { form = { id: e.id }; renderSide(); });
        const rm = el('button', 'bf-cal__link bf-cal__link--del', delId === e.id ? 'Confirmar?' : 'Apagar'); rm.type = 'button';
        rm.addEventListener('click', () => { if (delId === e.id) { delId = ''; removeEvent(e.id); } else { delId = e.id; renderSide(); const n = side.querySelector('.bf-cal__link--del[data-id="' + e.id + '"]'); if (n) n.focus(); } });
        rm.dataset.id = e.id; ac.appendChild(ed); ac.appendChild(rm); it.appendChild(ac); side.appendChild(it);
      });
      const nw = el('button', 'bf-cal__btn bf-cal__btn--pri bf-cal__new', 'Novo evento'); nw.type = 'button'; nw.addEventListener('click', () => { form = { id: '' }; delId = ''; renderSide(); });
      side.appendChild(nw);
    }
    function renderForm(acc, d) {
      const cur = form.id ? load().events.find((x) => x.id === form.id) : null;
      if (form.id && !cur) { form = null; renderSide(); return; }
      const f = el('form', 'bf-cal__form'); f.noValidate = true;
      const fld = (lab, node) => { const l = el('label', 'bf-cal__fl'); l.appendChild(el('span', '', lab)); l.appendChild(node); return l; };
      const tIn = el('input', 'bf-cal__in'); tIn.type = 'text'; tIn.maxLength = 120; tIn.value = cur ? cur.title : ''; tIn.placeholder = 'Título do evento'; tIn.autocomplete = 'off';
      const dIn = el('input', 'bf-cal__in'); dIn.type = 'date'; dIn.value = cur ? cur.date : iso(d);
      const sIn = el('input', 'bf-cal__in'); sIn.type = 'time'; sIn.value = cur ? cur.start : '';
      const eIn = el('input', 'bf-cal__in'); eIn.type = 'time'; eIn.value = cur ? cur.end : '';
      const xIn = el('textarea', 'bf-cal__in bf-cal__ta'); xIn.rows = 4; xIn.maxLength = 2000; xIn.value = cur ? cur.desc : '';
      const err = el('p', 'bf-cal__err'); err.setAttribute('role', 'alert');
      f.appendChild(fld('Título', tIn)); f.appendChild(fld('Data', dIn));
      const tm = el('div', 'bf-cal__two'); tm.appendChild(fld('Início', sIn)); tm.appendChild(fld('Fim', eIn)); f.appendChild(tm);
      f.appendChild(fld('Descrição', xIn));
      const who = el('p', 'bf-cal__who2'); const sw = el('i', 'bf-cal__sw'); sw.style.background = cv(acc.color); who.appendChild(sw); who.appendChild(document.createTextNode('Conta: ' + acc.name)); f.appendChild(who);
      f.appendChild(err);
      const row = el('div', 'bf-cal__arow'), ok = el('button', 'bf-cal__btn bf-cal__btn--pri', cur ? 'Salvar' : 'Criar evento'), no = el('button', 'bf-cal__btn', 'Cancelar');
      ok.type = 'submit'; no.type = 'button'; row.appendChild(ok); row.appendChild(no); f.appendChild(row);
      no.addEventListener('click', () => { form = null; renderSide(); });
      f.addEventListener('submit', (e) => {
        e.preventDefault(); err.textContent = '';
        if (!tIn.value.trim()) { err.textContent = 'Dê um título ao evento.'; tIn.focus(); return; }
        if (!parse(dIn.value)) { err.textContent = 'Escolha uma data.'; dIn.focus(); return; }
        if (eIn.value && !sIn.value) { err.textContent = 'Informe também o horário de início.'; sIn.focus(); return; }
        if (sIn.value && eIn.value && eIn.value < sIn.value) { err.textContent = 'O fim não pode ser antes do início.'; eIn.focus(); return; }
        const p = { account: acc.id, title: tIn.value, date: dIn.value, start: sIn.value, end: eIn.value, desc: xIn.value };
        const saved = cur ? updateEvent(cur.id, p) : addEvent(p);
        if (!saved) { err.textContent = 'Não consegui salvar o evento.'; return; }
        sel = saved.date; form = null; render();
      });
      side.appendChild(f); tIn.focus();
    }

    function render() { syncHead(); renderView(); renderSide(); }
    const off = onChange(() => { if (!dlg.isConnected) return; const keep = form; syncHead(); renderView(); if (!keep) renderSide(); });
    dlg.addEventListener('keydown', (e) => {
      const typing = e.target.closest && e.target.closest('input, textarea, select');
      if (e.key === 'Escape') {
        if (menuOpen) { e.preventDefault(); e.stopPropagation(); closeMenu(true); return; }
        if (form) { e.preventDefault(); e.stopPropagation(); form = null; renderSide(); return; }
        if (accOpen) { e.preventDefault(); e.stopPropagation(); accOpen = false; renderAcc(); accBtn.focus(); return; }
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); } else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(1); }
    });
    render();
    return { destroy: () => off(), focus: () => (account(sp().account) ? (hoje.disabled ? next : hoje) : accBtn).focus() };
  }

  global.WCal = { fill, mountModal, pickAccount, onChange, accounts, account, events, addAccount, addEvent, updateEvent, removeEvent, COLORS, cv };
})(window);
