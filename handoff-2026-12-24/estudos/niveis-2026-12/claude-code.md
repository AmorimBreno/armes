# Claude Code hoje: esforço, ultracode, workflows, subagentes, equipes, plan mode e custo

Data da pesquisa: 24/12/2026. Somente leitura, sem chamadas pagas. O repositório não foi examinado nesta tarefa.
Chaves entre colchetes apontam para as URLs na seção "Fontes". "Fato" = lido na fonte. "Inferência" = conclusão minha.

## 0. O essencial

- No Claude Code, **esforço** e **orquestração** são eixos separados. Esforço (low a max) regula quanto o modelo pensa e gasta por resposta. **Ultracode** é um interruptor à parte que liga workflows com muitos subagentes; não é um nível [MC][WF].
- Desde a v2.1.284 (28/09/2026) o ultracode não força mais `xhigh` e fica ligado em qualquer esforço [CL]. Exceção: `claude --effort ultracode` liga os dois (`xhigh` + ultracode) [MC].
- Nenhuma página lida diz que subir o esforço muda quais agentes são chamados. A escala de agentes tem controles próprios (size guideline, ultracode, limites) [MC][WF][SA]. (A segunda frase é fato; "não muda" é inferência por ausência.)
- Nos dados da própria Anthropic, delegar a subagentes só compensou em dois casos; fora deles, um modelo sozinho com menos esforço foi melhor [OPT].

## 1. Níveis de esforço

### Suporte por modelo [MC][EF]

| Modelo | Níveis |
|---|---|
| Fable; Opus 4.7+; Sonnet 5+; Haiku 5.5 | low, medium, high, xhigh, max |
| Opus 4.6, Sonnet 4.6 | low, medium, high, max |

Nível não suportado cai para o maior suportado abaixo dele [MC]. No app desktop (builds 3P) `xhigh` aparece como **Extra** [DT]; o artigo de suporte o chama "Extra high (xhigh)" [SUP].

### Padrões

- Claude Code: `medium` em Fable 5.2, Opus 5.5+, Sonnet 5.5+, Haiku 5.5; `xhigh` no Opus 4.7; `high` nos demais [MC].
- API: `medium` em Opus 5.6, Opus 5.5, Sonnet 5.6, Haiku 5.5; `high` nos demais (inclui Sonnet 5.5 e Fable 5.2) [EF]. Ou seja, o padrão do produto e o da API divergem para Sonnet 5.5 e Fable 5.2.
- Modelos padrão: `opus` = Opus 5.6, `sonnet` = Sonnet 5.6, `haiku` = Haiku 5.5 na API Anthropic; o padrão de Pro/Max/Team/API é Opus 5.6 [MC].

### O que o esforço muda [EF]

- Afeta **todos** os tokens de saída: texto, chamadas de ferramenta, pensamento. É sinal de comportamento, não orçamento rígido.
- Esforço baixo: menos chamadas de ferramenta, operações combinadas, sem preâmbulo. Alto: mais chamadas, plano antes de agir, resumos detalhados.
- `low` é descrito como adequado para tarefas simples "such as subagents". `xhigh` para tarefas longas (mais de 30 min, orçamento de milhões de tokens). `max` sem limite de gasto.
- Sonnet 5.6 em `low` usa menos tokens mas confere menos o próprio trabalho; se `medium` não bastar, tentar `high` e `xhigh` antes de `max` [EF][PS56].
- Haiku 5.5 em `low` tem mais chance de pular busca, parar cedo ou pular verificação [EF].
- Os níveis não são equivalentes entre modelos: Opus 5.5 em `medium` igualou ou superou Opus 5 em `high` (teste interno) [PO55]; Opus 5.6 não pensa a mesma quantidade que 5.5 no mesmo nível [PO56].
- Guia de uso do Claude Code: low = trocas rápidas e mudanças pequenas; medium = trabalho do dia a dia com escopo claro; high = quando verificação importa (bugs); xhigh = raciocínio mais fundo a custo maior; max = problemas difíceis, pode pensar demais, testar antes [MC].

