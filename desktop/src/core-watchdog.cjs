"use strict";
/* Carregado no processo do núcleo (--require) pelo app de desktop (core.cjs).
   O app segura o stdin do filho; se o app fechar, sair, travar e for morto, ou cair, o stdin fecha e o núcleo sai junto:
   nada de núcleo órfão segurando a porta e o armes.db.
   Antes de sair, avisa quem ouve "armes:encerrar" no process (src/server/main.ts), que fecha as conversas e os processos
   delas e chama process.exit. Ninguém ouve (ainda subindo) ou passou do prazo: sai daqui mesmo. */
const PRAZO_MS = 4000; // entre os 3 s do main.ts e os 5 s do core.cjs

if (process.stdin && !process.stdin.isTTY) {
  let saindo = false; // "end" e "close" chegam os dois
  const bye = () => {
    if (saindo) return;
    saindo = true;
    if (!process.listenerCount("armes:encerrar")) process.exit(0);
    setTimeout(() => process.exit(0), PRAZO_MS);
    process.emit("armes:encerrar");
  };
  process.stdin.on("end", bye);
  process.stdin.on("close", bye);
  process.stdin.on("error", bye);
  process.stdin.resume();
}
