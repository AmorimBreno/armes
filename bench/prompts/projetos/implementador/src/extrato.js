import { readFileSync } from "node:fs";

/** Uma linha por parcela, no formato do banco. */
export function extrato(vendas) {
  return vendas
    .flatMap((v) => v.parcelas.map((_, i) => `${v.id};${i + 1}/${v.parcelas.length};${Math.round(v.total / v.parcelas.length)}`))
    .join("\n");
}

if (process.argv[1]?.endsWith("extrato.js")) {
  const vendas = JSON.parse(readFileSync(new URL("../dados/vendas.json", import.meta.url), "utf8"));
  console.log(extrato(vendas));
}
