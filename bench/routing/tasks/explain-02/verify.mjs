import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
if (!existsSync("answer.md")) fail("answer.md não existe");
const a = readFileSync("answer.md", "utf8");
const must = [
  [/Object\.is/, "mentions Object.is as the default comparator"],
  [/===|strict equal/, "mentions === comparator in second call"],
  [/NaN[\s\S]{0,120}(not equal|never equal|!==|itself|unequal|different|not (considered )?equal|distinct)/i, "NaN !== NaN under ===, so NaN entries are not grouped there"],
  [/NaN[\s\S]{0,160}(same|equal|group|merge|\[\s*NaN\s*,\s*2\s*\])/i, "Object.is treats NaN as equal to NaN -> [NaN, 2]"],
  [/-0[\s\S]{0,160}(distinct|different|separate|not (the )?same|differ|unequal|not equal)|(distinct|different|separate|differ)[\s\S]{0,80}-0/i, "Object.is distinguishes 0 and -0"],
  [/\[\s*0\s*,\s*2\s*\]/, "second call groups 0,-0 as [0, 2]"],
  [/\[\s*NaN\s*,\s*1\s*\][\s\S]*\[\s*NaN\s*,\s*1\s*\]|NaN[\s\S]{0,40}(twice|two (separate )?(groups|runs)|each|separately|two)/i, "second call leaves the two NaNs as separate runs"],
];
const miss = must.filter(([re]) => !re.test(a)).map(([, w]) => w);
if (miss.length) fail("faltou: " + miss.join("; "));
