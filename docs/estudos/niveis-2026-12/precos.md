# Preços, limites e effort dos modelos Claude (consulta em 2026-12-24)

Rótulos usados: **[oficial]** lido na documentação; **[medido]** benchmark publicado pelo fornecedor (não reproduzi); **[código]** lido no repositório, sem executar o app; **[inferência]** conclusão minha.

**Datas das páginas.** As páginas de preços, modelos, effort e rate limits não mostram data de publicação nem de atualização; um HEAD nelas devolveu só o `Date` do servidor (24/12/2026), sem `Last-Modified`. A referência datada são as release notes: Opus 5.6 e Sonnet 5.6 lançados em 21/12/2026, entradas mais recentes de 22/12/2026. Fable 5.2 em 09/11, Haiku 5.5 em 07/10, Sonnet 5.5 em 28/09, Opus 5.5 em 22/09. https://platform.claude.com/docs/en/release-notes/overview

## 1. Preços por milhão de tokens (US$) [oficial]

Fonte: https://platform.claude.com/docs/en/about-claude/pricing

| Modelo | Entrada | Escrita cache 5 min | Escrita cache 1 h | Leitura cache | Saída | Batch entrada / saída |
|---|---|---|---|---|---|---|
| Fable 5.2 | 8 | 10 | 16 | 0,20 (0,025x) | 40 | 4 / 20 |
| Opus 5.6 | 4 | 5 | 8 | 0,20 (0,05x) | 20 | 2 / 10 |
| Opus 5.5 | 4 | 5 | 8 | 0,20 | 20 | 2 / 10 |
| Sonnet 5.6 | 2 | 2,50 | 4 | 0,10 (0,05x) | 10 | 1 / 5 |
| Sonnet 5.5 | 2 | 2,50 | 4 | 0,10 | 10 | 1 / 5 |
| Haiku 5.5, prompt até 100K | 0,10 | 0,125 | 0,20 | 0,01 (0,1x) | 0,50 | 0,05 / 0,25 |
| Haiku 5.5, prompt acima de 100K | 0,50 | 0,625 | 1,00 | 0,05 | 2,50 | 0,25 / 1,25 |

- **Degrau do Haiku 5.5:** o tamanho do prompt soma toda a entrada, inclusive leituras e escritas de cache. Cada pedido é cobrado sozinho; acima de 100K o pedido inteiro paga o preço maior (5x). https://platform.claude.com/docs/en/about-claude/pricing
- Os demais modelos 4.6+ têm a janela de 1M a preço único. Mesma fonte.
- Modelos 4.7+ usam tokenizador que gera cerca de 30% mais tokens que os antigos. Mesma fonte.
- Sonnet 5.6 custa exatamente metade do Opus 5.6 em todas as colunas. [inferência aritmética]
- **Batch:** 50% de desconto, acumula com cache; até 100.000 pedidos ou 256 MB; maioria em menos de 1 h, expira em 24 h; aceita ferramentas de servidor; não aceita `stream` nem fast mode. https://platform.claude.com/docs/en/build-with-claude/batch-processing . Para laço de agente interativo não serve. [inferência]
- **Fast mode:** Opus 5.6/5.5 US$ 8/40, Fable 5.2 US$ 16/80. Para o Opus 5.6 a página diz que esse preço vale no Google Cloud gerido pela Anthropic. Não combina com Batch.
- **Residência de dados nos EUA** (`inference_geo: "us"`): 1,1x em tudo.

### Ferramentas de servidor [oficial]
- Web search: **US$ 10 por 1.000 buscas** (US$ 0,01 cada) mais os tokens dos resultados, que contam como entrada também nos turnos seguintes. Busca com erro não é cobrada. `max_uses` limita por turno. https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool
- Web fetch: sem taxa, só tokens (página média cerca de 2.500 tokens; página grande de docs cerca de 25.000). Há `max_content_tokens`.
- Code execution: grátis quando há web search/fetch de 2026-02-09 ou mais novo; sozinho, 1.550 h grátis por mês e depois US$ 0,05 por hora. https://platform.claude.com/docs/en/about-claude/pricing

## 2. Effort

Fonte: https://platform.claude.com/docs/en/build-with-claude/effort

Os seis modelos da tabela aceitam `low`, `medium`, `high`, `xhigh`, `max`.

| Modelo | Padrão na API | Padrão no Claude Code | Recomendação oficial |
|---|---|---|---|
| Fable 5.2 | high | medium | começar em high; max só para medir teto |
| Opus 5.6 | medium | medium | começar em medium; low onde a qualidade segura |
| Opus 5.5 | medium | medium | começar em medium |
| Sonnet 5.6 | medium | medium | medium; se faltar, high e xhigh antes de max |
| Sonnet 5.5 | **high** | medium | medium em código agêntico bem especificado |
| Haiku 5.5 | medium | medium | low para tarefas curtas; high para tarefas longas |

