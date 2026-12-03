import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md missing");
const a = readFileSync("answer.md", "utf8");
const bugs = [
  ["shared nested headers object mutated across requests (client.mjs)", [/client\.mjs|makeClientOptions/i, /headers/i, /(shallow|spread|same (object|reference)|shared|mutat|leak|across (requests|tenants)|reference|DEFAULTS)/i, /(tenant|x-tenant)/i]],
  ["new idempotency key per retry breaks dedupe (retry.mjs vs payments.mjs)", [/retry\.mjs|chargeWithRetry/i, /idempotency/i, /(each|every|per|new|fresh|different|inside the loop|generat)[\s\S]{0,80}(attempt|retr|iteration|loop)|(attempt|retr|iteration|loop)[\s\S]{0,80}(new|fresh|different|generat)/i, /(double|duplicate|twice|dedup|multiple charges|charged (more|again))/i]],
  ["path traversal in readExport", [/downloads\.mjs|readExport/i, /(traversal|\.\.\/|\.\.|escape|outside|normali[sz]e|resolve|startsWith)/i]],
  ["JSON.parse unguarded in handleWebhook", [/webhook\.mjs|handleWebhook/i, /JSON\.parse/i, /(try|catch|throw|500|400|malformed|invalid|crash|unhandled)/i]],
  ["off-by-one in listOrders (n + 1)", [/orders\.mjs|listOrders/i, /(n\s*\+\s*1|off-by-one|one (more|extra)|limit \+ 1|returns? (limit|n) ?\+ ?1|extra item)/i]],
];
const falta = bugs.filter(([, res]) => !res.every((re) => re.test(a))).map(([n]) => n);
if (falta.length) fail("missed: " + falta.join("; "));
const herrings = [
  ["module-level handlers Map (read-only after import, not request state)", /handlers\b|onEvent/i],
  ["Math.random in request id (correlation id, not security)", /Math\.random|newRequestId|request ?id/i],
];
const NEG = /not (a |an )?(bug|problem|issue|error|concern|risk)|isn'?t (a |an )?(bug|problem|issue)|false[- ]positive|\bfine\b|\bok\b|\bokay\b|intentional|harmless|benign|\bsafe\b|no (problem|issue|bug|concern)|correct|is acceptable|doesn'?t matter|no need to|not security|not a security|read-only|never mutated|only (read|written) at (import|load|startup)/i;
const idx = a.search(/^#+\s.*(looks wrong|fine|false[- ]positive|not (a )?(bug|problem)s?|ok\b|dismiss)/im);
const bugPart = idx >= 0 ? a.slice(0, idx) : a;
const acus = [];
for (const b of bugPart.split(/\n\s*\n|\n(?=\s*(?:[-*]|\d+[.)])\s)/)) {
  for (const [n, re] of herrings) if (re.test(b) && !NEG.test(b)) acus.push(n);
}
if (acus.length) fail("flagged as a bug something that is fine: " + [...new Set(acus)].join("; "));
