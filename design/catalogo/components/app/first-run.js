/* Armes · primeira abertura: modal da chave do OpenRouter.
   Só existe dentro do app de desktop (window.armesDesktop vem do preload do Electron); no navegador não faz nada.
   A chave vai direto para o cofre do sistema no processo principal: esta página nunca a lê de volta.
   API: ArmesFirstRun.open({ replace }) -> Promise<"saved"|"skipped">, .status(), .clear() */
(function (g) {
  "use strict";
  const K = g.armesDesktop && g.armesDesktop.key;
  const SKIP = "armes-fr-skip";
  const ico = (n, s) => (g.ArmesIcons ? g.ArmesIcons.svg(n, { size: s || 16 }) : "");
  const MSG = {
    vazia: "Cole a chave para continuar.",
    formato: "Essa chave não parece do OpenRouter. Ela começa com sk-or- e vem da página de chaves.",
    recusada: "O OpenRouter recusou essa chave. Confira se ela foi copiada inteira e se não foi revogada.",
    offline: "Não consegui falar com o OpenRouter agora. Você pode salvar assim mesmo e conferir depois.",
    "sem-cofre": "O Windows não liberou o cofre de senhas, então a chave não foi salva.",
    disco: "Não consegui gravar a chave neste computador.",
    origem: "Pedido recusado.",
  };
  let current = null;

  const status = () => (K ? K.status() : Promise.resolve({ available: false, hasKey: false }));
  const clear = () => (K ? K.clear() : Promise.resolve({ ok: false }));

  function open(opts) {
    if (!K) return Promise.resolve("skipped");
    if (current) return current.promise;
    const replace = !!(opts && opts.replace);
    const prevFocus = document.activeElement;
    const root = document.createElement("div");
    root.className = "fr";
    root.innerHTML = `<div class="fr__card" role="dialog" aria-modal="true" aria-labelledby="fr-t" aria-describedby="fr-d" tabindex="-1">
      <span class="fr__mark" aria-hidden="true">${ico("lock", 22)}</span>
      <h2 id="fr-t">${replace ? "Trocar a chave do OpenRouter" : "Conecte o OpenRouter"}</h2>
      <p class="fr__lead" id="fr-d">O Armes conversa com os modelos de IA pelo OpenRouter. Cole a sua chave abaixo: ela fica guardada só neste computador, criptografada pelo Windows, e nunca vai para o projeto nem aparece na tela.</p>
      <form class="fr__field" id="fr-f" novalidate>
        <label for="fr-k">Chave do OpenRouter</label>
        <div class="fr__in"><input id="fr-k" name="armes-openrouter-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-or-v1-…" aria-describedby="fr-m fr-h" maxlength="400">
          <button type="button" class="fr__eye" id="fr-e" aria-pressed="false" aria-label="Mostrar a chave" title="Mostrar a chave">${ico("eye", 20)}</button></div>
      </form>
      <p class="fr__msg" id="fr-m" role="status" aria-live="polite"></p>
      <p class="fr__help" id="fr-h">${ico("info", 16)}<span>Não tem uma? Crie em <a href="https://openrouter.ai/keys" target="_blank" rel="noopener">openrouter.ai/keys</a>. ${g.AppData && g.AppData.live ? "Sem a chave, as respostas da IA são simuladas" : "Sem a chave, o Armes abre só com os projetos de exemplo"}; dá para adicioná-la depois em Configurações.</span></p>
      <div class="fr__acts"><button type="button" class="btn btn--ghost" id="fr-skip">${replace ? "Cancelar" : "Agora não"}</button><button type="submit" form="fr-f" class="btn btn--primary" id="fr-ok">Salvar e começar</button></div></div>`;
    document.body.appendChild(root);
    const card = root.querySelector(".fr__card"), inp = root.querySelector("#fr-k"), msg = root.querySelector("#fr-m"), ok = root.querySelector("#fr-ok"), skip = root.querySelector("#fr-skip"), eye = root.querySelector("#fr-e"), form = root.querySelector("#fr-f");
    let busy = false, force = false, closing = false, done;
    const promise = new Promise((r) => { done = r; });
    current = { promise };

    const say = (kind, text) => {
      msg.className = "fr__msg" + (kind ? " is-" + kind : "");
      /* erro: o campo fica inválido e a mensagem é anunciada na hora (alert); o resto é só estado (status) */
      if (kind === "err") inp.setAttribute("aria-invalid", "true"); else inp.removeAttribute("aria-invalid");
      msg.setAttribute("role", kind === "err" ? "alert" : "status");
      const icon = kind === "err" ? ico("warning", 16) : kind === "ok" ? ico("check", 16) : kind === "busy" ? '<span class="fr__ring" aria-hidden="true"></span>' : "";
      msg.innerHTML = icon ? icon + "<span></span>" : "";
      if (icon) msg.lastChild.textContent = text; else msg.textContent = text || "";
    };
    const close = (result) => {
      if (closing) return; closing = true;
      root.classList.remove("is-in");
      document.removeEventListener("keydown", onKey, true);
      if (result === "saved" && g.AppData && g.AppData.core) setTimeout(() => g.AppData.core.health(), 400);   // modo real: o aviso de respostas simuladas some quando o núcleo recebe a chave
      setTimeout(() => { root.remove(); current = null; try { if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true }); } catch (e) {} done(result); }, g.matchMedia && g.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300);
    };
    const finish = (result) => { if (result === "skipped" && !replace) { try { localStorage.setItem(SKIP, "1"); } catch (e) {} } close(result); };

    function onKey(e) {
      if (e.key === "Escape" && !busy) { e.preventDefault(); e.stopPropagation(); finish("skipped"); return; }
      if (e.key !== "Tab") return;
      const f = Array.from(root.querySelectorAll("button, input, a[href]")).filter((x) => !x.disabled && x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1], a = document.activeElement;
      if (!root.contains(a)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", onKey, true);
    /* clicar no fundo não tira o foco do modal: sem isso o foco vai para o <body> e o Tab seguinte começa de fora */
    root.addEventListener("mousedown", (e) => { if (!card.contains(e.target)) { e.preventDefault(); if (document.activeElement !== inp && !busy) inp.focus({ preventScroll: true }); } });

    eye.addEventListener("click", () => {
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      eye.setAttribute("aria-pressed", String(show));
      eye.setAttribute("aria-label", show ? "Ocultar a chave" : "Mostrar a chave"); eye.title = eye.getAttribute("aria-label");
      inp.focus();
    });
    inp.addEventListener("input", () => { if (force) { force = false; ok.textContent = "Salvar e começar"; } if (msg.classList.contains("is-err")) say("", ""); });
    skip.addEventListener("click", () => { if (!busy) finish("skipped"); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy || closing) return;
      busy = true; ok.disabled = true; skip.disabled = true; inp.readOnly = true;
      say("busy", "Verificando a chave no OpenRouter…");
      let r;
      try { r = await K.save(inp.value, { force }); } catch (err) { r = { ok: false, reason: "disco" }; }
      busy = false; ok.disabled = false; skip.disabled = false; inp.readOnly = false;
      if (closing) return;
      if (r && r.ok) {
        inp.value = "";
        say("ok", r.verified ? "Chave conferida e salva. Tudo pronto." : "Chave salva (não foi possível conferir agora).");
        busy = true; ok.disabled = true; skip.disabled = true;
        setTimeout(() => { busy = false; close("saved"); }, 900);
        return;
      }
      const reason = (r && r.reason) || "disco";
      say("err", MSG[reason] || MSG.disco);
      if (reason === "offline") { force = true; ok.textContent = "Salvar assim mesmo"; }
      inp.focus(); inp.select();
    });

    /* entra no próximo quadro: o contêiner nasce transparente e anima a opacidade e o deslocamento */
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!closing) root.classList.add("is-in"); }));
    setTimeout(() => { if (!closing) inp.focus({ preventScroll: true }); }, 60);
    card.focus({ preventScroll: true }); inp.focus({ preventScroll: true });
    return promise;
  }

  /* abre sozinho na primeira vez: sem chave guardada e sem ter dito "agora não" antes */
  async function autoStart() {
    if (!K) return;
    /* nos testes automáticos o preload grava armes-fr-skip=1, então o modal não cobre o app; ARMES_FIRST_RUN=1 no ambiente o deixa abrir */
    let skipped = false; try { skipped = localStorage.getItem(SKIP) === "1"; } catch (e) {}
    if (skipped) return;
    let s; try { s = await status(); } catch (e) { return; }
    if (!s || s.hasKey) return;
    open({ replace: false });
  }
  const start = () => setTimeout(autoStart, 350);
  if (document.readyState === "complete") start(); else g.addEventListener("load", start, { once: true });

  g.ArmesFirstRun = { open, status, clear, available: !!K };
})(window);
