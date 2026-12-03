import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md missing");
const a = readFileSync("answer.md", "utf8");
const first = a.split("\n").find((l) => l.trim()) ?? "";
const m = /beta\s*=\s*(v[12])\W+acme\s*=\s*(v[12])/i.exec(first);
if (!m) fail("first line must be beta=<v> acme=<v>");
if (m[1] !== "v1") fail("beta wrong (prod.json sets beta to false, which wins over base.json true)");
if (m[2] !== "v1") fail("acme wrong (tempting answer v2 from prod.json; real result is v1 because of the cache)");
const must = [
  [/cache/i, "cache involved"],
  [/(cached\.mjs|evaluateCached)/i, "cached.mjs / evaluateCached is what isEnabled really is"],
  [/(index\.mjs)[\s\S]{0,300}(alias|re-?export|as isEnabled|evaluateCached)|(re-?export|alias)[\s\S]{0,300}isEnabled/i, "the barrel re-exports evaluateCached as isEnabled"],
  [/key[\s\S]{0,200}(tenant|user)[\s\S]{0,200}(not|missing|without|lacks|ignor|only|omit|doesn'?t|does not)|(not|missing|without|lacks|ignor|only|omit)[\s\S]{0,120}(tenant|user)[\s\S]{0,200}key|key[\s\S]{0,120}(flag name|flag)[\s\S]{0,80}(env)/i, "cache key lacks tenant/user"],
  [/first[\s\S]{0,200}(beta)[\s\S]{0,300}(second|acme)[\s\S]{0,300}(reuse|same|stale|cached|share|poison)|beta[\s\S]{0,300}(populat|fills|seeds|stores|poison)|acme[\s\S]{0,300}(reuse|stale|cached|poison|served|gets|receives)[\s\S]{0,100}beta/i, "acme receives beta's cached value"],
  [/normaliz|new_checkout|underscore/i, "normalization of new_checkout / NEW-CHECKOUT names"],
  [/prod\.json[\s\S]{0,300}(override|win|later|last|layer|replace|on top)|(layer|later|last|on top)[\s\S]{0,200}prod\.json/i, "prod layer overrides base"],
  [/legacy/i, "legacy.mjs is a distractor, not used"],
];
const miss = must.filter(([re]) => !re.test(a)).map(([, w]) => w);
if (miss.length) fail("missing: " + miss.join("; "));
