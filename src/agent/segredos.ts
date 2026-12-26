/** O que é segredo e não pode chegar a quem roda dentro do projeto nem a outro modelo: as senhas do app e os arquivos de segredo. */
import { arquivoDeSegredo } from "./permissions.js";

/** Com elas se responde um cartão no lugar da pessoa (`ARMES_CORE_TOKEN`), se captura a tela ou se gasta a chave. */
const DO_APP = ["ARMES_CORE_TOKEN", "ARMES_CAPTURA_URL", "ARMES_CAPTURA_TOKEN", "ARMES_OPENROUTER_KEY"] as const;
let guardados: NodeJS.ProcessEnv = {};

/** Na abertura do núcleo: o que o app de desktop mandou sai do ambiente, e nenhum processo aberto depois o herda. */
export function guardarSegredosDoApp(env: NodeJS.ProcessEnv = process.env): void {
  for (const k of DO_APP) {
    if (env[k] === undefined) continue;
    guardados[k] = env[k];
    delete env[k];
  }
}

/** O ambiente com o que `guardarSegredosDoApp` tirou, para o núcleo usar. Nunca para um processo filho. */
export const ambienteDoApp = (): NodeJS.ProcessEnv => ({ ...process.env, ...guardados });

/** Só para teste. */
export const esquecerSegredosDoApp = (): void => { guardados = {}; };

/** O ambiente de um comando do projeto: sem as chaves de `tirar` e sem nada do Armes. No Windows o nome não diferencia maiúsculas. */
export function ambienteDosFilhos(tirar: readonly string[], env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const fora = new Set(tirar.map((k) => k.toUpperCase()));
  return Object.fromEntries(Object.entries(env).filter(([k]) => !fora.has(k.toUpperCase()) && !/^ARMES_/i.test(k)));
}

/** O diff que vai a um modelo: de um arquivo de segredo fica o nome, sem o conteúdo, como em `read_file`. */
export function semConteudoDeSegredo(patch: string): string {
  // só depois de `\n`: um `\r` solto dentro do arquivo também começa linha para `^`, e dali em diante o conteúdo passaria
  return patch
    .split(/(?<=\n)(?=diff --git )/)
    .map((b) => {
      const nome = /^diff --git .* "?b\/(.+?)"?\r?\n/.exec(b)?.[1];
      if (!nome || !arquivoDeSegredo(nome)) return b;
      const corpo = b.search(/(?<=\n)@@ /);
      return corpo < 0 ? b : `${b.slice(0, corpo)}@@ -0,0 +0,0 @@ arquivo de segredo: mudou, conteúdo oculto\n`;
    })
    .join("");
}
