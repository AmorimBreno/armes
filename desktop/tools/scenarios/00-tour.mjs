// Passeio geral pelas telas do app: troca de rota, tema, e checagem de vazamento ao repetir a navegação.
import { sleep } from "../harness.mjs";
export const name = "tour";

export async function run(app) {
  const segments = [], growth = [];
  segments.push(await app.measure("home → novo → configurações", async () => {
    for (const h of ["#/new", "#/settings", "#/"]) { await app.go(h); await sleep(500); }
  }));
  segments.push(await app.measure("home → chat → whiteboard → chat", async () => {
    await app.go("#/p/p-armes/chat"); await sleep(900);
    await app.go("#/p/p-armes/board"); await sleep(1200);
    await app.go("#/p/p-armes/chat"); await sleep(900);
  }));
  segments.push(await app.measure("alternar tema 6x", async () => {
    for (let i = 0; i < 6; i++) { await app.page.evaluate(() => document.querySelector("[data-theme-toggle]")?.click()); await sleep(350); }
  }));
  // vazamento: repete a navegação e compara heap e DOM
  await app.go("#/"); await sleep(300);
  const heapBefore = await app.heapMB(), nodesBefore = await app.nodeCount();
  for (let i = 0; i < 12; i++) { for (const h of ["#/p/p-armes/chat", "#/p/p-armes/board", "#/p/p-armes/chat", "#/"]) { await app.go(h); await sleep(120); } }
  await sleep(500);
  growth.push({ name: "12 voltas pelas telas", heapBefore, heapAfter: await app.heapMB(), nodesBefore, nodesAfter: await app.nodeCount() });
  return { segments, growth };
}