### Como é definido [MC][ST]

Ordem (primeiro que valer): `CLAUDE_CODE_EFFORT_LEVEL` > escolha na sessão (`/effort`, `/model`) > `--effort` > configuração salva (por modelo em `modelSettings`, ou `effortLevel`) > padrão do modelo.

- `effortLevel` aceita low a xhigh (não `max`, não `ultracode`). `max` vale só na sessão, salvo via variável de ambiente.
- `maxEffortLevel` e limites da organização impõem teto.
- `ultrathink` no prompt pede raciocínio mais fundo só naquele turno e, no terminal, VS Code e desktop, sobe o turno para `xhigh`.
- API: mudar o esforço no topo da requisição no meio da conversa invalida o cache; a troca por mensagem (`per-message effort`, beta) preserva [EF][PO55].

## 2. Ultracode

Fatos [MC][WF][SA]:

- Com ele ligado, o Claude planeja um **workflow dinâmico para cada tarefa substancial**; um pedido pode virar vários em sequência (entender, mudar, verificar). Cada pedido gasta mais tokens e demora mais.
- Liga com `/effort ultracode` (ou Tab no seletor), `--effort ultracode`, ou `"ultracode": true` em settings.
- Enquanto ligado: não há o aviso "Large workflow"; o limite de subagentes simultâneos não se aplica; em auto mode não se pede aprovação do primeiro workflow.
- Indisponível se workflows estiverem desligados ou o modelo não suportar `xhigh`.
- A palavra `ultracode` num prompt digitado pelo usuário dispara um workflow só para aquela tarefa, sem mudar o esforço (não vale para `-p`, tarefas agendadas, webhooks).
- Histórico: lançado em 28/05/2026 com os workflows, então definido como "xhigh + decidir quando usar workflow" [ANN]; separado em 28/09/2026 [CL].

## 3. Workflows dinâmicos [WF]

- Script JavaScript escrito pelo Claude, executado por um runtime; usa `agent()`, `pipeline()`, `parallel()`. Resultados intermediários ficam em variáveis do script, não no contexto do chat. `agent()` aceita `schema` para saída JSON.
- Limites: 16 agentes simultâneos por padrão (menos com pouca CPU; configurável de 1 a 256); 4.096 itens por chamada; **1.000 `agent()` por execução**; sem entrada do usuário no meio (para aprovação entre fases, um workflow por fase); o script não acessa arquivos nem shell diretamente.
- **Size guideline** (conselho, não teto): `unrestricted`; `small` < 5; `medium` < 10 (**padrão**; `small` no plano Pro); `large` < 50.
- Aviso "Large workflow" acima de **25 agentes** ou **1,5 milhão de tokens** projetados (a guideline escolhida substitui o 25). Não pausa nada.
- Modelo de cada agente: mesma ordem dos subagentes; sem indicação, usa o modelo da sessão. A doc recomenda pedir modelo menor para fases que não precisam do mais forte.
- Agente travado é reiniciado até 5 vezes; execução retomável na mesma sessão; pausa em limite de uso da assinatura.
- Cache: agentes com mesmo modelo/esforço/tipo/ferramentas compartilham prefixo; o runtime segura o fan-out até 5 s para o primeiro aquecer; TTL padrão de 5 min.
- Embutido: `/deep-research` (buscas em vários ângulos, conferência cruzada, votação por afirmação).
- Custo: sem número oficial; "meaningfully more tokens"; recomenda testar numa fatia pequena.
- Padrões de qualidade citados: agentes independentes tentando refutar achados; planos de vários ângulos [WF][ANN].

## 4. Subagentes [SA]

**Embutidos:** `Explore` (só leitura; hoje **herda o modelo do chat principal**; se o principal for Fable, usa Opus ou fica em Fable conforme a conexão), `Plan` (herda), `general-purpose` (herda). Explore e Plan não recebem CLAUDE.md nem git status. Para Explore barato, a doc manda definir um agente `Explore` próprio com `model: haiku`.