Padrões do Claude Code: https://code.claude.com/docs/en/model-config

- A documentação cita `low` como nível típico para subagentes. Effort é sinal de comportamento, não orçamento rígido; em nível baixo há menos chamadas de ferramenta. Mesma fonte de effort.
- Em Opus 5.6 e Sonnet 5.6 o thinking não pode ser desligado (400). Um nível não equivale ao mesmo nível do 5.5.
- **Mudar effort no meio da conversa:** o valor top-level pode invalidar o cache; o effort por mensagem preserva.

### Ultracode no Claude Code [oficial]
- Não é nível de effort. É uma chave que liga a orquestração por workflows no effort que a sessão estiver; `--effort ultracode` começa em `xhigh`. https://code.claude.com/docs/en/model-config e https://code.claude.com/docs/en/workflows
- Tetos de workflow: 16 agentes simultâneos por padrão (ajustável de 1 a 256), 1.000 chamadas `agent()` por execução, 4.096 itens por fan-out; aviso "Large workflow" acima de 25 agentes ou 1,5M tokens; tamanhos sugeridos small <5, medium <10 (padrão), large <50. https://code.claude.com/docs/en/workflows
- Subagentes comuns: 64 simultâneos (32 em máquina com até 4 GB), profundidade 3; ultracode fica isento do limite de simultâneos. https://code.claude.com/docs/en/sub-agents

## 3. Rate limits e paralelismo [oficial]

Fonte: https://platform.claude.com/docs/en/api/rate-limits (RPM / ITPM / OTPM por organização)

| Linha (balde próprio) | Start | Build | Scale |
|---|---|---|---|
| Fable 5.2 | 4.000 / 500K / 100K | 10.000 / 1,5M / 300K | 13.000 / 4M / 800K |
| Opus 5.6 + 5.5 (dividido) | 4.000 / 2M / 400K | 10.000 / 5M / 1M | 13.000 / 10M / 2M |
| Sonnet 5.6 + 5.5 (dividido) | 4.000 / 2M / 400K | 10.000 / 5M / 1M | 13.000 / 10M / 2M |
| Haiku 5.5 | 4.000 / 2M / 400K | 10.000 / 5M / 1M | 13.000 / 10M / 2M |

- Teto de gasto mensal: Start US$ 500, Build US$ 1.000, Scale US$ 200.000. Ao bater, 429 sem `retry-after`. Contas novas podem cair num tier "Evaluation" abaixo do Start.
- Leitura de cache **não** conta no ITPM; escrita e entrada não cacheada contam.
- **Ramp limit:** salto brusco de uso (rajada de segundos) pode dar 429 `ramp_limit_exceeded` mesmo abaixo do limite; vale por modelo. Relevante para disparar muitos subagentes de uma vez.
- **Cache em paralelo:** a entrada só existe depois que a primeira resposta começa; espere a primeira antes de disparar as outras. https://platform.claude.com/docs/en/build-with-claude/prompt-caching . O Claude Code segura os demais por até 5 s. https://code.claude.com/docs/en/workflows
- Cache é por modelo; subagente não lê o cache do pai (só um "fork" idêntico lê). TTL padrão de subagente é 5 min. https://code.claude.com/docs/en/prompt-caching
- Mínimo cacheável: 512 tokens nos seis modelos; TTL 5 min (padrão) ou 1 h; até 4 breakpoints. https://platform.claude.com/docs/en/build-with-claude/prompt-caching
- **Retenção:** Fable 5.2 e Opus 5.6 são "Covered Models" e exigem retenção de 30 dias (indisponíveis em ZDR sem exceção). Sonnet 5.6, Opus 5.5 e Haiku 5.5 não estão na lista. https://platform.claude.com/docs/en/manage-claude/api-and-data-retention
- Haiku 5.5 não tem fallback de recusa do lado do servidor. https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback

## 4. OpenRouter

IDs e preços lidos em `https://openrouter.ai/api/v1/models/<id>/endpoints` (US$/MTok; iguais aos da Anthropic):

