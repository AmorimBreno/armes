import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parse } from "yaml";
import { normalizeGraph } from "./normalize.js";
import type { GraphDef } from "./types.js";
import { compileGraph } from "./validate.js";

/**
 * Lê um `workflow.yaml` (grafo `nodes:` ou formato antigo `steps:`), embute os subfluxos que apontam
 * para arquivos (`flow: outro.yaml`, relativo ao arquivo) em `flows`, normaliza e valida.
 * Lança `GraphError` com todos os achados do validador.
 */
export function loadGraphFile(file: string): GraphDef {
  const def = readGraph(resolve(file), []);
  compileGraph(def); // valida; o chamador recompila quando precisa dos escopos
  return def;
}

function readGraph(file: string, stack: string[]): GraphDef {
  if (stack.includes(file)) throw new Error(`subfluxos em ciclo: ${[...stack, file].join(" → ")}`);
  const raw = parse(readFileSync(file, "utf8"));
  const def = normalizeGraph(raw);
  const flows: Record<string, GraphDef> = { ...(def.flows ?? {}) };
  const embed = (g: GraphDef, base: string) => {
    for (const n of g.nodes) {
      if (n.type !== "subflow" || !/\.ya?ml$/i.test(n.flow) || flows[n.flow]) continue;
      const child = readGraph(resolve(base, n.flow), [...stack, file]);
      flows[n.flow] = { ...child, flows: undefined };
      for (const [k, v] of Object.entries(child.flows ?? {})) flows[k] ??= v;
      embed(child, dirname(resolve(base, n.flow)));
    }
  };
  embed(def, dirname(file));
  for (const f of Object.values(def.flows ?? {})) embed(f, dirname(file));
  if (Object.keys(flows).length) def.flows = flows;
  return def;
}
