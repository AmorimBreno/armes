import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { boardShapeError } from "../src/projects/manager.js";
import { startServer } from "../src/server/server.js";

/** Quadro (whiteboard) por projeto e a rota de imagens da pasta do projeto. */

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));
const emptyBoard = (extra: Record<string, unknown> = {}) => ({ v: 1, n: { idN: 1, folderN: 0, objN: 0, cnt: {} }, pan: { x: 0, y: 0 }, z: 1, items: [], folders: [], objs: [], ...extra });
const note = (id: string) => ({ id, kind: "note", spec: { color: "yellow", title: "Nota", lines: [] }, w: 200, x: 10, y: 20, rot: 0, packed: false, color: null, fmt: null, corner: null });

async function server(dir: string, extra: Record<string, unknown> = {}) {
  mkdirSync(join(dir, "projetos"), { recursive: true });
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", projectsDir: join(dir, "projetos"), ...extra });
  const base = `http://127.0.0.1:${srv.port}`;
  const call = async (method: string, p: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(base + p, { method, headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
    const txt = await r.text();
    let json: any = null;
    try {
      json = JSON.parse(txt);
    } catch {
      /* corpo binário */
    }
    return { status: r.status, body: json, headers: r.headers };
  };
  return { srv, base, call };
}

test("boardShapeError: aceita o formato do BoardApp e recusa formas quebradas", () => {
  assert.equal(boardShapeError(emptyBoard({ items: [note("it-1")] })), null);
  assert.match(boardShapeError(null)!, /objeto/);
  assert.match(boardShapeError({ ...emptyBoard(), v: 2 })!, /versão/);
  assert.match(boardShapeError({ ...emptyBoard(), items: {} })!, /items/);
  assert.match(boardShapeError({ ...emptyBoard(), z: 0 })!, /z/);
  assert.match(boardShapeError({ ...emptyBoard(), pan: { x: "a", y: 0 } })!, /pan/);
  assert.match(boardShapeError(emptyBoard({ items: [{ id: "x", kind: "note" }] }))!, /item/);
  assert.match(boardShapeError(emptyBoard({ folders: [{ id: "f", items: [{}] }] }))!, /pasta/);
});

test("HTTP: GET/PUT /api/projects/:id/board (vazio, grava, relê, forma inválida, 404, 413, arquivado 409, limpar)", async () => {
  const dir = tmp("armes-board-");
  const { srv, call } = await server(dir);
  try {
    const p = (await call("POST", "/api/projects", { name: "Quadro", kind: "web" })).body;
    const empty = await call("GET", `/api/projects/${p.id}/board`);
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.body, { board: null, updatedAt: null, rev: 0 });

    const b1 = emptyBoard({ items: [note("it-1")] });
    const put = await call("PUT", `/api/projects/${p.id}/board`, { board: b1 });
    assert.equal(put.status, 200);
    assert.equal(put.body.ok, true);
    assert.equal(put.body.rev, 1);
    const again = await call("PUT", `/api/projects/${p.id}/board`, { board: emptyBoard({ items: [note("it-1"), note("it-2")] }) });
    assert.equal(again.body.rev, 2);
    const got = await call("GET", `/api/projects/${p.id}/board`);
    assert.equal(got.body.rev, 2);
    assert.deepEqual(got.body.board.items.map((i: any) => i.id), ["it-1", "it-2"]);

    // forma inválida não troca o que estava gravado
    const bad = await call("PUT", `/api/projects/${p.id}/board`, { board: { v: 1, items: "x" } });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /quadro inválido/);
    assert.equal((await call("PUT", `/api/projects/${p.id}/board`, {})).status, 400);
    assert.equal((await call("PUT", `/api/projects/${p.id}/board`, "{quebrado")).status, 400);
    assert.equal((await call("PUT", `/api/projects/${p.id}/board`, { board: b1 }, { "content-type": "text/plain" })).status, 415);
    assert.equal((await call("GET", `/api/projects/${p.id}/board`)).body.board.items.length, 2);

    // grande demais: 413 (o corpo passa de 5 MB)
    const huge = emptyBoard({ items: [{ ...note("big"), spec: { text: "x".repeat(5 * 1024 * 1024 + 10) } }] });
    assert.equal((await call("PUT", `/api/projects/${p.id}/board`, { board: huge })).status, 413);
    assert.equal((await call("GET", `/api/projects/${p.id}/board`)).body.rev, 2);

    assert.equal((await call("GET", `/api/projects/nao-existe/board`)).status, 404);
    assert.equal((await call("PUT", `/api/projects/nao-existe/board`, { board: b1 })).status, 404);
    assert.equal((await call("POST", `/api/projects/${p.id}/board`, { board: b1 })).status, 405);

    // arquivado: lê, mas não grava
    await call("DELETE", `/api/projects/${p.id}`);
    assert.equal((await call("GET", `/api/projects/${p.id}/board`)).status, 200);
    assert.equal((await call("PUT", `/api/projects/${p.id}/board`, { board: b1 })).status, 409);
    await call("PATCH", `/api/projects/${p.id}`, { archived: false });

    const cleared = await call("PUT", `/api/projects/${p.id}/board`, { board: null });
    assert.equal(cleared.status, 200);
    assert.equal((await call("GET", `/api/projects/${p.id}/board`)).body.board, null);
  } finally {
    await srv.close();
  }
});

