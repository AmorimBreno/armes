import { readFileSync, writeFileSync } from "node:fs";

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = ""; rows.push(row); row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

const [head, ...body] = parseCsv(readFileSync("data/people.csv", "utf8"));
const out = body.map((r) => {
  const o = Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""]));
  return {
    ...o,
    id: Number(o.id),
    age: o.age === "" ? null : Number(o.age),
    active: o.active === "true",
    tags: o.tags === "" ? [] : o.tags.split(";"),
  };
});
writeFileSync("data/people.json", JSON.stringify(out, null, 2) + "\n");
