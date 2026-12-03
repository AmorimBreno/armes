import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const load = (f) => import(pathToFileURL(resolve("src", f)).href);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const { CsvParser, parseAll } = await load("tokenizer.mjs");
  const { stringify } = await load("writer.mjs");
  const { parseDate, formatDate } = await load("dates.mjs");
  const { coerce } = await load("coerce.mjs");
  const { importCsv } = await load("import.mjs");
  const errs = await load("errors.mjs");
  const R = rng(3030);
  const parts = ["a", "b", " ", ",", '"', "\n", "\r", "\r\n", "é", "x y", "\t", ";", "﻿", "", "😀"];
  const randField = () => { let s = ""; const n = Math.floor(R() * 5); for (let i = 0; i < n; i++) s += parts[Math.floor(R() * parts.length)]; return s; };
  const chunked = (text) => { const out = []; let i = 0; while (i < text.length) { const n = 1 + Math.floor(R() * 4); out.push(text.slice(i, i + n)); i += n; if (R() < 0.1) out.push(""); } return out; };
  // ida e volta com repartição aleatória
  for (let k = 0; k < 1500; k++) {
    const delimiter = R() < 0.8 ? "," : ";";
    const nrec = 1 + Math.floor(R() * 5);
    const recs = [];
    for (let i = 0; i < nrec; i++) { const nf = 1 + Math.floor(R() * 4); recs.push(Array.from({ length: nf }, randField)); }
    // um BOM no início de um campo do primeiro registro só pode ser dado do usuário se estiver entre aspas -> o writer deve preservá-lo
    const eol = ["\n", "\r\n"][Math.floor(R() * 2)];
    let text = stringify(recs, { delimiter, eol });
    if (recs[0][0].startsWith("﻿") && !text.startsWith('"')) continue; // ambíguo com BOM de arquivo; fora do contrato
    const whole = parseAll(text, { delimiter });
    if (!eq(whole, recs)) fail(`ida e volta (inteiro) falhou: ${JSON.stringify(recs)} -> ${JSON.stringify(text)} -> ${JSON.stringify(whole)}`);
    const p = new CsvParser({ delimiter });
    const got = [];
    for (const c of chunked(text)) got.push(...p.push(c));
    got.push(...p.end());
    if (!eq(got, recs)) fail(`ida e volta com pedaços falhou: ${JSON.stringify(text)} -> ${JSON.stringify(got)} esperado ${JSON.stringify(recs)}`);
    // sem newline final
    const trimmed = text.slice(0, -eol.length);
    if (!(recs.length === 1 && recs[0].length === 1 && recs[0][0] === "" && false)) {
      const p2 = new CsvParser({ delimiter }); const g2 = [];
      for (const c of chunked(trimmed)) g2.push(...p2.push(c));
      g2.push(...p2.end());
      if (!eq(g2, recs)) fail(`sem newline final: ${JSON.stringify(trimmed)} -> ${JSON.stringify(g2)}`);
    }
  }
  // casos fixos do tokenizer
  const fx = [
    ['a,b\n\n\nc\n', [["a", "b"], ["c"]]],
    ['""\n', [[""]]],
    ['""', [[""]]],
    ['a,\n', [["a", ""]]],
    [',\n', [["", ""]]],
    ['a\rb\r\nc\n', [["a"], ["b"], ["c"]]],
    ['x"y"z,"p"q\n', [['x"y"z', "pq"]]],
    ['﻿a,b', [["a", "b"]]],
    ['"a""b"', [['a"b']]],
    ['"a,\nb"', [["a,\nb"]]],
  ];
  for (const [text, exp] of fx) {
    const w = parseAll(text);
    if (!eq(w, exp)) fail(`parse ${JSON.stringify(text)} = ${JSON.stringify(w)}`);
    for (let cut = 0; cut <= text.length; cut++) { const p = new CsvParser(); const g = [...p.push(text.slice(0, cut)), ...p.push(text.slice(cut)), ...p.end()]; if (!eq(g, exp)) fail(`parse ${JSON.stringify(text)} cortado em ${cut} = ${JSON.stringify(g)}`); }
  }
  { const p = new CsvParser(); const g = [...p.push("﻿"), ...p.push("a\n"), ...p.push('"﻿q"\n'), ...p.end()]; if (!eq(g, [["a"], ["﻿q"]])) fail("BOM em pedaço separado: " + JSON.stringify(g)); }
  { const p = new CsvParser(); p.push("\nx\n"); const g = p.push("﻿z\n"); if (!eq(g, [["﻿z"]])) fail("BOM fora do início deve ser preservado: " + JSON.stringify(g)); }
  for (const bad of ['"abc', 'a,"b\n']) { let thrown = false; try { parseAll(bad); } catch (e) { thrown = e instanceof errs.CsvError; } if (!thrown) fail("esperava CsvError para " + JSON.stringify(bad)); }
  // writer
  const wfx = [[[[""]], '""\n'], [[["a", ""]], "a,\n"], [[[" a"]], '" a"\n'], [[["a\t"]], '"a\t"\n'], [[["a\rb"]], '"a\rb"\n'], [[["a b"]], "a b\n"]];
  for (const [r, e] of wfx) if (stringify(r) !== e) fail(`stringify ${JSON.stringify(r)} = ${JSON.stringify(stringify(r))}`);
  // datas
  const ref = (y, mo, d, h = 0, mi = 0, s = 0, ms = 0, off = 0) => { const dt = new Date(0); dt.setUTCFullYear(y, mo - 1, d); dt.setUTCHours(h, mi, s, ms); return dt.getTime() - off * 60000; };
  const dfx = [
    ["2024-03-10T23:30:00-03:30", ref(2024, 3, 10, 23, 30, 0, 0, -210)],
    ["2024-03-10T10:00:00+05:45", ref(2024, 3, 10, 10, 0, 0, 0, 345)],
    ["2024-03-10T10:00+00:00", ref(2024, 3, 10, 10)],
    ["0050-01-01", ref(50, 1, 1)],
    ["01/01/0050", ref(50, 1, 1)],
    ["29/02/2024 13:45:10", ref(2024, 2, 29, 13, 45, 10)],
    ["2024-03-10T10:00:00.9996Z", ref(2024, 3, 10, 10, 0, 0, 999)],
    ["2024-03-10T10:00:00.5Z", ref(2024, 3, 10, 10, 0, 0, 500)],
    ["2024-03-10T10:00:00.12Z", ref(2024, 3, 10, 10, 0, 0, 120)],
    ["2024-03-10T10:00:00", ref(2024, 3, 10, 10)],
    ["2000-02-29", ref(2000, 2, 29)],
    ["0000-03-01", ref(0, 3, 1)],
  ];
  for (const [s, e] of dfx) { const g = parseDate(s); if (g !== e) fail(`parseDate(${s}) = ${g}, esperado ${e}`); }
  for (const s of ["31/04/2024", "30/02/2024", "29/02/2023", "2023-02-29", "1900-02-29", "2024-13-01", "2024-00-10", "2024-01-00", "2024-01-01T24:00:00Z", "2024-01-01T10:60:00Z", "2024-01-01T10:00:60Z", "01/01/24", "2024-1-1", "2024-01-01T10:00:00+24:00", "2024-01-01T10:00:00+05:60", "", "ontem"]) {
    let ok = false; try { parseDate(s); } catch (e) { ok = e instanceof errs.DateError; }
    if (!ok) fail(`parseDate(${JSON.stringify(s)}) deveria lançar DateError`);
  }
  if (formatDate(ref(50, 1, 2, 3, 4, 5, 6)) !== "0050-01-02T03:04:05.006Z") fail("formatDate ano 50: " + formatDate(ref(50, 1, 2, 3, 4, 5, 6)));
  for (const ms of [ref(10000, 1, 1), ref(-1, 12, 31), NaN]) { let ok = false; try { formatDate(ms); } catch (e) { ok = e instanceof RangeError; } if (!ok) fail("formatDate fora de faixa deveria lançar RangeError"); }
  for (let k = 0; k < 400; k++) { const y = Math.floor(R() * 9999), mo = 1 + Math.floor(R() * 12), d = 1 + Math.floor(R() * 28), h = Math.floor(R() * 24), mi = Math.floor(R() * 60), oh = Math.floor(R() * 14), om = [0, 30, 45][Math.floor(R() * 3)], sg = R() < 0.5 ? "-" : "+";
    const p = (n, w = 2) => String(n).padStart(w, "0");
    const s = `${p(y, 4)}-${p(mo)}-${p(d)}T${p(h)}:${p(mi)}:00${sg}${p(oh)}:${p(om)}`;
    const e = ref(y, mo, d, h, mi, 0, 0, (sg === "-" ? -1 : 1) * (oh * 60 + om));
    if (parseDate(s) !== e) fail(`parseDate(${s}) divergiu`);
    if (parseDate(formatDate(e)) !== e) fail("ida e volta de data " + s); }
  // coerce
  const cfx = [[" ", "int", null], ["", "decimal", null], ["  ", "bool", null], ["", "date", null], [" x ", "string", " x "], ["", "string", ""], [" 12 ", "int", 12], ["-3", "int", -3], ["1.50", "decimal", 1.5], ["SIM", "bool", true], ["Não", "bool", false], ["2024-01-05", "date", "2024-01-05T00:00:00.000Z"]];
  for (const [v, ty, e] of cfx) { const g = coerce(v, ty); if (g !== e) fail(`coerce(${JSON.stringify(v)},${ty}) = ${JSON.stringify(g)}`); }
  for (const [v, ty] of [["1.5", "int"], ["9007199254740993", "int"], ["1e3", "decimal"], [".5", "decimal"], ["talvez", "bool"], ["31/04/2024", "date"]]) { let ok = false; try { coerce(v, ty); } catch (e) { ok = e instanceof errs.CoerceError; } if (!ok) fail(`coerce(${v},${ty}) deveria lançar CoerceError`); }
  // importação com streaming
  const schema = { id: "int", nome: "string", valor: "decimal", em: "date", ok: "bool" };
  for (let k = 0; k < 300; k++) {
    const n = 1 + Math.floor(R() * 8);
    const recs = [["id", "nome", "valor", "em", "ok", "extra"]];
    const expRows = [], expErr = [];
    for (let i = 1; i <= n; i++) {
      const nome = randField();
      const v = R() < 0.2 ? "" : String(Math.floor(R() * 1000)) + "." + Math.floor(R() * 99);
      const em = ["2024-02-01T10:00:00-03:30", "05/06/2023 07:08", "", "0099-12-31"][Math.floor(R() * 4)];
      const bad = R() < 0.2;
      const rec = [String(i), nome, v, em, bad ? "talvez" : "sim", "z"];
      if (R() < 0.1) rec.pop();
      recs.push(rec);
      if (rec.length !== 6) { expErr.push({ row: i, column: null }); continue; }
      if (bad) { expErr.push({ row: i, column: "ok" }); continue; }
      expRows.push({ id: i, nome, valor: v === "" ? null : Number(v), em: em === "" ? null : new Date(parseDate(em)).toISOString().replace(/^\+?0*(\d{4})/, (_, y) => y.padStart(4, "0")), ok: true });
    }
    const text = stringify(recs);
    const res = importCsv(chunked(text), schema);
    if (!eq(res.rows.map((r) => r), expRows.map((r) => r)) && !eq(JSON.parse(JSON.stringify(res.rows)), JSON.parse(JSON.stringify(expRows)))) fail(`importCsv rows: ${JSON.stringify(res.rows)} esperado ${JSON.stringify(expRows)}`);
    if (!eq(res.errors.map((e) => ({ row: e.row, column: e.column })), expErr)) fail(`importCsv errors: ${JSON.stringify(res.errors)} esperado ${JSON.stringify(expErr)}`);
  }
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
