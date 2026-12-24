/* Armes · QuadroIsolado: único jeito de a página do app falar com o que a IA escreveu (mod em quadro, artefato, página oculta).
   Par, no processo principal: desktop/src/isolamento.cjs. Prova: desktop/tools/isolamento.mjs.

     QuadroIsolado.mod(id)                                               -> endereço de um mod (um por mod)
     QuadroIsolado.abrir(alvo, { endereco, titulo, ...avisos })          -> { el, url, enviar(texto), mover(alvo), fechar() }
     QuadroIsolado.ligar(porta, url, avisos)                             -> { url, enviar(texto), fechar() }   (página oculta)
     avisos = { aoReceber(texto), aoParar(motivo) }

   Mensagem é sempre texto (JSON). aoParar chega uma vez, quando o app encerrou o mod: quem chamou mostra o motivo e o botão de religar.
   Para mudar de lugar use mover(): append() recarrega o quadro. */
(function (g) {
  "use strict";
  if (g.QuadroIsolado) return;
  const PONTE = (g.armesDesktop && g.armesDesktop.isolado) || { encerrar() {}, aoParar() {} };
  const LIMITE = { porSegundo: 100, letras: 256 * 1024, queda: 0.75, melhora: 1.5, amostraMs: 300, ritmoMs: 3000 };
  const vivos = new Map(); // endereço (único por abertura) -> mod
  let serie = Date.now();

  const contador = () => { let desde = 0, n = 0; return () => { const t = performance.now(); if (t - desde > 1000) { desde = t; n = 0; } return ++n > LIMITE.porSegundo; }; };

  /* ───────── a porta: uma por mod, com teto de quantidade e de tamanho ───────── */
  function ligar(porta, url, avisos) {
    const passou = contador(), av = avisos || {};
    const m = { url, el: null, enviar: (texto) => porta.postMessage(texto), fechar, parar };
    function fechar() {
      if (!vivos.delete(url)) return false;
      porta.close(); if (m.el) m.el.remove();
      PONTE.encerrar(url); // tirar o quadro não para o processo, e a página oculta nem quadro tem
      return true;
    }
    function parar(motivo) { if (fechar() && av.aoParar) av.aoParar(motivo); }
    porta.onmessage = (e) => {
      const texto = e.data;
      if (typeof texto !== "string" || texto.length > LIMITE.letras) return parar("mandou uma mensagem grande demais");
      if (passou()) return parar("mandou mensagens demais");
      if (av.aoReceber) av.aoReceber(texto);
    };
    vivos.set(url, m);
    return m;
  }
  PONTE.aoParar(({ url, motivo }) => { const m = vivos.get(url); if (m) m.parar(motivo); });

  /* ───────── o quadro ───────── */
  const mod = (id) => "armes-mod://" + id + "/"; // um endereço por mod = um processo por mod: um travado não segura os outros
  function abrir(alvo, opcoes) {
    const casa = document.createElement("div"), quadro = document.createElement("iframe"), canal = new MessageChannel();
    const raiz = casa.attachShadow({ mode: "closed" }); // fora de top[0], top[1]...: um mod não alcança o outro
    const url = opcoes.endereco + (opcoes.endereco.includes("?") ? "&" : "?") + "i=" + ++serie;
    casa.className = "qi"; casa.style.cssText = "width:100%;height:100%"; quadro.title = opcoes.titulo || ""; quadro.style.cssText = "display:block;width:100%;height:100%;border:0";
    quadro.setAttribute("sandbox", "allow-scripts"); // sem name: por nome um mod acharia o outro
    const m = ligar(canal.port1, url, opcoes);
    Object.assign(m, { el: casa, quadro, contaJanela: contador(), mover: (novo) => novo.moveBefore(casa, null) });
    quadro.addEventListener("load", () => quadro.contentWindow.postMessage("porta", "*", [canal.port2]), { once: true });
    quadro.src = url; raiz.append(quadro); alvo.append(casa);
    return m;
  }
  /* parent.postMessage não tem como ser fechado: quem insiste por ali é encerrado. O conteúdo nem é lido (ler é que custa memória). */
  g.addEventListener("message", (e) => {
    for (const m of vivos.values()) if (m.quadro && m.quadro.contentWindow === e.source) { if (m.contaJanela()) m.parar("mandou mensagens demais"); return; }
  });

  /* ───────── a placa: um quadro pesado derruba os quadros por segundo do app inteiro; acha qual é e o encerra ─────────
     Esconder serve para achar, não para resolver: quem desenha fora do requestAnimationFrame continua pesando escondido. */
  let ocupado = 0, teto = 60; // teto: o que a tela consegue sem culpa de mod nenhum (na bateria, com um jogo aberto, numa tela de 30 Hz)
  new PerformanceObserver(() => { ocupado = performance.now(); }).observe({ entryTypes: ["longtask"] });
  const amostra = () => new Promise((ok) => {
    const inicio = performance.now(); let n = 0;
    const passo = () => {
      n++; const t = performance.now() - inicio;
      if (t < LIMITE.amostraMs) return requestAnimationFrame(passo);
      const qps = n * 1000 / t; if (qps > teto) teto = Math.min(60, qps);
      setTimeout(() => ok({ qps, doApp: ocupado >= inicio })); // tarefa longa na página: a lentidão é do próprio app
    };
    requestAnimationFrame(passo);
  });
  const caiu = (a) => !a.doApp && a.qps < LIMITE.queda * teto;
  /* o culpado é aquele que, escondido, faz a taxa subir de verdade; começa pelo mais recente */
  async function procurar(mods, antes) {
    for (const m of mods) {
      m.el.style.display = "none";
      for (let i = 0; i < 5; i++) if ((await amostra()).qps >= antes * LIMITE.melhora) return m.parar("pesado demais para a placa de vídeo");
      m.el.style.display = "";
    }
    teto = (await amostra()).qps; // não é nenhum deles: este passa a ser o normal, para os mods não ficarem piscando
  }
  async function vigiarPlaca() {
    const aVista = [...vivos.values()].filter((m) => m.quadro && m.el.checkVisibility()).reverse();
    if (aVista.length && !document.hidden) {
      const a = await amostra(), b = caiu(a) && await amostra(); // duas seguidas: um soluço não conta
      if (b && caiu(b)) await procurar(aVista, Math.max(a.qps, b.qps));
    }
    setTimeout(vigiarPlaca, LIMITE.ritmoMs);
  }
  setTimeout(vigiarPlaca, LIMITE.ritmoMs);

  g.QuadroIsolado = { mod, abrir, ligar, LIMITE };
})(window);
