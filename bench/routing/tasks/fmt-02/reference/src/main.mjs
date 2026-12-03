import assert from "node:assert/strict";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { report } from "./report.mjs";

const here = dirname(fileURLToPath(import.meta.url));
assert.ok(here.length > 0);
console.log((await report([here])).replace(/^.*?:/, "dir:").replace(/\(dir\).*$/, "(dir)"));
