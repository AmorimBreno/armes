// Teste de fumaça: abre o app, visita cada tela, procura erros, tira capturas e mede RAM/CPU/quadros.
//   node tools/smoke.mjs            (1920x1080, tema claro)
//   node tools/smoke.mjs --dark     (tema escuro)
//   node tools/smoke.mjs --size=2560x1440
import { ARMES_ID, launch, line, sleep } from "./harness.mjs";

const argv = process.argv.slice(2);
const dark = argv.includes("--dark");
const sz = (argv.find((a) => a.startsWith("--size=")) || "--size=1920x1080").slice(7).split("x").map(Number);
const app = await launch({ size: sz, theme: dark ? "dark" : "light", label: "smoke" + (dark ? "-dark" : "") });
let bad = 0;
const check = async (name) => {
  const errs = app.takeErrors();
  const a = await app.audit();
  const issues = a.overlaps.length + a.clipped.length;
  console.log(`  ${issues || errs.length ? "!!" : "ok"} ${name}: ${a.textCount} textos, ${a.overlaps.length} sobrepostos, ${a.clipped.length} cortados, ${errs.length} erros`);
  for (const o of a.overlaps.slice(0, 5)) console.log("      sobreposto:", JSON.stringify(o));
  for (const o of a.clipped.slice(0, 5)) console.log("      cortado:", JSON.stringify(o));
  for (const e of errs.slice(0, 5)) console.log("      erro:", e.slice(0, 200));
  if (issues || errs.length) bad++;
};
try {
  console.log("GPU:", JSON.stringify(await app.gpu()).slice(0, 300));
  await app.settle(600);
  await app.shot("home"); await check("home");
  const first = await app.page.evaluate(() => document.querySelector(".folder__select")?.getAttribute("href"));
  console.log("  primeiro projeto:", first);
  for (const [name, hash] of [["novo", "#/new"], ["configuracoes", "#/settings"], ["cfg-modelos", "#/settings/modelos"], ["cfg-skills", "#/settings/skills"], ["cfg-ferramentas", "#/settings/ferramentas"], ["cfg-tecnicas", "#/settings/tecnicas"], ["chat", first || `#/p/${ARMES_ID}/chat`], ["whiteboard", (first || `#/p/${ARMES_ID}/chat`).replace("/chat", "/board")], ["rascunho", "#/rascunho"], ["rota-invalida", "#/xyz"]]) {
    await app.go(hash); await sleep(400); await app.settle(400);
    await app.shot(name); await check(name);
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
