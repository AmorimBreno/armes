import assert from "node:assert/strict";
import { test } from "node:test";
import { BANCADA_PADRAO, limitesDaBancada, loadConfig } from "../src/core/config.js";

const chat = { maxIterations: 8, maxUsd: 0.5, maxSeconds: 300, repeatWindow: 3 };

test("bancada: teto próprio de chamadas e de tempo, separado do chat", () => {
  const b = limitesDaBancada({ ...chat, bancada: { maxIterations: 45, maxSeconds: 900 } });
  assert.equal(b.maxIterations, 45);
  assert.equal(b.maxSeconds, 900);
  // orçamento e detector de repetição são os mesmos do chat
  assert.equal(b.maxUsd, 0.5);
  assert.equal(b.repeatWindow, 3);
});

test("bancada: sem o bloco stop.bancada, usa o padrão (nunca o teto de 8 do chat)", () => {
  const b = limitesDaBancada(chat);
  assert.equal(b.maxIterations, BANCADA_PADRAO.maxIterations);
  assert.equal(b.maxSeconds, BANCADA_PADRAO.maxSeconds);
  assert.ok(b.maxIterations > chat.maxIterations);
});

test("armes.config.yaml: chat com 8 chamadas, bancada com teto maior", () => {
  const cfg = loadConfig();
  assert.equal(cfg.stop.maxIterations, 8);
  assert.ok((cfg.stop.bancada?.maxIterations ?? 0) > cfg.stop.maxIterations);
  assert.ok((cfg.stop.bancada?.maxSeconds ?? 0) > cfg.stop.maxSeconds);
});
