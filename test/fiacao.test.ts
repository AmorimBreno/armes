import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { ROOT } from "../src/core/config.js";
import { PROTOCOL_VERSION, TOOL_NAMES } from "../src/core/types.js";
import { startServer } from "../src/server/server.js";

const UI_APP_DIR = resolve(ROOT, "design", "catalogo", "components", "app");

test("Segurança Git: camada Git do usuário nunca aparece em TOOL_NAMES de agentes de IA", () => {
  for (const tool of TOOL_NAMES) {
    assert.ok(!/git|push|commit|merge|branch/i.test(tool), `ferramenta Git indevida em TOOL_NAMES: ${tool}`);
  }
});

test("UI-02: telas do app não expõem jargão interno ao usuário", () => {
  // Retira comentários JS antes de checar strings visíveis
  const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
  const proibidos = [/\bGATE\s+[PA]\b/, /\bG0\b/, /\bD1\b/, /\bD2\b/, /\bF0\b/];

  const uiFiles = ["app.js", "chat-view.js", "global-chat.js", "global-panel.js", "core-link.js", "git-view.js", "app-data.js", "settings-view.js", "agentes-view.js", "sidebar.js", "model-menu.js"];
  for (const f of uiFiles) {
    const raw = stripComments(readFileSync(join(UI_APP_DIR, f), "utf8"));
    for (const re of proibidos) {
      assert.ok(!re.test(raw), `jargão interno ${re} vazou em ${f}`);
    }
  }
});

test("CHEF-23: GET /api/versao retorna protocolo, versão e recursos ativos", async () => {
  const srv = await startServer({ port: 0, dbPath: ":memory:", mode: "demo" });
  try {
    const r = await fetch(`http://127.0.0.1:${srv.port}/api/versao`);
    assert.equal(r.status, 200);
    const body = (await r.json()) as any;
    assert.equal(body.ok, true);
    assert.equal(body.protocol, PROTOCOL_VERSION);
    assert.equal(typeof body.versao, "string");
    assert.ok(Array.isArray(body.recursos));
    for (const rec of ["multiplataforma", "custos", "git", "pendencias", "abrir-pasta", "reconhecimento", "niveis", "artefato-arquivo"]) {
      assert.ok(body.recursos.includes(rec), `recurso ausente em /api/versao: ${rec}`);
    }
  } finally {
    await srv.close();
  }
});
