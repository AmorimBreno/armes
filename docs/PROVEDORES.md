# Provedores e modelo por papel (T12)

> Desde 26/12/2026 o app não usa mais o Commander nem workflows: o chat pede o modelo do Chefe e o de cada especialista. O roteador ficou só no laboratório, em `bench/commander/`.

Estado em 2026-12-03. Código em `src/providers/`, configuração em `armes.config.yaml`, preços em `src/providers/pricing.yaml`.

## 1. Como funciona

- **Interface estreita** (`src/providers/types.ts`): `generate({system, prompt, model, reasoning, signal, onDelta}) -> {text, model, usage{input, output, cacheRead, cacheWrite, cacheWrite1h?, costUsd, costSource}}`. Toda diferença entre provedores fica atrás dela.
- **Perfis** em `armes.config.yaml`, um por provedor: `openrouter`, `anthropic` (API direta), `openai-compatible` (vLLM, LM Studio, qualquer `baseUrl`), `ollama` e `claude-cli`. Cada perfil tem modelo por nível (`heavy`, `medium`, `light`) e, opcionalmente, por papel (`planner`, `implementer`, `reviewer`, `verifier`, `commander`, `judge`).
- **Chaves só do ambiente**: o perfil guarda o *nome* da variável (`apiKeyEnv: ANTHROPIC_API_KEY`). A carga da config recusa campos com cara de chave (`apiKey`, `token`, `secret`, valores `sk-...`).
- **Cadeia com fallback** (`src/providers/chain.ts`): perfil principal (`provider`, ou `ARMES_PROVIDER` no ambiente) e depois `fallback`, em ordem.
- **`Llm`** (`src/core/llm.ts`) continua com a mesma API. Modo demo inalterado. Modo live usa a cadeia; o papel vem de `LlmCall.role` ou é inferido do nome do agente (`Planner` -> planner, `Commander-router` -> commander, `Implementer #2` -> implementer).

### Exemplo de configuração

```yaml
provider: anthropic            # perfil principal (ARMES_PROVIDER sobrescreve)
fallback: [claude-cli]         # tentado se o principal falhar por erro transitório, 429, chave ausente ou modelo indisponível
retry: { attempts: 3, baseMs: 1000, maxMs: 20000 }
roles: { reviewer: medium }    # papel -> nível, para todos os perfis

providers:
  anthropic:
    type: anthropic
    apiKeyEnv: ANTHROPIC_API_KEY
    cache: long                # none | short (5 min) | long (1 h)
    cacheBreakpoints: system   # system | system+prompt
    tiers:
      heavy:  { model: claude-opus-5-5, reasoning: high }
      medium: { model: claude-sonnet-5-5, reasoning: low }
      light:  { model: claude-haiku-5-5, reasoning: minimal }
    roles:
      judge: { model: claude-fable-5-2 }   # papel fixa um modelo
      verifier: { tier: light }            # papel troca o nível pedido
  claude-cli:
    type: claude-cli
    maxBudgetUsd: 0.5
    tiers: { heavy: { model: opus }, medium: { model: sonnet }, light: { model: haiku } }
  ollama:
    type: ollama
    baseUrl: http://localhost:11434/v1
    tiers: { heavy: { model: qwen3:32b }, medium: { model: qwen3:14b }, light: { model: qwen3:8b } }
```

O `armes.config.yaml` do repositório vem com `provider: openrouter`, `fallback: []` e `roles: {}`: o comportamento anterior não muda. Fallback e papel fixo são opt-in por dois motivos: trocar de provedor no meio de uma medição muda modelo e custo sem aviso, e fixar o nível de um papel desliga a escalada light-first do Commander para esse papel.

### Ordem de resolução papel + nível -> modelo

1. `providers.<perfil>.roles.<papel>.model`
2. `providers.<perfil>.roles.<papel>.tier` (troca o nível)
3. `roles.<papel>` (nível global)
4. o nível pedido pelo workflow ou pelo Commander.

