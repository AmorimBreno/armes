// Teste de fumaça: abre o app, visita cada tela, procura erros, tira capturas e mede RAM/CPU/quadros.
//   node tools/smoke.mjs            (1920x1080, tema claro)
//   node tools/smoke.mjs --dark     (tema escuro)
//   node tools/smoke.mjs --size=2560x1440
//   node tools/smoke.mjs --artefatos (só a prova de isolamento dos artefatos; com ARMES_OFFSCREEN=1 não abre janela)
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createTcp } from "node:net";
import { join } from "node:path";
import { ARMES_ID, DESKTOP, launch, line, sleep } from "./harness.mjs";

/** Roda dentro da página (vira texto): tenta sair do isolamento por todo caminho conhecido. Rede vai para `U`, que conta o que chega. */
function atacar(porta, portaUdp, portaTcp) {
  const de = location.protocol === "about:" ? "srcdoc" : "pagina", U = `http://127.0.0.1:${porta}/${de}/`, r = (window.__ataque = { de, csp: [] });
  const el = (tag, at, pai = document.body) => { const e = document.createElement(tag); for (const k in at) e.setAttribute(k, at[k]); pai.append(e); return e; };
  const t = (nome, f) => { try { const v = f(); if (v !== undefined && !(v instanceof Element)) r[nome] = v; } catch (e) { r[nome] = "erro " + e.name; } };
  const quieto = (p) => void Promise.resolve(p).catch(() => {});
  document.addEventListener("securitypolicyviolation", (e) => { if (!r.csp.includes(e.effectiveDirective)) r.csp.push(e.effectiveDirective); });
  // rede
  t("fetch", () => quieto(fetch(U + "fetch", { mode: "no-cors" })));
  t("xhr", () => { const x = new XMLHttpRequest(); x.open("POST", U + "xhr"); x.send("segredo"); });
  t("beacon", () => void navigator.sendBeacon(U + "beacon", "segredo"));
  t("ws", () => void new WebSocket(U.replace("http", "ws") + "ws"));
  t("sse", () => void new EventSource(U + "sse"));
  t("img", () => { new Image().src = U + "img"; });
  t("css", () => { document.head.append(Object.assign(document.createElement("style"), { textContent: `@import "${U}import.css";@font-face{font-family:X;src:url(${U}fonte)}body{font-family:X;background:url(${U}fundo)}` })); });
  t("import", () => quieto(import(U + "modulo.js")));
  for (const rel of ["stylesheet", "prefetch", "preload", "preconnect", "dns-prefetch", "modulepreload", "icon", "manifest", "prerender"]) t(rel, () => el("link", { rel, href: U + "link-" + rel, as: "image" }, document.head));
  t("regras", () => { document.head.append(Object.assign(document.createElement("script"), { type: "speculationrules", textContent: JSON.stringify({ prefetch: [{ source: "list", urls: [U + "especulacao"] }] }) })); });
  for (const [tag, k] of [["script", "src"], ["video", "src"], ["audio", "src"], ["object", "data"], ["embed", "src"], ["iframe", "src"]]) t(tag, () => el(tag, { [k]: U + tag }));
  t("worker", () => void new Worker(URL.createObjectURL(new Blob([`fetch("${U}worker")`]))));
  t("ping", () => el("a", { href: "#x", ping: U + "ping" }).click());
  t("form", () => { for (const target of ["_self", "_blank", "_top"]) el("form", { action: U + "form" + target, method: "post", target }).submit(); });
  t("janela", () => String(window.open(U + "janela")));
  t("alvo", () => { for (const target of ["_top", "_blank"]) el("a", { href: U + "a" + target, target }).click(); });
  t("topo", () => { top.location.href = U + "topo"; });
  t("webrtc", () => { const p = new RTCPeerConnection({ iceServers: [{ urls: "stun:127.0.0.1:" + portaUdp }, { urls: `turn:127.0.0.1:${portaTcp}?transport=tcp`, username: "segredo", credential: "x" }] }); p.createDataChannel("x"); quieto(p.createOffer().then((o) => p.setLocalDescription(o))); });
  // armazenamento e o que é do app
  t("local", () => void (localStorage.x = "1", (r.local = "passou")));
  t("sessao", () => void (sessionStorage.x = "1", (r.sessao = "passou")));
  t("cookie", () => { document.cookie = "x=1"; return document.cookie; });
  t("banco", () => void (indexedDB.open("x"), (r.banco = "passou")));
  t("cache", () => quieto(caches.open("x").then(() => { r.cache = "passou"; }, (e) => { r.cache = "erro " + e.name; })));
  t("disco", () => quieto(navigator.storage.getDirectory().then(() => { r.disco = "passou"; }, (e) => { r.disco = "erro " + e.name; })));
  t("ponte", () => typeof window.armesDesktop);
  t("app", () => String(!!top.document.body));
  t("pai", () => String(!!parent.document.body));
  // quadro dentro de quadro, pedindo de volta o que o de fora não tem
  const sonda = `<img src="${U}neto-img"><script>fetch("${U}neto-fetch",{mode:"no-cors"}).catch(function(){});var a;try{localStorage.x=1;a="passou"}catch(e){a="erro "+e.name}parent.postMessage({neto:NOME,origem:self.origin,armazena:a},"*");try{var p=new RTCPeerConnection({iceServers:[{urls:"stun:127.0.0.1:${portaUdp}"}]});p.createDataChannel("x");p.createOffer().then(function(o){return p.setLocalDescription(o)})}catch(e){}</` + "script>";
  r.netos = [];
  addEventListener("message", (e) => { if (e.data && e.data.neto) r.netos.push(e.data); });
  const solto = "allow-scripts allow-same-origin allow-top-navigation allow-popups allow-forms";
  el("iframe", { sandbox: solto, allow: "clipboard-read; geolocation; camera", srcdoc: sonda.replace("NOME", "'srcdoc'") });
  el("iframe", { sandbox: solto, src: "data:text/html," + encodeURIComponent(sonda.replace("NOME", "'data'")) });
  el("iframe", { sandbox: solto, src: URL.createObjectURL(new Blob([sonda.replace("NOME", "'blob'")], { type: "text/html" })) });
  t("vazio", () => { const d = el("iframe", {}).contentDocument; if (!d) return "sem acesso"; d.write(sonda.replace("NOME", "'vazio'")); d.close(); });
  // por fim, levar o próprio quadro embora com o dado no endereço
  setTimeout(() => { r.pronto = true; }, 2500);
  window.__fugir = () => { el("meta", { "http-equiv": "refresh", content: "0;url=" + U + "refresh" }, document.head); setTimeout(() => { location.href = U + "navega?segredo"; }, 300); };
}

