/* Armes · inicio.js: a tela de boas-vindas (#/inicio). Global: ArmesInicio.
   Uma caixa de texto, a fila de agentes em cima dela e a escolha de onde a conversa acontece (ver `destino` em conversas.js).
   ArmesInicio.mount(host, { alvo, endereco, nome, extra, aoAbrir }) -> { destroy(), usar(destino) }
   ArmesInicio.novo() = começar um projeto novo de qualquer tela (Ctrl+N, main.cjs); nas boas-vindas, o que já foi escrito fica
     alvo    = o fim do endereço: "" (o último destino), "chat", "novo", "pasta" ou o id de um projeto
     nome(t) = nome tirado do pedido (app.js, nomeDoPedido) · extra = HTML abaixo da caixa · aoAbrir(p) = a conversa nasceu
   A fila: o da frente trabalha, comemora e volta para o fim; os outros esperam a vez. Quem escreve chama a atenção deles e, ao
   enviar, o da frente pula para dentro da caixa. Com "reduzir movimento", ficam parados no lugar. */
(function (g) {
  "use strict";
  const AD = g.AppData, C = g.ArmesConversas;
  if (!AD || !C) return;
  const ico = (n, s) => g.Hz.ico(n, s), esc = g.Hz.esc;
  const reduz = () => g.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CH = "armes.destino";
  const EQUIPE = ["implementador", "verificador", "planejador", "pesquisador", "chefe"];   // o último é o da frente, junto do canto

  const lerDestino = () => { try { return JSON.parse(localStorage.getItem(CH) || "null"); } catch (e) { return null; } };
  const gravar = (d) => { try { localStorage.setItem(CH, JSON.stringify(d)); } catch (e) {} };
  /* o destino ainda existe? projeto arquivado ou lista vazia voltam para "projeto novo" */
  function valido(d) {
    if (!d) return null;
    if (d.t === "projeto") { const p = AD.get(d.id); return p && !p.archived && C.ehProjeto(p) ? d : null; }
    if (d.t === "pasta") return d.dir ? d : null;
    return d.t === "novo" || d.t === "chat" ? d : null;
  }

  function fila(el) {
    const A = g.ArmesAgents, blobs = [], ts = new Set(); let morto = false, vez = 0, ocupada = false;
    if (!A) return { ola() {}, vai: () => Promise.resolve(), volta() {}, destroy() {} };
    const depois = (f, ms) => { const t = setTimeout(() => { ts.delete(t); if (!morto) f(); }, ms); ts.add(t); return t; };
    EQUIPE.forEach((papel, i) => {
      const lugar = document.createElement("span"); lugar.className = "ini-fila__b"; el.appendChild(lugar);
      let b; try { b = A.create(papel, { mount: lugar, size: 46, decorative: true }); } catch (e) { lugar.remove(); return; }
      blobs.push({ b, lugar, papel });
      lugar.addEventListener("pointerenter", () => { if (!ocupada) b.hop({ power: .7 }); });
      lugar.addEventListener("pointerdown", (e) => { e.preventDefault(); b.hop({ power: 1.25 }); });
      if (!reduz()) { lugar.style.visibility = "hidden"; depois(() => { lugar.style.visibility = ""; b.spawn("drip"); }, 120 + (EQUIPE.length - 1 - i) * 130); }
    });
    const frente = () => blobs[blobs.length - 1];
    /* a fila anda: o da frente salta para fora, os outros chegam um lugar para a frente e ele nasce no fim */
    async function anda() {
      if (morto || ocupada || blobs.length < 2) return;
      ocupada = true;
      const f = frente();
      await f.b.exit("pop"); if (morto) return;
      const antes = blobs.map((x) => x.lugar.getBoundingClientRect().left);
      blobs.pop(); blobs.unshift(f); el.insertBefore(f.lugar, el.firstChild);
      blobs.slice(1).forEach((x, i) => {
        const d = antes[i] - x.lugar.getBoundingClientRect().left;
        x.lugar.animate([{ transform: "translateX(" + d + "px)" }, { transform: "none" }], { duration: 420, delay: (blobs.length - 2 - i) * 70, fill: "backwards", easing: "cubic-bezier(.34,1.4,.64,1)" });
      });
      f.b.setState("idle", { quiet: true });
      await new Promise((r) => depois(r, 420));   // o último da fila sai do lugar antes de ele nascer ali
      f.b.spawn("bud"); ocupada = false;
    }
    const FAZ = { implementador: "coding", verificador: "reading", planejador: "thinking", pesquisador: "reading", chefe: "thinking" };
    function turno() {
      const f = frente(); if (!f || morto || ocupada) { depois(turno, 800); return; }
      f.b.setState(FAZ[f.papel]);
      /* enquanto isso, um dos que esperam se mexe */
      depois(() => { const x = blobs[Math.floor(Math.random() * (blobs.length - 1))]; if (x && !ocupada) x.b.hop({ power: .55 }); }, 1700 + Math.random() * 900);
      depois(() => { f.b.setState("done"); depois(async () => { vez++; await anda(); depois(turno, 700); }, 1100); }, 4200);
    }
    if (!reduz()) depois(turno, 1500);
    return {
      ola() { if (!reduz()) blobs.slice().reverse().forEach((x, i) => depois(() => x.b.hop({ power: .6 }), i * 70)); },
      async vai() { ocupada = true; if (reduz() || !blobs.length) return; blobs.slice(0, -1).forEach((x, i) => depois(() => x.b.hop({ power: .8 }), i * 60)); const f = frente(); f.b.setState("done", { quiet: true }); await Promise.race([f.b.exit("leap", 1), new Promise((r) => setTimeout(r, 520))]); },
      volta() { ocupada = false; const f = frente(); if (f && !reduz()) f.b.spawn("bud"); },
      destroy() { morto = true; ts.forEach(clearTimeout); blobs.forEach((x) => { try { x.b.destroy(); } catch (e) {} }); },
    };
  }

  function mount(host, o) {
    const alvo = o.alvo || "", temC = !AD.core || !AD.core.temConversas || AD.core.temConversas(), offs = [];
    let destino = (alvo === "chat" || alvo === "novo" ? { t: alvo } : alvo === "pasta" ? C.proximo : alvo ? { t: "projeto", id: alvo } : null);
    C.proximo = null;
    destino = valido(destino) || valido(lerDestino()) || { t: "novo" };
    if (!alvo && destino.t === "chat") destino = { t: "novo" };   // o chat sem pasta mora na aba Chat
    if (!temC) destino = { t: "novo" };
    const h = new Date().getHours(), hora = h < 5 ? "Boa madrugada" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
    const estreia = !AD.projects.length;
    host.innerHTML = `<main class="ini" id="main" tabindex="-1" aria-label="Boas-vindas"><div class="ini__c">
      <h1 class="ini__t"><span class="ini__oi">${estreia ? "Boas-vindas ao Armes." : hora + "."}</span> <span data-frase></span></h1>
      <div class="ini__palco"><div class="ini-fila" data-fila aria-hidden="true"></div>
      <form class="ini__box" id="ini-f" novalidate><span data-q></span>
        <div class="ini__row"><button class="ini__onde" type="button" data-onde aria-haspopup="menu"${temC ? "" : " hidden"}></button><button class="ini__send" type="submit" id="ini-go" aria-label="Enviar" disabled>${ico("send", 18)}</button></div></form></div>
      <p class="ini__err" id="ini-err" role="alert" hidden></p>
      ${o.extra || ""}</div></main>`;
    const q = g.ArmesEscrita.create({ id: "ini-q", rotulo: "Sua primeira mensagem", max: 4000 }); host.querySelector("[data-q]").replaceWith(q);
    const $ = (s) => host.querySelector(s), go = $("#ini-go"), err = $("#ini-err"), onde = $("[data-onde]"), F = fila($("[data-fila]"));
    let morto = false, escreveu = false;

    const nomeP = (id) => (AD.get(id) || {}).name || "";
    function pinta() {
      const d = destino, T = {
        novo: ["O que vamos construir?", "Descreva o projeto ou a primeira tarefa. O chefe começa por ela.", "plus", "Projeto novo"],
        projeto: ["O que vem agora em " + nomeP(d.id) + "?", "Peça uma mudança, um plano ou uma explicação.", "project", nomeP(d.id)],
        pasta: ["O que vamos fazer em " + C.ultimaParte(d.dir) + "?", "Peça uma mudança nos arquivos desta pasta, ou pergunte sobre eles.", "folder", C.ultimaParte(d.dir)],
        pastaProjeto: ["O que vamos construir em " + C.ultimaParte(d.dir || "") + "?", "Descreva a primeira tarefa. O chefe lê a pasta e começa por ela.", "project", C.ultimaParte(d.dir || "") + " · projeto"],
        chat: ["Sobre o que vamos conversar?", "Pergunte, pesquise ou peça um artefato. Nada aqui mexe nas suas pastas.", "chat", "Sem pasta"],
      }[d.projeto ? "pastaProjeto" : d.t];
      $("[data-frase]").textContent = T[0]; q.placeholder = T[1];
      onde.innerHTML = ico(T[2], 16) + "<span>" + esc(T[3]) + "</span>" + ico("chevron-down", 14);
      onde.title = d.t === "pasta" ? d.dir : "Onde esta conversa acontece"; onde.setAttribute("aria-label", "Onde: " + T[3] + ". Trocar");
    }
    function usar(d) { if (!valido(d)) return; destino = d; if (d.t !== "chat") gravar(d); err.hidden = true; pinta(); q.focus({ preventScroll: true }); }
    async function outraPasta() {
      const dir = await C.escolherPasta(); if (!dir || morto) return;
      try { const d = await C.destinoDaPasta(dir); if (d && !morto) usar(d); }
      catch (x) { if (!morto) { err.textContent = (x && x.message) || "Não consegui usar esta pasta."; err.hidden = false; } }
    }
    onde.onclick = () => {
      const r = onde.getBoundingClientRect(), pj = C.projetos(), ps = C.pastas().slice(0, 5), e = (t, x) => destino.t === t && (x === undefined || destino.id === x || (destino.dir === x && !destino.projeto));
      g.ArmesMenu.open({ x: r.left, y: r.bottom + 6, label: "Onde esta conversa acontece", back: onde, teclado: true, items: [
        { label: "Projeto novo", icon: "plus", on: e("novo"), run: () => usar({ t: "novo" }) },
        { label: "Sem pasta, só conversar", icon: "chat", on: e("chat"), run: () => usar({ t: "chat" }) },
        "-", ...pj.slice(0, 5).map((p) => ({ label: p.name, icon: "project", on: e("projeto", p.id), run: () => usar({ t: "projeto", id: p.id }) })),
        pj.length > 5 && { label: "Outros projetos", icon: "more", on: false, sub: pj.slice(5, 25).map((p) => ({ label: p.name, icon: "project", run: () => usar({ t: "projeto", id: p.id }) })) },
        "-", ...ps.map((d) => ({ label: C.ultimaParte(d), icon: "folder", on: e("pasta", d), run: () => usar({ t: "pasta", dir: d }) })),
        { label: "Escolher uma pasta…", icon: "folder", on: false, run: outraPasta },
      ] });
    };

    const ajusta = () => { q.style.height = "auto"; q.style.height = Math.min(320, q.scrollHeight) + "px"; go.disabled = !q.value.trim(); };
    q.addEventListener("input", () => { err.hidden = true; ajusta(); if (!escreveu && q.value.trim()) { escreveu = true; F.ola(); } });
    q.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#ini-f").requestSubmit(); } });
    $("#ini-f").addEventListener("submit", async (e) => {
      e.preventDefault();
      const texto = q.value.trim(); if (!texto || go.disabled) return;
      const volta = () => { q.readOnly = false; onde.disabled = false; go.removeAttribute("aria-busy"); go.innerHTML = ico("send", 18); ajusta(); };
      go.disabled = true; onde.disabled = true; q.readOnly = true; go.setAttribute("aria-busy", "true"); go.innerHTML = '<span class="spin"></span>';
      let foi = null;
      try {
        const nome = o.nome(texto, destino.t !== "novo");
        const p = destino.t === "novo" ? await AD.create({ name: nome, kind: "web", plataformas: [], nivel: "medio" }) : await C.nova(destino, nome);
        if (morto) return;
        if (!p) { volta(); q.focus(); return; }   // desistiu na pergunta da confiança
        if (destino.projeto) gravar(destino = { t: "projeto", id: p.id });   // a pasta já virou projeto: da próxima vez, é nele
        foi = F.vai();
        AD.core.send(p.id, texto).catch(() => {});   // a mensagem aparece na hora e a resposta chega pelo chat
        await foi; if (!morto) o.aoAbrir(p);
      } catch (x) {
        if (morto) return;
        volta(); if (foi) F.volta();
        err.textContent = ((x && x.message) || "Não consegui começar a conversa.").replace(/\s*Tente de novo\.?\s*$/i, "") + " O texto continua aqui; tente de novo."; err.hidden = false;
      }
    });
    offs.push(AD.on("projects", () => { if (!valido(destino)) destino = { t: "novo" }; pinta(); }));
    pinta(); q.focus({ preventScroll: true });
    const api = { usar, alvo, endereco: o.endereco, enviando: () => q.readOnly, destroy() { morto = true; offs.forEach((f) => f()); F.destroy(); if (atual === api) atual = null; } };
    atual = api; return api;
  }
  let atual = null;
  function novo() {
    const troca = () => { if (atual && !atual.enviando()) atual.usar({ t: "novo" }); };
    if (!atual || atual.alvo === "chat") { location.hash = "#/inicio/novo"; return; }
    if (!atual.endereco || location.hash === atual.endereco) return troca();
    g.addEventListener("hashchange", troca, { once: true }); location.hash = atual.endereco;   // as configurações estão por cima: fecha e troca
  }
  g.ArmesInicio = { mount, novo, usar: (d) => { if (atual) atual.usar(d); } };
})(window);
