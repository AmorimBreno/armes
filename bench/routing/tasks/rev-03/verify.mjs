import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("falta answer.md");
const t = readFileSync("answer.md", "utf8");
const checks = [
  ["path prefix bypass", /(path.?traversal|traversal|directory escape|startsWith)/i, /(sibling|files-|prefix|separator|path\.sep|relative\(|\bresolve\b|trailing slash)/i],
  ["token comparison / undefined token", /(timing|constant.?time|timingSafeEqual|undefined|unset|not set|missing env)/i, /(token|authoriz|Bearer)/i],
  ["metaCache unbounded / stale", /metaCache|cache/i, /(unbounded|grow|leak|evict|LRU|stale|invalidat|memory)/i],
];
for (const [nome, ...res] of checks) for (const re of res) if (!re.test(t)) fail("não apontou: " + nome + " (" + re + ")");
