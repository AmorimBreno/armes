import { report } from "./report.mjs";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import assert from "node:assert/strict";

const here = dirname(fileURLToPath(import.meta.url));
assert.ok(here.length > 0);
console.log((await report([here])).replace(/^.*?:/, "dir:").replace(/\(dir\).*$/, "(dir)"));
