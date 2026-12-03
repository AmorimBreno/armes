import { clean } from "./text.mjs";
import { describe } from "./util.mjs";
import {
  EOL,
  type as osType,
} from "node:os";
import { basename } from "node:path";

export async function report(paths) {
  const lines = [];
  for (const p of paths) lines.push(clean(`${basename(p)}: ${await describe(p)}`));
  return lines.join(EOL);
}
export const kind = typeof osType;
