import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const DAY = 86400000;
const day = (iso) => Date.parse(iso + "T00:00:00Z") / DAY;
const iso = (d) => new Date(d * DAY).toISOString().slice(0, 10);
const wd = (d) => new Date(d * DAY).getUTCDay();
try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const { createInventory } = await import(pathToFileURL(resolve("src/inventory.mjs")).href);
  const rooms = [{ id: "A", rate: 100, weekendRate: 170 }, { id: "B", rate: 55, weekendRate: 60 }];
  // cenários fixos do relatório
  {
    const inv = createInventory({ rooms, maintenance: [] });
    if (!inv.book({ room: "A", from: "2024-04-01", to: "2024-04-10", guest: "x" }).ok) fail("reserva simples recusada");
    if (!inv.book({ room: "A", from: "2024-04-10", to: "2024-05-03", guest: "y" }).ok) fail("reservas encostadas devem ser aceitas");
    const o = inv.occupancy("A", "2024-04"), m = inv.occupancy("A", "2024-05");
    if (o.nights !== 30 || o.available !== 30 || o.rate !== 1) fail("ocupação de abril: " + JSON.stringify(o));
    if (m.nights !== 2 || m.available !== 31 || m.rate !== 0.0645) fail("ocupação de maio: " + JSON.stringify(m));
    const f = createInventory({ rooms, maintenance: [{ room: "A", from: "2024-02-10", to: "2024-02-12" }] });
    if (f.occupancy("A", "2024-02").available !== 26) fail("fevereiro bissexto com manutenção: " + JSON.stringify(f.occupancy("A", "2024-02")));
  }
  const R = rng(99);
  const months = ["2023-12", "2024-01", "2024-02", "2024-03"];
  for (let k = 0; k < 220; k++) {
    const base = day("2023-12-20");
    const maintenance = [];
    for (let i = 0; i < R() * 4; i++) { const s = base + Math.floor(R() * 90); maintenance.push({ room: R() < 0.7 ? "A" : "B", from: iso(s), to: iso(s + Math.floor(R() * 5)) }); }
    const inv = createInventory({ rooms, maintenance: JSON.parse(JSON.stringify(maintenance)) });
    const nightsOf = new Map(); // id -> {room, start, end}
    const blockedDays = (room) => { const s = new Set(); for (const w of maintenance) if (w.room === room) for (let d = day(w.from); d <= day(w.to); d++) s.add(d); return s; };
    const price = (room, s, e) => { const r = rooms.find((x) => x.id === room); let total = 0; for (let d = s; d < e; d++) total += wd(d) === 5 || wd(d) === 6 ? r.weekendRate : r.rate; return { nights: e - s, total }; };
    const occupied = (room, ignore) => { const s = new Set(); for (const [id, b] of nightsOf) if (b.room === room && id !== ignore) for (let d = b.start; d < b.end; d++) s.add(d); return s; };
    const ids = [];
    for (let step = 0; step < 14; step++) {
      const op = R();
      const ctx = `cenário ${k} passo ${step}`;
      if (op < 0.6 || ids.length === 0) {
        const room = R() < 0.65 ? "A" : "B";
        const s = base + Math.floor(R() * 85), len = R() < 0.05 ? 0 : 1 + Math.floor(R() * 8);
        const from = iso(s), to = iso(s + len);
        const res = inv.book({ room, from, to, guest: "g" });
        let exp;
        if (len === 0) exp = { ok: false, reason: "invalid" };
        else {
          const occ = occupied(room), blk = blockedDays(room);
          let why = null;
          for (let d = s; d < s + len && !why; d++) if (occ.has(d)) why = "overlap";
          for (let d = s; d < s + len && !why; d++) if (blk.has(d)) why = "maintenance";
          exp = why ? { ok: false, reason: why } : { ok: true, ...price(room, s, s + len) };
        }
        if (res.ok !== exp.ok || (!exp.ok && res.reason !== exp.reason)) fail(`${ctx}: book ${room} ${from}..${to} -> ${JSON.stringify(res)}, esperado ${JSON.stringify(exp)}`);
        if (exp.ok) { if (res.nights !== exp.nights || res.total !== exp.total) fail(`${ctx}: preço ${JSON.stringify(res)} esperado ${JSON.stringify(exp)}`); nightsOf.set(res.id, { room, start: s, end: s + len }); ids.push(res.id); }
      } else if (op < 0.8) {
        const id = ids[Math.floor(R() * ids.length)];
        const b = nightsOf.get(id);
        if (!b) { if (inv.extend(id, "2024-03-01").ok) fail(`${ctx}: extend de reserva cancelada`); continue; }
        const newEnd = b.end + Math.floor(R() * 6) - 1;
        const res = inv.extend(id, iso(newEnd));
        let exp;
        if (!(newEnd > b.end)) exp = { ok: false, reason: "invalid" };
        else {
          const occ = occupied(b.room, id), blk = blockedDays(b.room);
          let why = null;
          for (let d = b.end; d < newEnd && !why; d++) if (occ.has(d)) why = "overlap";
          for (let d = b.end; d < newEnd && !why; d++) if (blk.has(d)) why = "maintenance";
          exp = why ? { ok: false, reason: why } : { ok: true, ...price(b.room, b.start, newEnd) };
        }
        if (res.ok !== exp.ok || (!exp.ok && res.reason !== exp.reason)) fail(`${ctx}: extend ${id} -> ${iso(newEnd)}: ${JSON.stringify(res)}, esperado ${JSON.stringify(exp)}`);
        if (exp.ok) { if (res.nights !== exp.nights || res.total !== exp.total) fail(`${ctx}: preço após extend ${JSON.stringify(res)} esperado ${JSON.stringify(exp)}`); b.end = newEnd; }
      } else {
        const id = ids[Math.floor(R() * ids.length)];
        inv.cancel(id); nightsOf.delete(id);
        if (inv.invoice(id) !== null) fail(`${ctx}: invoice após cancel deveria ser null`);
      }
      if (step % 4 === 3 || step === 13) {
        for (const room of ["A", "B"]) for (const ym of months) {
          const [y, m] = ym.split("-").map(Number);
          const first = Date.UTC(y, m - 1, 1) / DAY, last = Date.UTC(y, m, 0) / DAY;
          const occ = occupied(room, null), blk = blockedDays(room);
          let nights = 0, blocked = 0;
          for (let d = first; d <= last; d++) { if (occ.has(d)) nights++; if (blk.has(d)) blocked++; }
          const available = last - first + 1 - blocked;
          const exp = { nights, available, rate: available > 0 ? Math.round((nights / available) * 10000) / 10000 : 0 };
          const got = inv.occupancy(room, ym);
          if (JSON.stringify(got) !== JSON.stringify(exp)) fail(`${ctx}: occupancy(${room}, ${ym}) = ${JSON.stringify(got)}, esperado ${JSON.stringify(exp)}`);
          if (got.rate > 1) fail("ocupação acima de 100%");
        }
        for (const [id, b] of nightsOf) { const e = price(b.room, b.start, b.end), g = inv.invoice(id); if (!g || g.nights !== e.nights || g.total !== e.total) fail(`${ctx}: invoice ${id} ${JSON.stringify(g)} esperado ${JSON.stringify(e)}`); }
      }
    }
  }
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
