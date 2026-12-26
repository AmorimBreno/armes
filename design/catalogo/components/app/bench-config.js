/* Armes · aba Configurar de cada bancada (e editor de bancadas da biblioteca).
   BenchConfig.mount(el, { projectId, benchId, proposalId? }) -> { el, benchId, destroy(), focusProposal(id) }   aba Configurar
   BenchConfig.mount(el, { defId })                            -> idem, só a definição (Configurações > Bancadas)

   Fala com o núcleo (AppData.core.call): GET /api/projects/:id/benches/:bid/config, PUT/POST /api/bancadas, comandos,
   propostas e teste (docs/API.md, "Configurar a bancada"). Bancada do Armes é somente leitura: salvar grava a sua cópia,
   que passa a valer no lugar dela. O formulário guarda um rascunho; só "Salvar bancada" muda a definição. Skills e
   "Ligar no Armes" valem na hora (são do registro, não da definição). */
(function (g) {
  "use strict";
  const H = g.Hz || {};
  const ico = H.ico || (() => "");
  const esc = H.esc || ((s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const toast = (t) => (H.toast ? H.toast(esc(t)) : null);
  const enc = encodeURIComponent;

  const NIVEL = { heavy: "Pesado", medium: "Médio", light: "Leve" };
  const PAPEL = { planejador: "Planejador", implementador: "Implementador", verificador: "Verificador", pesquisador: "Pesquisador", revisor: "Revisor" };
  const TIPO = { comando: "Comando", mcp: "MCP", verificador: "Verificador", "perfil-agente": "Perfil de agente", "tool-perfil": "Ferramentas" };
  const TOOL = { read_file: "Ler arquivos", write_file: "Gravar arquivos", edit_file: "Editar arquivos", list_dir: "Listar pastas", bash: "Terminal" };
  const PROP = { skill: "Skill", agente: "Agente", comando: "Comando", mcp: "Servidor MCP" };
  const ESCOPO = { bancada: "nesta bancada", projeto: "neste projeto", global: "em todos os projetos" };
  const ORIGEM = { embutida: "vem com o Armes", usuario: "sua" };   // "API · do Armes" lia como "a API do Armes": a etiqueta diz de onde a definição vem
  const ptPapel = (s) => String(s == null ? "" : s).replace(/\bPlanners?\b/g, "Planejador").replace(/\bImplementers?\b/g, "Implementador").replace(/\bVerifiers?\b/g, "Verificador");
  const money = (n) => "US$ " + (+n || 0).toLocaleString("pt-BR", { minimumFractionDigits: n > 0 && n < 0.01 ? 4 : 2, maximumFractionDigits: 4 });
  const secs = (ms) => (ms < 1000 ? ms + " ms" : (ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " s");
  const lines = (s) => String(s || "").split("\n").map((x) => x.trim()).filter(Boolean);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const TOOL_SPEC = (f) => (f === true ? "all" : f === "read" ? "read" : Array.isArray(f) ? "pick" : "default");
  /* rascunhos não salvos, por bancada, enquanto o app está aberto: sair da aba Configurar (ou trocar de aba) não descarta
     o que foi digitado; reabrir traz de volta com o aviso "Rascunho não salvo". Salvar ou Descartar apaga. */
  const DRAFTS = new Map();

  function mount(el, o) {
    const AD = g.AppData || {};
    const live = !!(AD.live && AD.core && AD.core.call);
    const call = (m, p, b) => AD.core.call(m, p, b);
    const pid = o.projectId, bid = o.benchId;
    const base = pid ? `/api/projects/${enc(pid)}/benches/${enc(bid)}` : null;
    let data = null, draft = null, dirty = false, busy = false, dead = false, restaurado = false;
    const dkey = (pid || "") + "|" + (bid || o.defId || "");
    let conflito = null, erro = null, novo = null, yaml = false, colar = null, editP = null, teste = null, testando = false, focusP = o.proposalId || null;
    const saida = {}, confere = {};
    el.classList.add("sv", "bc");
    el.innerHTML = `<div class="sv-body" aria-busy="true"><p class="sv-load">Carregando a configuração da bancada…</p></div>`;

    async function load() {
      if (!live) { el.innerHTML = `<div class="sv-body"><p class="demo-note">${ico("info", 16)}<span>Sem ligação com o núcleo do Armes: a configuração da bancada não pôde ser carregada.</span></p></div>`; return; }
      try {
        if (base) data = await call("GET", base + "/config");
        else {
          const [d, s] = await Promise.all([call("GET", "/api/bancadas/" + enc(o.defId)), call("GET", "/api/settings")]);
          const liga = new Set(d.bancada.tecnicas || []);
          data = {
            definicao: d, catalogo: s.modelos.catalogo || [], papeis: Object.keys(PAPEL), ferramentas: Object.keys(TOOL), propostas: [],
            skills: (s.skills || []).map((k) => Object.assign({}, k, { todosAgentes: k.agentes, agentes: k.agentes.filter((x) => x.startsWith(d.id + "/")).map((x) => x.split("/")[1]) })),
            tecnicas: ((s.tecnicas && s.tecnicas.tecnicas) || []).filter((t) => TIPO[t.tipo]).map((t) => Object.assign({}, t, { ligada: liga.has(t.id) })),
          };
        }
      } catch (e) {
        if (dead) return;
        const semDef = base && e.status === 409 && /definição/.test(e.message || "");
        el.innerHTML = semDef
          ? `<div class="sv-body"><section class="sec" aria-labelledby="bc-h0"><h2 id="bc-h0">Esta bancada ainda não tem definição</h2><p class="sub">Sem definição, ela não tem agentes nem etapas e não inicia. Crie uma na sua biblioteca com o id <span class="mono">${esc(bid)}</span>: começa com um agente principal, e você ajusta aqui.</p><div class="acts"><button type="button" class="is-primary" data-act="criar-def" data-k="criar-def">${ico("plus", 16)} Criar a definição</button></div></section></div>`
          : `<div class="sv-body"><div class="sec"><p class="sv-err" role="alert">${ico("warning", 16)}<span>${esc(e.message || "Não consegui ler a configuração da bancada.")}</span></p><div class="acts"><button type="button" data-act="retry">Tentar de novo</button></div></div></div>`;
        return;
      }
      if (dead) return;
      if (!dirty) { draft = clone(data.definicao.bancada); draft.tecnicas = draft.tecnicas || []; }
      if (!dirty && DRAFTS.has(dkey)) { draft = DRAFTS.get(dkey); DRAFTS.delete(dkey); dirty = true; restaurado = true; }   // volta o que ficou sem salvar da última vez
      paint();
      if (focusP) focusProposal(focusP);
    }

    /* redesenha mantendo o foco no mesmo controle (data-k) */
    function paint() {
      if (dead || !data) return;
      const a = document.activeElement, k = a && el.contains(a) && a.dataset ? a.dataset.k : null;
      el.innerHTML = `<div class="sv-body">${vHead()}${vBancada()}${vAgentes()}${vTecnicas()}${vSalvar()}${base ? vPropostas() + vTestar() : ""}</div>`;
      if (k) { const f = el.querySelector(`[data-k="${CSS.escape(k)}"]`); if (f && !f.disabled) f.focus({ preventScroll: true }); }
    }
    const D = () => data.definicao;
    const sel = (opts, cur, attrs) => `<select class="field" ${attrs}>${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur ?? "") ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    const field = (label, inner, wide, hint) => `<label class="sv-field${wide ? " sv-field--wide" : ""}"><span class="sv-field__l">${label}${hint ? ` <small>${hint}</small>` : ""}</span>${inner}</label>`;

    /* ───────── cabeçalho: de onde vem a definição, quem usa, duplicar, nova, YAML ───────── */
    function vHead() {
      const d = D(), n = d.projetosAfetados || 0;
      const origem = d.origem === "usuario" ? (d.sobrepoe ? "Sua cópia, no lugar da bancada do Armes" : "Criada por você") : "Vem com o Armes e é somente leitura. Ao salvar, você cria a sua cópia, que passa a valer no lugar dela.";
      const fixa = data.bench && data.bench.versaoFixa != null ? `<p class="sv-where">Este projeto segue a versão ${data.bench.versaoFixa} desta bancada (escolhido ao criar uma versão nova).</p>` : "";
      const form = novo ? `<form class="sv-ed bc-novo" data-form="novo"><p class="sv-mute">${novo === "dup" ? `Cópia de <b>${esc(d.bancada.nome)}</b>, com os mesmos agentes e etapas.` : "Bancada em branco, com um agente principal."} Ela fica na sua biblioteca de bancadas.</p>
          <div class="sv-form">${field("Nome", `<input class="field" name="nome" data-k="novo-nome" required maxlength="80" value="${novo === "dup" ? esc(d.bancada.nome + " (cópia)") : ""}">`)}${field("Identificador", `<input class="field mono" name="id" data-k="novo-id" required pattern="[a-z0-9][a-z0-9\\-]{0,40}" placeholder="ex.: documentacao">`, false, "minúsculas, números e hífen")}</div>
          <div class="acts"><button type="submit" class="is-primary" data-k="novo-ok">${novo === "dup" ? "Duplicar" : "Criar bancada"}</button><button type="button" data-act="novo-x">Cancelar</button></div></form>` : "";
      return `<section class="sec" aria-labelledby="bc-h"><div class="row"><div><h2 id="bc-h">Configurar ${esc(draft.nome || d.id)}</h2>
        <p class="sub">Definição <span class="mono">${esc(d.id)}</span> · versão ${esc(d.versao)} · ${esc(origem)}${n ? ` · usada por ${n} ${n === 1 ? "projeto" : "projetos"}` : ""}</p>${fixa}</div>
        <div class="acts"><button type="button" data-act="dup" data-k="dup">${ico("copy", 16)} Duplicar</button><button type="button" data-act="nova" data-k="nova">${ico("plus", 16)} Nova bancada</button><button type="button" data-act="yaml" data-k="yaml" aria-expanded="${yaml}">${yaml ? "Esconder YAML" : "Ver YAML"}</button></div></div>
        ${form}${yaml ? `<pre class="bc-yaml" tabindex="0" aria-label="YAML da bancada (somente leitura)">${esc(d.yaml)}</pre>` : ""}</section>`;
    }

    /* ───────── nome, descrição, etapas ───────── */
    function vBancada() {
      return `<section class="sec" aria-labelledby="bc-h-b"><h2 id="bc-h-b">Bancada</h2><div class="sv-form">
        ${field("Nome", `<input class="field" data-f="nome" data-k="f-nome" maxlength="80" value="${esc(draft.nome)}">`)}
        ${field("Nome curto", `<input class="field" data-f="nomeCurto" data-k="f-curto" maxlength="40" value="${esc(draft.nomeCurto || "")}">`)}
        ${field("Descrição", `<input class="field" data-f="descricao" data-k="f-desc" maxlength="300" value="${esc(draft.descricao || "")}">`, true)}
        ${field("Etapas", `<textarea class="field bc-ta" data-f="etapas" data-k="f-etapas" rows="5">${esc((draft.etapas || []).join("\n"))}</textarea>`, true, "uma por linha; viram o plano da bancada")}</div></section>`;
    }

    /* ───────── agentes ───────── */
    function vAgentes() {
      const cat = data.catalogo || [];
      const naoExec = new Set(data.agentesNaoExecutados || []);
      const items = (draft.agentes || []).map((a, i) => {
        const k = "ag" + i, spec = TOOL_SPEC(a.ferramentas), pick = Array.isArray(a.ferramentas) ? a.ferramentas : [];
        const sk = data.skills.filter((s) => s.agentes.includes(a.id));
        const livres = data.skills.filter((s) => s.ativa && !s.agentes.includes(a.id));
        const inativo = !a._novo && naoExec.has(a.id);
        const chips = spec === "pick" ? `<fieldset class="sv-chips"><legend>Ferramentas escolhidas</legend>${data.ferramentas.map((t) => `<label class="sv-chk"><input type="checkbox" data-tool="${t}" data-i="${i}" data-k="${k}-t-${t}"${pick.includes(t) ? " checked" : ""}>${esc(TOOL[t] || t)}</label>`).join("")}</fieldset>` : "";
        const skills = a._novo ? `<p class="sv-where">Salve a bancada para dar skills a este agente.</p>` : `<div class="bc-skills"><span class="sv-field__l">Skills</span><ul class="bc-tags" aria-label="Skills de ${esc(a.id)}">${sk.map((s) => `<li class="sv-chip" aria-checked="true">${esc(s.nome)}<button type="button" class="bc-x" data-act="sk-rm" data-sk="${esc(s.id)}" data-i="${i}" data-k="${k}-rm-${esc(s.id)}" aria-label="Tirar a skill ${esc(s.nome)} de ${esc(a.id)}">${ico("close", 12)}</button></li>`).join("") || `<li class="sv-mute">Nenhuma skill.</li>`}</ul>
          <div class="acts">${livres.length ? `<label class="hz-sr" for="${k}-add">Acrescentar skill a ${esc(a.id)}</label>${sel([["", "Acrescentar skill…"]].concat(livres.map((s) => [s.id, s.nome])), "", `id="${k}-add" data-act-change="sk-add" data-i="${i}" data-k="${k}-add"`)}` : ""}<button type="button" data-act="colar" data-i="${i}" data-k="${k}-colar" aria-expanded="${colar === i}">Colar skill</button></div>
          ${colar === i ? `<form class="sv-ed" data-form="colar" data-i="${i}"><div class="sv-form">${field("Nome", `<input class="field" name="nome" required maxlength="120" data-k="${k}-cn">`)}${field("Descrição", `<input class="field" name="descricao" required maxlength="300" data-k="${k}-cd">`)}${field("Conteúdo (markdown)", `<textarea class="field sv-md" name="conteudo" required data-k="${k}-cc"></textarea>`, true, "passa pelo filtro de skills do Armes")}</div><div class="acts"><button type="submit" class="is-primary">Criar e dar a ${esc(a.id)}</button><button type="button" data-act="colar-x">Cancelar</button></div></form>` : ""}</div>`;
        return `<li class="sv-item bc-ag"><div class="sv-item__hd"><div class="sv-item__tx"><strong>${esc(a.id)}${a.principal ? ' <span class="tag">principal</span>' : ""}${inativo ? ' <span class="tag">não executado</span>' : ""}</strong><p>${esc(PAPEL[a.papel] || a.papel)}${a.principal ? " · conduz a bancada e grava os arquivos" : inativo ? " · ainda não participa da execução automática desta bancada" : ""}</p></div>
          <div class="acts">${a.principal ? "" : `<button type="button" data-act="principal" data-i="${i}" data-k="${k}-pr">Tornar principal</button><button type="button" data-act="ag-rm" data-i="${i}" data-k="${k}-x" aria-label="Remover o agente ${esc(a.id)}">${ico("trash", 16)} Remover</button>`}</div></div>
          <div class="sv-grid">
            ${a._novo ? field("Identificador", `<input class="field mono" data-a="id" data-i="${i}" data-k="${k}-id" value="${esc(a.id)}" pattern="[a-z0-9][a-z0-9\\-]*">`) : ""}
            ${field("Papel", sel(data.papeis.map((p) => [p, PAPEL[p] || p]), a.papel, `data-a="papel" data-i="${i}" data-k="${k}-papel"`))}
            ${field("Peso", sel([["", "Padrão do papel"]].concat(Object.entries(NIVEL)), a.tier, `data-a="tier" data-i="${i}" data-k="${k}-tier"`))}
            ${field("Modelo", sel([["", "O do peso (Configurações > Modelos > Bancadas)"]].concat(cat.map((m) => [m.id, m.nome])), a.modelo, `data-a="modelo" data-i="${i}" data-k="${k}-modelo"`))}
            ${field("Ferramentas", sel([["default", "Padrão do papel"], ["all", "Todas"], ["read", "Só leitura"], ["pick", "Escolher"]], spec, `data-a="ferramentas" data-i="${i}" data-k="${k}-tools"`))}
            ${field("Pode gravar em", `<textarea class="field bc-ta mono" rows="2" data-a="gravarEm" data-i="${i}" data-k="${k}-grava" placeholder="ex.: docs/**">${esc((a.gravarEm || []).join("\n"))}</textarea>`, false, "um caminho por linha; vazio = sem limite extra")}
          </div>${chips}
          ${field("Instruções (prompt)", `<textarea class="field sv-md" data-a="prompt" data-i="${i}" data-k="${k}-prompt" maxlength="8000">${esc(a.prompt || "")}</textarea>`, true)}
          ${skills}</li>`;
      }).join("");
      return `<section class="sec" aria-labelledby="bc-h-a"><div class="row"><div><h2 id="bc-h-a">Agentes</h2><p class="sub">Um agente principal conduz a bancada; em bancadas com fases, os agentes de cada fase entram na ordem. O orquestrador do projeto não entra aqui.</p></div><div class="acts"><button type="button" data-act="ag-add" data-k="ag-add">${ico("plus", 16)} Adicionar agente</button></div></div><ul class="rows sv-list">${items}</ul></section>`;
    }

    /* ───────── comandos e técnicas ligados nesta bancada ───────── */
    function vTecnicas() {
      const liga = new Set(draft.tecnicas || []);
      const rows = data.tecnicas.map((t) => {
        const id = esc(t.id), on = liga.has(t.id), r = saida[t.id];
        const d = t.dados || {};
        const det = t.tipo === "comando" && d.comando ? `<p class="sv-where mono">${esc(d.comando.join(" "))} · em ${esc(d.cwd || ".")} · ${d.permissao === "livre" ? "roda sem perguntar" : "pede permissão"}</p>`
          : t.tipo === "mcp" && d.comando ? `<p class="sv-where mono">${esc(d.comando.join(" "))}${Object.keys(d.env || {}).length ? " · ambiente: " + esc(Object.entries(d.env).map(([a, b]) => a + "=" + b).join(", ")) : ""} · ferramentas: ${esc((d.ferramentas || []).join(", "))}</p>` : "";
        const run = base && t.tipo === "comando" && on && t.ativa && !dirtyTec(t.id) ? `<button type="button" data-act="run" data-id="${id}" data-k="run-${id}">${ico("play", 14)} Rodar</button>` : "";
        const ligar = !t.ativa ? `<button type="button" data-act="tec-ativa" data-id="${id}" data-k="ativa-${id}">Ligar no Armes</button>` : "";
        const out = r ? `<div class="bc-out" role="status"><p class="sv-mute">${r.ok ? "Terminou bem" : r.tempoEsgotado ? "Tempo esgotado" : "Falhou"}${r.exit != null ? " (código " + r.exit + ")" : ""} · ${secs(r.ms || 0)}${r.truncada ? " · saída cortada" : ""}</p><pre tabindex="0">${esc(r.saida || r.erro || "(sem saída)")}</pre></div>` : "";
        return `<li class="sv-item${t.ativa ? "" : " is-off"}"><div class="sv-item__hd"><div class="sv-item__tx"><strong>${esc(ptPapel(t.nome))} <span class="tag">${esc(TIPO[t.tipo] || t.tipo)}</span></strong><p>${esc(ptPapel(t.descricao))}</p>${det}${t.ativa ? "" : `<p class="sv-where">Desligada no Armes: ligada aqui, só passa a valer depois de ligar no Armes.</p>`}</div>
          <div class="acts">${run}${ligar}${sw(on, (on ? "Desligar " : "Ligar ") + t.nome + " nesta bancada", `data-act="tec" data-id="${id}" data-k="tec-${id}"`)}</div></div>${out}</li>`;
      }).join("");
      const falta = (data.faltando || []).length ? `<p class="sv-warn" role="status">${ico("warning", 16)}<span>Técnicas ligadas que o Armes não encontrou: ${esc(data.faltando.join(", "))}.</span></p>` : "";
      return `<section class="sec" aria-labelledby="bc-h-t"><h2 id="bc-h-t">Comandos e técnicas</h2><p class="sub">Comandos o Armes roda (não o modelo), sem terminal, na pasta do projeto. Perfil de agente, ferramentas e verificador mudam como o agente principal trabalha. Para criar um, peça ao agente no chat: ele propõe e você aprova.</p>${falta}${rows ? `<ul class="rows sv-list">${rows}</ul>` : `<p class="sv-mute">Nenhum comando ou técnica no Armes ainda.</p>`}</section>`;
    }
    const dirtyTec = (id) => (data.definicao.bancada.tecnicas || []).includes(id) !== (draft.tecnicas || []).includes(id);
    const sw = (on, label, attrs) => `<button type="button" class="sv-sw" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}" ${attrs}><span class="sv-sw__track" aria-hidden="true"><span class="sv-sw__knob"></span></span><span class="sv-sw__t">${on ? "Ligada" : "Desligada"}</span></button>`;

    /* ───────── salvar: N projetos afetados → aplicar a todos ou nova versão ───────── */
    function vSalvar() {
      const n = D().projetosAfetados || 0, varios = n > 1;
      /* com um projeto só, nada de "aplicar a todos": a pergunta fica simples (Aplicar ou nova versão) */
      const conf = conflito ? `<div class="sv-warn" role="alert">${ico("warning", 16)}<div><strong>${varios ? esc(conflito) : "Esta bancada já é usada por um projeto."}</strong><p>${varios ? "Aplicar a todos muda a bancada já, em todos eles. Nova versão sobe a versão; projetos que já rodaram esta bancada continuam na atual." : "Aplicar muda a bancada já, também nesse projeto. Nova versão sobe a versão; o projeto que já rodou esta bancada continua na atual."}</p>
        <div class="acts"><button type="button" class="is-primary" data-act="salvar" data-aplicar="todos" data-k="ap-todos">${varios ? "Aplicar a todos" : "Aplicar"}</button><button type="button" data-act="salvar" data-aplicar="nova-versao" data-k="ap-nova">Criar nova versão</button><button type="button" data-act="conf-x">Cancelar</button></div></div></div>` : "";
      const st = !dirty ? "Sem mudanças." : restaurado ? "Rascunho não salvo: voltou como você deixou." : "Há mudanças não salvas.";
      return `<section class="sec bc-save" aria-label="Salvar a bancada">${erro ? `<p class="sv-err" role="alert">${ico("warning", 16)}<span>${esc(erro)}</span></p>` : ""}${conf}
        <div class="row"><p class="sv-mute" role="status">${st}${n ? ` Usada por ${n} ${n === 1 ? "projeto" : "projetos"}.` : ""}</p>
        <div class="acts"><button type="button" data-act="descartar" data-k="descartar"${dirty ? "" : " disabled"}>Descartar</button><button type="button" class="is-primary" data-act="salvar" data-k="salvar"${dirty ? "" : " disabled"}>Salvar bancada</button></div></div></section>`;
    }

    /* ───────── propostas dos agentes ───────── */
    function vPropostas() {
      const ps = data.propostas || [];
      const det = (p) => {
        const d = p.dados || {};
        if (p.tipo === "skill") return `<p>${esc(d.descricao)}</p><pre tabindex="0">${esc(d.conteudo)}</pre>`;
        if (p.tipo === "agente") return `<p>${esc(PAPEL[d.papel] || d.papel)}${d.gravarEm ? " · grava só em " + esc(d.gravarEm.join(", ")) : ""}</p><pre tabindex="0">${esc(d.prompt)}</pre>`;
        if (p.tipo === "comando") return `<p class="mono">${esc((d.comando || []).join(" "))} · em ${esc(d.cwd)} · até ${Math.round(d.timeoutMs / 1000)} s · ${d.permissao === "livre" ? "sem perguntar" : "pede permissão"}</p>`;
        return `<dl class="bc-dl"><dt>Programa</dt><dd class="mono">${esc((d.comando || [])[0])}</dd><dt>Argumentos</dt><dd class="mono">${esc((d.comando || []).slice(1).join(" ") || "nenhum")}</dd><dt>Ambiente</dt><dd class="mono">${esc(Object.entries(d.env || {}).map(([a, b]) => a + "=" + b).join(", ") || "nenhum")}</dd><dt>Ferramentas liberadas</dt><dd class="mono">${esc((d.ferramentas || []).join(", "))}</dd><dt>Onde roda</dt><dd>na pasta do projeto, sem chaves</dd></dl>`;
      };
      const items = ps.map((p) => {
        const id = esc(p.id), pend = p.status === "pendente", mcp = p.tipo === "mcp";
        const ed = editP === p.id ? `<form class="sv-ed" data-form="editP" data-id="${id}">${field("Campos (JSON)", `<textarea class="field sv-md mono" name="dados" data-k="ed-${id}">${esc(JSON.stringify(p.dados, null, 2))}</textarea>`, true)}<div class="acts"><button type="submit" class="is-primary">Salvar edição</button><button type="button" data-act="editP-x">Cancelar</button></div></form>` : "";
        const acts = pend ? `${mcp ? `<label class="sv-chk"><input type="checkbox" data-confere="${id}" data-k="cf-${id}"${confere[p.id] ? " checked" : ""}>Conferi programa, argumentos, ambiente e ferramentas</label>` : ""}<button type="button" class="is-primary" data-act="p-ok" data-id="${id}" data-k="pok-${id}"${mcp && !confere[p.id] ? " disabled" : ""}>Aprovar</button><button type="button" data-act="p-ed" data-id="${id}" data-k="ped-${id}">Editar</button><button type="button" data-act="p-no" data-id="${id}" data-k="pno-${id}">Recusar</button>` : `<span class="tag">${p.status === "aprovada" ? "aprovada" : "recusada"}</span>`;
        return `<li class="sv-item bc-prop" id="bc-p-${id}" tabindex="-1"><div class="sv-item__tx"><strong>${esc(PROP[p.tipo])}: ${esc(p.dados.nome || p.dados.id)}</strong><p class="sv-where">${esc(p.autoria)} (${esc(p.agente)}) · vale ${esc(ESCOPO[p.escopo])}</p><p>${esc(p.motivo)}</p>${det(p)}${mcp && pend ? `<p class="sv-where">Aprovado, o MCP fica gravado desligado; ligue em "Comandos e técnicas" quando quiser usar.</p>` : ""}</div>${ed}<div class="acts">${acts}</div></li>`;
      }).join("");
      return `<section class="sec" aria-labelledby="bc-h-p"><h2 id="bc-h-p">Propostas dos agentes</h2><p class="sub">Skills, agentes, comandos e servidores MCP que os agentes sugeriram na conversa. Nada vale antes de você aprovar.</p>${items ? `<ul class="rows sv-list">${items}</ul>` : `<p class="sv-mute">Nenhuma proposta.</p>`}</section>`;
    }

    /* ───────── testar esta bancada ───────── */
    function vTestar() {
      const r = teste || data.ultimoTeste;
      const res = r ? `<dl class="bc-dl" role="status"><dt>Resultado</dt><dd>${r.ok ? "Terminou" : esc(r.status)}</dd><dt>Custo</dt><dd>${money(r.custo)}</dd><dt>Tempo</dt><dd>${secs(r.ms)}</dd><dt>Arquivos gravados</dt><dd class="mono">${r.arquivos.length ? esc(r.arquivos.join(", ")) : "nenhum"}</dd></dl>${r.resultado ? `<pre tabindex="0">${esc(r.resultado)}</pre>` : ""}` : "";
      return `<section class="sec" aria-labelledby="bc-h-x"><h2 id="bc-h-x">Testar esta bancada</h2><p class="sub">Roda o agente principal com uma tarefa curta numa cópia temporária da pasta do projeto. O projeto não muda; o custo entra no projeto como teste. Pedidos de permissão são negados no teste.</p>
        ${field("Tarefa", `<textarea class="field bc-ta" rows="2" data-k="teste-t" id="bc-teste-t" maxlength="4000" placeholder="Vazio: faz só o primeiro passo">${esc(o._tarefa || "")}</textarea>`, true)}
        <div class="acts"><button type="button" class="is-primary" data-act="testar" data-k="testar"${testando || dirty ? " disabled" : ""}${testando ? ' aria-busy="true"' : ""}>${ico(testando ? "clock" : "play", 14)} ${testando ? "Testando…" : "Testar esta bancada"}</button></div>${dirty ? `<p class="sv-where">Salve a bancada antes de testar.</p>` : ""}${res}</section>`;
    }

    /* ───────── ações ───────── */
    async function act(fn, okMsg, btn) {
      if (busy) return null;
      busy = true; if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }
      try { const r = await fn(); if (okMsg) toast(typeof okMsg === "function" ? okMsg(r) : okMsg); return r; }
      catch (e) { toast(e.message || "O núcleo recusou o pedido."); return null; }
      finally { busy = false; if (btn && btn.isConnected) { btn.disabled = false; btn.removeAttribute("aria-busy"); } }
    }
    const touch = () => { if (!dirty) { dirty = true; const s = el.querySelector(".bc-save"); if (s) { s.outerHTML = vSalvar(); } } };
    function limpo() {
      const b = clone(draft);
      b.agentes = b.agentes.map((a) => { delete a._novo; ["tier", "modelo"].forEach((k) => { if (!a[k]) delete a[k]; }); if (a.ferramentas === undefined) delete a.ferramentas; if (!a.gravarEm || !a.gravarEm.length) delete a.gravarEm; return a; });
      if (!b.tecnicas || !b.tecnicas.length) delete b.tecnicas;
      return b;
    }
    async function salvar(aplicar, btn) {
      erro = null;
      busy = true; if (btn) btn.disabled = true;
      try {
        await call("PUT", "/api/bancadas/" + enc(D().id), Object.assign({ bancada: limpo() }, aplicar ? { aplicar } : {}));
        dirty = false; restaurado = false; DRAFTS.delete(dkey); conflito = null; toast(aplicar === "nova-versao" ? "Nova versão da bancada salva." : "Bancada salva.");
        busy = false; await load(); return;
      } catch (e) {
        if (e.status === 409 && /projeto/.test(e.message)) conflito = e.message;
        else erro = e.message || "O núcleo recusou a bancada.";
      } finally { busy = false; }
      paint();
      const f = el.querySelector(conflito ? '[data-k="ap-todos"]' : ".sv-err"); if (f) { if (!f.matches("button")) f.tabIndex = -1; f.focus({ preventScroll: false }); }
    }
    async function skillsDe(skill, agentes) {
      const r = await act(() => call("PATCH", "/api/settings/skills/" + enc(skill.id), { agentes, bancadas: Array.from(new Set((skill.bancadas || []).concat(agentes.map((x) => x.split("/")[0])))) }), "Skills do agente atualizadas.");
      if (r) await reloadKeep();
    }
    async function reloadKeep() { const d = draft, x = dirty; await load(); if (x) { draft = d; dirty = true; paint(); } }

    async function onClick(e) {
      const b = e.target.closest("[data-act]"); if (!b || b.disabled || b.tagName === "SELECT") return;
      const a = b.dataset.act, i = +b.dataset.i, id = b.dataset.id;
      if (a === "retry") return load();
      if (a === "criar-def") {
        const b0 = (AD.get && AD.get(pid) || { benches: [] }).benches.find((x) => x.id === bid);
        const r = await act(() => call("POST", "/api/bancadas", { id: bid, nome: (b0 && b0.name) || bid }), "Definição criada na sua biblioteca.", b);
        if (r) { if (AD.core.openProject) AD.core.openProject(pid); await load(); const h = el.querySelector("#bc-h"); if (h) { h.tabIndex = -1; h.focus(); } }
        return;
      }
      if (a === "dup" || a === "nova") { novo = novo === (a === "dup" ? "dup" : "nova") ? null : a === "dup" ? "dup" : "nova"; paint(); const f = el.querySelector('[data-k="novo-nome"]'); if (f) f.focus(); return; }
      if (a === "novo-x") { novo = null; paint(); el.querySelector('[data-k="nova"]').focus(); return; }
      if (a === "yaml") { yaml = !yaml; paint(); return; }
      if (a === "ag-add") {
        const ids = new Set(draft.agentes.map((x) => x.id)); let n = 1; while (ids.has("agente-" + n)) n++;
        draft.agentes.push({ id: "agente-" + n, papel: "revisor", prompt: "", principal: false, _novo: true }); dirty = true; paint();
        const f = el.querySelector(`[data-k="ag${draft.agentes.length - 1}-id"]`); if (f) f.focus(); return;
      }
      if (a === "ag-rm") { draft.agentes.splice(i, 1); dirty = true; paint(); el.querySelector('[data-k="ag-add"]').focus(); return; }
      if (a === "principal") { draft.agentes.forEach((x, k) => (x.principal = k === i)); dirty = true; paint(); return; }
      if (a === "tec") { const s = new Set(draft.tecnicas || []); s.has(id) ? s.delete(id) : s.add(id); draft.tecnicas = Array.from(s); dirty = true; paint(); return; }
      if (a === "descartar") { draft = clone(D().bancada); draft.tecnicas = draft.tecnicas || []; dirty = false; restaurado = false; DRAFTS.delete(dkey); conflito = null; erro = null; paint(); const s = el.querySelector(".bc-save .sv-mute"); if (s) { s.tabIndex = -1; s.focus({ preventScroll: true }); } return; }   // Descartar fica desligado: o foco vai para o estado ("Sem mudanças."), não para o <body>
      if (a === "conf-x") { conflito = null; paint(); return; }
      if (a === "salvar") return salvar(b.dataset.aplicar, b);
      if (a === "colar") { colar = colar === i ? null : i; paint(); const f = el.querySelector(`[data-k="ag${i}-cn"]`); if (f) f.focus(); return; }
      if (a === "colar-x") { colar = null; paint(); return; }
      if (a === "sk-rm") { const s = data.skills.find((x) => x.id === b.dataset.sk); return skillsDe(s, s.todosAgentes.filter((x) => x !== D().id + "/" + draft.agentes[i].id)); }
      if (a === "tec-ativa") {
        const t = data.tecnicas.find((x) => x.id === id);
        if (t.tipo === "mcp" && !g.confirm(`Ligar o servidor MCP "${t.nome}"?\n\nPrograma e argumentos: ${(t.dados.comando || []).join(" ")}\nFerramentas: ${(t.dados.ferramentas || []).join(", ")}\n\nEle roda na pasta do projeto quando o agente pedir.`)) return;
        const r = await act(() => call("PATCH", "/api/tecnicas/" + enc(id), { ativa: true }), `${t.nome} ligada no Armes.`, b);
        if (r) await reloadKeep(); return;
      }
      if (a === "run") {
        const r = await act(() => call("POST", base + "/comandos/" + enc(id)), null, b);
        if (r) { saida[id] = r; paint(); const f = el.querySelector(`[data-k="run-${CSS.escape(id)}"]`); if (f) f.focus(); } return;
      }
      if (a === "p-ok") {
        const p = data.propostas.find((x) => x.id === id);
        const r = await act(() => call("POST", `/api/projects/${enc(pid)}/propostas/${enc(id)}/aprovar`, p.tipo === "mcp" ? { confirmar: true } : {}), p.tipo === "mcp" ? "MCP gravado e desligado." : "Proposta aprovada.", b);
        if (r) await reloadKeep(); return;
      }
      if (a === "p-no") { const r = await act(() => call("POST", `/api/projects/${enc(pid)}/propostas/${enc(id)}/recusar`), "Proposta recusada.", b); if (r) await reloadKeep(); return; }
      if (a === "p-ed") { editP = editP === id ? null : id; paint(); const f = el.querySelector(`[data-k="ed-${CSS.escape(id)}"]`); if (f) f.focus(); return; }
      if (a === "editP-x") { editP = null; paint(); return; }
      if (a === "testar") {
        const t = el.querySelector("#bc-teste-t"); o._tarefa = t ? t.value : "";
        testando = true; paint();
        try { teste = await call("POST", base + "/testar", o._tarefa.trim() ? { task: o._tarefa.trim() } : {}); toast("Teste terminado: o projeto não mudou."); }
        catch (x) { toast(x.message || "O teste falhou."); }
        testando = false; if (!dead) { paint(); const f = el.querySelector('[data-k="testar"]'); if (f) f.focus(); }
      }
    }

    function onInput(e) {
      const s = e.target;
      if (s.dataset.f) { const f = s.dataset.f; draft[f] = f === "etapas" ? lines(s.value) : s.value; if (f === "nome") { const h = el.querySelector("#bc-h"); if (h) h.textContent = "Configurar " + s.value; } touch(); return; }
      if (s.dataset.a && s.tagName !== "SELECT") { const ag = draft.agentes[+s.dataset.i], k = s.dataset.a; ag[k] = k === "gravarEm" ? lines(s.value) : s.value; touch(); }
    }
    async function onChange(e) {
      const s = e.target;
      if (s.dataset.confere) { confere[s.dataset.confere] = s.checked; const b = el.querySelector(`[data-k="pok-${CSS.escape(s.dataset.confere)}"]`); if (b) b.disabled = !s.checked; return; }
      if (s.dataset.tool) { const ag = draft.agentes[+s.dataset.i]; const cur = new Set(Array.isArray(ag.ferramentas) ? ag.ferramentas : []); s.checked ? cur.add(s.dataset.tool) : cur.delete(s.dataset.tool); ag.ferramentas = data.ferramentas.filter((t) => cur.has(t)); touch(); return; }
      if (s.dataset.actChange === "sk-add" && s.value) { const sk = data.skills.find((x) => x.id === s.value); return skillsDe(sk, Array.from(new Set(sk.todosAgentes.concat(D().id + "/" + draft.agentes[+s.dataset.i].id)))); }
      if (s.tagName === "SELECT" && s.dataset.a) {
        const ag = draft.agentes[+s.dataset.i], k = s.dataset.a;
        if (k === "ferramentas") ag.ferramentas = { default: undefined, all: true, read: "read", pick: Array.isArray(ag.ferramentas) ? ag.ferramentas : ["read_file", "list_dir"] }[s.value];
        else ag[k] = s.value || undefined;
        dirty = true; paint();
      }
    }
    async function onSubmit(e) {
      const f = e.target.closest("form[data-form]"); if (!f) return; e.preventDefault();
      const fd = new FormData(f), btn = f.querySelector("[type=submit]");
      if (f.dataset.form === "novo") {
        const body = { id: String(fd.get("id") || "").trim(), nome: String(fd.get("nome") || "").trim() };
        if (novo === "dup") body.de = D().id;
        const r = await act(() => call("POST", "/api/bancadas", body), (x) => `Bancada ${x.bancada.nome} criada na sua biblioteca.`, btn);
        if (r) { novo = null; if (o.onCreated) o.onCreated(r.id); paint(); }
      } else if (f.dataset.form === "colar") {
        const ag = draft.agentes[+f.dataset.i], d = D().id;
        const r = await act(() => call("POST", "/api/settings/skills", { nome: fd.get("nome"), descricao: fd.get("descricao"), conteudo: fd.get("conteudo"), bancadas: [d], agentes: [d + "/" + ag.id] }), "Skill criada e dada ao agente.", btn);
        if (r) { colar = null; await reloadKeep(); }
      } else if (f.dataset.form === "editP") {
        let dados; try { dados = JSON.parse(String(fd.get("dados"))); } catch (x) { toast("Os campos não são um JSON válido."); return; }
        const r = await act(() => call("PATCH", `/api/projects/${enc(pid)}/propostas/${enc(f.dataset.id)}`, { dados }), "Proposta editada.", btn);
        if (r) { editP = null; await reloadKeep(); }
      }
    }

    function focusProposal(id) {
      focusP = null;
      const n = el.querySelector("#bc-p-" + CSS.escape(id)); if (!n) return;
      n.scrollIntoView({ block: "center", behavior: "smooth" }); n.focus({ preventScroll: true });
    }

    el.addEventListener("click", onClick);
    el.addEventListener("input", onInput);
    el.addEventListener("change", onChange);
    el.addEventListener("submit", onSubmit);
    const off = AD.on ? AD.on("messages", (ev) => { if (base && ev && ev.projectId === pid && ev.msg && ev.msg.ask && ev.msg.ask.kind === "proposal" && !busy) reloadKeep(); }) : null;
    load();
    return {
      el, benchId: bid, defId: o.defId || null, focusProposal(id) { focusP = id; focusProposal(id); }, reload: reloadKeep,
      destroy() { if (dead) return; dead = true; if (dirty && draft && data) DRAFTS.set(dkey, clone(draft)); if (off) off(); el.removeEventListener("click", onClick); el.removeEventListener("input", onInput); el.removeEventListener("change", onChange); el.removeEventListener("submit", onSubmit); el.innerHTML = ""; el.classList.remove("sv", "bc"); }
    };
  }

  /* Configurações > Bancadas: a biblioteca (do Armes e suas), "Nova bancada" e o editor de cada uma (mount com defId). */
  const NOVA_BANCADA = "vamos criar uma bancada que é responsável por: ";
  function library(el) {
    const AD = g.AppData || {};
    const live = !!(AD.live && AD.core && AD.core.call);
    let list = null, ed = null, novo = false, dead = false, busy = false;
    el.classList.add("sv");
    const box = document.createElement("div");
    async function load(focusId) {
      if (!live) { el.innerHTML = `<div class="sv-body"><p class="sv-load">Sem ligação com o núcleo do Armes: a biblioteca de bancadas não pôde ser carregada.</p></div>`; return; }
      try { list = (await AD.core.call("GET", "/api/bancadas")).bancadas || []; }
      catch (e) { if (!dead) el.innerHTML = `<div class="sv-body"><p class="sv-err" role="alert">${ico("warning", 16)}<span>${esc(e.message || "Não consegui ler as bancadas.")}</span></p></div>`; return; }
      if (dead) return;
      paint();
      const f = focusId && el.querySelector(`[data-ed="${CSS.escape(focusId)}"]`); if (f) f.focus();
    }
    function paint() {
      const rows = list.map((b) => `<li class="sv-item"><div class="sv-item__hd"><div class="sv-item__tx"><strong>${esc(b.nome)} <span class="tag">${esc(ORIGEM[b.origem] || b.origem)}${b.sobrepoe ? " · substitui a do Armes" : ""}</span></strong><p>${esc(b.descricao || "")}</p><p class="sv-where"><span class="mono">${esc(b.id)}</span> · versão ${esc(b.versao)} · ${b.agentes.length} ${b.agentes.length === 1 ? "agente" : "agentes"}${b.projetos ? ` · usada por ${b.projetos} ${b.projetos === 1 ? "projeto" : "projetos"}` : ""}</p></div>
        <div class="acts"><button type="button" data-ed="${esc(b.id)}" aria-label="Editar a bancada ${esc(b.nome)}">Editar</button></div></div></li>`).join("");
      const form = novo ? `<form class="sv-ed" data-form="lib-novo"><div class="sv-form"><label class="sv-field"><span class="sv-field__l">Nome</span><input class="field" name="nome" required maxlength="80" data-k="lib-nome"></label><label class="sv-field"><span class="sv-field__l">Identificador <small>minúsculas, números e hífen</small></span><input class="field mono" name="id" required pattern="[a-z0-9][a-z0-9\\-]{0,40}"></label>
        <label class="sv-field sv-field--wide"><span class="sv-field__l">Começar de</span><select class="field" name="de"><option value="">Em branco (um agente principal)</option>${list.map((b) => `<option value="${esc(b.id)}">Cópia de ${esc(b.nome)}</option>`).join("")}</select></label></div><div class="acts"><button type="submit" class="is-primary">Criar bancada</button><button type="button" data-lib="x">Cancelar</button></div></form>` : "";
      el.innerHTML = `<div class="sv-body"><section class="sec" aria-labelledby="bl-h"><div class="row"><div><h2 id="bl-h">Bancadas</h2><p class="sub">Definições reutilizáveis: um projeto só referencia uma bancada. As que vêm com o Armes (etiqueta "vem com o Armes") são somente leitura: editar uma cria a sua cópia, que passa a valer no lugar dela em todos os projetos.</p></div><div class="acts"><button type="button" class="is-primary" data-lib="armes" title="O Armes pergunta o que a bancada faz e propõe o desenho">${ico("plus", 16)} Nova bancada</button><button type="button" data-lib="novo" aria-expanded="${novo}">Em branco</button></div></div>${form}<ul class="rows sv-list">${rows}</ul></section></div>`;
    }
    function open(id) {
      if (ed) ed.destroy();
      el.innerHTML = `<div class="sv-body"><div class="acts"><button type="button" data-lib="voltar">${ico("chevron-left", 16)} Todas as bancadas</button></div></div>`;
      el.firstChild.appendChild(box);
      ed = mount(box, { defId: id, onCreated: (nid) => open(nid) });
      const v = el.querySelector('[data-lib="voltar"]'); if (v) v.focus();
    }
    async function onClick(e) {
      const b = e.target.closest("[data-lib],[data-ed]"); if (!b || !el.contains(b) || box.contains(b)) return;
      if (b.dataset.ed) return open(b.dataset.ed);
      const a = b.dataset.lib;
      if (a === "armes") { if (g.ArmesGlobal) g.ArmesGlobal.open(b, NOVA_BANCADA); }
      else if (a === "novo") { novo = !novo; paint(); const f = el.querySelector('[data-k="lib-nome"]'); if (f) f.focus(); }
      else if (a === "x") { novo = false; paint(); }
      else if (a === "voltar") { const id = ed && ed.defId; if (ed) { ed.destroy(); ed = null; } await load(id); }
    }
    async function onSubmit(e) {
      const f = e.target.closest('form[data-form="lib-novo"]'); if (!f || busy) return; e.preventDefault();
      const fd = new FormData(f), body = { id: String(fd.get("id")).trim(), nome: String(fd.get("nome")).trim() };
      if (fd.get("de")) body.de = String(fd.get("de"));
      busy = true;
      try { const r = await AD.core.call("POST", "/api/bancadas", body); toast(`Bancada ${r.bancada.nome} criada.`); novo = false; open(r.id); }
      catch (x) { toast(x.message || "Não consegui criar a bancada."); }
      finally { busy = false; }
    }
    el.addEventListener("click", onClick); el.addEventListener("submit", onSubmit);
    load();
    return { el, setTab() {}, destroy() { dead = true; if (ed) ed.destroy(); el.removeEventListener("click", onClick); el.removeEventListener("submit", onSubmit); el.innerHTML = ""; el.classList.remove("sv"); } };
  }

  g.BenchConfig = { mount, library };
})(window);
