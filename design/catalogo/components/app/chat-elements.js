/* Armes · ChatEls: elementos do chat do chefe do projeto (o chat real, global-chat.js, usa no modo com núcleo).
   Requer: shared/icons.js, harness/harness.js (Hz). Opcionais: agents/agents-kit.js (ArmesAgents, blobs animados), app/file-icons.js.
   Cada função monta num contêiner e devolve um controle pequeno; nada aqui fala com o núcleo (a página de estudo simula os eventos).

   ChatEls.trail(el, { live })                         -> { add(line), finish(), el }      linhas de ação do turno
   ChatEls.line(o)                                     -> HTML de uma linha: { k, who, color, verb, obj, open, code, time, out, mark }
   ChatEls.thinking(el, { title })                     -> { push(texto), section(título), done() }
   ChatEls.crew(el, { bench, icon, fase, agents })     -> { set(id, estado, tarefa), done(), destroy() }   recrutando agentes
   ChatEls.from({ role, name, when })                 -> cabeça da mensagem: blob do papel + nome + quando
   ChatEls.say(partes, { sm })                         -> HTML da frase-resumo (strings e { t, icon, k, role, agents, open })
   ChatEls.files(el, arquivos)                         -> arquivos alterados no turno
   ChatEls.ask(el, { crumb, q, ctx, opts, onAnswer })  -> pergunta com origem
   ChatEls.perm(el, { role, who, cmd, why, onAnswer }) -> pedido de permissão (com o blob de quem pede)
   ChatEls.composer(el, { ctx, cost, tier })           -> caixa de texto com rodapé de uso
   ChatEls.note(text, { role, name }, ctx)         -> narração do agente entre as linhas de ação (com as entidades reconhecidas)
   ChatEls.linkify(root, ctx)                     -> troca no texto já desenhado o que o projeto conhece por entidades:
                                                    ctx = { files: Set de caminhos, benches: [{ id, name, icon }] }
                                                    (arquivo existente, bancada, papel de agente); código, links e botões ficam
   ChatEls.checklist({ title, icon, items: [{ t, st: 'done'|'now'|'todo' }], live }) -> HTML do checklist (passos da bancada)
   Ponte com o núcleo: ChatEls.toolLine(evento tool, { name, role }) -> linha; ChatEls.roleOf(agente da bancada) -> papel;
   ChatEls.AST[estado do agente da bancada] -> estado do blob; ChatEls.faceHTML(papel, px); ChatEls.crumbHTML([...]) */
