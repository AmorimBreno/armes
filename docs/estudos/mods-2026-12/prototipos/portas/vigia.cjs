"use strict";
/* core-watchdog.cjs de hoje, com uma diferença: quando o app avisa (--segredos-pela-entrada), a primeira linha da entrada traz os
   segredos. Depois dela, continua só vigiando o fechamento. */
if (process.stdin && !process.stdin.isTTY) {
  const bye = () => process.exit(0);
  process.stdin.on("end", bye); process.stdin.on("close", bye); process.stdin.on("error", bye);
  if (process.argv.includes("--segredos-pela-entrada")) {
    let txt = "";
    globalThis[Symbol.for("armes.segredos")] = new Promise((ok) => {
      const ler = (d) => {
        txt += d; const i = txt.indexOf("\n"); if (i < 0) return;
        process.stdin.off("data", ler); process.stdin.resume();
        try { ok(JSON.parse(txt.slice(0, i))); } catch { ok(null); } txt = "";
      };
      process.stdin.on("data", ler);
    });
  } else process.stdin.resume();
}