| ID | Entrada / saída | Leitura / escrita 5 min / 1 h | Observação |
|---|---|---|---|
| `anthropic/claude-fable-5.2` | 8 / 40 | 0,20 / 10 / 16 | há endpoint fast (2x) |
| `anthropic/claude-opus-5.6` | 4 / 20 | 0,20 / 5 / 8 | a [página do modelo](https://openrouter.ai/anthropic/claude-opus-5.6) também lista rota Vertex na UE a 4,40 / 22 |
| `anthropic/claude-opus-5.5` | 4 / 20 | 0,20 / 5 / 8 | há endpoint fast (2x) |
| `anthropic/claude-sonnet-5.6` | 2 / 10 | 0,10 / 2,50 / 4 | |
| `anthropic/claude-sonnet-5.5` | 2 / 10 | 0,10 / 2,50 / 4 | |
| `anthropic/claude-haiku-5.5` | 0,10 / 0,50 (acima de 100K: 0,50 / 2,50) | 0,01 / 0,125 / 0,20 (acima: 0,05 / 0,625 / 1,00) | |

Contexto 1M, saída máxima 128K, `web_search` nativo 0,01 por busca.

- Sem markup na inferência; compra de créditos por cartão tem taxa de 5,5% (mínimo US$ 0,80). https://openrouter.ai/docs/faq
- Divergência: a página de cache do OpenRouter ainda diz leitura 0,1x para Claude; os dados por endpoint mostram 0,05x/0,025x. Usei os endpoints. https://openrouter.ai/docs/guides/best-practices/prompt-caching
- Cache: `session_id` mantém o mesmo provedor desde o primeiro pedido. Mesma fonte.
- **Paralelismo:** em algumas contas pré-pagas há um "orçamento em voo" compartilhado; a estimativa inclui `max_tokens` (até um teto) e pedidos simultâneos podem receber 402 antes de chegar ao provedor. https://openrouter.ai/docs/api_reference/limits
- `minimal` é enviado ao Claude como `low`. https://openrouter.ai/docs/guides/best-practices/reasoning-tokens
- Busca por outros motores: Exa US$ 0,007, Parallel 0,001 a 0,005, Perplexity 0,005, Firecrawl 0,005 + 0,0125 por resultado. https://openrouter.ai/docs/guides/features/server-tools/web-search

## 5. Medições da própria Anthropic úteis para os níveis [medido]

Fonte: https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence (medidas com 5.5/Fable, não com 5.6)

| Opus 5.5, subconjunto SWE-bench Pro | low | medium | high | xhigh |
|---|---|---|---|---|
| Resolvido | 87,4% | 92,8% | 95,3% | 96,7% (uma execução) |
| Custo por tarefa | US$ 0,11 | US$ 0,21 | US$ 0,29 | US$ 0,74 |
| Relativo a medium | 0,52x | 1x | 1,38x | 3,52x |

- Benchmark interno de código: Opus 5.5 medium sozinho 72,1% a US$ 4,78; com subagentes Haiku 5.5 67,9% a US$ 3,27 (32% mais barato, 4,2 pontos a menos); sozinho em low 63,0% a US$ 1,84. A delegação ficou na linha do que se obtém só baixando effort.
- Busca de defeitos maior que uma janela de contexto: Opus 5.5 + subagentes Sonnet 5.5 (até 25 por vez) marcou 0,831 por US$ 139, 31% mais barato que Opus sozinho em medium e com nota parecida; com subagentes Haiku, 0,677 por US$ 47. Fable 5.2 como orquestrador custou 19% mais que Opus para nota parecida.
- Conclusão da página: delegar só compensou em trabalho rotineiro com cauda longa de custo ou maior que uma janela de contexto; em cadeia dependente, um modelo só com menos effort ganhou.
- Advisor: +1,7 ponto por 2,1x o custo no benchmark de código.

## 6. O que o repositório faz hoje [código]

- Provedor padrão `openrouter` (`armes.config.yaml:5`); níveis: Opus 5.5 high, Sonnet 5.5 low, DeepSeek no leve (`armes.config.yaml:19-28`). Haiku só no perfil `anthropic` (`armes.config.yaml:46-49`).
- Tetos: execução US$ 0,50; bancada 0,50/1,50/3,00; chat 2,00 (`armes.config.yaml:94-113`).
- O chat só oferece `minimal, low, medium, high` (`src/conversa/conversa.ts:57`, `design/catalogo/components/app/model-menu.js:12`). Faltam `xhigh` e `max`.
- `src/providers/pricing.yaml:11-35`: tabela de 03/12; os valores 5.5/Haiku conferem com a página oficial; faltam Opus 5.6 e Sonnet 5.6.
- Apelidos do claude-cli apontam para 5.5 (`src/agent/claude-cli.ts:13`).
- O catálogo do pi-ai 1.7.0 (`package.json:25`) não tem os 5.6 (conferi carregando os provedores).
- Id desconhecido copia o primeiro modelo do catálogo com custo zero (`src/providers/pi.ts:231-237`); sem entrada na tabela, o custo sai `catalog` = 0 (`src/providers/pi.ts:247-250`). O laço com ferramentas usa esse valor direto (`src/core/llm.ts:229-239`); só o caminho sem ferramentas reestima (`src/core/llm.ts:194-199`). **[inferência, não testada]:** na rota Anthropic direta, um 5.6 configurado antes de atualizar a tabela contaria US$ 0 e o teto `maxUsd` não dispararia. No OpenRouter o custo vem do provedor.
- Modo demo cobra leitura de cache a 0,1x (`src/core/agent-driver.ts:34-36`); Opus/Sonnet 5.5/5.6 cobram 0,05x.

## 7. Custos ilustrativos [inferência, confiança baixa]

Volumes **presumidos** (não medidos) em tokens: A = subagente curto (5K entrada, 40K escrita, 200K leitura, 5K saída); B = execução média (10K, 120K, 1,5M, 30K); C = sessão longa (20K, 300K, 6M, 100K). Preços oficiais, cache de 5 min.

| Modelo | A | B | C |
|---|---|---|---|
| Fable 5.2 | 0,68 | 2,78 | 8,36 |
| Opus 5.6/5.5 | 0,36 | 1,54 | 4,78 |
| Sonnet 5.6/5.5 | 0,18 | 0,77 | 2,39 |
| Haiku 5.5 (pedidos até 100K) | 0,010 | 0,046 | 0,15 |
| Haiku 5.5 (pedidos acima de 100K) | 0,050 | 0,23 | 0,75 |

Composições de exemplo (tokens em effort medium):

| Nível | Composição presumida | US$ |
|---|---|---|
| low | 1 B Sonnet | 0,77 |
| medium | 1 B Opus + 2 A Haiku | 1,56 |
| high | 1 B Opus + 2 A Haiku + 1 B Sonnet + 1 A Sonnet | 2,51 |
| extra | 1 B Opus + 3 A Haiku + 3 B Sonnet + 1 B Opus (revisor) | 5,42 |
| max | 1 C Opus + 4 A Haiku + 5 B Sonnet + 2 B Opus | 11,75 |
| ultracode | 1 C Opus + 16 B Sonnet + 5 B Opus | 24,80 |

Se as razões de effort do Opus 5.5 se repetirem (não garantido), high multiplica por cerca de 1,4 e xhigh por cerca de 3,5.

## 8. Implicações para os níveis [inferência]

1. Effort é o primeiro botão; número de agentes é o segundo. Nos níveis baixos, um agente só.
2. low: orquestrador sozinho, Sonnet 5.6 low/medium (ou Opus 5.6 low, a avaliar em medição própria).
3. medium: orquestrador Opus 5.6 ou Sonnet 5.6 medium; no máximo um explorador Haiku 5.5 somente leitura, com contexto abaixo de 100K.
4. high: acrescenta implementador e revisor Sonnet 5.6 medium; paralelo só em trabalho independente; 2 a 3 simultâneos.
5. extra: Opus 5.6 high coordenando Sonnet 5.6 high; revisão e verificação em contexto novo; cerca de 5 simultâneos.
6. max: Opus 5.6 xhigh; `max` e Fable 5.2 como opções explícitas, não padrão (2x o preço, 100K OTPM no Start, retenção de 30 dias).
7. ultracode: tratar como chave de orquestração separada do effort, com teto próprio de agentes (ex.: 16 simultâneos, menos de 50 no total), orçamento em US$ e aviso.
8. Tetos atuais (US$ 0,50 e 2,00) cortariam os níveis altos; definir teto por nível, com folga de cerca de 2x sobre o custo medido.
9. Limites: até umas 16 chamadas simultâneas não devem esbarrar no tier Start de Opus/Sonnet/Haiku se os prefixos forem cacheados (não medido); escalonar a partida (primeira chamada, depois o resto) e respeitar `retry-after`. No OpenRouter, tratar 402 de orçamento em voo e baixar `max_tokens` dos subagentes.
10. Antes de ligar os níveis: incluir 5.6 na tabela de preços/pi-ai, adicionar `xhigh`/`max` ao seletor, corrigir o multiplicador de cache do demo.

## 9. Não encontrado e limitações

- Data de publicação/atualização das páginas de preços, modelos, effort, rate limits e do OpenRouter.
- Limites numéricos (RPM/TPM) do OpenRouter para modelos pagos; a doc diz que não há teto de plataforma, salvo limite temporário por modelo em contas novas.
- Rate limit específico da busca web da Anthropic (só aparece no Console).
- Medições de custo/qualidade com Opus 5.6 ou Sonnet 5.6 em orquestração ou por nível de effort.
- Parte das páginas longas foi lida via resumo do WebFetch ou truncada (prompt caching, release notes, optimizing, data retention lida por busca no arquivo).
- Nenhuma chamada paga nem benchmark foi executado; o repositório não foi alterado.

**Instruções em páginas:** duas páginas do code.claude.com (workflows e prompt caching) trazem um bloco "agent instructions" pedindo que agentes usem uma API de busca do site. Ignorei.