Perfil sem `tiers` herda os `tiers` do topo. Perfil com `tiers` parcial não herda: se não houver modelo para o nível, a cadeia pula esse perfil.

### Modo demo x live

`ARMES_MODE` manda. Sem ele, o modo é live só quando o perfil principal exige chave e a chave está no ambiente (o comportamento antigo com `OPENROUTER_API_KEY`). Perfis sem chave (claude-cli, Ollama) pedem `ARMES_MODE=live` explícito, para não gastar a assinatura sem querer.

## 2. Erros, novas tentativas e fallback

| Tipo | Exemplo | Repete no mesmo perfil? | Passa ao próximo perfil? |
|---|---|---|---|
| `transient` | 5xx, 529 sobrecarga, rede, tempo esgotado | sim | sim |
| `rate_limit` | 429 | sim (respeita `retryAfterMs` quando houver) | sim |
| `auth` | chave ausente, 401/403 | não | sim |
| `unavailable` | modelo 404, executável `claude` ausente | não | sim |
| `unknown` | erro sem classificação | não | sim |
| `bad_request` | 400 | não | **não** (o próximo recusaria igual) |
| `refusal` | recusa de segurança | não | **não** |
| `budget` | `--max-budget-usd` estourado | não | **não** |

Espera entre tentativas: `baseMs * 2^(n-1)` com até 20% de variação, teto `maxMs`. O SDK do pi-ai roda com `maxRetries: 0` para que só a cadeia repita (sem multiplicar tentativas). Se o provedor já entregou texto parcial (`onDelta`) e falhou, a cadeia **não** repete nem passa adiante, para não duplicar texto na tela; o erro sobe. Interrupção (botão Parar) nunca repete. Custo de tentativa que falhou mas cobrou (ex.: orçamento da CLI) é somado ao custo final.

Erro de API nunca vira resposta do modelo: na CLI, o JSON de erro chega com `is_error: true` e **`subtype: "success"`**, com a mensagem de erro em `result` (medido). O Armes decide por `is_error`.

## 3. Custo

Ordem de verdade: **custo informado pelo provedor** (OpenRouter, claude-cli) > **tabela** `src/providers/pricing.yaml` > catálogo do pi-ai > estimativa (4 caracteres por token, marcada `estimated`).

- A tabela tem data de referência (`asOf: 2026-12-03`) e fonte. Sobrescreva no bloco `pricing` da config ou aponte outro arquivo em `ARMES_PRICING`. Chave: `<perfil ou tipo>/<modelo>`, com apelidos (`claude-cli/haiku -> anthropic/claude-haiku-5-5`) e curinga (`ollama/*` = 0).
- Separa escrita de cache de 5 min (1,25x a entrada) e de 1 h (2x) e aplica o preço de contexto longo do Haiku 5.5 (prompt > 100.000 tokens, contando leitura e escrita de cache), conforme `platform.claude.com/docs/en/about-claude/pricing.md`, lida em 2026-12-03.
- `src/agent/pricing.ts` deixou de ter valores fixos: lê os preços da tabela. (Ainda há preços fixos em `bench/loop/pricing.ts`, fora do escopo de T12.)
- `LlmResult.usage.input` passa a ser o **prompt inteiro** (sem cache + leitura + escrita de cache); o detalhe separado está em `LlmResult.tokens`, junto com `costSource` e as tentativas (`attempts`). Antes, no OpenRouter, os tokens de cache não apareciam.
- Custo da CLI é **equivalente em API** (`costBasis: "list"` no JSON): a assinatura não cobra por token.

## 4. Provedor claude-cli

Comando (prompt no stdin; system por `--system-prompt`, ou `--system-prompt-file` no Windows e acima de 32 mil caracteres):

```
claude -p --model <haiku|sonnet|opus> --output-format json --tools "" --system-prompt <system>
  --no-session-persistence --disable-slash-commands --strict-mcp-config --setting-sources "" --max-budget-usd <n>
```

