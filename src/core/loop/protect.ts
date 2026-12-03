import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export type HashMap = Record<string, string | null>;

const sha = (p: string) => (existsSync(p) ? createHash("sha256").update(readFileSync(p)).digest("hex") : null);

/** Hash dos arquivos protegidos (testes, config do verificador) antes de o agente trabalhar. */
export function snapshotHashes(root: string, files: string[]): HashMap {
  return Object.fromEntries(files.map((f) => [f, sha(join(root, f))]));
}

/** Devolve os arquivos protegidos que foram alterados, removidos ou criados desde o snapshot. */
export function violations(root: string, snap: HashMap): string[] {
  return Object.entries(snap)
    .filter(([f, h]) => sha(join(root, f)) !== h)
    .map(([f]) => f);
}
