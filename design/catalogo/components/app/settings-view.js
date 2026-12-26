/* Armes · abas de Configurações que falam com o núcleo: Modelos e Skills (#/settings/<aba>).
   SettingsView.mount(el, { tab }) -> { el, destroy() }   (tab: "modelos" | "skills")
   SettingsView.TABS = [[id, rótulo, ícone], ...]

   Modo real (window.armesDesktop.core + core-link.js): lê GET /api/settings e muda por PUT/POST/DELETE com o token
   (AppData.core.call). Sem o núcleo (navegador, catálogo): mostra dados de exemplo, somente leitura, com uma nota.
   Contrato das rotas: docs/API.md, seção "Configurações". Cada aba é uma função de desenho + um manipulador de eventos
   por delegação: para acrescentar uma aba, some uma entrada em TABS e uma em VIEWS. */
(function (g) {
  "use strict";
  const H = g.Hz || {};
  const ico = H.ico || ((n) => "");
  const esc = H.esc || ((s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const toast = (t) => (H.toast ? H.toast(esc(t)) : null);

  const TABS = [["modelos", "Modelos", "sparkle"], ["skills", "Skills", "list"]];
  const NIVEL = { heavy: "Pesado", medium: "Médio", light: "Leve" };
  const ORIGEM = { usuario: "Sua", armes: "Armes", ecc: "ECC" };
  const MAX_MD = 16000;

  const money = (n) => (n == null ? "—" : "US$ " + (+n).toLocaleString("pt-BR", { minimumFractionDigits: n > 0 && n < 0.01 ? 4 : 2, maximumFractionDigits: n > 0 && n < 0.01 ? 4 : 2 }));
  const price = (m) => (m && m.entrada != null ? `${money(m.entrada)} / ${money(m.saida)}` : "preço não tabelado");

  /* ───────── dados de exemplo (modo mock): mesmo formato do GET /api/settings ───────── */
  const CAT = [
    { id: "anthropic/claude-opus-5.5", nome: "Claude Opus 5.5", entrada: 4, saida: 20, nivelSugerido: "heavy" },
    { id: "anthropic/claude-sonnet-5.5", nome: "Claude Sonnet 5.5", entrada: 2, saida: 10, nivelSugerido: "medium" },
    { id: "anthropic/claude-haiku-5.5", nome: "Claude Haiku 5.5", entrada: 0.1, saida: 0.5, nivelSugerido: "light" },
    { id: "deepseek/deepseek-v4.1-flash", nome: "Deepseek V4.1 Flash", entrada: 0.0507, saida: 0.2028, nivelSugerido: "light" },
  ];
  const nv = (m) => ({ padrao: m, escolhido: null, atual: m });
  const SAMPLE = {
    modelos: {
      provedor: "openrouter", asOf: "2026-12-03", catalogo: CAT,
      niveis: { heavy: nv(CAT[0].id), medium: nv(CAT[1].id), light: nv(CAT[3].id) },
    },
    limites: { projetoUsd: null, mensalUsd: 30 },
    skills: [
      { id: "contrato-de-api", nome: "contrato-de-api", descricao: "Contrato primeiro: rotas, esquemas e erros antes do código.", origem: "ecc" },
      { id: "padrao-de-commits", nome: "padrao-de-commits", descricao: "Mensagens no imperativo, curtas, em português.", origem: "usuario" },
    ],
    avisos: [],
  };

  /* ───────── utilidades de desenho ───────── */
  const sw = (on, label, attrs, disabled) => `<button type="button" class="sv-sw" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}" ${attrs || ""}${disabled ? " disabled" : ""}><span class="sv-sw__track" aria-hidden="true"><span class="sv-sw__knob"></span></span><span class="sv-sw__t">${on ? "Ligada" : "Desligada"}</span></button>`;
  const modelOpts = (cat, sel, first) => first + cat.map((m) => `<option value="${esc(m.id)}"${m.id === sel ? " selected" : ""}>${esc(m.nome)} · ${esc(price(m))}</option>`).join("");
  const nomeModelo = (cat, id) => { const m = cat.find((x) => x.id === id); return m ? m.nome : id || "—"; };

  /* ───────── modelos e limites do chat ───────── */
  const ESFORCO = [["minimal", "Mínimo"], ["low", "Baixo"], ["medium", "Médio"], ["high", "Alto"]];
  const nomeEsforco = (e) => (ESFORCO.find((x) => x[0] === e) || ["", "Médio"])[1];
  /* modelo do Chefe; data-papel é o que faz o model-picker.js trocar o select pelo menu com pesquisa */
  function chefeHtml(M, ro) {
    const c = M.conversa && M.conversa.chefe, cat = M.catalogo || []; if (!c) return "";
    const cur = c.atual && cat.find((m) => m.id === c.atual.modelo), escolhido = c.escolhido && c.escolhido.modelo, esf = (c.atual || c.escolhido || c.padrao || {}).esforco || "medium";
    const vazio = c.padrao ? `Padrão: ${nomeModelo(cat, c.padrao.modelo)}` : "Escolha um modelo";
    return `<section class="sec" aria-labelledby="sv-h-chf"><h2 id="sv-h-chf">Modelo do Chefe</h2><p class="sub">O Chefe conversa com você e faz o trabalho no chat, em todos os níveis. Mais esforço quer dizer pensar mais antes de agir: demora mais e custa mais.</p>
      ${c.falta ? `<div class="sv-warn" role="alert">${ico("warning", 16)}<span>${esc(c.falta)}</span></div>` : ""}
      <div class="sv-grid"><label class="sv-field"><span class="sv-field__l">Modelo</span><select class="field" data-k="chefe-modelo" data-papel="chefe" aria-label="Modelo do Chefe"${ro}>${modelOpts(cat, escolhido, `<option value=""${escolhido ? "" : " selected"}>${esc(vazio)}</option>`)}</select><small class="sv-price">${cur ? `${esc(cur.nome)} · ${esc(price(cur))} por 1M tokens` : "Sem modelo, o chat simples não começa."}</small></label>
        <label class="sv-field"><span class="sv-field__l">Esforço</span><select class="field" data-k="chefe-esforco" data-esforco="chefe"${c.atual ? ro : " disabled"}>${ESFORCO.map((e) => `<option value="${e[0]}"${e[0] === esf ? " selected" : ""}>${e[1]}</option>`).join("")}</select></label></div></section>`;
  }
  /* segundo revisor do nível Máximo: liga e desliga, modelo e esforço. Some em núcleo que não o manda */
  function segundoRevisorHtml(M, ro) {
    const c = M.conversa && M.conversa.segundoRevisor, cat = M.catalogo || []; if (!c) return "";
    const cur = c.atual && cat.find((m) => m.id === c.atual.modelo), escolhido = c.escolhido && c.escolhido.modelo, esf = (c.atual || c.escolhido || c.padrao || {}).esforco || "medium", off = ro || (c.ligado ? "" : " disabled");
    const vazio = c.padrao ? `Padrão: ${nomeModelo(cat, c.padrao.modelo)}` : "Escolha um modelo";
    return `<section class="sec" aria-labelledby="sv-h-rev2"><h2 id="sv-h-rev2">Segundo revisor</h2><p class="sub">No nível Máximo, dois revisores leem a mudança sem ver o que o outro disse. Este é o segundo. Um modelo de outro fabricante costuma achar o que o primeiro deixou passar. Desligado, o recibo diz que só um revisor leu.</p>
      <div>${sw(c.ligado, "Segundo revisor", 'data-act="rev2-on" data-k="rev2-on"', ro).replace(/Ligada<|Desligada</, c.ligado ? "Ligado<" : "Desligado<")}</div>
      ${c.falta && c.ligado ? `<div class="sv-warn" role="alert">${ico("warning", 16)}<span>${esc(c.falta)}</span></div>` : ""}
      <div class="sv-grid"><label class="sv-field"><span class="sv-field__l">Modelo</span><select class="field" data-k="rev2-modelo" data-papel="segundo-revisor" aria-label="Modelo do segundo revisor"${off}>${modelOpts(cat, escolhido, `<option value=""${escolhido ? "" : " selected"}>${esc(vazio)}</option>`)}</select><small class="sv-price">${cur ? `${esc(cur.nome)} · ${esc(price(cur))} por 1M tokens` : "Sem modelo, só o primeiro revisor lê a mudança."}</small></label>
        <label class="sv-field"><span class="sv-field__l">Esforço</span><select class="field" data-k="rev2-esforco" data-esforco="segundo-revisor" aria-label="Esforço do segundo revisor"${c.atual ? off : " disabled"}>${ESFORCO.map((e) => `<option value="${e[0]}"${e[0] === esf ? " selected" : ""}>${e[1]}</option>`).join("")}</select></label></div></section>`;
  }
  function limitesHtml(L, ro) {
    ro = ro || "";
    const campo = (nome, k, rotulo, v, vazio, dica) => `<label class="sv-field"><span class="sv-field__l">${rotulo}${dica ? ` <small>${dica}</small>` : ""}</span><input class="field mono" type="text" inputmode="decimal" autocomplete="off" name="${nome}" data-k="${k}" value="${esc(v == null ? "" : String(v).replace(".", ","))}" placeholder="${esc(vazio)}"${ro}></label>`;
    return `<section class="sec" aria-labelledby="sv-h-lim"><h2 id="sv-h-lim">Limite de gasto</h2><p class="sub">O limite do mês vale para tudo: quando ele acaba, nada novo começa até o mês virar ou você aumentar o valor. O do projeto é opcional, e vazio quer dizer sem limite.</p><div data-uso></div>
          <form class="sv-lim" data-form="limites" novalidate>${campo("mensalUsd", "lim-m", "Limite do mês (US$)", L.mensalUsd, "30", "de 1 a 10.000")}${campo("projetoUsd", "lim-p", "Por projeto (US$)", L.projetoUsd, "sem limite")}
            <div class="acts"><button type="submit" class="is-primary" data-k="lim-s"${ro}>Salvar limites</button></div></form><p class="sv-err" id="sv-lim-err" role="alert" hidden></p></section>`;
  }

  function mount(el, opts) {
    const AD = g.AppData || {};
    const live = !!(AD.live && AD.core && AD.core.call);
    let tab = TABS.some((t) => t[0] === (opts && opts.tab)) ? opts.tab : "modelos";
    let data = null, dead = false;
    const open = { rm: null };   // skill com a confirmação de remoção aberta
    const pintarUso = () => { const u = el.querySelector("[data-uso]"); if (u) u.innerHTML = g.UsoMes ? g.UsoMes.html(AD.usoMes) : ""; };
    const offUso = live && AD.on ? AD.on("uso-mes", pintarUso) : null;
    el.classList.add("sv");
    el.innerHTML = `<div class="sv-body" aria-busy="true"><p class="sv-load">Carregando a configuração…</p></div>`;

    const call = (m, p, b) => AD.core.call(m, p, b);
    async function load() {
      if (!live) { el.innerHTML = `<div class="sv-body"><p class="sv-load">Sem ligação com o núcleo do Armes: a configuração não pôde ser carregada.</p></div>`; return; }   // sem dados de exemplo no app
      try { data = await call("GET", "/api/settings"); }
      catch (e) { if (dead) return; el.innerHTML = `<div class="sv-body"><div class="sec"><p class="sv-err" role="alert">${ico("warning", 16)}<span>${esc(e.message || "Não consegui ler a configuração do núcleo.")}</span></p><div class="acts"><button type="button" data-act="retry">Tentar de novo</button></div></div></div>`; return; }
      if (!dead) {
        paint(); irAoLimite();
      }
    }
    /* "Mudar o limite", de qualquer tela (#/settings/modelos?limite), cai no campo do limite do mês, pronto para escrever */
    function irAoLimite() {
      const f = /\?limite$/.test(location.hash) && el.querySelector('[data-k="lim-m"], [data-k="lim-p"]'); if (!f) return;
      history.replaceState(null, "", location.hash.replace(/\?limite$/, ""));   // o mesmo link funciona de novo
      f.scrollIntoView({ block: "center" }); f.focus({ preventScroll: true }); f.select();
    }
    g.addEventListener("hashchange", irAoLimite);
    /* redesenha mantendo o foco no mesmo controle (data-k) */
    function paint() {
      if (naFila) { faltaPintar = true; return; }   // desenhar agora desfaria à vista o que ainda está sendo gravado
      faltaPintar = false;
      if (dead || !data) return;
      const a = document.activeElement, k = a && el.contains(a) && a.dataset ? a.dataset.k : null;
      const note = live ? "" : `<p class="demo-note">${ico("info", 16)}<span>Exemplo somente leitura. No app de desktop, com o núcleo do Armes ligado, esta página mostra e muda a configuração de verdade.</span></p>`;
      const avisos = (data.avisos || []).length ? `<div class="sv-warn" role="status">${ico("warning", 16)}<ul>${data.avisos.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "";
      el.innerHTML = `<div class="sv-body">${note}${avisos}${VIEWS[tab]()}</div>`;
      pintarUso();
      if (k) { const f = el.querySelector(`[data-k="${CSS.escape(k)}"]`); if (f && !f.disabled) f.focus({ preventScroll: true }); }
      if (g.ModelPicker) { g.ModelPicker.enhance(el); if (k) { const f = el.querySelector(`[data-k="${CSS.escape(k)}"]`); const b = f && f.hidden && f.nextElementSibling && f.nextElementSibling.querySelector(".mp__btn"); if (b) b.focus({ preventScroll: true }); } }
    }
    const ro = live ? "" : " disabled";

    /* ───────── Modelos ───────── */
    function viewModelos() {
      const M = data.modelos, cat = M.catalogo || [], L = data.limites || {};
      const niveis = Object.keys(NIVEL).map((t) => {
        const n = M.niveis[t], cur = cat.find((m) => m.id === n.atual);
        return `<label class="sv-field"><span class="sv-field__l">${NIVEL[t]}</span>
          <select class="field" data-k="nivel-${t}" data-nivel="${t}"${ro}>${modelOpts(cat, n.escolhido, `<option value=""${n.escolhido ? "" : " selected"}>Padrão: ${esc(nomeModelo(cat, n.padrao))}</option>`)}</select>
          <small class="sv-price">${esc(nomeModelo(cat, n.atual))} · ${esc(price(cur))} por 1M tokens</small></label>`;
      }).join("");
      const especialistas = `<section class="sec" aria-labelledby="sv-h-niv"><h2 id="sv-h-niv">Modelo dos especialistas</h2><p class="sub">Cada especialista tem um peso: pesado, médio ou leve. Escolha o modelo de cada peso.</p><div class="sv-grid">${niveis}</div></section>`;
      const catalogo = `<section class="sec" aria-labelledby="sv-h-cat"><h2 id="sv-h-cat">Preço dos modelos</h2><p class="sub">Em US$ por 1 milhão de tokens (tabela de ${esc(M.asOf || "")}, provedor ${esc(M.provedor || "")}).</p><table class="tbl"><thead><tr><th scope="col">Modelo</th><th scope="col" class="num">Entrada</th><th scope="col" class="num">Saída</th></tr></thead><tbody>${cat.map((m) => `<tr><td>${esc(m.nome)}<br><small class="mono sv-mute">${esc(m.id)}</small></td><td class="num">${money(m.entrada)}</td><td class="num">${money(m.saida)}</td></tr>`).join("")}</tbody></table></section>`;
      return chefeHtml(M, ro) + segundoRevisorHtml(M, ro) + especialistas + limitesHtml(L, ro) + catalogo;
    }

    /* ───────── Skills ───────── */
    function viewSkills() {
      const list = data.skills || [];
      const add = `<section class="sec" aria-labelledby="sv-h-add"><h2 id="sv-h-add">Adicionar skill</h2><p class="sub">Uma skill é um texto em markdown que o chefe e os especialistas abrem quando a tarefa pede. Ela vale para todos os projetos.</p>
        <form class="sv-form" data-form="skill" novalidate>
          <label class="sv-field"><span class="sv-field__l">Nome</span><input class="field" name="nome" maxlength="120" autocomplete="off" data-k="sk-nome" placeholder="Ex.: Padrão de commits"${ro}></label>
          <label class="sv-field"><span class="sv-field__l">Descrição <small>uma linha: é o que o agente lê no índice</small></span><input class="field" name="descricao" maxlength="300" autocomplete="off" data-k="sk-desc"${ro}></label>
          <label class="sv-field sv-field--wide"><span class="sv-field__l">Conteúdo <small>cole o markdown; um front-matter com name e description preenche os campos acima</small></span><textarea class="field mono sv-md" name="conteudo" maxlength="${MAX_MD}" rows="8" data-k="sk-md" aria-describedby="sv-md-c"${ro}></textarea><small class="sv-price" id="sv-md-c">0 de ${MAX_MD.toLocaleString("pt-BR")} caracteres</small></label>
          <p class="sv-err sv-field--wide" id="sv-sk-err" role="alert" hidden></p>
          <div class="acts sv-field--wide"><button type="submit" class="is-primary" data-k="sk-add"${ro}>${ico("plus", 16)} Adicionar skill</button></div></form></section>`;
      const items = list.map((s) => {
        const user = s.origem === "usuario", id = esc(s.id);
        return `<li class="sv-item"><div class="sv-item__hd"><div class="sv-item__tx"><strong>${esc(s.nome)}</strong> <span class="tag">${ORIGEM[s.origem] || esc(s.origem)}</span><p>${esc(s.descricao)}</p></div>
          ${user ? `<div class="acts"><button type="button" data-act="rm" data-id="${id}" data-k="rm-${id}"${ro}>Remover…</button></div>` : ""}</div>
          ${open.rm === s.id ? `<div class="row row--ask"><span>Remover a skill ${esc(s.nome)}? O arquivo dela sai dos dados do Armes e isso não dá para desfazer.</span><div class="acts"><button type="button" class="is-primary" data-act="rm-yes" data-id="${id}" data-k="rmy-${id}">Remover</button><button type="button" data-act="rm-no" data-id="${id}">Cancelar</button></div></div>` : ""}</li>`;
      }).join("");
      return `<section class="sec" aria-labelledby="sv-h-sk"><h2 id="sv-h-sk">Disponíveis <span class="tag">${list.length}</span></h2><p class="sub">Guias que o chefe e os especialistas abrem quando a tarefa pede. As do Armes e do ECC vêm com o app; as suas podem ser removidas.</p><ul class="rows sv-list">${items || '<li class="sv-mute">Nenhuma skill.</li>'}</ul></section>` + add;
    }

    const VIEWS = { modelos: viewModelos, skills: viewSkills };

    /* ───────── ações ───────── */
    /* uma gravação de cada vez, na ordem em que você mudou: antes, a segunda era descartada sem aviso. `fn` grava e já deixa `data` em
       dia, e só monta o pedido na vez dele, porque a gravação anterior pode ter mudado `data`. A tela é redesenhada depois da última.
       Devolve o que `fn` devolveu, ou null se o núcleo recusou */
    let fila = Promise.resolve(), naFila = 0, faltaPintar = false;
    function act(fn, okMsg, btn) {
      if (!live) return Promise.resolve(null);
      naFila++; if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }
      const vez = fila.then(fn).then((r) => { faltaPintar = true; const t = typeof okMsg === "function" ? okMsg(r) : okMsg; if (t) toast(t); return r; })
        .catch((e) => {
          if (e) toast(e.message || "O núcleo recusou o pedido.");   // null = o formulário já mostrou o erro
          if (btn && btn.matches("select")) faltaPintar = true;   // recusado: a lista volta ao que está gravado
          return null;
        })
        .then((r) => { naFila--; if (btn && btn.isConnected) { btn.disabled = false; btn.removeAttribute("aria-busy"); } if (faltaPintar) paint(); return r; });
      fila = vez.catch(() => null);   // um erro ao desenhar não pode travar o que vem depois
      return vez;
    }
    const reread = async () => { data = await call("GET", "/api/settings"); };
    const gravar = async (corpo) => (data = await call("PUT", "/api/settings/models", corpo));
    const gravarReler = async (m, rota, corpo) => { const r = await call(m, rota, corpo); await reread(); return r; };

    async function onChange(e) {
      const s = e.target;
      if (s.matches("select[data-nivel]")) {
        const t = s.dataset.nivel, v = s.value || null;
        await act(() => gravar({ niveis: { [t]: v } }), () => `Peso ${NIVEL[t].toLowerCase()}: ${v ? nomeModelo(data.modelos.catalogo, v) : "modelo padrão"}.`, s);
      } else if (s.matches('select[data-papel="chefe"], select[data-esforco="chefe"]')) {
        /* modelo e esforço vão juntos, como estão na tela; "Padrão" devolve os dois ao padrão */
        const soEsforco = s.dataset.esforco === "chefe", esforco = el.querySelector('[data-esforco="chefe"]').value;
        let modelo = s.value;
        await act(() => { if (soEsforco) modelo = data.modelos.conversa.chefe.atual.modelo; return gravar({ conversa: { chefe: modelo ? { modelo, esforco } : null } }); }, () => (modelo ? `Chefe: ${nomeModelo(data.modelos.catalogo, modelo)}, esforço ${nomeEsforco(esforco).toLowerCase()}.` : "Chefe: modelo padrão."), s);
      } else if (s.matches('select[data-papel="segundo-revisor"], select[data-esforco="segundo-revisor"]')) {
        /* aqui só o esforço pode mudar sozinho, com o modelo no padrão. "Padrão" devolve os dois, e ligado continua como está */
        const soEsforco = s.dataset.esforco === "segundo-revisor", v = s.value;
        const esforco = el.querySelector('[data-esforco="segundo-revisor"]').value, corpo = soEsforco ? { esforco } : v ? { modelo: v, esforco } : null;
        await act(() => gravar({ conversa: { segundoRevisor: corpo } }), () => (soEsforco ? `Segundo revisor: esforço ${nomeEsforco(esforco).toLowerCase()}.` : corpo ? `Segundo revisor: ${nomeModelo(data.modelos.catalogo, v)}.` : "Segundo revisor: modelo padrão."), s);
      }
    }
    function onInput(e) {
      const t = e.target;
      if (t.name === "conteudo") {
        const c = el.querySelector("#sv-md-c"); if (c) c.textContent = `${t.value.length.toLocaleString("pt-BR")} de ${MAX_MD.toLocaleString("pt-BR")} caracteres`;
        const f = t.form, fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(t.value);
        if (fm && f) {
          const get = (k) => { const m = new RegExp("^" + k + "\\s*:\\s*(.+)$", "mi").exec(fm[1]); return m ? m[1].trim().replace(/^['"]|['"]$/g, "") : ""; };
          if (!f.nome.value && get("name")) f.nome.value = get("name");
          if (!f.descricao.value && get("description")) f.descricao.value = get("description");
        }
      }
    }
    async function onSubmit(e) {
      e.preventDefault();
      const f = e.target;
      if (f.dataset.form === "limites") {
        const err = el.querySelector("#sv-lim-err"); err.hidden = true; f.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
        const num = (v) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
        const body = { projetoUsd: num(f.projetoUsd.value), mensalUsd: num(f.mensalUsd.value) };   // mês vazio volta ao padrão: ele não se desliga
        if (body.mensalUsd !== null && !(body.mensalUsd >= 1 && body.mensalUsd <= 10000)) { err.textContent = "O limite do mês vai de US$ 1 a US$ 10.000. Vazio volta para US$ 30."; err.hidden = false; f.mensalUsd.setAttribute("aria-invalid", "true"); f.mensalUsd.focus(); return; }
        for (const [k, v] of Object.entries(body)) if (v !== null && !(v > 0)) { err.textContent = "Use um valor em US$ maior que zero, ou deixe vazio para não ter limite."; err.hidden = false; f[k].setAttribute("aria-invalid", "true"); f[k].focus(); return; }
        const r = await act(() => gravar({ limites: body }), "Limites de gasto salvos.", f.querySelector("[type=submit]"));
        if (r) AD.core.usoMes();
      } else if (f.dataset.form === "skill") {
        const err = el.querySelector("#sv-sk-err"); err.hidden = true;
        const bad = (t, field) => { err.textContent = t; err.hidden = false; if (field) { field.setAttribute("aria-invalid", "true"); field.focus(); } };
        f.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
        const nome = f.nome.value.trim(), descricao = f.descricao.value.trim(), conteudo = f.conteudo.value;
        if (!nome) return bad("Dê um nome à skill.", f.nome);
        if (!descricao) return bad("Escreva uma descrição de uma linha: é o que o agente lê para decidir usar a skill.", f.descricao);
        if (!conteudo.trim()) return bad("Cole o conteúdo da skill (markdown).", f.conteudo);
        const btn = f.querySelector("[type=submit]");
        const made = await act(async () => {
          let r; try { r = await call("POST", "/api/settings/skills", { nome, descricao, conteudo }); }
          catch (x) { bad(x.message || "Não consegui adicionar a skill."); throw null; }
          await reread(); return r;
        }, (x) => `Skill ${x.nome} adicionada.`, btn);
        if (!made) return;
        const f2 = el.querySelector(`[data-k="rm-${CSS.escape(made.id)}"]`); if (f2) f2.focus({ preventScroll: true });
      }
    }
    async function onClick(e) {
      const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
      const a = b.dataset.act, id = b.dataset.id;
      if (a === "retry") return load();
      if (a === "rm") { open.rm = id; paint(); const y = el.querySelector(`[data-k="rmy-${CSS.escape(id)}"]`); if (y) y.focus({ preventScroll: true }); }
      else if (a === "rm-no") { open.rm = null; paint(); const f = el.querySelector(`[data-k="rm-${CSS.escape(id)}"]`); if (f) f.focus({ preventScroll: true }); }
      else if (a === "rm-yes") {
        const s = data.skills.find((x) => x.id === id);
        const r = await act(async () => { const x = await gravarReler("DELETE", "/api/settings/skills/" + encodeURIComponent(id)); if (open.rm === id) open.rm = null; return x; }, `Skill ${s ? s.nome : id} removida.`, b);
        if (r) { const f = el.querySelector(".sv-list [data-act]") || el.querySelector('[data-k="sk-nome"]'); if (f) f.focus({ preventScroll: true }); }
      } else if (a === "rev2-on") {
        const on = !data.modelos.conversa.segundoRevisor.ligado;
        await act(() => gravar({ conversa: { segundoRevisor: { ligado: on } } }), `Segundo revisor ${on ? "ligado" : "desligado"}.`, b);
      }
    }
    function onKey(e) {
      if (e.key !== "Escape") return;
      if (open.rm) { const id = open.rm; open.rm = null; paint(); const f = el.querySelector(`[data-k="rm-${CSS.escape(id)}"]`); if (f) f.focus(); e.stopPropagation(); }
    }
    el.addEventListener("change", onChange); el.addEventListener("input", onInput); el.addEventListener("submit", onSubmit); el.addEventListener("click", onClick); el.addEventListener("keydown", onKey);
    load();
    return {
      el,
      setTab(t) { if (!VIEWS[t]) return; tab = t; open.rm = null; paint(); },
      destroy() { dead = true; if (offUso) offUso(); g.removeEventListener("hashchange", irAoLimite); el.removeEventListener("change", onChange); el.removeEventListener("input", onInput); el.removeEventListener("submit", onSubmit); el.removeEventListener("click", onClick); el.removeEventListener("keydown", onKey); el.innerHTML = ""; el.classList.remove("sv"); },
    };
  }

  g.SettingsView = { TABS, mount, SAMPLE, chefeHtml, segundoRevisorHtml, limitesHtml };
})(window);
