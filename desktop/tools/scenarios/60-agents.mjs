// Agentes (blobs), dentro do app: o blob do chat e do botão do chat (uso real) e o elenco inteiro montado numa bancada
// de teste (papéis x estados, troca rápida, entrada e saída, olhar no cursor, 10/20/40 blobs parados, janela oculta,
// fora da tela, movimento reduzido) e a checagem de vazamento (criar e destruir 100 blobs, repetido).
// O que deve valer: parado = CPU perto de 0 (UM laço, que pára quando nada anima), destroy() sem deixar nada vivo.
import { sleep } from "../harness.mjs";
export const name = "agents";

const EXTRA_IDLE = { 10: 1.5, 20: 2, 40: 3 }; // % de CPU total em repouso acima da janela sem blobs (a linha de base é ~1%)

export async function run(app) {
  const segments = [], growth = [];
  const ev = (f, ...a) => app.page.evaluate(f, ...a);
  const stats = () => ev(() => ArmesAgents.stats());
  const mk = (n, state, size = 72) => ev((n, state, size) => {
    let h = document.getElementById("__ag"); if (!h) { h = document.createElement("div"); h.id = "__ag"; h.style.cssText = "position:fixed;inset:0;z-index:99999;display:flex;flex-wrap:wrap;gap:10px;align-content:flex-start;padding:20px;background:var(--bg);overflow:hidden"; document.body.appendChild(h); window.__hs = []; }
    for (let i = 0; i < n; i++) { const w = document.createElement("div"); w.style.cssText = `--ab-size:${size}px;width:${size}px;height:${size}px;margin:${size * 0.4}px ${size * 0.5}px 0 0`; h.appendChild(w); window.__hs.push(ArmesAgents.create(ArmesAgents.ROLES[i % 6].id, { mount: w, state })); }
    return window.__hs.length;
  }, n, state, size);
  const clear = () => ev(() => { (window.__hs || []).forEach((a) => a.destroy()); window.__hs = []; document.getElementById("__ag")?.remove(); });
  const flag = (seg, msg) => { seg.error = (seg.error ? seg.error + " | " : "") + msg; };

  await app.go("#/"); await sleep(500);
  const base = await app.idle(4), baseCpu = Math.max(1, base.cpuPct);
  console.log(`    linha de base (home, sem blobs): CPU ${base.cpuPct}% (renderizador ${base.rendererCpuPct}%, gpu ${base.gpuCpuPct}%)`);

  // 1. Uso real: blob do cabeçalho do chat (pensando → codando → parado) e do botão do chat, nos dois temas
  const conversa = async () => {
    await app.page.click("[data-input]"); await app.page.keyboard.type("mostrar a arquitetura"); await app.page.keyboard.press("Enter");
    await sleep(3200);
    await app.page.click("[data-input]"); await app.page.keyboard.type("oi"); await app.page.keyboard.press("Enter"); await sleep(2200);
  };
  await app.go("#/p/p-armes/chat"); await sleep(600);
  // a 1a mensagem com diagrama da sessão paga estilo/layout a frio (quadros de ~170 ms SEM script, medidos com
  // long-animation-frame, iguais com os blobs pausados): é do chat/diagrama, não dos blobs. Passa uma vez antes, só
  // para registrar (não entra nos limites); a medição que vale é a seguinte, a quente.
  const frio = await app.measure("chat a frio", conversa);
  console.log(`    chat a frio (informativo, fora dos limites: custo do 1o diagrama do chat, sem script, igual com blobs pausados): quadro máx ${frio.frames.maxMs} ms, >50 ms: ${frio.frames.over50ms}, perdidos ${frio.frames.dropPct}%`);
  await app.go("#/"); await sleep(400); await app.go("#/p/p-armes/chat"); await sleep(600);
  segments.push(await app.measure("chat: blob pensa, digita e volta a parar", conversa));
  const labels = await ev(() => [...document.querySelectorAll(".ab")].map((e) => e.getAttribute("aria-label")));
  if (labels.length !== 2 || labels.some((l) => !/, /.test(l || ""))) flag(segments[segments.length - 1], "blobs do chat sem rótulo acessível: " + JSON.stringify(labels));

  // chat parado: os dois blobs de 36 px ficam sem respirar; só piscam e olham. O laço quase nunca precisa de quadro.
  await sleep(3500);
  const loops = []; for (let i = 0; i < 12; i++) { loops.push((await stats()).loop); await sleep(250); }
  // a página do chat parada já gasta CPU por conta própria (pontinhos CSS do diagrama, GPU ~1,4%): o que vale para os blobs
  // é a diferença entre rodar e ter o laço pausado, na mesma página, alternando (a máquina oscila 0,3 a 0,5 ponto entre rodadas)
  const dif = [], idles = [];
  for (let i = 0; i < 3; i++) {
    const com = await app.idle(4); await ev(() => { ArmesAgents.paused = true; }); await sleep(300);
    const sem = await app.idle(4); await ev(() => { ArmesAgents.paused = false; }); await sleep(300);
    idles.push(com); dif.push(+(com.cpuPct - sem.cpuPct).toFixed(2));
  }
  const idleChat = idles[idles.length - 1], difMed = [...dif].sort((a, b) => a - b)[1];
  const segChat = await app.measure("chat parado, 2 blobs de 36 px (3 s)", async () => { await sleep(3000); });
  segChat.name += ` · repouso CPU ${idleChat.cpuPct}%, blobs somam ${difMed} ponto(s), laço em quadros ${loops.filter((l) => l === "quadros").length}/12`;
  console.log(`    chat parado: repouso CPU ${idleChat.cpuPct}% (renderizador ${idleChat.rendererCpuPct}%, gpu ${idleChat.gpuCpuPct}%; linha de base da home ${baseCpu}%), custo dos blobs (com menos sem laço, 3 rodadas): ${dif.join(" / ")} ponto(s), laço: ${loops.join(",")}`);
  if (loops.filter((l) => l === "quadros").length > 4) flag(segChat, "chat parado mas o laço de quadros está quase sempre ligado: " + loops.join(","));
  if (difMed > 1) flag(segChat, `os 2 blobs do chat parado somam ${difMed} ponto(s) de CPU sobre a mesma página sem o laço (diferenças: ${dif.join(", ")})`);
  segments.push(segChat);

  await app.go("#/p/p-armes/board"); await sleep(600);
  segments.push(await app.measure("whiteboard: botão do chat abre e fecha 6x", async () => {
    for (let i = 0; i < 6; i++) { await app.page.click("#cbtn"); await sleep(420); }
  }));
  segments.push(await app.measure("temas: alterna claro/escuro 4x com blobs na tela", async () => {
    for (let i = 0; i < 4; i++) { await ev(() => document.querySelector("[data-theme-toggle]")?.click()); await sleep(300); }
  }));
  await app.go("#/"); await sleep(400);

  // 2. Elenco: 6 papéis x 7 estados, todas as trocas, rápidas e interrompidas
  await mk(6, "idle", 96);
  segments.push(await app.measure("elenco: 6 papéis passam pelos 7 estados (3 voltas)", async () => {
    const S = ["idle", "coding", "reading", "thinking", "attention", "done", "error"];
    for (let r = 0; r < 3; r++) for (let s = 0; s < 7; s++) { await ev((st) => window.__hs.forEach((a) => a.setState(st)), S[(s + r) % 7]); await sleep(520); }
    await ev(() => window.__hs.forEach((a) => a.setState("idle"))); await sleep(900);
  }));
  const coh = await ev(() => window.__hs.map((a) => ({ s: a.state, kb: a.r.kb.style.display, bk: a.r.bk.style.display, bb: a.r.bb.style.display, ex: a.r.ex.style.display, dn: a.r.dn.style.display, sw: a.r.sw.style.display, sy: a.sy.v })));
  if (coh.some((c) => c.s !== "idle" || c.kb !== "none" || c.bk !== "none" || c.bb !== "none" || c.ex !== "none" || c.dn !== "none" || c.sw !== "none" || Math.abs(c.sy - 1) > 0.01)) flag(segments[segments.length - 1], "estado final incoerente depois das trocas: " + JSON.stringify(coh[0]));
  await clear(); await mk(12, "idle", 64);
  segments.push(await app.measure("troca rápida: 12 blobs, 480 trocas aleatórias e interrompidas", async () => {
    await ev(async () => { const S = ArmesAgents.STATES.map((s) => s.id); await Promise.all(window.__hs.map(async (a) => { for (let k = 0; k < 40; k++) { a.setState(S[Math.floor(Math.random() * 7)]); if (Math.random() < 0.2) a.react(); if (Math.random() < 0.15) a.hop(); await new Promise((r) => setTimeout(r, 15 + Math.random() * 110)); } a.setState("coding"); })); });
    await sleep(1500);
  }));
  const fin = await ev(() => window.__hs.map((a) => ({ s: a.state, kb: a.r.kb.style.display, bk: a.r.bk.style.display, bb: a.r.bb.style.display, air: a.air, sy: a.sy.v })));
  if (fin.some((c) => c.s !== "coding" || c.kb === "none" || c.bk !== "none" || c.bb !== "none" || c.air || Math.abs(c.sy - 1) > 0.01)) flag(segments[segments.length - 1], "trocas interrompidas terminaram incoerentes: " + JSON.stringify(fin.find((c) => c.s !== "coding" || c.air)));
  await clear();

  // 3. Entrada e saída (mola) e reordenação por slot
  await ev(() => { const h = document.createElement("div"); h.id = "__ag"; h.style.cssText = "position:fixed;inset:0;z-index:99999;display:flex;flex-wrap:wrap;gap:10px;align-content:flex-start;padding:20px;background:var(--bg);overflow:hidden"; document.body.appendChild(h); window.__hs = []; });
  segments.push(await app.measure("entrada e saída: 24 blobs, 3 tipos de cada, e a fila se reordena", async () => {
    await ev(async () => {
      const A = ArmesAgents, h = document.getElementById("__ag"), list = [];
      for (let i = 0; i < 24; i++) { const w = document.createElement("div"); w.style.cssText = "--ab-size:64px;width:64px;height:64px;margin:20px 30px 0 0"; h.appendChild(w); const a = A.create(A.ROLES[i % 6].id, { mount: w }); a.op.jump(0); list.push(a); window.__hs.push(a); }
      await Promise.all(list.map((a, i) => new Promise((r) => setTimeout(r, i * 25)).then(() => a.spawn(["drip", "bud", "slide"][i % 3]))));
      await new Promise((r) => setTimeout(r, 400));
      // sai um por vez; os da direita deslizam (slot) para ocupar o lugar
      for (let i = 0; i < 12; i++) {
        const a = list[i]; const right = list.slice(i + 1).filter((x) => !x.dead);
        right.forEach((x) => { x.slot.jump(64 + 30); x.slot.to(0, { stiffness: A.cfg.stiffness * 0.9, damping: A.cfg.damping * 1.1 }); });
        await a.exit(["leap", "dissolve", "pop"][i % 3], i % 2 ? 1 : -1);
        a.el.remove(); a.destroy();
      }
      await Promise.all(list.slice(12).map((a, i) => new Promise((r) => setTimeout(r, i * 40)).then(() => a.exit(["leap", "dissolve", "pop"][i % 3]))));
      list.slice(12).forEach((a) => a.destroy());
    });
    await sleep(600);
  }));
  const after = await stats();
  if (after.awake !== 0) flag(segments[segments.length - 1], "sobrou blob acordado depois das saídas: " + JSON.stringify(after));
  await clear();

  // 4. Olhar: o cursor atravessa 12 blobs
  await mk(12, "idle", 80);
  segments.push(await app.measure("olhar: cursor varre 12 blobs (3 passadas)", async () => {
    for (let p = 0; p < 3; p++) for (let i = 0; i <= 30; i++) { await app.page.mouse.move(80 + i * 55, 120 + ((i * 37) % 320)); await sleep(14); }
    await app.page.mouse.move(60, 700);
  }));
  await clear();

  // 5. 10, 20 e 40 blobs parados na tela, app em repouso, cursor fora; depois com estados de trabalho
  await app.page.mouse.move(1900, 1060);
  for (const n of [10, 20, 40]) {
    await mk(n, "idle", 72); await sleep(4200);
    const seg = await app.measure(`${n} blobs parados, app em repouso (5 s)`, async () => { await sleep(5000); });
    const idle = await app.idle(5), st = await stats();
    seg.name += ` · repouso CPU ${idle.cpuPct}% (rend ${idle.rendererCpuPct}%, gpu ${idle.gpuCpuPct}%) laço ${st.loop}`;
    console.log(`    ${n} parados: repouso CPU ${idle.cpuPct}% (renderizador ${idle.rendererCpuPct}%, gpu ${idle.gpuCpuPct}%), laço ${st.loop}, ${JSON.stringify(st)}`);
    if (idle.cpuPct > baseCpu + EXTRA_IDLE[n]) flag(seg, `${n} blobs parados gastam ${idle.cpuPct}% de CPU em repouso (linha de base ${baseCpu}% + ${EXTRA_IDLE[n]}%)`);
    segments.push(seg);
    await clear(); await sleep(400);
  }
  for (const [n, state] of [[10, "coding"], [20, "thinking"], [40, "reading"]]) {
    await mk(n, state, 56); await sleep(2500);
    const seg = await app.measure(`${n} blobs em "${state}" (movimento contínuo, 5 s)`, async () => { await sleep(5000); });
    const idle = await app.idle(4);
    seg.name += ` · CPU ${idle.cpuPct}%`;
    console.log(`    ${n} em ${state}: CPU ${idle.cpuPct}% (renderizador ${idle.rendererCpuPct}%, gpu ${idle.gpuCpuPct}%), ${JSON.stringify(await stats())}`);
    segments.push(seg);
    await clear(); await sleep(300);
  }

  // 6. Janela oculta, blobs fora da tela, movimento reduzido: o laço tem de parar
  await mk(40, "idle", 72); await sleep(1500);
  await ev(() => { Object.defineProperty(document, "hidden", { get: () => true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  await sleep(300);
  const hid = await app.idle(4), hidSt = await stats();
  const segHid = await app.measure("janela oculta com 40 blobs (3 s)", async () => { await sleep(3000); });
  if (hidSt.loop !== "parado") flag(segHid, "janela oculta mas o laço continua: " + JSON.stringify(hidSt));
  console.log(`    janela oculta, 40 blobs: CPU ${hid.cpuPct}%, laço ${hidSt.loop}`);
  segments.push(segHid);
  await ev(() => { delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); });
  await clear();
  await ev(() => {
    const h = document.createElement("div"); h.id = "__ag"; h.style.cssText = "position:fixed;left:0;top:0;width:300px;height:200px;overflow:auto;z-index:99999;background:var(--bg)";
    const inner = document.createElement("div"); inner.style.cssText = "height:5000px;padding-top:3000px"; h.appendChild(inner); document.body.appendChild(h); window.__hs = [];
    for (let i = 0; i < 40; i++) { const w = document.createElement("div"); w.style.cssText = "--ab-size:72px;width:72px;height:72px;display:inline-block"; inner.appendChild(w); window.__hs.push(ArmesAgents.create("revisor", { mount: w })); }
  });
  await sleep(1200);
  const off = await stats(), segOff = await app.measure("40 blobs fora da tela (3 s)", async () => { await sleep(3000); });
  if (off.awake !== 0 || off.loop !== "parado") flag(segOff, "blobs fora da tela ainda gastam quadros: " + JSON.stringify(off));
  segments.push(segOff);
  await clear();
  await app.cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await mk(20, "idle", 72); await sleep(1500);
  const red = await stats(), segRed = await app.measure("movimento reduzido: 20 blobs, todos os estados (4 s)", async () => {
    await ev(() => { const S = ArmesAgents.STATES.map((s) => s.id); window.__hs.forEach((a, i) => a.setState(S[i % 7])); }); await sleep(4000);
  });
  if (red.ambient !== 0) flag(segRed, "movimento reduzido mas há blobs respirando: " + JSON.stringify(red));
  segments.push(segRed);
  await clear();
  await app.cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });

  // 7. Vazamento: criar e destruir 100 blobs, 8 vezes (com trocas de estado e saltos no meio)
  await sleep(500);
  const heapBefore = await app.heapMB(), nodesBefore = await app.nodeCount();
  for (let rep = 0; rep < 8; rep++) {
    await mk(100, "idle", 40); await sleep(250);
    await ev(() => { window.__hs.forEach((a, i) => { if (i % 3 === 0) a.setState("coding"); if (i % 4 === 0) a.hop(); if (i % 7 === 0) a.exit("pop"); }); });
    await sleep(350); await clear(); await sleep(80);
  }
  // e o ciclo de rotas do app (cada rota monta e destrói blobs do chat)
  for (let i = 0; i < 12; i++) for (const h of ["#/p/p-armes/chat", "#/p/p-armes/board", "#/"]) { await app.go(h); await sleep(90); }
  await sleep(600);
  const fst = await stats();
  growth.push({ name: "8 x criar e destruir 100 blobs + 12 voltas de rotas", heapBefore, heapAfter: await app.heapMB(), nodesBefore, nodesAfter: await app.nodeCount() });
  if (fst.agents !== 0 || fst.loop !== "parado") segments.push({ ...(await app.measure("fim: nenhum blob vivo", async () => { await sleep(500); })), error: "sobrou blob ou laço ativo depois de sair das telas: " + JSON.stringify(fst) });
  return { segments, growth };
}
