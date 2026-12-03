import { startServer } from "./server.js";

const s = await startServer({ port: Number(process.env.ARMES_PORT ?? 4317) });
console.log(`Armes (${s.session.mode}) em http://127.0.0.1:${s.port}`);
if (s.session.mode === "demo") console.log("Modo demonstração: respostas simuladas. Defina OPENROUTER_API_KEY para usar modelos reais.");