**Frontmatter:** `name`, `description`, `tools`, `disallowedTools`, `model` (sonnet/opus/haiku/fable/ID/inherit), `effort`, `maxTurns`, `permissionMode`, `skills`, `mcpServers`, `hooks`, `memory`, `isolation: worktree`, `background`, `omitClaudeMd`, `autoCompactWindow`.

**Modelo (ordem):** parâmetro da chamada > `model` da definição > `CLAUDE_CODE_SUBAGENT_MODEL` > modelo do pai. `..._FORCE=1` impõe um só.

**Esforço (ordem):** `CLAUDE_CODE_EFFORT_LEVEL` > parâmetro `effort` da chamada > `effort` da definição > o do agente que o criou (ou do turno) > `CLAUDE_CODE_SUBAGENT_EFFORT` > nível da sessão, **somente se o subagente usa o modelo principal**. Em outro modelo o nível da sessão não se aplica.

**Paralelismo:** em segundo plano por padrão; até **64 simultâneos** (32 com 4 GB ou menos; era 20 antes de 16/12/2026 [CL]); aninhamento até **3 camadas**; ultracode isento do limite.

**Contexto e custo:** cada um tem contexto e requisições próprios, que contam no mesmo limite de uso; descrições somadas acima de 15.000 tokens geram aviso. `maxTurns` devolve saída marcada como parcial.

**Quando usar (doc):** subagente para saída volumosa, restrição de ferramentas, trabalho autocontido. Conversa principal para ida e volta, fases que compartilham contexto (planejar, implementar, testar), mudança pontual, latência.

**Fork:** herda a conversa inteira, o modelo e o cache do pai; mais barato que um subagente novo quando precisaria do mesmo contexto.

## 5. Equipes de agentes [AT][CO]

