import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md missing");
const a = readFileSync("answer.md", "utf8");
const first = a.split("\n").find((l) => l.trim()) ?? "";
const m = /status\s*=\s*(\d+)/i.exec(first);
if (!m) fail("first line must be status=<code>");
if (m[1] !== "429") fail(`wrong status ${m[1]} (tempting answer: 401 from auth, ignoring that the rate limiter runs early)`);
const must = [
  [/rate-?limit/i, "rate limiter produces it"],
  [/limits\.mjs|plugin/i, "the limits plugin registers it"],
  [/early/i, "phase 'early' puts it before the normal-phase middleware"],
  [/(phase|priority)[\s\S]{0,300}(sort|order|ordered)|(sort|ordered|order)[\s\S]{0,300}(phase|priority)|pipeline\.mjs/i, "pipeline sorts by phase/priority, not registration order"],
  [/(cors|access-control)[\s\S]{0,200}(not|no|missing|absent|without|never|doesn'?t|does not|isn'?t|skipped)|(not|no|missing|absent|without|never|skipped)[\s\S]{0,120}(cors|access-control)/i, "no CORS header"],
  [/x-handled[\s\S]{0,200}(not|no|missing|absent|without|never|doesn'?t|does not|isn'?t|skipped)|(not|no|missing|absent|without|never|skipped)[\s\S]{0,120}x-handled/i, "no x-handled header"],
  [/(audit)[\s\S]{0,250}(not|no |never|empty|nothing|isn'?t|doesn'?t|does not|skipped)|(no|not|never|nothing)[\s\S]{0,80}audit/i, "no audit entry"],
  [/401[\s\S]{0,200}(not|never|would|only|instead|but|never reached)|(auth)[\s\S]{0,200}(never|not) (reach|run|execut|invok)/i, "auth is never reached"],
  [/trustProxy[\s\S]{0,400}(203\.0\.113\.9|forwarded|x-forwarded-for)[\s\S]{0,300}(200|own|separate|fresh|different|not (be )?limited|counter|key|bucket)|(203\.0\.113\.9|x-forwarded-for)[\s\S]{0,300}trustProxy/i, "trustProxy would key the limiter on X-Forwarded-For"],
];
const miss = must.filter(([re]) => !re.test(a)).map(([, w]) => w);
if (miss.length) fail("missing: " + miss.join("; "));