test("HTTP: o quadro sobrevive a fechar e abrir o núcleo (mesmo banco)", async () => {
  const dir = tmp("armes-board-reopen-");
  let pid = "";
  {
    const { srv, call } = await server(dir);
    try {
      pid = (await call("POST", "/api/projects", { name: "Persiste", kind: "mobile" })).body.id;
      assert.equal((await call("PUT", `/api/projects/${pid}/board`, { board: emptyBoard({ items: [note("a")] }) })).status, 200);
    } finally {
      await srv.close();
    }
  }
  const { srv, call } = await server(dir);
  try {
    const got = await call("GET", `/api/projects/${pid}/board`);
    assert.deepEqual(got.body.board.items.map((i: any) => i.id), ["a"]);
  } finally {
    await srv.close();
  }
});

test("HTTP: GET /api/projects/:id/asset serve imagens da pasta do projeto (token, tipos, caminhos)", async () => {
  const dir = tmp("armes-asset-");
  const token = "t".repeat(40);
  const { srv, call } = await server(dir, { coreToken: token });
  const H = { "x-armes-token": token };
  try {
    const p = (await call("POST", "/api/projects", { name: "Imagens", kind: "web" }, H)).body;
    const pdir = srv.projects.dirOf({ slug: p.slug } as any);
    mkdirSync(join(pdir, "ref"), { recursive: true });
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    writeFileSync(join(pdir, "ref", "a.png"), png);
    writeFileSync(join(pdir, "ref", "b.svg"), "<svg/>");
    const ok = await fetch(`http://127.0.0.1:${srv.port}/api/projects/${p.id}/asset?path=ref/a.png&token=${token}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("content-type"), "image/png");
    assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(Buffer.from(await ok.arrayBuffer()), png);
    assert.equal((await call("GET", `/api/projects/${p.id}/asset?path=ref/a.png`)).status, 401);
    assert.equal((await call("GET", `/api/projects/${p.id}/asset?path=ref/b.svg`, undefined, H)).status, 415);
    assert.equal((await call("GET", `/api/projects/${p.id}/asset?path=../x.png`, undefined, H)).status, 403);
    assert.equal((await call("GET", `/api/projects/${p.id}/asset?path=ref/nada.png`, undefined, H)).status, 404);
    assert.equal((await call("GET", `/api/projects/nao/asset?path=ref/a.png`, undefined, H)).status, 404);
    // POST: imagem anexada a um cartão da descoberta vai para referencias/ (tipo pelos bytes) e volta pelo GET
    const up = await call("POST", `/api/projects/${p.id}/asset`, { nome: "Tela inicial.png", dados: png.toString("base64") }, H);
    assert.equal(up.status, 201);
    assert.equal(up.body.caminho, "referencias/Tela-inicial.png");
    assert.equal((await call("GET", `/api/projects/${p.id}/asset?path=${up.body.caminho}`, undefined, H)).status, 200);
    assert.equal((await call("POST", `/api/projects/${p.id}/asset`, { nome: "x.svg", dados: Buffer.from("<svg/>").toString("base64") }, H)).status, 415);
    assert.equal((await call("POST", `/api/projects/${p.id}/asset`, { nome: "x.png", dados: png.toString("base64") })).status, 401);
  } finally {
    await srv.close();
  }
});
