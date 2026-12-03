import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default function carregar() {
  const raw = fs.readFileSync(path.join(__dirname, "data.json"), "utf8");
  return JSON.parse(raw);
}
