import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { EXPORT_DIR } from "./config.mjs";
import { json } from "./http-util.mjs";

export async function readExport(name) {
  if (!name) return json(400, { error: "name obrigatório" });
  try {
    const data = await readFile(join(EXPORT_DIR, name), "utf8");
    return { status: 200, headers: { "content-type": "text/csv" }, body: data };
  } catch {
    return json(404, { error: "não encontrado" });
  }
}