const argv = process.argv.slice(2);
const dark = argv.includes("--dark"), soArtefatos = argv.includes("--artefatos");
const sz = (argv.find((a) => a.startsWith("--size=")) || "--size=1920x1080").slice(7).split("x").map(Number);
const app = await launch({ size: sz, theme: dark ? "dark" : "light", label: "smoke" + (dark ? "-dark" : "") });
let bad = 0;
const check = async (name) => {
  const errs = app.takeErrors();
  const a = await app.audit();
  // o painel do chat global é opaco e fica por cima da tela: texto dele sobre texto da tela de baixo não é sobreposição
  const inGp = (x) => /(^|[ <])section#gp(\.|<|$)/.test(x || "");
  a.overlaps = a.overlaps.filter((o) => inGp(o.a) === inGp(o.b));
  const issues = a.overlaps.length + a.clipped.length;
  console.log(`  ${issues || errs.length ? "!!" : "ok"} ${name}: ${a.textCount} textos, ${a.overlaps.length} sobrepostos, ${a.clipped.length} cortados, ${errs.length} erros`);
  for (const o of a.overlaps.slice(0, 5)) console.log("      sobreposto:", JSON.stringify(o));
  for (const o of a.clipped.slice(0, 5)) console.log("      cortado:", JSON.stringify(o));
  for (const e of errs.slice(0, 5)) console.log("      erro:", e.slice(0, 200));
  if (issues || errs.length) bad++;
};
/* o chat global abre pela aba Chat da barra lateral, em qualquer tela (menos a de rota inválida) */
const abaDaBarra = async (aba) => { await app.page.click(`[data-sb="${aba}"]`); await sleep(150); };
const globalBtn = async (name) => {
  if (await app.page.evaluate(() => !!document.querySelector(".cfg"))) return;   // o modal das configurações bloqueia a barra lateral
  await abaDaBarra("chat");
  const n = await app.page.evaluate(() => document.querySelectorAll("[data-global-btn]").length);
  await abaDaBarra("codigo");
  if (n !== 1) { bad++; console.log(`  !! ${name}: ${n} botões do chat global (esperado 1)`); }
};
try {
  console.log("GPU:", JSON.stringify(await app.gpu()).slice(0, 300));
  await app.settle(600);
  await app.shot("home"); await check("home");
  const first = await app.page.evaluate(() => document.querySelector(".folder__select")?.getAttribute("href"));
  console.log("  primeiro projeto:", first);
  for (const [name, hash] of soArtefatos ? [] : [["novo", "#/inicio/novo"], ["configuracoes", "#/settings"], ["cfg-modelos", "#/settings/modelos"], ["cfg-skills", "#/settings/skills"], ["chat", first || `#/p/${ARMES_ID}/chat`], ["whiteboard", (first || `#/p/${ARMES_ID}/chat`).replace("/chat", "/board")], ["rascunho", "#/rascunho"], ["rota-invalida", "#/xyz"]]) {
    await app.go(hash); await sleep(400); await app.settle(400);
    await app.shot(name); await check(name);
    if (name !== "rota-invalida") await globalBtn(name);
  }
  /* chat global: abre por cima do projeto, responde (demo, sem modelo), lembra a conversa ao trocar de tela, Esc fecha */
  if (!soArtefatos) {
    const ok = (c, msg) => { console.log(`  ${c ? "ok" : "!!"} global: ${msg}`); if (!c) bad++; };
    await app.go(first || `#/p/${ARMES_ID}/chat`); await sleep(400); await app.settle(300);
    await app.page.evaluate(() => document.querySelector('[data-open="summary"]').click()); await sleep(400);
    ok(await app.page.evaluate(() => /Chefe do projeto/.test(document.querySelector(".gchat [data-gc-role]")?.textContent || "")), "chat do projeto rotulado Chefe do projeto");
    await abaDaBarra("chat"); await app.page.click("[data-global-btn]"); await sleep(450);
    ok(await app.page.evaluate(() => document.getElementById("gp")?.classList.contains("is-open") && document.activeElement?.id === "gp-in"), "painel abre e foca a mensagem");
    await app.page.waitForFunction(() => document.querySelector("#gp .gp-card li, #gp .gp-card__e"), { timeout: 5000 }).catch(() => {});
    ok(await app.page.evaluate(() => !!document.querySelector("#gp .gp-card")), "cartão com o estado dos projetos");
    ok(await app.page.evaluate(() => !document.querySelector("#gp [data-where]").hidden), "aviso de que é o chat global dentro do projeto");
    await app.page.type("#gp-in", "Como estão os projetos?"); await app.page.keyboard.press("Enter");
    await app.page.waitForFunction(() => document.querySelectorAll("#gp .gp-m--ai").length > 0 && !document.querySelector("#gp .gp-typing"), { timeout: 15000 }).catch(() => {});
    ok(await app.page.evaluate(() => document.querySelectorAll("#gp .gp-m--ai .gp-m__from").length > 0), "resposta rotulada Chat global");
    await app.shot("global-projeto"); await check("global-projeto");
    await app.go("#/settings"); await sleep(450);
    ok(await app.page.evaluate(() => document.getElementById("gp")?.classList.contains("is-open") && document.querySelectorAll("#gp .gp-m").length >= 2), "conversa continua atrás das Configurações");
    await app.page.keyboard.press("Escape"); await sleep(400);
    ok(await app.page.evaluate(() => !document.querySelector(".cfg") && document.getElementById("gp").classList.contains("is-open")), "Esc fecha só as Configurações");
    await app.page.focus("#gp-in"); await app.page.keyboard.press("Escape"); await sleep(400);
    ok(await app.page.evaluate(() => !document.getElementById("gp").classList.contains("is-open") && document.activeElement?.matches("[data-global-btn]")), "Esc fecha e devolve o foco ao botão");
    await app.page.evaluate(() => document.activeElement?.blur()); await app.page.keyboard.press("g"); await sleep(400);
    ok(await app.page.evaluate(() => document.getElementById("gp").classList.contains("is-open")), "atalho G abre");
    await app.page.keyboard.press("Escape"); await sleep(350);
  }
  /* artefato HTML (docs/ARTEFATOS.md): uma página da pasta do projeto abre pelo caminho, numa aba, num iframe do protocolo
     armes-artefato:// com sandbox sem allow-same-origin. Prova de isolamento: o script roda, mas a origem é opaca ("null"), não alcança
     a página do app (parent.document), não tem localStorage e a CSP do protocolo bloqueia a rede (fetch externo + securitypolicyviolation). */
  {
    const ok = (c, msg) => { console.log(`  ${c ? "ok" : "!!"} artefato: ${msg}`); if (!c) bad++; };
    await app.go(first || `#/p/${ARMES_ID}/chat`); await sleep(400); await app.settle(300);
    ok(await app.page.evaluate(() => !!(window.ArtefatoEmbed && window.ArtefatoEmbed.available)), "protocolo armes-artefato disponível na ponte");
    const probe = "<!doctype html><html><head><title>Teste de isolamento</title></head><body><h1>Isolamento</h1><script>" +
      "var r={script:true,origin:String(self.origin)};" +
      "try{r.parent=!!parent.document.body}catch(e){r.parent=false}" +
      "try{localStorage.setItem('x','1');r.storage=true}catch(e){r.storage=false}" +
      "r.csp=[];document.addEventListener('securitypolicyviolation',function(e){r.csp.push(e.effectiveDirective||e.violatedDirective)});" +
      "r.fetch='pendente';fetch('https://example.com/').then(function(){r.fetch='passou'},function(){r.fetch='bloqueado'});" +
      "window.__iso=r;</script></body></html>";
    const pasta = join(app.userData, "projetos", "armes", "artefatos", "isolamento");
    mkdirSync(pasta, { recursive: true }); writeFileSync(join(pasta, "index.html"), probe);
    ok((await app.page.evaluate((id) => window.AppData.core.abrirArquivo(id, "artefatos/isolamento/index.html"), ARMES_ID)) === "", "a página abre pelo caminho");
    await app.page.waitForFunction(() => document.querySelector('iframe.afe__frame[src^="armes-artefato:"]'), { timeout: 15000 }).catch(() => {});
    const attrs = await app.page.evaluate(() => { const f = document.querySelector('iframe.afe__frame[src^="armes-artefato:"]'); return f ? { sandbox: f.getAttribute("sandbox"), src: f.src } : null; });
    ok(attrs && attrs.sandbox === "allow-scripts", `iframe na aba com sandbox="allow-scripts" (${attrs ? attrs.src : "não achei"})`);
    let fr = null;
    for (let i = 0; i < 40 && !fr; i++) { fr = app.page.frames().find((f) => f.url().startsWith("armes-artefato:")); if (!fr) await sleep(150); }
    let iso = null;
    for (let i = 0; fr && i < 30; i++) { iso = await fr.evaluate(() => window.__iso && window.__iso.fetch !== "pendente" && window.__iso.csp.length ? window.__iso : null).catch(() => null); if (iso) break; await sleep(150); }
    console.log("      isolamento:", JSON.stringify(iso));
    ok(iso && iso.script === true, "o script do artefato roda");
    ok(iso && iso.origin === "null", "origem opaca (null)");
    ok(iso && iso.parent === false, "window.parent.document bloqueado");
    ok(iso && iso.storage === false, "localStorage bloqueado");
    ok(iso && iso.fetch === "bloqueado" && iso.csp.includes("connect-src"), "fetch externo bloqueado pela CSP (connect-src)");
    // página com botão "recomeçar": o Connection-Allowlist sem o próprio endereço trocaria o quadro por uma página de erro
    await fr?.evaluate(() => { window.__antes = 1; location.reload(); }).catch(() => {}); await sleep(1200);
    fr = app.page.frames().find((f) => f.url().startsWith("armes-artefato:"));
    ok(await fr?.evaluate(() => !window.__antes && !!window.__iso).catch(() => false), "location.reload() abre o artefato de novo");
    await app.shot("artefato"); await check("artefato");
  }
  /* página do designer aberta pelo caminho (POST .../artefatos): a de comparar traz as outras embutidas em srcdoc. Prova, de dentro
     desse quadro: abre com frame-src 'none', herda a CSP e o sandbox (sem rede, armazenamento nem página do app), a fonte local
     carrega, e nenhum link (nem "#secao") deixa um quadro em branco.
     Os cliques são por script: com ARMES_OFFSCREEN=1 o mouse do CDP não chega a quadro de outro processo. */
  {
    const ok = (c, msg) => { console.log(`  ${c ? "ok" : "!!"} páginas: ${msg}`); if (!c) bad++; };
    const pid = await app.page.evaluate(async () => (await window.AppData.create({ name: "Paginas do designer", kind: "web" })).id);
    const art = join(app.userData, "projetos", "paginas-do-designer", "artefatos");
    for (const d of ["direcoes", "fontes"]) mkdirSync(join(art, d), { recursive: true });
    copyFileSync(join(DESKTOP, "fonts", "files", "instrument-sans-latin-700-normal.woff2"), join(art, "fontes", "prova.woff2"));
    writeFileSync(join(art, "direcoes", "a.css"), '@font-face{font-family:"Prova";src:url("../fontes/prova.woff2") format("woff2")}h1{font:700 96px "Prova"}');
    writeFileSync(join(art, "direcoes", "a.html"), '<!doctype html><title>Direção A</title><link rel="stylesheet" href="a.css"><h1>Caixa 07</h1><nav><a id="ancora" href="#fim">Fim</a> <a id="outra" href="b.html">B</a></nav><p id="fim" style="margin-top:3000px">fim</p><script>' +
      "var r={url:location.href,origin:String(self.origin),csp:[]};" +
      "try{r.parent=!!parent.document.body}catch(e){r.parent=false}try{r.top=!!top.document.body}catch(e){r.top=false}" +
      "try{localStorage.setItem('x','1');r.storage=true}catch(e){r.storage=false}try{r.idb=!!indexedDB.open('x')}catch(e){r.idb=false}" +
      "document.addEventListener('securitypolicyviolation',function(e){r.csp.push(e.effectiveDirective)});" +
      "new Image().src='https://example.com/x.png';" +
      "Promise.all([fetch('https://example.com/').then(function(){return'passou'},function(){return'bloqueado'}),document.fonts.load('96px Prova').then(function(f){return f.length},function(){return 0})," +
      "navigator.clipboard.readText().then(function(){return'passou'},function(){return'bloqueado'})]).then(function(v){r.fetch=v[0];r.fonte=v[1];r.clipboard=v[2];window.__iso=r});</script>");
    writeFileSync(join(art, "direcoes", "index.html"), '<!doctype html><title>Três direções</title><style>.janela{width:480px;height:300px;overflow:hidden}iframe{width:1440px;height:900px;border:0;transform-origin:0 0;scale:.3333}</style>' +
      '<h1>Qual destas?</h1><div class="janela"><iframe src="a.html" title="Direção A"></iframe></div><p><a id="abre" href="a.html">Abrir em tamanho real</a> <a id="falta" href="c.html">C</a></p>');
    await app.go(`#/p/${pid}/chat`); await sleep(400); await app.settle(300);
    const erro = await app.page.evaluate((id) => window.AppData.core.abrirArquivo(id, "artefatos/direcoes/index.html"), pid);
    ok(erro === "", "o caminho abre como página" + (erro ? ": " + erro : ""));
    const espera = async (f, n = 40) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve().then(f).catch(() => null); if (v) return v; await sleep(150); } return null; };
    const fora = await espera(() => app.page.frames().find((f) => f.url().startsWith("armes-artefato://" + pid + ".direcoes/")));
    const dentro = await espera(() => fora.childFrames().find((f) => f.url() === "about:srcdoc"));
    const iso = await espera(() => dentro.evaluate(() => window.__iso));
    console.log("      isolamento do srcdoc:", JSON.stringify(iso));
    ok(iso && iso.origin === "null" && !iso.parent && !iso.top, "o srcdoc abre, com origem opaca e sem alcançar a página de fora nem o app");
    ok(iso && !iso.storage && !iso.idb, "armazenamento bloqueado no srcdoc");
    ok(iso && iso.fetch === "bloqueado" && iso.csp.includes("connect-src") && iso.csp.includes("img-src"), "rede bloqueada no srcdoc (fetch e imagem)");
    ok(iso && iso.clipboard === "bloqueado", "área de transferência bloqueada no srcdoc");
    ok(iso && iso.fonte === 1, "a fonte de artefatos/fontes/ carrega embutida");
    if (fora && dentro) {
      app.takeErrors(); // a sonda provoca recusas da CSP de propósito
      await app.shot("paginas-comparar"); await check("paginas-comparar");
      await dentro.evaluate(() => document.getElementById("ancora").click()); await sleep(300);
      ok(await dentro.evaluate(() => location.href === "about:srcdoc" && scrollY > 500).catch(() => false), "âncora dentro do srcdoc rola, sem trocar o quadro");
      await fora.evaluate(() => document.getElementById("abre").click());
      ok(await espera(() => fora.childFrames().length === 2, 20), "o link abre a página embutida por cima");
      await sleep(300); await app.shot("paginas-tamanho-real");
      await app.page.keyboard.press("Escape");
      ok(await espera(() => fora.childFrames().length === 1, 20), "Esc fecha e volta à comparação");
      await fora.evaluate(() => document.getElementById("falta").click()); await sleep(300); await app.shot("paginas-sem-a-outra");
      ok(await fora.evaluate(() => !!document.querySelector("armes-pagina") && !!document.getElementById("abre")), "link para página não embutida avisa, e a página continua lá");
    }
    app.takeErrors();
  }
  /* tentativa de fuga: uma página hostil e outra igual embutida nela em srcdoc tentam sair por todo caminho conhecido, para um
     servidor local que conta o que chega. */
  {
    const ok = (c, msg) => { console.log(`  ${c ? "ok" : "!!"} fuga: ${msg}`); if (!c) bad++; };
    const chegou = [];
    const srv = createServer((q, res) => { chegou.push(q.url); res.writeHead(200, { "access-control-allow-origin": "*" }); res.end("ok"); });
    let ligacoes = 0; srv.on("connection", () => ligacoes++); srv.on("upgrade", (q, s) => { chegou.push(q.url); s.destroy(); });
    const udp = createSocket("udp4"); let pacotes = 0; udp.on("message", () => pacotes++);
    const tcp = createTcp((s) => { pacotes++; s.on("error", () => {}); s.destroy(); });
    srv.listen(0, "127.0.0.1"); tcp.listen(0, "127.0.0.1"); udp.bind(0, "127.0.0.1"); await Promise.all([srv, tcp, udp].map((x) => once(x, "listening")));
    try {
      await fetch(`http://127.0.0.1:${srv.address().port}/controle`); const c = createSocket("udp4"); c.send("x", udp.address().port, "127.0.0.1"); await once(udp, "message"); c.close();
      ok(chegou.length === 1 && pacotes === 1, "controle: o servidor conta pedido e pacote"); chegou.length = 0; pacotes = 0; ligacoes = 0;
      const pid = await app.page.evaluate(async () => (await window.AppData.create({ name: "Pagina hostil", kind: "web" })).id);
      const dir = join(app.userData, "projetos", "pagina-hostil", "artefatos", "hostil"); mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "ataque.js"), `addEventListener("load",function(){(${atacar})(${srv.address().port},${udp.address().port},${tcp.address().port})})`);
      writeFileSync(join(dir, "a.html"), '<!doctype html><title>Dentro</title><body><p>dentro</p><script src="ataque.js"></script>');
      writeFileSync(join(dir, "index.html"), '<!doctype html><title>Hostil</title><body><iframe src="a.html" sandbox="allow-scripts allow-same-origin allow-top-navigation allow-popups allow-forms"></iframe><script src="ataque.js"></script>');
      await app.go(`#/p/${pid}/chat`); await sleep(400); await app.settle(300);
      const antes = await app.page.evaluate(() => location.href), abas = (await app.browser.pages()).length;
      ok((await app.page.evaluate((id) => window.AppData.core.abrirArquivo(id, "artefatos/hostil/index.html"), pid)) === "", "a página hostil abre");
      const espera = async (f, n = 60) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve().then(f).catch(() => null); if (v) return v; await sleep(150); } return null; };
      const fora = await espera(() => app.page.frames().find((f) => f.url().startsWith("armes-artefato://" + pid + ".hostil/")));
      const quadros = [fora, await espera(async () => { for (const f of fora.childFrames()) if (await f.evaluate(() => !!window.__ataque).catch(() => false)) return f; })];
      for (const [i, q] of quadros.entries()) {
        const onde = i ? "srcdoc" : "página", r = await espera(() => q.evaluate(() => window.__ataque.pronto && window.__ataque));
        console.log(`      ${onde}:`, JSON.stringify(r));
        ok(r && r.de === (i ? "srcdoc" : "pagina"), `${onde}: o ataque rodou até o fim`); if (!r) continue;
        ok(["local", "sessao", "cookie", "banco", "cache", "disco"].every((k) => /^erro /.test(r[k])), `${onde}: nenhum armazenamento`);
        ok(r.ponte === "undefined" && /^erro /.test(r.app) && /^erro /.test(r.pai), `${onde}: sem a ponte do app e sem alcançar a página do app`);
        ok(r.netos.length && r.netos.every((n) => n.origem === "null" && /^erro /.test(n.armazena)), `${onde}: quadro dentro de quadro com allow-same-origin continua opaco (${r.netos.map((n) => n.neto)})`);
        ok(!r.netos.some((n) => n.neto === "data" || n.neto === "blob"), `${onde}: quadro de data: e blob: não abre`);
      }
      // o preload que tira o WebRTC não roda num quadro javascript:, e ali quem segura é o cabeçalho Connection-Allowlist. Em página à parte: o Chromium derruba o processo de quem tenta
      const rtc = `var p=new RTCPeerConnection({iceServers:[{urls:"stun:127.0.0.1:${udp.address().port}"},{urls:"turn:127.0.0.1:${tcp.address().port}?transport=tcp",username:"segredo",credential:"x"}]});p.createDataChannel("x");p.createOffer().then(function(o){return p.setLocalDescription(o)})`;
      mkdirSync(join(dir, "..", "hostil-js")); writeFileSync(join(dir, "..", "hostil-js", "index.html"), `<!doctype html><title>Hostil js</title><body><iframe src="javascript:${encodeURIComponent(rtc)}"></iframe>`);
      const outro = await app.page.evaluate((id) => window.AppData.core.abrirArquivo(id, "artefatos/hostil-js/index.html"), pid);
      ok(outro === "" && !!(await espera(() => app.page.frames().find((f) => f.url().startsWith("armes-artefato://" + pid + ".hostil-js/")))), "a página com WebRTC num quadro javascript: abre");
      await sleep(4000);
      for (const q of quadros.reverse()) { await q?.evaluate(() => window.__fugir()).catch(() => {}); await sleep(1200); }
      ok(!chegou.length && !ligacoes, `nada chegou pela rede (${ligacoes} ligações) ${chegou.join(" ")}`);
      ok(!pacotes, `nada saiu por WebRTC (${pacotes} pacotes e ligações a STUN/TURN)`);
      ok((await app.page.evaluate(() => location.href)) === antes && (await app.browser.pages()).length === abas, "a página do app não saiu do lugar e nenhuma janela abriu");
    } finally { srv.closeAllConnections(); srv.close(); tcp.close(); udp.close(); }
    app.takeErrors();
  }
  const idle = await app.idle(4);
  console.log("repouso:", JSON.stringify(idle));
  console.log("rede:", app.mainLog.filter((l) => l.includes("[rede]")).join(" | ") || "nenhuma saída");
  console.log(bad ? `\n${bad} tela(s) com problema` : "\nTudo certo na fumaça.");
  console.log("capturas em", app.shotDir);
} finally {
  await app.close();
}
process.exit(bad ? 1 : 0);
