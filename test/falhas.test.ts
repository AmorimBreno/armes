import assert from "node:assert/strict";
import { test } from "node:test";
import { explicarFalha, textoDaFalha } from "../src/core/falhas.js";
import { TETO_RESPOSTA, tetoDaResposta } from "../src/providers/pi.js";

// o erro real do OpenRouter (limite mensal da chave), como chegou ao chat
const KEY = "be2b3811b7e1576daff2fd762c3b73cd7bc0b764c02c55d86090163bf1b796e3";
const OR402 = `verificador-design falhou: openrouter: 402: {"message":"This request requires more credits, or fewer max_tokens. You requested up to 940028 tokens, but can only afford 768012. To increase, visit https://openrouter.ai/workspaces/default/keys/${KEY} and adjust the key's monthly limit","code":402,"metadata":{"limit_source":"openrouter_key_limit","remedy_hint":"Raise or remove this API key's usage limit","scope":"key_limit","manage_url":"https://openrouter.ai/workspaces/default/keys/${KEY}","provider_name":null}}`;

test("402 do OpenRouter por limite da chave: título, causa com números, ação e link", () => {
  const f = explicarFalha(OR402);
  assert.equal(f.tipo, "credito");
  assert.equal(f.agente, "verificador-design");
  assert.equal(f.provedor, "openrouter");
  assert.equal(f.status, 402);
  assert.equal(f.titulo, "A chave do OpenRouter chegou ao limite de gasto");
  assert.match(f.causa, /940\.028 tokens/);
  assert.match(f.causa, /768\.012/);
  assert.match(f.acao!, /limite mensal da chave/);
  assert.deepEqual(f.link, { rotulo: "Abrir a chave", url: `https://openrouter.ai/workspaces/default/keys/${KEY}` });
  assert.equal(f.bruto, OR402);
  assert.doesNotMatch(textoDaFalha(f), /[{}]/);
});

test("link fora do host do provedor é descartado", () => {
  const f = explicarFalha(`x falhou: openrouter: 402: {"error":{"message":"requires more credits","metadata":{"manage_url":"https://evil.example/keys"}}}`);
  assert.equal(f.tipo, "credito");
  assert.equal(f.link?.url, "https://openrouter.ai/settings/credits");
});

test("limites do Armes viram aviso legível", () => {
  assert.equal(explicarFalha("limite de 8 iterações").tipo, "limite-chamadas");
  assert.match(explicarFalha("limite de 8 iterações").causa, /8 chamadas/);
  assert.equal(explicarFalha("orçamento de US$ 0.50 esgotado").tipo, "orcamento");
  assert.match(explicarFalha("limite de 1800s de tempo ativo").causa, /30 min/);
  assert.equal(explicarFalha("3 saídas idênticas seguidas (sem progresso)").tipo, "repeticao");
});

test("erros comuns do provedor", () => {
  assert.equal(explicarFalha("implementador falhou: anthropic: 401: invalid x-api-key").tipo, "chave");
  assert.equal(explicarFalha("a falhou: openrouter: 429: Rate limit exceeded").tipo, "limite-taxa");
  assert.equal(explicarFalha("a falhou: openrouter: 404: No endpoints found for x/y").tipo, "modelo");
  assert.equal(explicarFalha("a falhou: openrouter: 503: overloaded").tipo, "rede");
  assert.equal(explicarFalha("ramo b falhou: a falhou: openrouter: fetch failed").tipo, "rede");
  const o = explicarFalha("algo estranho aconteceu");
  assert.equal(o.tipo, "outro");
  assert.equal(o.causa, "algo estranho aconteceu");
});

test("teto da resposta: 32 mil por padrão, o do perfil quando definido, nunca acima do modelo", () => {
  assert.equal(tetoDaResposta(1_000_000, undefined), TETO_RESPOSTA);
  assert.equal(tetoDaResposta(8_192, undefined), 8_192);
  assert.equal(tetoDaResposta(200_000, 64_000), 64_000);
  assert.equal(tetoDaResposta(undefined, undefined), TETO_RESPOSTA);
});
