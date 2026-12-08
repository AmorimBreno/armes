"use strict";
/* Carregado no processo do núcleo (--require) pelo app de desktop (core.cjs).
   O app segura o stdin do filho; se o app sair, travar e for morto, ou cair, o stdin fecha e o núcleo sai junto:
   nada de núcleo órfão segurando a porta e o armes.db. */
if (process.stdin && !process.stdin.isTTY) {
  const bye = () => process.exit(0);
  process.stdin.on("end", bye);
  process.stdin.on("close", bye);
  process.stdin.on("error", bye);
  process.stdin.resume();
}