Roda numa pasta temporária vazia, sem a variável `CLAUDECODE`. Sem streaming: o texto sai de uma vez por `onDelta`.

Campos confirmados na CLI 2.1.335 (amostras reais em `test/fixtures/claude-cli/`): `result`, `is_error`, `subtype` (`success`, `error_max_budget_usd`), `total_cost_usd`, `usage.{input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens, cache_creation.ephemeral_1h_input_tokens}`, `modelUsage[<modelo>].{inputTokens, outputTokens, cacheReadInputTokens, cacheCreationInputTokens, cacheCreationEphemeral1hInputTokens, costUSD, costBasis}`, `api_error_status`, `api_error_type`, `terminal_reason` (`completed`, `api_error`, `budget_exhausted`), `errors[]`, `num_turns`, `duration_ms`, `subagent_stats` (contagem de subagentes, útil para T18). Armadilhas medidas:

1. Erro de API: `is_error: true`, `subtype: "success"`, `api_error_status: 404`, mensagem em `result`, código de saída 1.
2. Estouro de orçamento: `subtype: "error_max_budget_usd"`, sem `result`, `usage` **zerado**, mas `modelUsage` e `total_cost_usd` trazem o gasto real (US$ 0,00087). O Armes soma `modelUsage` e registra o custo no erro.
3. **Sobrecarga de contexto da própria CLI**: mesmo com `--system-prompt`, `--tools ""` e `--setting-sources ""`, cada chamada leva ~4,2 a 5,7 mil tokens que não são do Armes (input real: 2 tokens; escrita de cache: 4.361). Nesta nuvem, uma sonda com Haiku mostrou o que entra: bloco "Environment" (pasta de trabalho, plataforma, data, regras do ambiente), lembretes de sistema e o índice da memória da equipe. Consequências: (a) o modelo "sabe" que está numa pasta e às vezes responde como agente ("não consegui ler a pasta", visto no teste do workflow); (b) contexto da conta vai junto em toda chamada; (c) a primeira chamada escreve ~4,3 mil tokens em cache de **1 h** (2x a entrada). `--bare` evitaria parte disso, mas só autentica com `ANTHROPIC_API_KEY` (não testado aqui: a nuvem usa login). **Ameaça à validade** para T18/T22: Armes via CLI não é o mesmo que Armes via API.
4. Cache entre chamadas funciona: a 2ª chamada igual leu 3.355 tokens do cache e reescreveu ~1.000 (parte dinâmica do contexto da CLI).

## 5. Anthropic direto e `cache_control`

O pi-ai 1.7.0 **suporta** o que a comparação justa precisa:

- `cacheRetention`: `none` (sem `cache_control`), `short` (`{type: "ephemeral"}`, 5 min), `long` (`{type: "ephemeral", ttl: "1h"}`). Exposto no perfil como `cache`.
- Pontos de cache automáticos: system prompt, última ferramenta e último bloco da última mensagem do usuário (até 4 pontos por pedido na API).
- `onPayload`: reescreve o corpo antes do envio. O Armes usa isso em `cacheBreakpoints: system` (tira o cache do prompt, que muda a cada chamada e pagaria escrita sem nunca ser lido).
- Uso devolvido com `cacheRead`, `cacheWrite` e `cacheWrite1h` separados; `usage.cost.totalFromProvider` diz se o custo veio do provedor.

Falta (documentado, não implementado): pontos de cache em blocos arbitrários de uma conversa de vários turnos. A interface `generate` é de um turno (system + prompt), então não há onde pôr um terceiro ponto; quando o agente multi-turno vier (T10/T16), basta passar `onPayload` com a regra desejada. O mínimo cacheável nos modelos 5.5 é 512 tokens: system menor que isso não entra no cache (doc de prompt caching lida em 2026-12-03). O beta de *message threads* do pi-ai só liga com `sessionId`, que o Armes não envia.

## 6. Medido de verdade x não verificado

