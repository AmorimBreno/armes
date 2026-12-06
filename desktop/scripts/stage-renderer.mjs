#!/usr/bin/env node
// Só para empacotar: copia o design (design/catalogo) para desktop/renderer, que entra no executável.
// Em desenvolvimento o app lê design/catalogo direto, então editar o design não exige rodar nada.
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = resolve(desktop, "..", "design", "catalogo");
const OUT = join(desktop, "renderer");
if (!existsSync(SRC)) { console.error("Não achei " + SRC); process.exit(1); }
rmSync(OUT, { recursive: true, force: true });
cpSync(SRC, OUT, { recursive: true, filter: (p) => !p.endsWith(".md") });
console.log("renderer/ pronto para empacotar.");