- **Experimentais, desligadas por padrão** (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`); não criam colegas em `-p`/SDK.
- Um líder e colegas, cada um uma instância completa, com lista de tarefas compartilhada e caixa de mensagens. Sem times aninhados.
- Recomendação: 3 a 5 colegas, 5 a 6 tarefas cada; evitar dois editando o mesmo arquivo. Pior que sessão única/subagentes em trabalho sequencial ou com muitas dependências.
- Modelo: pedido no prompt > `model` da definição > variável de ambiente > modelo do líder. Colega no modelo do líder herda o esforço.
- Custo: cerca de **7x** os tokens de uma sessão comum quando os colegas rodam em plan mode [CO]. A doc de custo recomenda Sonnet para colegas.

## 6. Plan mode [PM][MC]

- Pesquisa e propõe antes de editar (Shift+Tab, `/plan`, `--permission-mode plan`). Edições pelas ferramentas de arquivo ficam em geral bloqueadas até a aprovação, mas comandos de shell podem alterar arquivos.
- Aprovação: seguir em auto/aceitar edições, aprovar editando manualmente, ou continuar planejando.
- `opusplan`: Opus no plan mode, Sonnet na execução.
- A doc de custo recomenda plan mode em tarefas complexas para evitar retrabalho [CO].

## 7. Verificação [CR][CRM]

- `/code-review low`: só achados de alta confiança; `medium` a `max`: cobertura mais ampla; `ultra`: revisão multiagente na nuvem. No terminal roda como subagente em segundo plano; `--fix` aplica.
- Abaixo de `max`, em Opus 5.5+ e Fable, esconde "nits" e bugs preexistentes.
- O serviço gerenciado de PR tem três níveis próprios: Quick, Standard, Deep.
- `/verify` roda o app para confirmar a mudança.

## 8. Custo

### Orientação oficial [CO]
- Média empresarial: **US$ 13 por desenvolvedor por dia ativo**; US$ 150 a 250 por mês; 90% abaixo de US$ 30 por dia ativo.
- Não há custo oficial por nível de esforço em dólares por dia.

### Preços por milhão de tokens [PR]

| Modelo | Entrada | Saída | Leitura de cache | Escrita 5 min |
|---|---|---|---|---|
| Opus 5.6 | 4,00 | 20,00 | 0,20 | 5,00 |
| Sonnet 5.6 | 2,00 | 10,00 | 0,10 | 2,50 |
| Haiku 5.5 (prompt até 100k) | 0,10 | 0,50 | 0,01 | 0,125 |
| Haiku 5.5 (acima de 100k) | 0,50 | 2,50 | 0,05 | 0,625 |

### Medições internas da Anthropic [OPT]
São da Anthropic, direcionais, e sobre modelos **5.5** (não há números 5.6 na parte lida).

Opus 5.5, subconjunto SWE-bench Pro:

| Esforço | Resolvidas | Custo por tarefa |
|---|---|---|
| low | 87,4% | US$ 0,11 |
| medium | 92,8% | US$ 0,21 |
| high | 95,3% | US$ 0,29 |
| xhigh | 96,7% (uma execução) | US$ 0,74 |

- Sonnet 5.5 `high`: 87,6% a US$ 0,11 por tarefa resolvida, equivalente a Opus 5.5 `low` (87,4%, US$ 0,12).
- Rodar tudo em `low` e repetir só as falhas em `high`: cerca de 97% a US$ 0,17, contra 95,3% a US$ 0,29. Exige sinal confiável de passou/falhou (testes).
- Orquestrador com subagentes compensou só em (a) trabalho maior que uma janela de contexto e (b) rotina com cauda de custo longa. Trabalho em cadeia ou que cabe num contexto: o modelo sozinho com menos esforço venceu.
- Busca de defeitos: Opus 5.5 + subagentes Sonnet 5.5: F1 0,831 a US$ 139; Opus sozinho `medium` 0,827 a US$ 200; `high` 0,850 a US$ 236.
- Benchmark interno de código: Opus 5.5 `medium` sozinho 72,1% a US$ 4,78; com subagentes Haiku 5.5 67,9% a US$ 3,27; Opus `low` sozinho 63,0% a US$ 1,84. Haiku como subagente ficou na reta entre `low` e `medium`.
- Advisor (Fable 5.1 sobre Opus 5.5): +1,7 ponto por cerca de 2,1x o custo, dentro do ruído.

### Multiagente em pesquisa (antigo, modelos Claude 4) [MA]
- Cerca de 15x os tokens de um chat; líder Opus + subagentes Sonnet superou um Opus sozinho em 90,2% num teste interno de pesquisa; código é menos paralelizável. Regras de escala: busca simples 1 agente; comparação 2 a 4; pesquisa complexa mais de 10.

## 9. Advisor: não usar como base
Depreciado; desliga em 05/01/2027 (assinaturas e Console) ou 20/01/2027 (demais), salvo variável de ambiente [ADV].

## 10. Implicações para os 5 níveis do Armes (inferência, a medir)

1. Manter dois eixos internos (esforço por agente; estratégia de orquestração) e tratar cada nível como um preset dos dois. "Ultracode" é melhor como interruptor separado, como no Claude Code.
2. O nível deve definir o **máximo permitido**; o Chefe decide se delega, pelo tamanho e pelo formato da tarefa. Cadeia única ou o que cabe num contexto: não delegar.
3. Definir modelo **e** esforço explicitamente por agente em cada preset; não depender de herança.
4. Não há custo oficial por nível. Como âncora (só Opus 5.5, um benchmark), em relação a `medium`: low ~0,5x, high ~1,4x, xhigh ~3,5x. `max` sem número. Multiagente: de "mais" até ~7x.

Rascunho de partida. Toda a tabela é hipótese minha; os multiplicadores da última coluna são palpites, exceto a base de esforço acima.

| Nível | Estratégia | Agentes | Chefe / subagentes | Paralelo | Verificação | Teto de agentes | Custo vs. medium |
|---|---|---|---|---|---|---|---|
| Low | Chefe faz tudo | nenhum | Sonnet 5.6 medium ou Opus 5.6 low | 1 | testes/typecheck | 0 | ~0,5x |
| Medium | Chefe faz; delega só leitura volumosa | explorador | Opus 5.6 medium / Haiku 5.5 medium | 2 | testes | 2 | 1x |
| High | Chefe implementa; revisão em contexto novo | + revisor (+ verificador de design se UI) | Opus 5.6 high / Sonnet 5.6 high | 3 | testes + 1 revisão | < 5 | 1,5 a 2x |
| Extra | Divide quando há partes independentes | + implementador, designer, produto conforme a tarefa | Opus 5.6 high / Sonnet 5.6 medium-high | 5 | revisão + verificador | < 10 | 2 a 4x |
| Max | Plano aprovado, fases, especialistas sob demanda | todos | Opus 5.6 xhigh / Sonnet 5.6 high, revisor Opus | 8 a 10 | adversarial + testes + design | < 25 | 4 a 8x |
| Ultracode (interruptor) | fluxo por código: entender, mudar, verificar | todos | xhigh / por fase | 16 | várias passagens | orçamento de tokens | 7x ou mais |

Tetos úteis copiados do Claude Code: guideline < 5 / < 10 / < 50; alerta em 25 agentes ou 1,5 M tokens; 16 simultâneos em workflow; `maxTurns` por agente; profundidade máxima (no Armes, 1 parece suficiente).

Outros cuidados: manter prompts do Haiku abaixo de 100k (preço sobe 5x); Haiku `low` pode pular verificação; se o usuário trocar o nível no meio da conversa, contar com perda de cache ou usar effort por mensagem; cache de subagente dura 5 min por padrão.

## 11. Não encontrado / limitações

- Custo oficial por nível de esforço no Claude Code; custo médio de ultracode/workflows; tokens médios por subagente.
- O texto interno que o ultracode injeta e a estratégia de orquestração que ele segue.
- Medições por esforço para Opus 5.6 e Sonnet 5.6; custo/qualidade de `max` no Opus 5.5 em código.
- Rótulos do seletor no desktop padrão (o "Extra" vem da doc do desktop 3P).
- Páginas lidas parcialmente: model-config (seções), optimizing (faltaram trechos), changelog (só dois trechos), permission-modes, settings-reference. Parte das leituras passa por um resumidor do WebFetch; números dessas partes ([OPT], [PM], [MA]) convêm ser conferidos na página antes de virarem decisão.

## 12. Instruções vistas em conteúdo de página

Várias páginas de code.claude.com e claude.com trazem um bloco `agent:` pedindo que agentes usem um endpoint de busca do próprio site. Ignorei. O resumidor do WebFetch chegou a tratar o meu próprio pedido como "instrução da página"; li o final bruto de sub-agents e não há tal instrução. Um resumo de busca datou a separação do ultracode em 04/11/2026; o changelog diz 28/09/2026, e usei o changelog.

## Fontes

- [MC] https://code.claude.com/docs/en/model-config
- [EF] https://platform.claude.com/docs/en/build-with-claude/effort
- [WF] https://code.claude.com/docs/en/workflows
- [SA] https://code.claude.com/docs/en/sub-agents
- [AT] https://code.claude.com/docs/en/agent-teams
- [CO] https://code.claude.com/docs/en/costs
- [PM] https://code.claude.com/docs/en/permission-modes
- [ST] https://code.claude.com/docs/en/settings-reference
- [CL] https://code.claude.com/docs/en/changelog
- [CR] https://code.claude.com/docs/en/code-review-local
- [CRM] https://code.claude.com/docs/en/code-review
- [ADV] https://code.claude.com/docs/en/advisor
- [PR] https://platform.claude.com/docs/en/about-claude/pricing
- [OPT] https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence
- [PO56] https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6
- [PO55] https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5
- [PS56] https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6
- [ANN] https://claude.com/resources/articles/introducing-dynamic-workflows-in-claude-code
- [MA] https://www.anthropic.com/engineering/multi-agent-research-system
- [DT] https://claude.com/docs/third-party/claude-desktop/models
- [SUP] https://support.claude.com/en/articles/8664678-change-the-model-effort-and-thinking-settings
