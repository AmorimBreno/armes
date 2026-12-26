import { guardarSegredosDoApp } from "../agent/segredos.js";
import { startServer } from "./server.js";

/** Menor que os 4 s do core-watchdog.cjs e os 5 s do core.cjs: quem encerra é sempre o de dentro, que sabe o que está aberto. */
const PRAZO_FECHAR_MS = 3000;

guardarSegredosDoApp(); // antes de abrir qualquer processo
const s = await startServer({ port: Number(process.env.ARMES_PORT ?? 4317) });
console.log(`Armes (${s.session.mode}) em http://127.0.0.1:${s.port}`);
if (s.session.mode === "demo") console.log("Modo demonstração: respostas simuladas. Defina OPENROUTER_API_KEY para usar modelos reais.");

let encerrando = false;
/** Fecha o servidor (que espera as conversas) e sai. O que sobrar de processo sai no process.on("exit"). */
function encerrar() {
  if (encerrando) return; // o Ctrl+C no terminal chega junto com o fim do stdin
  encerrando = true;
  setTimeout(() => process.exit(0), PRAZO_FECHAR_MS);
  void s.close().finally(() => process.exit(0));
}
process.on("armes:encerrar", encerrar); // core-watchdog.cjs: o app de desktop fechou
process.on("SIGINT", encerrar);
process.on("SIGTERM", encerrar);
