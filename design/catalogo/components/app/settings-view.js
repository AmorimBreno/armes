/* Armes · abas de Configurações que falam com o núcleo: Modelos, Skills, Ferramentas e Técnicas (#/settings/<aba>).
   SettingsView.mount(el, { tab }) -> { el, destroy() }   (tab: "modelos" | "skills" | "ferramentas" | "tecnicas")
   SettingsView.TABS = [[id, rótulo, ícone], ...]

   Modo real (window.armesDesktop.core + core-link.js): lê GET /api/settings e muda por PUT/PATCH/POST/DELETE com o token
   (AppData.core.call). Sem o núcleo (navegador, catálogo): mostra dados de exemplo, somente leitura, com uma nota.
   Contrato das rotas: docs/API.md, seção "Configurações". Cada aba é uma função de desenho + um manipulador de eventos
   por delegação: para acrescentar uma aba, some uma entrada em TABS e uma em VIEWS. */
(function (g) {
  "use strict";
  const H = g.Hz || {};
  const ico = H.ico || ((n) => "");
  const esc = H.esc || ((s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const toast = (t) => (H.toast ? H.toast(esc(t)) : null);

  const TABS = [["modelos", "Modelos", "sparkle"], ["skills", "Skills", "list"], ["ferramentas", "Ferramentas", "code"], ["tecnicas", "Técnicas", "bench"], ["bancadas", "Bancadas", "layout"]];
  const NIVEL = { heavy: ["Pesado", "planejar, arquitetar"], medium: ["Médio", "orquestrar, implementar, revisar"], light: ["Leve", "código mecânico, pesquisa"] };
  const PAPEL = { planejador: "Planejador", implementador: "Implementador", verificador: "Verificador", pesquisador: "Pesquisador", revisor: "Revisor", orquestrador: "Orquestrador" };
  const MODO = { default: "Padrão", acceptEdits: "Aceitar edições", plan: "Planejar", autonomous: "Autônomo" };
  const ACAO = { allow: "livre", ask: "pede aprovação", deny: "bloqueada" };
  const TIPO = { skill: "Skill", "tool-perfil": "Ferramentas", "perfil-agente": "Perfil de agente", verificador: "Verificador", fluxo: "Fluxo", comando: "Comando", mcp: "MCP" };
  const ORIGEM = { embutida: "Vem com o Armes", usuario: "Sua", ecc: "ECC" };
  /* nomes de papel que ainda chegam em inglês nos textos do núcleo (descrição de técnica): na tela, em português */
  const ptPapel = (s) => String(s == null ? "" : s).replace(/\bPlanners?\b/g, "Planejador").replace(/\bImplementers?\b/g, "Implementador").replace(/\bVerifiers?\b/g, "Verificador");
  const MAX_MD = 16000;

  const money = (n) => (n == null ? "—" : "US$ " + (+n).toLocaleString("pt-BR", { minimumFractionDigits: n > 0 && n < 0.01 ? 4 : 2, maximumFractionDigits: n > 0 && n < 0.01 ? 4 : 2 }));
  const price = (m) => (m && m.entrada != null ? `${money(m.entrada)} / ${money(m.saida)}` : "preço não tabelado");
  const pct = (x) => (x == null ? "—" : Math.round(x * 100) + "%");

  /* ───────── dados de exemplo (modo mock): mesmo formato do GET /api/settings ───────── */
  const CAT = [
    { id: "anthropic/claude-opus-5.5", nome: "Claude Opus 5.5", entrada: 4, saida: 20, nivelSugerido: "heavy" },
    { id: "anthropic/claude-sonnet-5.5", nome: "Claude Sonnet 5.5", entrada: 2, saida: 10, nivelSugerido: "medium" },
    { id: "anthropic/claude-haiku-5.5", nome: "Claude Haiku 5.5", entrada: 0.1, saida: 0.5, nivelSugerido: "light" },
    { id: "deepseek/deepseek-v4.1-flash", nome: "Deepseek V4.1 Flash", entrada: 0.0507, saida: 0.2028, nivelSugerido: "light" },
  ];
  const nv = (m) => ({ padrao: m, escolhido: null, atual: m });
  const met = (n, ok, c, t) => ({ amostras: n, custoTotal: c * n, custoMedio: c, taxaSucesso: n ? ok : null, turnosMedios: t });
  const allow = (a, b, c, d) => ({ default: a, acceptEdits: b, plan: c, autonomous: d });
  const SAMPLE = {
    modelos: {
      provedor: "openrouter", asOf: "2026-12-03", catalogo: CAT,
      niveis: { heavy: nv(CAT[0].id), medium: nv(CAT[1].id), light: nv(CAT[3].id) },
      papeis: { planejador: { nivel: "heavy", escolhido: null, atual: CAT[0].id }, implementador: { nivel: "medium", escolhido: null, atual: CAT[1].id }, verificador: { nivel: "medium", escolhido: null, atual: CAT[1].id }, pesquisador: { nivel: "light", escolhido: null, atual: CAT[3].id }, revisor: { nivel: "medium", escolhido: null, atual: CAT[1].id }, orquestrador: { nivel: null, escolhido: null, atual: null } },
    },
    limites: { projetoUsd: null, execucaoUsd: null, execucaoPadrao: 0.5 },
    papeis: Object.keys(PAPEL),
    bancadas: [{ id: "api", nome: "API", agentes: [{ id: "implementador", papel: "implementador", principal: true }, { id: "revisor", papel: "revisor", principal: false }] }, { id: "front-end", nome: "Front-end", agentes: [{ id: "implementador", papel: "implementador", principal: true }, { id: "revisor", papel: "revisor", principal: false }] }],
    tools: [
      { name: "read_file", descricao: "Lê um arquivo de texto. Leia um arquivo antes de editá-lo.", permissao: allow("allow", "allow", "allow", "allow"), papeis: {}, padrao: ["planejador", "implementador", "verificador", "pesquisador", "revisor"], ativa: true },
      { name: "write_file", descricao: "Grava (cria ou sobrescreve) um arquivo inteiro.", permissao: allow("ask", "allow", "deny", "allow"), papeis: {}, padrao: ["implementador", "verificador"], ativa: true },
      { name: "edit_file", descricao: "Substitui um trecho de um arquivo.", permissao: allow("ask", "allow", "deny", "allow"), papeis: {}, padrao: ["implementador", "verificador"], ativa: true },
      { name: "list_dir", descricao: "Lista um diretório.", permissao: allow("allow", "allow", "allow", "allow"), papeis: {}, padrao: ["planejador", "implementador", "verificador", "pesquisador", "revisor"], ativa: true },
      { name: "bash", descricao: "Executa um comando no espaço de trabalho (bash).", permissao: allow("allow", "allow", "deny", "allow"), papeis: {}, padrao: ["implementador", "verificador"], ativa: true },
    ].map((t) => Object.assign(t, { papeis: Object.fromEntries(Object.keys(PAPEL).map((p) => [p, true])) })),
    skills: [
      { id: "01-api-design-rest-openapi", nome: "Design de APIs REST e Contrato OpenAPI 3.1", descricao: "Contrato primeiro: rotas, esquemas e erros antes do código.", origem: "ecc", versao: "cd9764fc", ativa: true, bancadas: ["api"], agentes: ["api/implementador"] },
      { id: "08-code-review-anti-slop", nome: "Revisão de código sem marcas de geração", descricao: "Lista curta e priorizada do que corrigir.", origem: "ecc", versao: "d2c5c858", ativa: true, bancadas: ["api", "front-end"], agentes: ["api/revisor", "front-end/revisor"] },
      { id: "padrao-de-commits", nome: "Padrão de commits", descricao: "Mensagens no imperativo, curtas, em português.", origem: "usuario", versao: "1", ativa: true, bancadas: ["api"], agentes: ["api/implementador", "api/revisor"] },
    ],
    tecnicas: {
      tipos: [], issues: [],
      tecnicas: [
        { id: "perfil-v17", tipo: "perfil-agente", versao: "17", nome: "Perfil de agente v17", descricao: "Laço do agente com ferramentas medido no bench.", origem: "embutida", ativa: true, metricas: met(12, 0.92, 0.031, 7.5) },
        { id: "plano-e-execucao", tipo: "fluxo", versao: "1", nome: "Planejar, aprovar e executar", descricao: "Planejador, aprovação e Implementador.", origem: "embutida", ativa: true, metricas: met(5, 0.8, 0.012, 4) },
        { id: "verificar-antes-de-parar", tipo: "verificador", versao: "1", nome: "Verificar antes de parar", descricao: "Roda a checagem antes de encerrar.", origem: "embutida", ativa: true, metricas: met(12, 0.92, 0.031, 7.5) },
        { id: "padrao-de-commits", tipo: "skill", versao: "1", nome: "Padrão de commits", descricao: "Mensagens no imperativo.", origem: "usuario", ativa: true, metricas: met(0, 0, 0, 0) },
      ],
    },
    avisos: [],
  };

  /* ───────── utilidades de desenho ───────── */
  const sw = (on, label, attrs, disabled) => `<button type="button" class="sv-sw" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}" ${attrs || ""}${disabled ? " disabled" : ""}><span class="sv-sw__track" aria-hidden="true"><span class="sv-sw__knob"></span></span><span class="sv-sw__t">${on ? "Ligada" : "Desligada"}</span></button>`;
  const modelOpts = (cat, sel, first) => first + cat.map((m) => `<option value="${esc(m.id)}"${m.id === sel ? " selected" : ""}>${esc(m.nome)} · ${esc(price(m))}</option>`).join("");
  const nomeModelo = (cat, id) => { const m = cat.find((x) => x.id === id); return m ? m.nome : id || "—"; };

  /* ───────── modelos e limites dos níveis do chat simples (só em núcleo com "niveis" em /api/versao) ───────── */
  const ESFORCO = [["minimal", "Mínimo"], ["low", "Baixo"], ["medium", "Médio"], ["high", "Alto"]];
  const nomeEsforco = (e) => (ESFORCO.find((x) => x[0] === e) || ["", "Médio"])[1];
  /* modelo do Chefe; data-papel é o que faz o model-picker.js trocar o select pelo menu com pesquisa */
  function chefeHtml(M, ro) {
    const c = M.conversa && M.conversa.chefe, cat = M.catalogo || []; if (!c) return "";
    const cur = c.atual && cat.find((m) => m.id === c.atual.modelo), escolhido = c.escolhido && c.escolhido.modelo, esf = (c.atual || c.escolhido || c.padrao || {}).esforco || "medium";
    const vazio = c.padrao ? `Padrão: ${nomeModelo(cat, c.padrao.modelo)}` : "Escolha um modelo";
    return `<section class="sec" aria-labelledby="sv-h-chf"><h2 id="sv-h-chf">Modelo do Chefe</h2><p class="sub">O Chefe conversa com você e faz o trabalho no chat simples, em todos os níveis. Mais esforço quer dizer pensar mais antes de agir: demora mais e custa mais.</p>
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
  /* o: { ro, niveis }. Sem níveis (núcleo antigo), os dois tetos de sempre */
  function limitesHtml(L, o) {
    const { ro = "", niveis = false } = o || {}, val = (v) => (v == null ? "" : String(v).replace(".", niveis ? "," : "."));
    const campo = (nome, k, rotulo, v, vazio, dica) => `<label class="sv-field"><span class="sv-field__l">${rotulo}${dica ? ` <small>${dica}</small>` : ""}</span><input class="field mono" type="text" inputmode="decimal" autocomplete="off" name="${nome}" data-k="${k}" value="${esc(val(v))}" placeholder="${esc(vazio)}"${ro}></label>`;
    const padrao = val(L.execucaoPadrao);
    return `<section class="sec" aria-labelledby="sv-h-lim"><h2 id="sv-h-lim">Limite de gasto</h2><p class="sub">${niveis
      ? `O limite do mês vale para tudo: quando ele acaba, nada novo começa até o mês virar ou você aumentar o valor. Os outros dois são opcionais, e vazio quer dizer sem limite. O de execução só vale nas bancadas; sem ele, usa ${money(L.execucaoPadrao)}.`
      : `Vazio = sem limite. Atingido o limite do projeto, nada novo começa nele (o que já rodou fica guardado). O limite por execução para o trabalho no meio; sem ele, vale o padrão de ${money(L.execucaoPadrao)}.`}</p>${niveis ? '<div data-uso></div>' : ""}
          <form class="sv-lim" data-form="limites" novalidate>${niveis ? campo("mensalUsd", "lim-m", "Limite do mês (US$)", L.mensalUsd, "30", "de 1 a 10.000") : ""}${campo("projetoUsd", "lim-p", "Por projeto (US$)", L.projetoUsd, "sem limite")}
            ${campo("execucaoUsd", "lim-e", niveis ? "Por execução das bancadas (US$)" : "Por execução (US$)", L.execucaoUsd, padrao)}
            <div class="acts"><button type="submit" class="is-primary" data-k="lim-s"${ro}>Salvar limites</button></div></form><p class="sv-err" id="sv-lim-err" role="alert" hidden></p></section>`;
  }

  function mount(el, opts) {
    if (opts && opts.tab === "bancadas" && g.BenchConfig) return g.BenchConfig.library(el);   // biblioteca e editor de bancadas (bench-config.js)
    const AD = g.AppData || {};
    const live = !!(AD.live && AD.core && AD.core.call);
    let tab = TABS.some((t) => t[0] === (opts && opts.tab)) ? opts.tab : "modelos";
    let data = null, dead = false;
    let licoes = null, stocktake = null;
    const open = { where: null, rm: null, met: null, banc: false };   // editor aberto (skill), confirmação de remoção, métricas abertas, modelos das bancadas
    const metCache = {};
    const comNiveis = () => !!(live && AD.core.temNiveis && AD.core.temNiveis() && data && data.limites && data.limites.mensalUsd !== undefined);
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
        if (tab === "tecnicas" && live) loadTecnicasExtras();
      }
    }
    /* "Mudar o limite", de qualquer tela (#/settings/modelos?limite), cai no campo do limite do mês, pronto para escrever */
    function irAoLimite() {
      const f = /\?limite$/.test(location.hash) && el.querySelector('[data-k="lim-m"], [data-k="lim-p"]'); if (!f) return;
      history.replaceState(null, "", location.hash.replace(/\?limite$/, ""));   // o mesmo link funciona de novo
      f.scrollIntoView({ block: "center" }); f.focus({ preventScroll: true }); f.select();
    }
    g.addEventListener("hashchange", irAoLimite);
    async function loadTecnicasExtras() {
      if (!live || dead) return;
      try {
        const r = await call("GET", "/api/tecnicas/licoes");
        if (!dead) { licoes = Array.isArray(r && r.licoes) ? r.licoes : []; paint(); }
      } catch (e) { /* opcional */ }
    }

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
        return `<label class="sv-field"><span class="sv-field__l">${NIVEL[t][0]} <small>${NIVEL[t][1]}</small></span>
          <select class="field" data-k="nivel-${t}" data-nivel="${t}"${ro}>${modelOpts(cat, n.escolhido, `<option value=""${n.escolhido ? "" : " selected"}>Padrão: ${esc(nomeModelo(cat, n.padrao))}</option>`)}</select>
          <small class="sv-price">${esc(nomeModelo(cat, n.atual))} · ${esc(price(cur))} por 1M tokens</small></label>`;
      }).join("");
      const papeis = Object.keys(PAPEL).filter((p) => M.papeis[p]).map((p) => {
        const x = M.papeis[p], seg = x.nivel ? `Segue o peso ${NIVEL[x.nivel][0].toLowerCase()}` : "Segue o peso de cada pedido";
        const cur = cat.find((m) => m.id === x.atual);
        return `<label class="sv-field"><span class="sv-field__l">${PAPEL[p]}${x.nivel ? ` <small>peso ${NIVEL[x.nivel][0].toLowerCase()}</small>` : ""}</span>
          <select class="field" data-k="papel-${p}" data-papel="${p}"${ro}>${modelOpts(cat, x.escolhido, `<option value=""${x.escolhido ? "" : " selected"}>${esc(seg)}</option>`)}</select>
          <small class="sv-price">${cur ? `${esc(cur.nome)} · ${esc(price(cur))} por 1M tokens` : "Conforme o peso de cada pedido"}</small></label>`;
      }).join("");
      const novo = comNiveis(), limites = limitesHtml(L, { ro, niveis: novo });
      const peso = ["sv-h-niv", "Modelo por peso", "Cada agente tem um peso: pesado, médio ou leve. Escolha o modelo de cada um.", niveis], papel = ["sv-h-pap", "Modelo por papel", "Um papel pode usar um modelo diferente do peso dele.", papeis];
      const secao = (s) => `<section class="sec" aria-labelledby="${s[0]}"><h2 id="${s[0]}">${s[1]}</h2><p class="sub">${s[2]}</p><div class="sv-grid">${s[3]}</div></section>`;
      const grupo = (s) => `<div class="sv-banc__g" role="group" aria-labelledby="${s[0]}"><h3 id="${s[0]}">${s[1]}</h3><p class="sub">${s[2]}</p><div class="sv-grid">${s[3]}</div></div>`;
      const catalogo = `<section class="sec" aria-labelledby="sv-h-cat"><h2 id="sv-h-cat">Preço dos modelos</h2><p class="sub">Em US$ por 1 milhão de tokens (tabela de ${esc(M.asOf || "")}, provedor ${esc(M.provedor || "")}).</p><table class="tbl"><thead><tr><th scope="col">Modelo</th>${novo ? "" : '<th scope="col">Peso sugerido</th>'}<th scope="col" class="num">Entrada</th><th scope="col" class="num">Saída</th></tr></thead><tbody>${cat.map((m) => `<tr><td>${esc(m.nome)}<br><small class="mono sv-mute">${esc(m.id)}</small></td>${novo ? "" : `<td>${NIVEL[m.nivelSugerido][0]}</td>`}<td class="num">${money(m.entrada)}</td><td class="num">${money(m.saida)}</td></tr>`).join("")}</tbody></table></section>`;
      if (!novo) return secao(peso) + secao(papel) + limites + catalogo;
      /* no chat simples quem manda é o Modelo do Chefe: peso e papel só existem nos projetos com bancadas, e ficam dobrados */
      return chefeHtml(M, ro) + segundoRevisorHtml(M, ro) + limites + `<details class="sec sv-banc" data-banc${open.banc ? " open" : ""}><summary><h2>Bancadas</h2>${ico("chevron-down", 18)}</summary><p class="sub">Só vale nos projetos com bancadas. No chat simples não muda nada.</p>${grupo(peso)}${grupo(papel)}</details>` + catalogo;
    }

    /* ───────── Skills ───────── */
    const nomeBancada = (id) => { const b = (data.bancadas || []).find((x) => x.id === id); return b ? b.nome : id; };
    function onde(s) {
      if (!s.bancadas.length) return "Não está em nenhuma bancada.";
      return "Usada em: " + s.bancadas.map((b) => { const ag = s.agentes.filter((x) => x.startsWith(b + "/")).map((x) => x.split("/")[1]); return `${nomeBancada(b)}${ag.length ? ` (${ag.join(", ")})` : ""}`; }).join("; ") + ".";
    }
    function editorOnde(s) {
      return `<div class="sv-ed" role="group" aria-label="Onde usar ${esc(s.nome)}">${(data.bancadas || []).map((b) => {
        const onB = s.bancadas.includes(b.id);
        return `<fieldset class="sv-ed__b"><legend><label><input type="checkbox" data-eb="${esc(b.id)}"${onB ? " checked" : ""}> ${esc(b.nome)}</label></legend><div class="sv-ed__ag">${b.agentes.map((a) => `<label><input type="checkbox" data-ea="${esc(b.id)}/${esc(a.id)}"${s.agentes.includes(b.id + "/" + a.id) ? " checked" : ""}${onB ? "" : " disabled"}> ${esc(a.id)}${a.principal ? ' <small class="sv-mute">principal</small>' : ""}</label>`).join("")}</div></fieldset>`;
      }).join("")}<div class="acts"><button type="button" class="is-primary" data-act="where-save" data-id="${esc(s.id)}" data-k="ws-${esc(s.id)}">Salvar</button><button type="button" data-act="where-reset" data-id="${esc(s.id)}">Voltar ao padrão</button><button type="button" data-act="where" data-id="${esc(s.id)}">Cancelar</button></div></div>`;
    }
    function viewSkills() {
      const list = data.skills || [];
      const add = `<section class="sec" aria-labelledby="sv-h-add"><h2 id="sv-h-add">Adicionar skill</h2><p class="sub">Uma skill é um texto em markdown que entra no prompt dos agentes das bancadas onde você ligar. Passa pelo mesmo filtro das skills do ECC: sem front-matter executável, sem comentários HTML, até 110 linhas.</p>
        <form class="sv-form" data-form="skill" novalidate>
          <label class="sv-field"><span class="sv-field__l">Nome</span><input class="field" name="nome" maxlength="120" autocomplete="off" data-k="sk-nome" placeholder="Ex.: Padrão de commits"${ro}></label>
          <label class="sv-field"><span class="sv-field__l">Descrição <small>uma linha: é o que o agente lê no índice</small></span><input class="field" name="descricao" maxlength="300" autocomplete="off" data-k="sk-desc"${ro}></label>
          <label class="sv-field sv-field--wide"><span class="sv-field__l">Conteúdo <small>cole o markdown; um front-matter com name e description preenche os campos acima</small></span><textarea class="field mono sv-md" name="conteudo" maxlength="${MAX_MD}" rows="8" data-k="sk-md" aria-describedby="sv-md-c"${ro}></textarea><small class="sv-price" id="sv-md-c">0 de ${MAX_MD.toLocaleString("pt-BR")} caracteres</small></label>
          <fieldset class="sv-chips sv-field--wide"><legend>Ligar nas bancadas</legend>${(data.bancadas || []).map((b) => `<label class="sv-chk"><input type="checkbox" name="bancadas" value="${esc(b.id)}"${ro}> ${esc(b.nome)}</label>`).join("")}</fieldset>
          <p class="sv-err sv-field--wide" id="sv-sk-err" role="alert" hidden></p>
          <div class="acts sv-field--wide"><button type="submit" class="is-primary" data-k="sk-add"${ro}>${ico("plus", 16)} Adicionar skill</button></div></form></section>`;
      const items = list.map((s) => {
        const user = s.origem === "usuario", id = esc(s.id);
        return `<li class="sv-item${s.ativa ? "" : " is-off"}"><div class="sv-item__hd"><div class="sv-item__tx"><strong>${esc(s.nome)}</strong> <span class="tag">${user ? "Sua" : "ECC"}</span><small class="mono sv-mute">${id} · ${/^d/.test(s.versao || "") ? "v" : "versão "}${esc(s.versao || "")}</small><p>${esc(s.descricao)}</p><p class="sv-where">${esc(onde(s))}</p></div>
          <div class="acts">${sw(s.ativa, (s.ativa ? "Desligar" : "Ligar") + " a skill " + s.nome, `data-act="skill-on" data-id="${id}" data-k="son-${id}"`, !live)}<button type="button" data-act="where" data-id="${id}" data-k="wh-${id}" aria-expanded="${open.where === s.id}"${ro}>Onde usar…</button>${user ? `<button type="button" data-act="rm" data-id="${id}" data-k="rm-${id}"${ro}>Remover…</button>` : ""}</div></div>
          ${open.where === s.id ? editorOnde(s) : ""}
          ${open.rm === s.id ? `<div class="row row--ask"><span>Remover a skill ${esc(s.nome)}? A pasta dela sai dos dados do Armes e isso não dá para desfazer.</span><div class="acts"><button type="button" class="is-primary" data-act="rm-yes" data-id="${id}" data-k="rmy-${id}">Remover</button><button type="button" data-act="rm-no" data-id="${id}">Cancelar</button></div></div>` : ""}</li>`;
      }).join("");
      return `<section class="sec" aria-labelledby="sv-h-sk"><h2 id="sv-h-sk">Skills <span class="tag">${list.length}</span></h2><p class="sub">As do ECC vêm curadas com o Armes e podem ser desligadas ou levadas a outras bancadas; as suas podem também ser removidas.</p><ul class="rows sv-list">${items || '<li class="sv-mute">Nenhuma skill.</li>'}</ul></section>` + add;
    }

    /* ───────── Ferramentas ───────── */
    function viewTools() {
      const papeis = data.papeis || Object.keys(PAPEL);
      const items = (data.tools || []).map((t) => {
        const perm = Object.keys(MODO).map((m) => `${MODO[m]}: ${ACAO[t.permissao[m]] || t.permissao[m]}`).join(" · ");
        return `<li class="sv-item${t.ativa ? "" : " is-off"}"><div class="sv-item__hd"><div class="sv-item__tx"><strong class="mono">${esc(t.name)}</strong><p>${esc(t.descricao)}</p><p class="sv-where">Permissão por modo: ${esc(perm)}${t.name === "bash" ? ". Comandos como rm, git e npm pedem aprovação; rede, privilégio e segredos são bloqueados." : "."}</p></div>
          <div class="acts">${sw(t.ativa, (t.ativa ? "Desligar" : "Ligar") + " " + t.name + " para todos os papéis", `data-act="tool-on" data-tool="${esc(t.name)}" data-k="ton-${esc(t.name)}"`, !live)}</div></div>
          <div class="sv-papeis" role="group" aria-label="Papéis que podem usar ${esc(t.name)}"><span class="sv-mute">Por papel:</span>${papeis.map((p) => { const on = !!t.papeis[p]; return `<button type="button" class="sv-chip" role="switch" aria-checked="${on}" data-act="tool-papel" data-tool="${esc(t.name)}" data-papel="${p}" data-k="tp-${esc(t.name)}-${p}"${!live || !t.ativa ? " disabled" : ""}>${on ? ico("check", 14) : ico("close", 14)}${esc(PAPEL[p] || p)}</button>`; }).join("")}</div>
          <small class="sv-mute">Na definição das bancadas: ${t.padrao.length ? esc(t.padrao.map((p) => (PAPEL[p] || p).toLowerCase()).join(", ")) : "nenhum papel"}.</small></li>`;
      }).join("");
      return `<section class="sec" aria-labelledby="sv-h-tl"><h2 id="sv-h-tl">Ferramentas</h2><p class="sub">O que os agentes podem usar. Desligar vale para as próximas execuções (o que está rodando termina como começou). Ligar de novo devolve o que a definição da bancada dá ao papel: nada é acrescentado além dela.</p><ul class="rows sv-list">${items}</ul></section>`;
    }

    /* ───────── Técnicas ───────── */
    function metRows(m) {
      const t = (rows, k, lab) => `<table class="tbl sv-mt"><thead><tr><th scope="col">${lab}</th><th scope="col" class="num">Execuções</th><th scope="col" class="num">Sucesso</th><th scope="col" class="num">Custo médio</th><th scope="col" class="num">Turnos</th></tr></thead><tbody>${rows.map((r) => `<tr><td class="mono">${esc(r[k])}</td><td class="num">${r.amostras}</td><td class="num">${pct(r.taxaSucesso)}</td><td class="num">${money(r.custoMedio)}</td><td class="num">${(+r.turnosMedios).toLocaleString("pt-BR")}</td></tr>`).join("")}</tbody></table>`;
      if (!m) return `<p class="sv-mute">Carregando as métricas…</p>`;
      if (!m.amostras) return `<p class="sv-mute">Ainda sem execuções medidas com esta técnica ativa.</p>`;
      return `<div class="sv-met">${metRows.ver(m.porVersao)}${t(m.porVersao, "versao", "Versão")}${t(m.porModelo, "modelo", "Modelo")}</div>`;
    }
    metRows.ver = (vs) => (vs.length > 1 ? `<p class="sv-where">Compare a versão nova com a anterior antes de promover (docs/TECNICAS.md).</p>` : "");
    function viewTecnicas() {
      const T = data.tecnicas || { tecnicas: [], issues: [] };
      const issues = T.issues.length ? `<div class="sv-warn" role="status">${ico("warning", 16)}<div><strong>Técnicas recusadas</strong><ul>${T.issues.map((i) => `<li><span class="mono">${esc(i.tecnica)}</span>: ${esc(i.message)}</li>`).join("")}</ul></div></div>` : "";
      const comAviso = T.tecnicas.filter((t) => t.avisos && t.avisos.length);
      const avisos = comAviso.length ? `<div class="sv-warn" role="status">${ico("warning", 16)}<div><strong>Confira nas suas skills</strong><ul>${comAviso.map((t) => `<li><span class="mono">${esc(t.id)}</span>: ${esc(t.avisos.slice(0, 3).join("; "))}${t.avisos.length > 3 ? ` e mais ${t.avisos.length - 3}` : ""}</li>`).join("")}</ul></div></div>` : "";
      const rows = T.tecnicas.map((t) => {
        const id = esc(t.id), m = t.metricas || {}, isOpen = open.met === t.id;
        return `<tr><th scope="row"><strong${t.descricao ? ` title="${esc(ptPapel(t.descricao))}"` : ""}>${esc(ptPapel(t.nome))}</strong><br><small class="sv-mute">${esc(ORIGEM[t.origem] || t.origem)} · <span class="mono">${id}</span></small></th><td>${esc(TIPO[t.tipo] || t.tipo)}</td><td class="num mono">${esc(t.versao)}</td><td class="num">${m.amostras || 0}</td><td class="num">${pct(m.taxaSucesso)}</td><td class="num">${money(m.custoMedio)}</td>
          <td>${sw(t.ativa, (t.ativa ? "Desligar" : "Ligar") + " a técnica " + t.nome, `data-act="tec-on" data-id="${id}" data-k="tec-${id}"`, !live)}</td><td><button type="button" class="sv-link" data-act="met" data-id="${id}" data-k="met-${id}" aria-expanded="${isOpen}">${isOpen ? "Fechar" : "Métricas"}</button></td></tr>
          ${isOpen ? `<tr class="sv-det"><td colspan="8">${live ? metRows(metCache[t.id]) : metRows({ amostras: m.amostras, porVersao: [Object.assign({ versao: t.versao }, m)], porModelo: m.amostras ? [Object.assign({ modelo: "anthropic/claude-sonnet-5.5" }, m)] : [] })}</td></tr>` : ""}`;
      }).join("");
      const VER_STOCK = { manter: "Manter", melhorar: "Melhorar", atualizar: "Atualizar", aposentar: "Aposentar", fundir: "Fundir", nao_medido: "Não medido" };
      const stHtml = stocktake ? `<div class="sv-met" style="margin-top:var(--s-4)"><h3>Inventário de técnicas (${stocktake.total} itens${stocktake.semDisparo60d ? ` · ${stocktake.semDisparo60d} sem uso há 60+ dias` : ""})</h3><p class="sv-mute">Relatório somente leitura. Nenhum arquivo é alterado sem sua aprovação.</p><div class="sv-scroll"><table class="tbl sv-mt"><thead><tr><th scope="col">Técnica</th><th scope="col" class="num">Amostras</th><th scope="col">Sugestão</th><th scope="col">Motivo</th></tr></thead><tbody>${(stocktake.itens || []).map((it) => `<tr><td><strong>${esc(it.nome)}</strong> <small class="mono sv-mute">${esc(it.id)}</small></td><td class="num">${it.amostras}</td><td><span class="tag">${esc(VER_STOCK[it.veredito] || it.veredito)}</span></td><td>${esc(it.motivo)}</td></tr>`).join("")}</tbody></table></div></div>` : "";
      const licList = Array.isArray(licoes) ? licoes : [];
      const licPendentes = licList.filter((l) => l.status === "pendente");
      const licRows = licList.length
        ? `<ul class="rows sv-list">${licList.map((l) => `<li class="sv-item"><div class="sv-item__hd"><div class="sv-item__tx"><strong>${esc(l.titulo)} <span class="tag">${l.status === "aprovada" ? "Aprovada" : l.status === "rejeitada" ? "Rejeitada" : "Pendente"}</span></strong><p>${esc(l.regra)}</p><small class="sv-mute">${l.ocorrencias} ocorrências · destino: ${l.destino === "checklist_juiz" ? "Checklist do revisor" : "Descrição da ferramenta"}</small></div>${l.status === "pendente" ? `<div class="acts"><button type="button" class="is-primary" data-act="lic-ok" data-id="${esc(l.id)}"${ro}>Aprovar</button><button type="button" data-act="lic-no" data-id="${esc(l.id)}"${ro}>Rejeitar</button></div>` : ""}</div></li>`).join("")}</ul>`
        : `<p class="sv-mute">Nenhuma lição sugerida ainda. Itens que se repetem 3 ou mais vezes aparecem aqui para sua aprovação.</p>`;
      return `<section class="sec" aria-labelledby="sv-h-tc"><div class="row"><div><h2 id="sv-h-tc">Técnicas</h2><p class="sub">Peças que melhoram o sistema: skills, perfis de agente, ferramentas, verificadores e fluxos. Para acrescentar uma, solte a pasta dela em <span class="mono">tecnicas/</span> na pasta de dados do Armes e recarregue. Cada execução mede custo, sucesso e turnos de cada técnica ativa.</p></div><div class="acts"><button type="button" data-act="stocktake" data-k="stocktake"${ro}>${ico("list", 16)} Inventário</button><button type="button" data-act="reload" data-k="reload"${ro}>${ico("retry", 16)} Recarregar</button></div></div>${issues}${avisos}
        <div class="sv-scroll"><table class="tbl sv-tt"><thead><tr><th scope="col">Técnica</th><th scope="col">Tipo</th><th scope="col" class="num">Versão</th><th scope="col" class="num">Execuções</th><th scope="col" class="num">Sucesso</th><th scope="col" class="num">Custo médio</th><th scope="col">Ativa</th><th scope="col"><span class="hz-sr">Métricas</span></th></tr></thead><tbody>${rows}</tbody></table></div>${stHtml}</section>
        <section class="sec" aria-labelledby="sv-h-lic"><div class="row"><div><h2 id="sv-h-lic">Lições sugeridas${licPendentes.length ? ` (${licPendentes.length})` : ""}</h2><p class="sub">Sinais recorrentes de ajustes e revisões. Nada muda o comportamento do Armes antes de você aprovar aqui; rejeitar impede a mesma sugestão de voltar.</p></div><div class="acts"><button type="button" data-act="lic-sync" data-k="lic-sync"${ro}>${ico("retry", 16)} Atualizar sinais</button></div></div>${licRows}</section>`;
    }

    const VIEWS = { modelos: viewModelos, skills: viewSkills, ferramentas: viewTools, tecnicas: viewTecnicas };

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
        await act(() => gravar({ niveis: { [t]: v } }), () => `Peso ${NIVEL[t][0].toLowerCase()}: ${v ? nomeModelo(data.modelos.catalogo, v) : "modelo padrão"}.`, s);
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
      } else if (s.matches("select[data-papel]")) {
        const p = s.dataset.papel, v = s.value || null;
        await act(() => gravar({ papeis: { [p]: v } }), () => `${PAPEL[p]}: ${v ? nomeModelo(data.modelos.catalogo, v) : "segue o peso"}.`, s);
      } else if (s.matches("[data-eb]")) {
        const fs = s.closest("fieldset"); fs.querySelectorAll("[data-ea]").forEach((c) => { c.disabled = !s.checked; if (s.checked && !fs.querySelector("[data-ea]:checked")) fs.querySelectorAll("[data-ea]").forEach((x) => { x.checked = true; }); });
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
        const body = { projetoUsd: num(f.projetoUsd.value), execucaoUsd: num(f.execucaoUsd.value) };
        if (f.mensalUsd) {
          body.mensalUsd = num(f.mensalUsd.value);   // vazio volta ao padrão: o limite do mês não se desliga
          if (body.mensalUsd !== null && !(body.mensalUsd >= 1 && body.mensalUsd <= 10000)) { err.textContent = "O limite do mês vai de US$ 1 a US$ 10.000. Vazio volta para US$ 30."; err.hidden = false; f.mensalUsd.setAttribute("aria-invalid", "true"); f.mensalUsd.focus(); return; }
        }
        for (const [k, v] of Object.entries(body)) if (v !== null && !(v > 0)) { err.textContent = "Use um valor em US$ maior que zero, ou deixe vazio para não ter limite."; err.hidden = false; f[k].setAttribute("aria-invalid", "true"); f[k].focus(); return; }
        const r = await act(() => gravar({ limites: body }), "Limites de gasto salvos.", f.querySelector("[type=submit]"));
        if (r && body.mensalUsd !== undefined) AD.core.usoMes();
      } else if (f.dataset.form === "skill") {
        const err = el.querySelector("#sv-sk-err"); err.hidden = true;
        const bad = (t, field) => { err.textContent = t; err.hidden = false; if (field) { field.setAttribute("aria-invalid", "true"); field.focus(); } };
        f.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
        const nome = f.nome.value.trim(), descricao = f.descricao.value.trim(), conteudo = f.conteudo.value;
        if (!nome) return bad("Dê um nome à skill.", f.nome);
        if (!descricao) return bad("Escreva uma descrição de uma linha: é o que o agente lê para decidir usar a skill.", f.descricao);
        if (!conteudo.trim()) return bad("Cole o conteúdo da skill (markdown).", f.conteudo);
        const bancadas = [...f.querySelectorAll('[name="bancadas"]:checked')].map((x) => x.value);
        const btn = f.querySelector("[type=submit]");
        const made = await act(async () => {
          let r; try { r = await call("POST", "/api/settings/skills", { nome, descricao, conteudo, ...(bancadas.length ? { bancadas } : {}) }); }
          catch (x) { bad(x.message || "Não consegui adicionar a skill."); throw null; }
          await reread(); return r;
        }, (x) => `Skill ${x.nome} adicionada${x.bancadas.length ? "" : ". Ligue-a numa bancada para os agentes usarem"}.`, btn);
        if (!made) return;
        const f2 = el.querySelector(`[data-k="son-${CSS.escape(made.id)}"]`); if (f2) f2.focus({ preventScroll: true });
      }
    }
    async function onClick(e) {
      const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
      const a = b.dataset.act, id = b.dataset.id;
      if (a === "retry") return load();
      if (a === "skill-on") {
        const s = data.skills.find((x) => x.id === id), on = !s.ativa;
        await act(() => gravarReler("PATCH", "/api/settings/skills/" + encodeURIComponent(id), { ativa: on }), `Skill ${s.nome} ${on ? "ligada" : "desligada"}.`, b);
      } else if (a === "where") { open.where = open.where === id ? null : id; paint(); const f = el.querySelector(open.where ? `[data-eb]` : `[data-k="wh-${CSS.escape(id)}"]`); if (f) f.focus({ preventScroll: true }); }
      else if (a === "where-save" || a === "where-reset") {
        let body = { bancadas: null, agentes: null };
        if (a === "where-save") {
          const ed = b.closest(".sv-ed"), bancadas = [], agentes = [];
          ed.querySelectorAll("fieldset").forEach((fs) => {
            const cb = fs.querySelector("[data-eb]"), ags = [...fs.querySelectorAll("[data-ea]")], on = ags.filter((x) => x.checked);
            if (!cb.checked || !on.length) return;
            bancadas.push(cb.dataset.eb);
            if (on.length < ags.length) on.forEach((x) => agentes.push(x.dataset.ea));
          });
          body = { bancadas, agentes: agentes.length ? agentes : null };
        }
        const r = await act(async () => { const x = await gravarReler("PATCH", "/api/settings/skills/" + encodeURIComponent(id), body); if (open.where === id) open.where = null; return x; }, a === "where-save" ? "Bancadas da skill salvas." : "A skill voltou às bancadas padrão.", b);
        if (r) { const f = el.querySelector(`[data-k="wh-${CSS.escape(id)}"]`); if (f) f.focus({ preventScroll: true }); }
      } else if (a === "rm") { open.rm = id; paint(); const y = el.querySelector(`[data-k="rmy-${CSS.escape(id)}"]`); if (y) y.focus({ preventScroll: true }); }
      else if (a === "rm-no") { open.rm = null; paint(); const f = el.querySelector(`[data-k="rm-${CSS.escape(id)}"]`); if (f) f.focus({ preventScroll: true }); }
      else if (a === "rm-yes") {
        const s = data.skills.find((x) => x.id === id);
        const r = await act(async () => { const x = await gravarReler("DELETE", "/api/settings/skills/" + encodeURIComponent(id)); if (open.rm === id) open.rm = null; return x; }, `Skill ${s ? s.nome : id} removida.`, b);
        if (r) { const f = el.querySelector(".sv-list [data-act]") || el.querySelector('[data-k="sk-nome"]'); if (f) f.focus({ preventScroll: true }); }
      } else if (a === "rev2-on") {
        const on = !data.modelos.conversa.segundoRevisor.ligado;
        await act(() => gravar({ conversa: { segundoRevisor: { ligado: on } } }), `Segundo revisor ${on ? "ligado" : "desligado"}.`, b);
      } else if (a === "tool-on") {
        const t = data.tools.find((x) => x.name === b.dataset.tool), on = !t.ativa;
        await act(() => gravarReler("PATCH", "/api/settings/tools/" + encodeURIComponent(t.name), { ativa: on }), `${t.name} ${on ? "ligada" : "desligada"} para os agentes.`, b);
      } else if (a === "tool-papel") {
        const t = data.tools.find((x) => x.name === b.dataset.tool), p = b.dataset.papel, on = !t.papeis[p];
        await act(() => gravarReler("PATCH", "/api/settings/tools/" + encodeURIComponent(t.name), { papeis: { [p]: on ? null : false } }), `${t.name} ${on ? "liberada" : "tirada"} do papel ${(PAPEL[p] || p).toLowerCase()}.`, b);
      } else if (a === "tec-on") {
        const t = data.tecnicas.tecnicas.find((x) => x.id === id), on = !t.ativa;
        await act(() => gravarReler("PATCH", "/api/tecnicas/" + encodeURIComponent(id), { ativa: on }), `Técnica ${t.nome} ${on ? "ligada" : "desligada"}.`, b);
      } else if (a === "met") {
        open.met = open.met === id ? null : id; paint();
        if (open.met && live && !metCache[id]) {
          try { metCache[id] = await call("GET", "/api/tecnicas/" + encodeURIComponent(id) + "/metricas"); } catch (x) { metCache[id] = { amostras: 0 }; toast(x.message || "Não consegui ler as métricas."); }
          paint();
        }
      } else if (a === "reload") {
        await act(async () => { const x = await gravarReler("POST", "/api/tecnicas/reload"); Object.keys(metCache).forEach((k) => delete metCache[k]); return x; }, (x) => `Técnicas recarregadas: ${x.tecnicas.length}${x.issues.length ? `, ${x.issues.length} recusada${x.issues.length > 1 ? "s" : ""}` : ""}.`, b);
      } else if (a === "stocktake") {
        await act(async () => { const x = await call("GET", "/api/tecnicas/stocktake"); stocktake = x.relatorio; return x; }, (x) => `Inventário gerado: ${x.relatorio.total} técnicas analisadas.`, b);
      } else if (a === "lic-sync") {
        await act(async () => { const x = await call("POST", "/api/tecnicas/licoes/sincronizar", {}); await loadTecnicasExtras(); return x; }, (x) => `Sinais atualizados (${(x.criadas || []).length} nova(s) proposta(s)).`, b);
      } else if (a === "lic-ok" || a === "lic-no") {
        const dec = a === "lic-ok" ? "aprovar" : "rejeitar";
        await act(async () => { const x = await call("POST", "/api/tecnicas/licoes/" + encodeURIComponent(id) + "/decidir", { decisao: dec }); await loadTecnicasExtras(); return x; }, dec === "aprovar" ? "Lição aprovada." : "Lição rejeitada e silenciada.", b);
      }
    }
    function onKey(e) {
      if (e.key !== "Escape") return;
      if (open.rm) { const id = open.rm; open.rm = null; paint(); const f = el.querySelector(`[data-k="rm-${CSS.escape(id)}"]`); if (f) f.focus(); e.stopPropagation(); }
      else if (open.where) { const id = open.where; open.where = null; paint(); const f = el.querySelector(`[data-k="wh-${CSS.escape(id)}"]`); if (f) f.focus(); e.stopPropagation(); }
    }
    const onToggle = (e) => { if (e.target.matches("[data-banc]")) open.banc = e.target.open; };
    el.addEventListener("toggle", onToggle, true); el.addEventListener("change", onChange); el.addEventListener("input", onInput); el.addEventListener("submit", onSubmit); el.addEventListener("click", onClick); el.addEventListener("keydown", onKey);
    load();
    return {
      el,
      setTab(t) { if (!VIEWS[t]) return; tab = t; open.where = open.rm = open.met = null; paint(); if (t === "tecnicas" && live && licoes === null) loadTecnicasExtras(); },
      destroy() { dead = true; if (offUso) offUso(); g.removeEventListener("hashchange", irAoLimite); el.removeEventListener("toggle", onToggle, true); el.removeEventListener("change", onChange); el.removeEventListener("input", onInput); el.removeEventListener("submit", onSubmit); el.removeEventListener("click", onClick); el.removeEventListener("keydown", onKey); el.innerHTML = ""; el.classList.remove("sv"); },
    };
  }

  g.SettingsView = { TABS, mount, SAMPLE, chefeHtml, segundoRevisorHtml, limitesHtml };
})(window);
