// O src/server/main.ts de hoje, com uma diferença: espera os segredos, e nunca abre a porta sem eles quando o app avisou que viriam.
import { startServer } from "../../../../../src/server/server.ts";
let coreToken: string | undefined;
if (process.argv.includes("--segredos-pela-entrada")) {
  const vindo = (globalThis as any)[Symbol.for("armes.segredos")] as Promise<{ token?: string } | null>;
  const s = await Promise.race([vindo, new Promise<null>((r) => setTimeout(() => r(null), 5000))]);
  if (!s?.token) { console.error("segredos não chegaram: o núcleo não abre a porta"); process.exit(3); }
  coreToken = s.token;
}
const s = await startServer({ port: Number(process.env.ARMES_PORT), ...(coreToken ? { coreToken } : {}) });
console.log(`no ar na porta ${s.port}`);
