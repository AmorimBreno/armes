import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { startServer, type RunningServer } from "../src/server/server.js";
import { PROTOCOL_VERSION } from "../src/core/types.js";

/** T16 pela API HTTP/SSE (modo demo, sem chave): protocolo, sessões, permissão, modo, fila, Parar. */

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));

async function boot(o: { workflow?: string; askTimeoutMs?: number } = {}) {
  const dir = tmp("armes-srv-");
  const project = join(dir, "projeto");
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", uiDir: join(dir, "sem-ui"), project, ...o });
  const base = `http://127.0.0.1:${srv.port}`;
  const get = async (p: string) => {
    const r = await fetch(base + p);
    return { status: r.status, body: await r.json() };
  };
  const post = async (p: string, body: unknown = {}) => {
    const r = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  return { srv, base, get, post, project };
}

/** Lê o SSE e junta os eventos; `until` resolve no primeiro que satisfaz o predicado. */
function sse(url: string) {
  const ac = new AbortController();
  const events: any[] = [];
  const raw: string[] = [];
  const waiters: { pred: (e: any) => boolean; ok: (e: any) => void }[] = [];
  void (async () => {
    try {
      const r = await fetch(url, { signal: ac.signal });
      const dec = new TextDecoder();
      let buf = "";
      for await (const chunk of r.body as any) {
        buf += dec.decode(chunk, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          raw.push(block);
          const data = block.split("\n").find((l) => l.startsWith("data: "));
          if (!data) continue;
          const e = JSON.parse(data.slice(6));
          events.push(e);
          for (const w of [...waiters]) if (w.pred(e)) (waiters.splice(waiters.indexOf(w), 1), w.ok(e));
        }
      }
    } catch {
      /* fechado */
    }
  })();
  const until = (pred: (e: any) => boolean, ms = 20_000) =>
    new Promise<any>((ok, fail) => {
      const hit = events.find(pred);
      if (hit) return ok(hit);
      const t = setTimeout(() => fail(new Error("evento não chegou")), ms);
      waiters.push({ pred, ok: (e) => (clearTimeout(t), ok(e)) });
    });
  return { events, raw, until, close: () => ac.abort() };
}

const close = (s: RunningServer) => s.close();

test("protocolo: /api/info traz protocol, features, sessão, projeto e modo de permissão", async () => {
  const { srv, get, project } = await boot();
  try {
    const { status, body } = await get("/api/info");
    assert.equal(status, 200);
    assert.equal(body.protocol, PROTOCOL_VERSION);
    assert.equal(body.protocol, 1);
    for (const f of ["tools", "permission", "sessions", "queue"]) assert.ok(body.features.includes(f), f);
    assert.equal(typeof body.session, "string");
    assert.equal(body.project, project);
    assert.equal(body.permissionMode, "default");
    assert.deepEqual(body.permissionModes, ["default", "acceptEdits", "plan", "autonomous"]);
    // campos do protocolo 1 original continuam (só mudanças aditivas)
    for (const k of ["mode", "workflow", "steps", "tiers", "stop", "busy"]) assert.ok(k in body, k);
  } finally {
    await close(srv);
  }
});

test("rotas novas: validação de /api/permission, /api/mode e /api/sessions/:id/resume", async () => {
  const { srv, get, post } = await boot();
  try {
    assert.equal((await post("/api/permission", { id: 1 })).status, 400);
    assert.equal((await post("/api/permission", { id: "x", allow: true, remember: "sempre" })).status, 400);
    assert.equal((await post("/api/permission", { id: "nao-existe", allow: true })).status, 404);
    assert.equal((await post("/api/mode", { mode: "yolo" })).status, 400);
    const m = await post("/api/mode", { mode: "acceptEdits" });
    assert.deepEqual(m, { status: 200, body: { ok: true, mode: "acceptEdits" } });
    assert.equal((await get("/api/info")).body.permissionMode, "acceptEdits");
    assert.equal((await post("/api/sessions/nao-existe/resume")).status, 404);
    const list = await get("/api/sessions");
    assert.equal(list.status, 200);
    assert.equal(list.body.length, 1);
    assert.equal(list.body[0].current, true);
    const r = await post(`/api/sessions/${list.body[0].id}/resume`);
    assert.equal(r.status, 200);
    assert.equal(r.body.session.id, list.body[0].id);
    assert.equal((await fetch(`http://127.0.0.1:${srv.port}/events?session=nao-existe`)).status, 404);
  } finally {
    await close(srv);
  }
});

test("SSE por sessão: id e seq numerados dentro da sessão; ?after= retoma do ponto certo", async () => {
  const { srv, base, post, get } = await boot();
  try {
    await post("/api/message", { text: "oi" });
    const sid = (await get("/api/info")).body.session;
    const a = sse(`${base}/events?session=${sid}`);
    await a.until((e) => e.type === "message" && e.role === "commander" && !e.streaming);
    await new Promise((r) => setTimeout(r, 50));
    a.close();
    const stored = a.events.filter((e) => e.seq);
    assert.deepEqual(stored.map((e) => e.seq), stored.map((_, i) => i + 1));
    assert.ok(stored.every((e) => e.session === sid));
    const ids = a.raw.filter((b) => b.startsWith("id: ")).map((b) => Number(b.split("\n")[0].slice(4)));
    assert.deepEqual(ids, stored.map((e) => e.seq));
    // nova conversa: outra sessão; o SSE da sessão antiga não recebe os eventos dela
    const old = sse(`${base}/events?session=${sid}&after=${stored.length}`);
    await post("/api/new");
    const novo = (await get("/api/info")).body.session;
    assert.notEqual(novo, sid);
    const b = sse(`${base}/events?session=${novo}`);
    const conv = await b.until((e) => e.type === "conversation");
    assert.equal(conv.seq, 1);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(old.events.length, 0, "eventos de outra sessão não vazam");
    old.close();
    b.close();
    // o log global (sem ?session) continua com o seq global
    const g = sse(`${base}/events`);
    await g.until((e) => e.type === "conversation");
    g.close();
    const gs = g.events.map((e) => e.seq);
    assert.deepEqual(gs, [...gs].sort((x, y) => x - y));
    assert.ok(gs.length > stored.length);
  } finally {
    await close(srv);
  }
});

test("ponta a ponta pela API: plano com leitura, aprovação, pedido de permissão, POST /api/permission e arquivo criado", async () => {
  const { srv, base, post, get, project } = await boot({ workflow: "workflows/plan-and-build.yaml" });
  try {
    const sid = (await get("/api/info")).body.session;
    const s = sse(`${base}/events?session=${sid}`);
    const sent = await post("/api/message", { text: "criar o arquivo ola.txt com uma saudação" });
    assert.deepEqual(sent, { status: 202, body: { ok: true } });
    const ap = await s.until((e) => e.type === "approval" && e.status === "pending");
    assert.equal((await post("/api/decision", { kind: "approve" })).status, 200);
    const ask = await s.until((e) => e.type === "permission" && e.status === "pending");
    assert.equal(ask.tool, "write_file");
    assert.equal(ask.args.path, "ola.txt");
    assert.equal(ask.runId, ap.runId);
    const info = (await get("/api/info")).body;
    assert.deepEqual(info.pendingPermissions, [ask.id]);
    assert.equal(info.busy, true);
    assert.equal(existsSync(join(project, "ola.txt")), false, "nada é gravado antes da resposta");
    assert.deepEqual(await post("/api/permission", { id: ask.id, allow: true }), { status: 200, body: { ok: true } });
    const run = (await s.until((e) => e.type === "run" && e.run.id === ap.runId && ["done", "error", "stopped", "interrupted"].includes(e.run.status))).run;
    assert.equal(run.status, "done", run.stopReason);
    assert.match(readFileSync(join(project, "ola.txt"), "utf8"), /Olá!/);
    const tools = s.events.filter((e) => e.type === "tool" && e.status !== "running").map((e) => `${e.name}:${e.status}`);
    assert.deepEqual(tools, ["list_dir:ok", "write_file:ok", "read_file:ok", "bash:ok"]);
    assert.equal(s.events.filter((e) => e.type === "permission").pop().status, "allowed");
    const impl = s.events.filter((e) => e.type === "agent" && e.agent.name === "Implementer").pop().agent;
    assert.ok(impl.usage.cacheRead > 0, "Usage do agente com cache");
    assert.equal((await post("/api/permission", { id: ask.id, allow: true })).status, 404, "já decidido");
    s.close();
  } finally {
    await close(srv);
  }
});

test("permissão sem resposta pela API: expira, nega e nada é gravado", async () => {
  const { srv, base, post, get, project } = await boot({ workflow: "workflows/plan-and-build.yaml", askTimeoutMs: 150 });
  try {
    const sid = (await get("/api/info")).body.session;
    const s = sse(`${base}/events?session=${sid}`);
    await post("/api/message", { text: "criar o arquivo tarde.txt agora" });
    await s.until((e) => e.type === "approval" && e.status === "pending");
    await post("/api/decision", { kind: "approve" });
    const exp = await s.until((e) => e.type === "permission" && e.status !== "pending");
    assert.equal(exp.status, "expired");
    assert.equal(exp.decidedBy, "timeout");
    await s.until((e) => e.type === "run" && e.run.status === "done");
    assert.equal(existsSync(join(project, "tarde.txt")), false);
    s.close();
  } finally {
    await close(srv);
  }
});

test("fila e Parar pela API: mensagem durante a execução responde queued:true; Parar descarta a fila e encerra", async () => {
  const { srv, base, post, get } = await boot();
  try {
    const sid = (await get("/api/info")).body.session;
    const s = sse(`${base}/events?session=${sid}`);
    await post("/api/message", { text: "criar uma CLI de tarefas em TypeScript" });
    await s.until((e) => e.type === "approval" && e.status === "pending");
    const q = await post("/api/message", { text: "e depois um README" });
    assert.deepEqual(q, { status: 202, body: { ok: true, queued: true, position: 1 } });
    assert.equal((await get("/api/info")).body.queue, 1);
    const st = await post("/api/stop");
    assert.deepEqual(st, { status: 200, body: { ok: true, discarded: 1 } });
    const run = (await s.until((e) => e.type === "run" && ["interrupted", "rejected"].includes(e.run.status))).run;
    assert.ok(run);
    assert.ok(s.events.some((e) => e.type === "message" && e.discarded && e.text === "e depois um README"));
    s.close();
  } finally {
    await close(srv);
  }
});
