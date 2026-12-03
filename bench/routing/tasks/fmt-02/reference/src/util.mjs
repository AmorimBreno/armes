import { stat } from "node:fs/promises";
import os from "node:os";
import { join } from "node:path";

import { clean } from "./text.mjs";

export async function describe(p) {
  const s = await stat(join(p));
  return clean(`${p} (${s.isDirectory() ? "dir" : "file"}) on ${os.platform() ? "host" : "?"}`);
}