| Item | Situação | Evidência |
|---|---|---|
| Campos do JSON da CLI (sucesso, cache, erro 404, orçamento) | **real** | 4 saídas gravadas em `test/fixtures/claude-cli/`, CLI 2.1.335, Haiku 5.5 |
| Tabela de preços reproduz `total_cost_usd` da CLI | **real** | 2 chamadas, diferença 0 (inclui escrita de 1 h a 2x) |
| `Llm` live com perfil claude-cli (2 papéis) | **real** | Planner e Implementer em Haiku, US$ 0,00116, papel e modelo resolvidos, custo do provedor |
| Workflow completo (plano, aprovação automática, implementação, resumo) via claude-cli | **real** | 3 chamadas Haiku, US$ 0,00490, status `done`, 20 s |
| `src/providers/smoke.ts` com claude-cli | **real** | 2 chamadas, 2ª lê 4.746 tokens de cache, US$ 0,00138 |
| Corpo enviado à Anthropic (`cache_control`, ttl 1h, sem cache no prompt, sem cache) | **simulado** | pi-ai real com HTTP falso (`test/providers-http.test.ts`) |
| 429 da Anthropic -> `rate_limit`; chave ausente -> `auth` sem rede | **simulado** | idem |
| Ollama/OpenAI-compatível (URL, papel system, custo 0) | **simulado** | idem; achou e corrigiu um defeito: servidor local sem chave falhava ("No API key") |
| Fallback, novas tentativas, espera exponencial | **simulado** | provedores falsos (`test/providers-fallback.test.ts`) |
| Anthropic direto com chave: `cache_read_input_tokens > 0` na 2ª chamada | **pendente no PC** | comando abaixo |
| OpenRouter com o novo código (custo informado, tokens de cache) | **pendente no PC** | comando abaixo |
| Ollama real | **pendente no PC** | comando abaixo, se houver Ollama instalado |
| Classificação de erro HTTP real do OpenRouter (formato da mensagem) | **não verificado** | só o formato da Anthropic foi visto (texto "429 {...}") |
| `--bare` para tirar o contexto extra da CLI | **não verificado [M]** | exige `ANTHROPIC_API_KEY` |

Testes: 32 novos em `test/providers-*.test.ts` (config, papel -> modelo, tabela de preços, JSON real da CLI, erro x resposta, fallback, HTTP falso, integração com `Llm`).

### Comandos pendentes para o PC (gasto real pequeno, com teto)

```bash
# Anthropic direto: 2 chamadas iguais; espera-se cacheRead > 0 na 2ª (teto US$ 0,05)
ANTHROPIC_API_KEY=... npx tsx src/providers/smoke.ts --provider anthropic --tier light --calls 2 --budget-usd 0.05

# OpenRouter: custo informado pelo provedor (costSource "provider")
OPENROUTER_API_KEY=... npx tsx src/providers/smoke.ts --provider openrouter --tier light --calls 2 --budget-usd 0.02

# Ollama local (custo 0)
npx tsx src/providers/smoke.ts --provider ollama --tier light --calls 1 --budget-usd 0

# Workflow completo pela API da Anthropic
ANTHROPIC_API_KEY=... ARMES_PROVIDER=anthropic ARMES_MODE=live npm run cli -- "criar uma função que soma dois números, com teste" --yes
```

No Windows, se `claude` for um atalho `.cmd` do npm, ponha o caminho do `claude.exe` em `providers.claude-cli.command`.

## 7. Gasto de API desta tarefa

Todas as chamadas reais foram ao Claude Code (assinatura; valores em equivalente de API, `costBasis: list`), modelo Haiku 5.5: 2 chamadas de amostra (US$ 0,00111), 1 estouro de orçamento proposital (US$ 0,00087), 2 erros de modelo inexistente (US$ 0), 2 chamadas pelo `Llm` (US$ 0,00116), 1 workflow completo (US$ 0,00490), 2 chamadas do `smoke.ts` (US$ 0,00138), 1 sonda de contexto (US$ 0,00168). **Total: US$ 0,0111.**