(function (g) {
  const { ico, esc, blobHTML } = g.Hz;
  const reduce = () => g.matchMedia && g.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fico = (p, s) => (g.FileIcons ? g.FileIcons.html(p, s) : ico("file", s));

  /* tipo da ação → ícone (a cor vem da classe ce-k--<tipo>) */
  const KICO = { write: "pencil", read: "file", search: "search", run: "code", error: "warning", ask: "chat", warn: "warning", done: "check", plan: "list", denied: "lock", agent: "agent" };
  /* estado do agente (ArmesAgents) → ícone, rótulo e humor do blob estático */
  const ST = {
    idle: ["clock", "na fila", "sleep"], thinking: ["sparkle", "pensando", "look"], reading: ["search", "pesquisando", "look"],
    coding: ["code", "programando", ""], attention: ["chat", "precisa de você", "alert"], done: ["check", "terminou", "sleep"], error: ["warning", "erro", "alert"]
  };
  const ROLE = { chefe: ["Chefe", "ink"], planejador: ["Planejador", "blue"], implementador: ["Implementador", "orange"], verificador: ["Verificador", "green"], pesquisador: ["Pesquisador", "brown"], revisor: ["Revisor", "gray"] };
  const SHAPE = { planejador: "drop", implementador: "cloud", verificador: "pill", pesquisador: "", revisor: "drop", chefe: "" };
  const enter = (n) => { if (!reduce()) { n.classList.add("ce-in"); n.addEventListener("animationend", () => n.classList.remove("ce-in"), { once: true }); } return n; };
  const node = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };

  /* ── linha de ação ── */
  function line(o) {
    const k = o.k || "run";
    const who = o.who ? `<span class="ce-who">${esc(o.who)}</span> ` : "";
    const obj = o.code ? `<code class="ce-code">${esc(o.code)}</code>` : o.obj ? `<span class="ce-obj"${o.open ? ` data-open="${esc(o.open)}" role="link" tabindex="0"` : ""}>${esc(o.obj)}</span>` : "";
    const tail = o.tail ? ` <span class="ce-verb">${esc(o.tail)}</span>` : "";
    const why = o.why ? ` <span class="ce-line__why">${esc(o.why)}</span>` : "";   // ação bloqueada: o motivo, em destaque discreto
    const out = o.out ? `<span class="ce-line__out">${esc(o.out)}</span>` : "";
    /* o ícone diz o tipo da ação; a cor dele é a do agente que fez (o mesmo azul, laranja, verde do blob) */
    return `<li class="ce-line ce-k--${k}${o.mark ? " ce-line--mark" : ""}${k === "warn" ? " ce-line--warn" : ""}"${o.color ? ` style="--who-c:var(--agent-${o.color})"` : ""}><span class="ce-ic" aria-hidden="true">${ico(o.icon || KICO[k], 16)}</span><span class="ce-line__t">${who}<span class="ce-verb">${esc(o.verb || "")}</span> ${obj}${tail}${why}${out}</span>${o.time ? `<span class="ce-time">${esc(o.time)}</span>` : ""}</li>`;
  }

  /* no resumo recolhido: quantas ações foram bloqueadas (pasta só leitura, permissão negada) */
  const blockedHTML = (k) => (k ? `<span class="ce-trail__blk">${ico("lock", 12)}<b>${k}</b> ${k === 1 ? "bloqueada" : "bloqueadas"}</span>` : "");

  /* ── trilho: as linhas do turno; ao terminar, recolhe num resumo ("12 ações · 3 arquivos · 41 s") que abre de novo ── */
  function trail(el, o) {
    o = o || {};
    const id = "ce-tr" + Math.random().toString(36).slice(2, 7);
    const box = node(`<section class="ce-trail" aria-label="Ações do turno"><button class="ce-trail__head" type="button" aria-expanded="true" aria-controls="${id}" hidden><span class="ce-chev" aria-hidden="true">${ico("chevron-right", 14)}</span><span class="ce-trail__sum" data-sum></span></button><ol class="ce-lines${o.live !== false ? " is-live" : ""}" id="${id}"></ol></section>`);
    el.appendChild(box);
    const list = box.querySelector("ol"), head = box.querySelector("button");
    let n = 0, files = new Set(), t0 = Date.now(), blk = 0;
    head.addEventListener("click", () => { const open = head.getAttribute("aria-expanded") !== "true"; head.setAttribute("aria-expanded", open); list.hidden = !open; });
    return {
      el: box,
      add(l) { n++; if (l.k === "denied") blk++; if (l.k === "write" && l.obj) files.add(l.obj); const li = node(line(l)); list.appendChild(li); enter(li); return li; },
      finish(o2) {
        o2 = o2 || {};
        if (o2.n != null) n = o2.n;   // o chat real pode desenhar só as últimas linhas: o total vem de fora
        if (o2.files != null) files = { size: o2.files };
        if (o2.blocked != null) blk = o2.blocked;
        const s = Math.max(1, Math.round((o2.ms != null ? o2.ms : Date.now() - t0) / 1000));
        const dur = s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
        box.querySelector("[data-sum]").innerHTML = `<span><b>${n}</b> ${n === 1 ? "ação" : "ações"}</span>${blockedHTML(blk)}${files.size ? `<span><b>${files.size}</b> ${files.size === 1 ? "arquivo" : "arquivos"}</span>` : ""}<span>${dur}</span>`;
        list.classList.remove("is-live");
        if (o2.flat) return;   // uma ação só: fica a linha, sem o resumo por cima
        head.hidden = false;
        if (o2.collapse !== false) { head.setAttribute("aria-expanded", "false"); list.hidden = true; }
      }
    };
  }

  /* ── pensamento: aberto enquanto pensa, com o texto entrando; ao terminar vira "Pensou por 8 s", recolhido ── */
  function thinking(el, o) {
    o = o || {};
    const id = "ce-th" + Math.random().toString(36).slice(2, 7);
    const box = node(`<section class="ce-think" aria-label="Raciocínio do chefe"><button class="ce-think__h" type="button" aria-expanded="true" aria-controls="${id}"><span class="ce-think__spark" aria-hidden="true">${ico("sparkle", 14)}</span><span data-lbl>Pensando</span><span class="ce-chev" aria-hidden="true">${ico("chevron-down", 14)}</span></button><div class="ce-think__b" id="${id}" tabindex="0"></div></section>`);
    el.appendChild(enter(box));
    const body = box.querySelector(".ce-think__b"), h = box.querySelector("button"), lbl = box.querySelector("[data-lbl]");
    const t0 = Date.now(); let p = null, tick = null, ended = false;
    const secs = () => Math.max(1, Math.round((Date.now() - t0) / 1000));
    if (!o.static) tick = setInterval(() => { if (!ended) lbl.textContent = `Pensando · ${secs()} s`; }, 1000);
    h.addEventListener("click", () => { const open = h.getAttribute("aria-expanded") !== "true"; h.setAttribute("aria-expanded", open); body.hidden = !open; });
    const api = {
      el: box,
      section(t) { const hh = document.createElement("h4"); hh.textContent = t; body.appendChild(hh); p = null; return api; },
      push(t) { if (!p) { p = document.createElement("p"); body.appendChild(p); } p.textContent += t; body.scrollTop = body.scrollHeight; return api; },
      para() { p = null; return api; },
      done(ms) {
        ended = true; clearInterval(tick); box.classList.add("is-done");
        const s = ms != null ? Math.max(1, Math.round(ms / 1000)) : secs();
        lbl.textContent = `Pensou por ${s} s`; h.setAttribute("aria-expanded", "false"); body.hidden = true; return api;
      },
      destroy() { clearInterval(tick); }
    };
    if (o.title) api.section(o.title);
    return api;
  }

  /* ── recrutando agentes: um cartão por bancada, um blob por agente (cor do papel, expressão do estado) ── */
  function crew(el, o) {
    const agents = o.agents.map((a) => Object.assign({ state: "idle" }, a));
    const box = node(`<section class="ce-crew" aria-label="Agentes da bancada ${esc(o.bench)}">
      <div class="ce-crew__h"><span class="ce-bico" aria-hidden="true">${ico(o.icon || "bench", 18)}</span><div class="ce-crew__ttl"><b data-ttl>Recrutando agentes</b><small>Bancada ${esc(o.bench)}${o.fase ? " · fase " + esc(o.fase) : ""}</small></div><span class="ce-crew__n" data-n></span></div>
      <ul class="ce-crew__row"></ul><div class="ce-crew__bar" aria-hidden="true"></div><p class="ce-sr" role="status" aria-live="polite" data-live></p></section>`);
    el.appendChild(enter(box));
    const row = box.querySelector("ul"), bar = box.querySelector(".ce-crew__bar"), live = box.querySelector("[data-live]");
    const blobs = {};
    agents.forEach((a) => {
      const r = ROLE[a.role] || ROLE.chefe;
      /* a tarefa não fica escrita embaixo: vira um balão de fala sobre o blob, no hover e no foco (e sempre, quando ele precisa de você) */
      const li = node(`<li><button class="ce-ag" type="button" data-ag="${esc(a.id)}" style="--c:var(--agent-${r[1]})"><span class="ce-ag__say" aria-hidden="true" data-task></span><span class="ce-ag__blob" data-blob></span><span class="ce-ag__name">${esc(a.name || r[0])}</span><span class="ce-ag__st" data-st></span></button></li>`);
      row.appendChild(li);
      const mount = li.querySelector("[data-blob]");
      if (g.ArmesAgents) blobs[a.id] = g.ArmesAgents.create(a.role, { mount, size: 56, state: a.state, decorative: true });
      else mount.innerHTML = blobHTML(r[1], { size: 40, shape: SHAPE[a.role], mood: ST[a.state][2] });
      bar.appendChild(document.createElement("i"));
    });
    const render = () => {
      agents.forEach((a, i) => {
        const b = row.querySelector(`[data-ag="${CSS.escape(a.id)}"]`), s = ST[a.state] || ST.idle, r = ROLE[a.role] || ROLE.chefe;
        b.dataset.st = a.state;
        b.querySelector("[data-st]").innerHTML = `${ico(s[0], 12)}<span>${s[1]}</span>`;
        const say = b.querySelector("[data-task]"); say.textContent = a.task || ""; say.hidden = !a.task;
        b.setAttribute("aria-label", `${a.name || r[0]}: ${s[1]}${a.task ? ", " + a.task : ""}`);
        bar.children[i].classList.toggle("is-on", a.state === "done");
        if (!g.ArmesAgents) { const bl = b.querySelector(".blob"); if (bl) bl.dataset.mood = s[2] || "idle"; }
      });
      const d = agents.filter((a) => a.state === "done").length;
      box.querySelector("[data-n]").textContent = `${d} de ${agents.length} terminaram`;
      box.querySelector("[data-ttl]").textContent = agents.every((a) => a.state === "idle") ? "Recrutando agentes" : d === agents.length ? "Agentes terminaram" : "Agentes trabalhando";
    };
    render();
    const t0 = Date.now();
    return {
      el: box,
      set(id, state, task) {
        const a = agents.find((x) => x.id === id); if (!a) return;
        const was = a.state; a.state = state; if (task != null) a.task = task;
        if (blobs[id] && was !== state) blobs[id].setState(state);
        render();
        if (state === "attention") live.textContent = `${a.name || ROLE[a.role][0]} precisa de você.`;
      },
      /* todos terminaram: o cartão vira uma linha (pilha de blobs + resumo + "Ver agentes") */
      done(o2) {
        o2 = o2 || {};
        Object.values(blobs).forEach((b) => b.destroy());
        const s = Math.max(1, Math.round((o2.ms != null ? o2.ms : Date.now() - t0) / 1000));
        const dur = o2.ms === null ? "" : " · " + (s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`);   // ms: null = tempo desconhecido
        const n = agents.length, fim = o2.label || (n === 1 ? "1 agente terminou" : `${n} agentes terminaram`);
        box.className = "ce-crew ce-crew--done";
        box.innerHTML = `<span class="ce-stack" aria-hidden="true"></span><span><b>${esc(fim)}</b> <small>· bancada ${esc(o.bench)}${dur}</small></span><button class="ce-link" type="button" data-open="agentes">Ver agentes</button>`;
        /* a forma de verdade de cada papel (retrato parado do motor dos blobs), lado a lado e um pouco sobrepostos */
        const stack = box.querySelector(".ce-stack");
        agents.forEach((a) => {
          if (g.ArmesAgents && g.ArmesAgents.portrait) stack.appendChild(g.ArmesAgents.portrait(a.role, { size: 34 }));
          else stack.insertAdjacentHTML("beforeend", blobHTML((ROLE[a.role] || ROLE.chefe)[1], { size: 22, shape: SHAPE[a.role], mood: "sleep" }));
        });
        if (!reduce()) box.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 200 });
      },
      destroy() { Object.values(blobs).forEach((b) => b.destroy()); }
    };
  }

  /* grupo de agentes na frase: a forma de cada papel, um atrás do outro e um pouco ao lado (o primeiro na frente) */
  /* retrato parado de um papel, como HTML em <span> (o retrato vem num <div>, que quebraria um <p>) */
  function face(r, size, z, state) {
    if (g.ArmesAgents && g.ArmesAgents.portrait) {
      const p = g.ArmesAgents.portrait(r, { size, shadow: false, state }), s = document.createElement("span");
      for (const at of p.attributes) s.setAttribute(at.name, at.value);
      if (z != null) s.style.zIndex = z;
      s.innerHTML = p.innerHTML;
      return s.outerHTML;
    }
    const b = blobHTML((ROLE[r] || ROLE.chefe)[1], { size: Math.round(size * 0.66), shape: SHAPE[r], mood: "", chief: r === "chefe" });
    return z != null ? b.replace('<span class="blob', `<span style="z-index:${z}" class="blob`) : b;
  }
  function crowd(roles, size) {
    /* o espaço de largura zero no começo dá à pilha uma linha de base de texto; sem ele a entidade alinha pelo pé do retrato e sobe */
    return `<span class="ce-crowd" aria-hidden="true">&#8203;${roles.map((r, k) => face(r, size, roles.length - k)).join("")}</span>`;
  }

  /* ── quem fala: o blob do papel ao lado do nome, na cabeça da mensagem ── */
  function from(o) {
    o = o || {};
    const r = o.role || "chefe";
    return `<div class="ce-from"><span class="ce-from__face" aria-hidden="true">${face(r, 52)}</span><b>${esc(o.name || (ROLE[r] || ROLE.chefe)[0])}</b>${o.when ? `<span>${esc(o.when)}</span>` : ""}</div>`;
  }

  /* ── frase-resumo: texto apagado, entidades em tinta com ícone (clicáveis quando abrem algo) ── */
  function ent(p, o) {
    o = o || {};
    const i = p.agents || p.role ? crowd(p.agents || [p.role], o.sm ? 28 : 34)
      : p.blob ? blobHTML(p.blob, { size: 18, mood: p.mood || "" })
      : p.file ? `<span class="ce-ent__i ce-ent__i--file" aria-hidden="true">${fico(p.file, 16)}</span>`
      : `<span class="ce-ent__i${p.k ? " ce-k--" + p.k : ""}" aria-hidden="true">${ico(p.icon, 14)}</span>`;
    const tag = p.open ? "button" : "span";
    return `<${tag} class="ce-ent${o.inline ? " ce-ent--in" : ""}"${p.open ? ` type="button" data-open="${esc(p.open)}"` : ""}${p.title ? ` title="${esc(p.title)}"` : ""}>${i}<span>${esc(p.t)}</span></${tag}>`;
  }
  function say(parts, o) {
    o = o || {};
    const html = parts.map((p) => (typeof p === "string" ? esc(p) : ent(p, o))).join("");
    return `<p class="ce-say${o.sm ? " ce-say--sm" : ""}">${html}</p>`;
  }

  /* ── reconhecedor: o que o modelo escreve em markdown ganha as entidades do projeto, sem outra chamada ao modelo ── */
  /* papéis das bancadas e o especialista do chat simples que não tem o nome do papel (Explorador lê e pesquisa: papel pesquisador) */
  const PAPEL = { implementador: "implementador", planejador: "planejador", verificador: "verificador", pesquisador: "pesquisador", revisor: "revisor", explorador: "pesquisador" };
  /* "só um revisor", "o segundo revisor": aí é palavra comum, e não o nome de um agente */
  const palavraComum = (antes) => /(?<![\p{L}\p{N}])(?:um|dois|três|cada|nenhum|algum|outros?|primeiro|segundo)\s+$/iu.test(antes);
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function textNodes(root) {
    const out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement && n.parentElement.closest("code,pre,a,button,.ce-ent,kbd") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  }
  /* troca cada ocorrência de re nos nós de texto pelo HTML de make(match) (null: deixa como está) */
  function swap(root, re, make) {
    textNodes(root).forEach((tn) => {
      const s = tn.nodeValue; re.lastIndex = 0; let m, last = 0, frag = null;
      while ((m = re.exec(s))) {
        const html = make(m); if (html == null) continue;
        frag = frag || document.createDocumentFragment();
        frag.append(s.slice(last, m.index));
        const t = document.createElement("template"); t.innerHTML = html; frag.append(t.content);
        last = m.index + m[0].length;
      }
      if (!frag) return;
      frag.append(s.slice(last)); tn.replaceWith(frag);
    });
  }
  function linkify(root, ctx) {
    if (!root || !ctx) return root;
    const files = ctx.files || new Set(), fileEnt = (path) => ent({ t: path.split("/").pop(), title: path, file: path, open: path }, { inline: true });
    /* 1. `caminho` em código que existe no projeto vira o arquivo (com o ícone do tipo) */
    root.querySelectorAll("code").forEach((c) => {
      if (c.closest("pre,a,button")) return;
      const t = c.textContent.trim().replace(/^\.\//, "");
      if (files.has(t)) c.replaceWith(node(fileEnt(t)));
    });
    /* 2. caminho solto no texto (com pasta ou extensão) que existe no projeto */
    if (files.size) swap(root, /(?<![\w/.-])((?:[\w.-]+\/)+[\w.-]+|[\w-]+\.[A-Za-z0-9]{1,6})(?![\w/-])/g, (m) => (files.has(m[1].replace(/\.$/, "")) ? fileEnt(m[1].replace(/\.$/, "")) + (m[1].endsWith(".") ? "." : "") : null));
    /* 3. bancada pelo nome (nomes curtos, como "API", só depois de "bancada") */
    const bs = (ctx.benches || []).filter((b) => b.name).sort((a, b) => b.name.length - a.name.length);
    if (bs.length) {
      const by = new Map(bs.map((b) => [b.name, b]));
      const re = new RegExp("(?<![\\p{L}\\p{N}])([Bb]ancada\\s+)?(" + bs.map((b) => reEsc(b.name)).join("|") + ")(?![\\p{L}\\p{N}])", "gu");
      /* nome curto ("API") também vale dentro de uma lista logo depois de "bancadas": "bancadas Produto, Front-end e API" */
      const emLista = (txt, i) => /[Bb]ancadas\s+[^.;:!?\n]*$/.test(txt.slice(Math.max(0, i - 160), i));
      swap(root, re, (m) => {
        const b = by.get(m[2]); if (!b || (b.name.length < 4 && !m[1] && !emLista(m.input, m.index))) return null;
        return esc(m[1] || "") + ent({ t: b.name, icon: b.icon || "bench", open: "b:" + b.id }, { inline: true });
      });
    }
    /* 4. papel de agente vira o retrato dele */
    // o id inteiro do agente vira uma entidade só ("verificador-design", não "verificador" + "-design")
    swap(root, /(?<![\p{L}\p{N}_-])((implementador|planejador|verificador|pesquisador|revisor|explorador)(?:-[\p{L}\p{N}]+)*)(?![\p{L}\p{N}_-])/giu, (m) => (!m[1].includes("-") && palavraComum(m.input.slice(0, m.index))) ? null : ent({ t: m[1], role: PAPEL[m[2].toLowerCase()] }, { sm: true, inline: true }));
    return root;
  }

  /* ── narração: a frase do agente antes de um grupo de ferramentas (fica visível quando as ações recolhem) ── */
  function note(text, who, ctx) {
    const el = node(`<div class="ce-note">${who && who.role ? `<span class="ce-note__f" title="${esc(who.name || "")}">${face(who.role, 22)}</span>` : ""}<p></p></div>`);
    /* o agente escreve markdown curto: `código` vira <code> (e o reconhecedor troca o que for arquivo do projeto) */
    el.querySelector("p").innerHTML = String(text).split("`").map((s, i) => (i % 2 ? "<code>" + esc(s) + "</code>" : esc(s))).join("");
    linkify(el.querySelector("p"), ctx);
    return el;
  }

  /* ── arquivos alterados no turno ── */
  function files(el, list) {
    const n = list.length;
    const box = node(`<section class="ce-files" aria-label="Arquivos alterados neste turno"><div class="ce-files__h">${ico("file", 14)}<span><b>${n}</b> ${n === 1 ? "arquivo alterado" : "arquivos alterados"}</span><button class="ce-link" type="button" data-open="todos">Abrir todos</button></div><ul>${list.map((f) => {
      const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/") + 1) : "", name = f.path.slice(dir.length);
      /* sem contagem de linhas (o núcleo ainda não manda): só "novo" ou "editado" */
      const counted = f.add != null;
      const diff = !counted ? `<span class="${f.novo ? "is-new" : "is-edit"}">${f.novo ? "novo" : "editado"}</span>` : f.novo ? `<span class="is-new">novo</span><span class="is-add">+${f.add}</span>` : `<span class="is-add">+${f.add}</span><span class="is-del">−${f.del}</span>`;
      const lbl = !counted ? (f.novo ? "novo" : "editado") : `${f.novo ? "novo, " : ""}${f.add} linhas a mais${f.novo ? "" : ", " + f.del + " a menos"}`;
      return `<li><button class="ce-file" type="button" data-open="${esc(f.path)}" aria-label="Abrir ${esc(f.path)}: ${lbl}">${fico(f.path, 22)}<span class="ce-file__p"><span>${esc(dir)}</span><b>${esc(name)}</b></span><span class="ce-diff" aria-hidden="true">${diff}</span><span class="ce-file__go" aria-hidden="true">${ico("chevron-right", 14)}</span></button></li>`;
    }).join("")}</ul></section>`);
    el.appendChild(enter(box));
    return { el: box };
  }

  const crumbHTML = (c) => `<div class="ce-crumb">${c.map((x, i) => (i ? ico("chevron-right", 12) : "") + (i === c.length - 1 ? `<b>${esc(x)}</b>` : `<span>${esc(x)}</span>`)).join("")}</div>`;

  /* ── pergunta com origem: caminho no topo, pergunta num painel interno, Confirmar fora dele ── */
  function ask(el, o) {
    const box = node(`<section class="ce-ask" aria-label="Pergunta da bancada">${crumbHTML(o.crumb)}<div class="ce-ask__in"><p class="ce-ask__q">${esc(o.q)}</p>${o.ctx ? `<p class="ce-ask__ctx">${esc(o.ctx)}</p>` : ""}<div class="ce-opts" role="group" aria-label="Opções">${o.opts.map((x, i) => `<button class="ce-opt" type="button" aria-pressed="false" data-i="${i}">${esc(x.t || x)}${x.rec ? "<small>recomendado</small>" : ""}</button>`).join("")}</div></div><div class="ce-acts"><button class="ce-btn ce-btn--pri" type="button" data-ok disabled>Confirmar</button><button class="ce-btn" type="button" data-later>Responder depois</button></div></section>`);
    el.appendChild(enter(box));
    let pick = null;
    box.querySelector(".ce-opts").addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (!b) return; pick = +b.dataset.i; box.querySelectorAll("[data-i]").forEach((x) => x.setAttribute("aria-pressed", x === b)); box.querySelector("[data-ok]").disabled = false; });
    box.querySelector("[data-ok]").addEventListener("click", () => {
      const a = o.opts[pick]; const t = a.t || a;
      box.querySelector(".ce-acts").remove();
      box.querySelector(".ce-ask__in").outerHTML = `<div class="ce-ask__in ce-answered"><span class="ce-ic ce-k--done" aria-hidden="true">${ico("check", 13)}</span><span>${esc(o.q)} <b>${esc(t)}</b></span></div>`;
      if (o.onAnswer) o.onAnswer(t);
    });
    return { el: box };
  }

  /* ── permissão: quem pede, o comando em mono, o porquê; Permitir / Negar / Sempre nesta sessão ── */
  function perm(el, o) {
    const box = node(`<section class="ce-ask ce-perm" aria-label="Pedido de permissão">${crumbHTML(o.crumb || ["Permissão"])}<div class="ce-ask__in"><div class="ce-perm__h"><span class="ce-perm__blob" aria-hidden="true" data-blob></span><span><span class="ce-who">${esc(o.who)}</span> <span class="ce-verb">quer rodar um comando</span></span></div><pre>${esc(o.cmd)}</pre>${o.why ? `<p class="ce-perm__why">${esc(o.why)}</p>` : ""}</div><div class="ce-acts"><button class="ce-btn ce-btn--pri" type="button" data-a="allow">Permitir</button><button class="ce-btn" type="button" data-a="session">Sempre nesta sessão</button><button class="ce-btn" type="button" data-a="deny">Negar</button></div></section>`);
    el.appendChild(enter(box));
    /* quem pede aparece em pessoa: o blob do papel (o.role), no estado "precisa de você" */
    const bm = box.querySelector("[data-blob]"), r = ROLE[o.role] || ROLE.implementador;
    let blob = null;
    if (g.ArmesAgents) blob = g.ArmesAgents.create(o.role || "implementador", { mount: bm, size: 40, state: "attention", decorative: true });
    else bm.innerHTML = blobHTML(r[1], { size: 32, shape: SHAPE[o.role || "implementador"], mood: "alert" });
    box.querySelector(".ce-acts").addEventListener("click", (e) => {
      const b = e.target.closest("[data-a]"); if (!b) return;
      const a = b.dataset.a; if (blob) blob.destroy(); box.remove();
      if (o.onAnswer) o.onAnswer(a);
    });
    return { el: box, answer(a) { const b = box.querySelector(`[data-a="${a}"]`); if (b) b.click(); } };
  }

  /* ── composer com rodapé de uso (contexto, custo, nível) ── */
  function composer(el, o) {
    o = o || {};
    const id = "ce-msg" + Math.random().toString(36).slice(2, 7);
    const box = node(`<form class="ce-comp" onsubmit="return false"><label class="ce-sr" for="${id}">Mensagem</label><textarea id="${id}" rows="1" placeholder="Escreva para o chefe do projeto"></textarea><div class="ce-comp__row"><button class="ce-tier" type="button" aria-label="Nível dos modelos: ${esc(o.tier || "Médio")}"><i aria-hidden="true"></i>${esc(o.tier || "Médio")}${ico("chevron-down", 12)}</button><button class="ce-send" type="submit" aria-label="Enviar">${ico("send", 16)}</button></div></form>`);
    const foot = node(`<div class="ce-usage"><span class="ce-usage__bar" aria-hidden="true"><i style="width:${o.ctx || 0}%"></i></span><span>Contexto <span class="num">${o.ctx || 0}%</span></span><span>·</span><span>Custo <span class="num">US$ ${(o.cost || 0).toFixed(2).replace(".", ",")}</span> nesta conversa</span><span class="sp"></span><span>${esc(o.model || "")}</span></div>`);
    el.appendChild(box); el.appendChild(foot);
    return { el: box };
  }

  /* ── checklist: os passos da bancada (feito, em andamento, falta). Fica embaixo do turno enquanto ele roda ── */
  function checklist(o) {
    const n = o.items.length, d = o.items.filter((x) => x.st === "done").length;
    const SR = { done: ", feito", now: ", em andamento", todo: ", falta" };
    return `<section class="ce-check${o.live ? " is-live" : ""}" aria-label="Passos: ${esc(o.title)}"><div class="ce-check__h"><span class="ce-check__ico" aria-hidden="true">${ico(o.icon || "list", 16)}</span><b>${esc(o.title)}</b><span class="ce-check__n">${d} de ${n}</span></div><ol>${o.items.map((x) => `<li class="is-${x.st}"><span class="ce-check__i" aria-hidden="true">${x.st === "done" ? ico("check", 12) : ""}</span><span>${esc(x.t)}<span class="ce-sr">${SR[x.st] || ""}</span></span></li>`).join("")}</ol></section>`;
  }

  /* ── ponte com o núcleo ── */
  /* agente da bancada sem papel (núcleo antigo): a cor que o núcleo deu vira o papel mais provável */
  const COLOR_ROLE = { blue: "planejador", orange: "implementador", green: "verificador", brown: "pesquisador", violet: "revisor", gray: "revisor" };
  const roleOf = (a) => (a && ROLE[a.role] ? a.role : (a && COLOR_ROLE[a.color]) || "implementador");
  /* estado do agente da bancada (núcleo) → estado do blob */
  const AST = { working: "coding", waiting: "attention", done: "done", error: "error", idle: "idle" };
  const TOOL = { read_file: ["read", "leu"], list_dir: ["read", "listou"], write_file: ["write", "escreveu"], edit_file: ["write", "editou"], bash: ["run", "rodou"], rodar_comando: ["run", "rodou"],
    /* ferramentas sem arquivo nem comando: a frase inteira, sem o nome interno */
    tarefas: ["plan", "atualizou a lista de tarefas"], definir_tarefas: ["plan", "montou a lista de tarefas"], abrir_tarefa: ["plan", "abriu uma tarefa"], concluir_tarefa: ["done", "concluiu uma tarefa"],
    delegar: ["plan", "passou parte do trabalho a um especialista"], acionar_bancada: ["plan", "acionou uma bancada"],
    perguntar: ["ask", "fez uma pergunta"], perguntar_usuario: ["ask", "fez uma pergunta"], usar_skill: ["read", "leu uma skill"],
    ver_imagem: ["read", "olhou uma imagem"], capturar_tela: ["read", "capturou a tela"], analisar_imagem: ["read", "mediu a imagem"], analisar_site: ["read", "analisou um site"], grep: ["search", "procurou nos arquivos"], glob: ["search", "procurou arquivos"],
    web_buscar: ["search", "pesquisou na web"], web_ler: ["read", "leu uma página da web"], processo: ["run", "olhou um comando em segundo plano"], pedir_mcp: ["ask", "pediu para ligar um servidor"],
    contrato: ["plan", "registrou o contrato"], propor_plano: ["plan", "propôs o plano"], lista_de_itens: ["plan", "dividiu o trabalho em itens"], relatar_revisao: ["done", "entregou a revisão"], responder_revisao: ["done", "respondeu à revisão"], decidir_achado: ["done", "decidiu um achado"], mapa: ["search", "consultou o mapa do projeto"], memoria: ["read", "consultou a memória do projeto"],
    entregar: ["done", "entregou o trabalho"], concluir_fase: ["done", "concluiu a fase"], ler_entrega: ["read", "leu uma entrega"], apresentar_artefato: ["write", "apresentou um artefato"],
    registrar_suposicao: ["plan", "anotou uma suposição"], relatar_parecer: ["done", "deu o parecer"], responder_parecer: ["done", "respondeu ao parecer"], listar_duvidas: ["read", "conferiu as dúvidas"],
    definir_plataformas: ["plan", "definiu as plataformas"], definir_infraestrutura: ["plan", "definiu a infraestrutura"] };
  /* a mesma ação no infinitivo, para a que foi bloqueada ("tentou escrever", nunca "escreveu … · negado") */
  const TRY = { read_file: "ler", list_dir: "listar", write_file: "escrever", edit_file: "editar", bash: "rodar", rodar_comando: "rodar" };
  /* evento "tool" do núcleo ({ name, status, path, cmd, out, ms }) → linha de ação; who = { name, role } de quem fez;
     ctx.soLeitura: a pasta do projeto está em modo só leitura (o motivo provável de um bloqueio) */
  function toolLine(e, who, ctx) {
    const mcp = /^mcp__([^_].*?)__(.+)$/.exec(e.name || "");   // ferramenta de um servidor MCP: diz de qual
    const v = TOOL[e.name] || (mcp ? ["run", "usou " + mcp[2] + " do servidor " + mcp[1]] : null) || ["run", "usou a ferramenta " + String(e.name || "").replace(/_/g, " ")], role = who && who.role, c = role && ROLE[role] ? ROLE[role][1] : null;
    const o = { k: v[0], verb: v[1], who: who ? who.name : "", color: c && c !== "ink" ? c : null };
    if (e.name === "bash") o.code = e.cmd || "um comando";
    else if (e.name === "list_dir" && /^\.?\/?$/.test(String(e.path || "").trim())) o.obj = "a pasta do projeto";   // "", "." e "./" são a raiz
    else if (e.path) { o.obj = e.path; if (e.name !== "list_dir" && e.status !== "denied" && e.status !== "error") o.open = "f:" + e.path; }   // o que não foi gravado nem lido não vira link
    /* você parou antes de ela começar: não rodou, e não é defeito */
    if (e.status === "error" && String(e.out || "").trim() === "erro: interrompido") { if (TRY[e.name]) o.verb = "ia " + TRY[e.name]; o.tail = "· parado"; }
    else if (e.status === "error") { o.k = "error"; if (e.out) o.out = e.out; else o.tail = "· falhou"; }
    else if (e.status === "denied") {
      o.k = "denied"; o.color = null;
      if (TRY[e.name]) o.verb = "tentou " + TRY[e.name];
      o.why = ctx && ctx.soLeitura ? "(bloqueado: pasta só leitura)" : "(bloqueado)";
    }
    if (e.ms >= 1000) o.time = Math.round(e.ms / 1000) + " s";
    return o;
  }

  g.ChatEls = { entHTML: ent, line, trail, blockedHTML, thinking, crew, say, from, files, ask, perm, composer, ROLE, ST, toolLine, roleOf, AST, faceHTML: face, crumbHTML, checklist, note, linkify, palavraComum };
})(window);
