# Armes

Armes é um harness de agentes de código: o programa que fica entre um modelo de linguagem e o seu projeto, e que decide o que o modelo vê, quais ferramentas ele pode usar, quando ele para e quanto custa. O objetivo é fazer o mesmo trabalho que o Claude Code faz, gastando menos e com liberdade para trocar de modelo (OpenRouter e outros).

Este README conta o que é o projeto, em que ele se apoia, o que já foi feito e medido, o que não funcionou e o que falta. Os números estão com o tamanho da amostra ao lado, porque quase todos vêm de poucas execuções.

## Os cinco níveis, para quem não programa

No app você conversa com o **Chefe**. Você pede o que quer. Ele faz, ou chama especialistas. Na caixa de texto você escolhe o **nível**: quanto cuidado aquele pedido recebe.

| Nível | Para quando | O que você ganha |
|---|---|---|
| **Baixo** | um ajuste pequeno ou uma dúvida | o Chefe faz sozinho e roda os testes do projeto |
| **Médio** (padrão) | o dia a dia | o Chefe pode pedir a até 2 ajudantes que leiam o projeto |
| **Alto** | quando um erro dá trabalho depois: login, dinheiro, dados | outro agente revisa o que foi feito, e o defeito grave volta para conserto |
| **Extra** | uma entrega com várias partes | antes de começar fica escrito o que precisa funcionar; depois cada item é testado, e as telas são usadas como uma pessoa usaria |
| **Máximo** | um trabalho grande | você lê e aprova o plano antes; a construção vai por etapas, com dois revisores |

No fim vem um **recibo**: o que foi feito, quanto custou e o que **não** foi conferido.

A partir do Alto há também **"Muitos itens iguais"**: a mesma leitura em cada item de uma lista. Ele testa 3, mostra o custo e pergunta se segue.

Você pode parar quando quiser. Se o app fechar no meio, o trabalho fica salvo e aparece o botão **Continuar**.

**Limite do mês.** O app para em **US$ 30 por mês** (dá para mudar em Configurações). Avisa aos 80%. Quando acaba, nada novo começa.

**O que pede a sua permissão:**

- usar a internet ou instalar pacotes pelo terminal;
- apagar, mover ou usar `git` e `npm` (no modo de permissão autônomo, só rede e instalação perguntam);
- rodar os testes do projeto para conferir o trabalho;
- ligar um programa de fora (servidor MCP) e usar as ferramentas dele que alteram algo;
- abrir um site que não veio de você nem de uma busca;
- começar a construir no Máximo (o cartão do plano) e seguir uma lista grande de itens.

A análise do terminal não vê tudo o que um script faz por dentro. Ela não é uma prisão para o programa (veja [`docs/PERMISSOES.md`](docs/PERMISSOES.md)).

**Ver sem gastar nada.** No terminal, na pasta do Armes:

```bash
npx tsx scripts/demo-navegador.ts 5190    # depois abra http://127.0.0.1:5190/
```

As respostas são simuladas e o custo é de mentira. A tela e os botões são os de verdade. No navegador não há captura de tela.

**Atenção:** nada disso foi testado com um modelo de verdade. O que falta conferir está em [`docs/NAO-CONFERIDO.md`](docs/NAO-CONFERIDO.md).

## O que é um harness

Um modelo de linguagem sozinho só recebe texto e devolve texto. Para ele editar código, alguém precisa:

1. montar o pedido (instruções, histórico da conversa, descrição das ferramentas);
2. chamar a API do modelo;
3. quando o modelo pede "rode este comando" ou "edite este arquivo", executar de verdade e devolver o resultado;
4. repetir até o modelo dizer que terminou, ou até algo mandar parar (limite de gasto, de tempo, de tentativas).

Esse conjunto é o harness. O Claude Code, o Pi e o Cursor são harnesses. Dois harnesses com o mesmo modelo podem dar resultados e custos muito diferentes, porque o que muda é o pedido que o modelo recebe, as ferramentas que ele tem, as regras de parada e o cuidado com o cache. É nisso que o Armes mexe.

## Objetivo

- Chegar perto do Claude Code em acerto, com custo menor por tarefa resolvida.
- Poder usar qualquer modelo (Opus, Sonnet, Haiku, DeepSeek, modelos locais) e escolher o modelo pela dificuldade do trabalho: o barato primeiro, o caro só quando precisa.
- Deixar o fluxo de trabalho explícito (plano, aprovação humana, implementação, revisão) em vez de escondido no prompt.
- Medir tudo: cada técnica entra se um teste mostrou ganho, e as que não ajudaram ficam registradas como não ajudaram.

## Base

- **Pi como biblioteca de baixo nível.** O Armes usa o pacote `@earendil-works/pi-ai` (versão 1.7.0, fixada). Ele cuida de falar com os provedores de modelo: catálogo de modelos, streaming, contagem de tokens e custo, marcação de cache (`cache_control`) e nível de raciocínio. O agente de código do Pi (`pi-coding-agent`, com laço, ferramentas e compactação de contexto) **não** é usado. O Pi aparece nas comparações como adversário, rodando a CLI dele.
- **O que é nosso:** o laço do agente (`src/agent/loop.ts`), as ferramentas e a política de permissões (`src/agent/`), o orquestrador **Commander** e o roteador de modelos (`src/commander/`), o motor de grafo de workflows em YAML com checkpoint em SQLite (`src/core/graph/`), as regras de parada (`src/core/guard.ts`), os provedores e a tabela de preços (`src/providers/`) e todo o bench de medição (`bench/`).
- **Interface:** existe uma tela Electron + React (`electron/`, `ui/`), mas ela está sendo feita em paralelo, em outra frente. Este README trata do núcleo.

## Estado atual em uma linha do tempo

| Data | O que aconteceu |
|---|---|
| 03/12/2026 | Primeiras etapas (T0 a T6): núcleo em TypeScript, Commander, grafo de workflow, permissões, provedores. PRs #1 a #6 na `main`. Medições do roteador (84 tarefas) e do bench difícil (96 execuções reais de Haiku, Sonnet e Opus). |
| 03/12 a 06/12 | Variantes v0 a v5 do agente: cache de prefixo estável, parada só depois de testar. Haiku no polyglot sobe de 83% para 100%. |
| 07/12 | Comparação com o Pi e o Claude Code no PC, via OpenRouter, nas 9 tarefas difíceis. Variantes v6 a v16 (raciocínio, descrições de ferramenta, prompts). Revisão crítica da avaliação: o problema estava no ambiente das ferramentas, não no prompt. |
| 07/12 | **v17** (ambiente igual ao do Claude Code): em 3 tarefas, de 7 acertos em 30 para 21 em 30. v18 e v19 testadas e sem ganho. Resiliência a falhas de API (P0). |
| 08/12 | A v17 vira a variante padrão do bench e a branch `base-harness` é enviada para a `main`. |

Os testes automáticos do núcleo passam (490 testes, `npm test`; em Windows alguns testes de parada de processo e um de velocidade das permissões são conhecidos por falhar).

### O que difere entre o bench e o app

O que foi medido é o agente do bench (`runLive`, em `src/agent/live.ts`) com a configuração v17. O nó de tarefa com ferramentas dentro do app (`toolTask` em `src/core/session.ts`) **já usa** o perfil v17 (`AGENT_PROFILE_V17` em `src/agent/profile.ts`: truncamento de 30.000 caracteres com spill em `.scratch/`, `verifyBeforeStop: 4`, descrições ricas com paridade — com `write_file` adaptada para o app em `tecnicas/ferramentas-app` —, bloco `<ambiente>` e prefixo estável). O que ainda difere do bench: o `defaultReasoning: "medium"` do perfil não é aplicado pelo app (o raciocínio vem do nível configurado em `armes.config.yaml`), `requireWrite` fica `false`, o limite padrão é 30 turnos (80 no bench) e o modelo `light` do app é `deepseek/deepseek-v4.1-flash`, enquanto os números abaixo foram medidos com Haiku 5.5. O roteador "barato primeiro" também não é chamado pelo app: o nível de cada passo vem do papel ou do YAML do workflow. Medir o app com os modelos reais configurados está planejado em [`docs/PLANO-FLUXO-DESENVOLVIMENTO.md`](docs/PLANO-FLUXO-DESENVOLVIMENTO.md).

## As técnicas, o que cada uma faz e o que mediu

Todos os números abaixo são com o Haiku 5.5, salvo quando dito. "Acerto" é a fração de execuções que passam nos testes ocultos da tarefa. O detalhe de cada versão está em `bench/vs-claude-code/RODADAS.md` e em `docs/`.

### Cache estável do prefixo
**O que é.** Os provedores cobram bem menos por texto que já viram no pedido anterior (cache), desde que o começo do pedido seja idêntico byte a byte. **O que faz.** O Armes guarda o histórico de forma que cada pedido começa com exatamente o pedido anterior, e não insere blocos que mudam a cada turno. **Resultado.** Em sessões reais, a parte lida do cache foi de 22% para 85% a 89%, e o custo por execução caiu de US$ 0,065 para US$ 0,045. O acerto não mudou. Um experimento que mostrava o orçamento restante a cada turno (v10) quebrou o cache e multiplicou o custo por 2,8 sem ganho de acerto.

### Não podar o histórico
**O que é.** Trocar resultados antigos de ferramentas por "[omitido]" para economizar tokens. **O que faz.** Parece economizar, mas reescreve o meio do histórico e invalida o cache. O Armes deixa isso desligado. **Resultado.** Em simulação, as variantes com poda custaram de 28% a 45% mais.

### Raciocínio médio por padrão
**O que é.** Parâmetro que faz o modelo "pensar" antes de responder. **O que faz.** O Haiku sem raciocínio entregava assim que o teste visível passava. **Resultado.** Nas 9 tarefas difíceis (n=27), de 57% para 74% de acerto, com custo +88% (o raciocínio conta como saída). Raciocínio `high` deu 85%, a um custo de US$ 0,029 por execução, o dobro; a diferença para o médio está dentro do ruído.

### Regras de uso nas descrições das ferramentas
**O que é.** Cada ferramenta (rodar comando, editar arquivo) tem um texto de descrição que o modelo lê. **O que faz.** O Armes põe ali as regras ("rode scripts de verificação próprios", "o trecho a editar precisa ser único no arquivo"), no lugar de colocá-las no prompt geral. **Resultado.** De 57% para 70% de acerto, com +10% de custo. Regras em prosa no prompt (4 tentativas: v7, v8, v13, v15) não saíram do ruído.

### Ambiente igual ao do Claude Code (v17)
**O que é.** O conjunto de condições em que as ferramentas rodam. **O que faz.** A revisão de 07/12 achou que o ambiente do Armes impedia o modelo de verificar o próprio trabalho: o comando de terminal morria aos 25 s, a saída era cortada em 3.000 caracteres, o prompt mandava usar `/tmp` mas a política proibia, o prompt não dizia o diretório atual, havia um bloco de "estado" com dados falsos e o `edit_file` corrompia trechos com `$&`. A v17 corrige isso sem acrescentar nenhuma frase ao prompt: comando de terminal com 120 s (até 600 s por parâmetro), saída até 30.000 caracteres com o restante salvo em arquivo, pasta `.scratch/` no lugar de `/tmp`, diretório atual no prompt, sem bloco de estado e edição que confere se o trecho é único. **Resultado.** Em h2, h6 e h9, de 7/30 (23%) para 21/30 (70%), p = 0,0006. É o maior ganho da série. O custo por execução subiu 60%, mas o custo por tarefa resolvida caiu de US$ 0,116 para US$ 0,062.

### Verificar antes de parar
**O que é.** O modelo costuma declarar que terminou cedo demais. **O que faz.** Quando ele tenta encerrar, o laço confere: se arquivos mudaram e nenhum teste rodou depois, se o último comando falhou (mesmo com código de saída 0, olhando a saída) ou se nada foi gravado, e devolve o turno ao modelo com uma mensagem. **Resultado.** Polyglot de 87% para 100% (n=60). Nas tarefas difíceis, o efeito é pequeno: a regra pega o erro grosseiro, não o sutil.

### Regras de parada
**O que é.** Limites de turnos, de dólares, de tempo ativo (o relógio pausa enquanto espera a sua aprovação) e detecção de falha idêntica repetida. **O que faz.** Impede o agente de gastar sem fim preso no mesmo erro. **Resultado.** Em cenário simulado "preso", de 30 turnos e US$ 0,070 para 7 turnos e US$ 0,023. Nas tarefas reais o agente usa 8 a 11 dos 80 turnos, então o limite raramente é o que decide.

### Permissões
**O que é.** Uma política que decide, para cada ferramenta e cada comando, se pode (allow), se pergunta (ask) ou se bloqueia (deny). **O que faz.** Resolve caminhos reais (links simbólicos não escapam), proíbe rede, privilégio e leitura de segredos, tira chaves de API do ambiente do processo e registra tudo em SQLite. **Resultado.** 134 de 134 casos adversariais barrados e 0 de 58 comandos legítimos bloqueados. **Não é um sandbox de sistema operacional.** Detalhes em `docs/PERMISSOES.md`.

### Roteador barato-primeiro e cascata
**O que é.** Em vez de adivinhar a dificuldade da tarefa, começa no modelo mais barato; um verificador confere o resultado e, se reprovar, a tarefa sobe para o modelo seguinte, levando o que já foi tentado. **O que faz.** Gasta com o modelo caro só quando o barato falha. **Resultado.** Em 31 tarefas (3 réplicas), 100% por US$ 0,065 por tarefa, contra 98,9% por US$ 0,87 sempre usando Opus. Só 28% das execuções do Sonnet e 7% das do Opus foram medidas de fato; o resto é estimado por monotonicidade. Classificar a dificuldade antes (por regras ou por um LLM) não discrimina: AUC de 0,50. Nas 9 difíceis, Haiku sozinho 89% por US$ 0,037; cascata com verificador forte 100% por US$ 0,142.

### Verificador
**O que é.** Quem decide se a resposta está certa. **O que faz.** Um juiz que lê só o texto aceita 2,1% de soluções erradas mas reprova 58% das certas, e isso encarece a cascata. Um verificador que gera um fuzzer (teste com entradas aleatórias, comparando com uma implementação de referência) aceita 2,1% de erradas e reprova 9,1% das certas. **Resultado.** O fuzz gerado melhora a qualidade, mas o custo de gerá-lo (US$ 0,25 por tarefa com Sonnet) fez a cascata sair mais cara que usar o Opus direto (US$ 0,685 contra US$ 0,589). Política proposta: gerar o fuzz só quando há risco.

### Grafo de workflow
**O que é.** O fluxo do trabalho descrito em YAML: nós de tarefa, decisão, paralelo, junção, laço, aprovação humana e subfluxo, com validação antes de rodar, estado tipado e retomada após reinício. **O que faz.** A ordem das etapas (planejar, pedir aprovação, implementar) fica na estrutura, não no prompt. Exemplos em `workflows/`; documentação em `docs/GRAFO.md`. **Resultado.** Implementado e testado, **sem medição** de ganho de qualidade ou custo contra um agente único.

### Multiagente
**O que é.** Dividir a tarefa em partes que executores com contexto limpo fazem em paralelo e depois juntar. **O que faz.** Em `src/commander/multi.ts`, o Commander divide, os executores rodam, a junção reúne e um verificador roda os testes. **Resultado.** Implementado, **sem medição de efeito**: as tarefas de teste (6 em `bench/multi`) o agente único já resolve 100%, então não separam as abordagens.

### Resiliência a falhas de API
**O que é.** Queda de rede e erros 5xx acontecem. **O que faz.** Classifica o erro (infraestrutura, conta, tarefa), repete o turno até 3 vezes com espera crescente, e para o lote inteiro quando acaba o crédito (402) em vez de repetir. O custo do turno que falhou é contado à parte. **Resultado.** Implementada e testada, sem medição de efeito no acerto. Falta: timeout de stream, checkpoint a cada turno e retomada no meio do nó.

## Resultados, com as ressalvas

Haiku 5.5, 9 tarefas difíceis, 3 réplicas por tarefa (n=27 por braço), via OpenRouter no PC:

| Braço | Acerto | Custo por execução |
|---|---|---|
| Armes v5 (antes do raciocínio e das descrições) | 57% | US$ 0,008 |
| Armes v12 (raciocínio médio + descrições) | 81% (22/27) | US$ 0,015 |
| Pi (CLI), raciocínio médio | 85% | US$ 0,032 |
| Claude Code | 100% (9/9, n=9, medido na nuvem) | cerca de US$ 0,03 pela tabela de preços (n=9) |

Nas 3 tarefas que separam os braços (h2 regex, h6 resolvedor de dependências, h9 mini SQL), 10 execuções por célula:

| Variante | Acerto em h2, h6 e h9 | Custo por tarefa resolvida |
|---|---|---|
| v12 | 7/30 (23%) | US$ 0,116 |
| **v17** | **21/30 (70%)** | **US$ 0,062** |
| v18 (v17 + parar só pelo resultado do teste) | 15/30 | US$ 0,085 |
| v19 (v17 + verificador independente no fim) | 20/28 | US$ 0,115 |

**Como ler isso:**

- As amostras são pequenas (3 a 30 execuções por célula) e os intervalos de confiança são largos. Armes v12 a 81% e Pi a 85% são empate estatístico. Só o salto da v17 (p = 0,0006) é claro.
- Só o Haiku 5.5 foi medido nas comparações. Com Sonnet e Opus, o que existe são as medições de 03/12 pelo Claude Code (CLI), em outro protocolo.
- O Claude Code foi medido na nuvem com n=9 e o Armes e o Pi no PC; a comparação não é a mais justa possível. Uma bateria com o mesmo modelo, raciocínio, prompt e máquina, em tamanhos rápido, médio e grande, está planejada.
- A v12 deste lote (7/30) foi pior que a v12 da rodada anterior nas mesmas tarefas (4/9), e o prompt das tarefas mudou entre os dois. Não confirmei se a v12 foi re-rodada com o prompt novo.
- O custo informado pela API fica até uns 50% acima do custo calculado pela tabela de preços, e a causa não foi explicada. As tabelas acima usam a tabela de preços.
- A v17 foi medida só em h2, h6 e h9. As outras seis difíceis já estavam no teto (12/12 com n=2).
- Meta do projeto: 90% nas 9 difíceis. **Não atingida.** O melhor do Armes foi 85% (v14, raciocínio alto, o dobro do custo). Das 9 tarefas, só h6 e h9 separam; as outras 7 estão no teto para a maioria dos braços.
- Os textos de oráculo e de fuzz que citam SQLite e RegExp são ajustes às 9 tarefas e não contam como prova de que o ganho vale para outras.
- A v18 e a v19 não superaram a v17. A v19 custa o dobro (US$ 0,082 por execução) e o verificador apontou divergência em 23 de 40 execuções, mas essas passaram 18 de 23, quase igual às que ele não apontou (13 de 16): ele não discrimina bem.

Dados e relatórios: `bench/vs-claude-code/` (código e `data/*.jsonl`), `bench/hard/RESULTADOS.md`, `bench/routing/RESULTADOS.md`, `bench/loop/RESULTADOS.md`, `docs/ARQUITETURA-REVISAO.md` (revisão crítica da avaliação) e `docs/PARIDADE.md` (25 recursos do Claude Code, 12 lacunas).

## Como escolher a variante

As variantes do agente do bench ficam em `bench/vs-claude-code/armes-config.ts`. A **v17 é a padrão** (`DEFAULT_VARIANT`); as anteriores, v0 a v19, continuam disponíveis para reproduzir medições. Exemplos:

```bash
# agente do Armes com a variante padrão (v17) em uma pasta de tarefa
tsx bench/vs-claude-code/armes-agent.ts --cwd DIR --model haiku --prompt-file PROMPT.md --provider openrouter

# outra variante, para comparar
tsx bench/vs-claude-code/armes-agent.ts ... --variant v12
```

No `run.mjs`, o braço `armesor:haiku` roda a v17; `armesor:haiku:v12` roda a v12.

## Próximos passos

1. Medir o app (`toolTask`, que já usa a v17 em `src/core/session.ts`) com os modelos reais configurados e fechar as divergências bench × app (ver [`docs/PLANO-FLUXO-DESENVOLVIMENTO.md`](docs/PLANO-FLUXO-DESENVOLVIMENTO.md)).
2. Comparação justa com o Claude Code e o Pi (mesmo modelo, raciocínio, prompt, contexto e máquina), em baterias rápida, média e grande, com agente único e multiagente, e tarefas novas para ver se o ganho generaliza.
3. Atacar h6 e h9, as duas tarefas que ainda falham.
4. Rodar o teste automaticamente depois de cada edição.
5. Resiliência P1: timeout de stream, checkpoint por turno, retomada no meio do nó.
6. Lacunas de produto em relação ao Claude Code (`docs/PARIDADE.md`): memória do projeto (`CLAUDE.md`), modo plano, hooks, MCP, voltar arquivos a um estado anterior, compactação de contexto no laço real.
7. Depois, as bancadas por tipo de projeto: web, mobile, hardware, brainstorming e arquitetura.

## Mapa do repositório

| Pasta | O que tem |
|---|---|
| `src/agent/` | laço do agente, ferramentas, permissões |
| `src/commander/` | roteador, cascata, multiagente |
| `src/core/` | sessão, grafo de workflow, regras de parada, log SQLite |
| `src/providers/` | provedores, fallback, preços |
| `workflows/` | exemplos de workflow em YAML |
| `bench/` | tarefas, runners e resultados medidos |
| `docs/` | documentação (índice em `docs/README.md`) |
| `electron/`, `ui/` | tela do app (em desenvolvimento em paralelo) |

## Como abrir o app (Windows, um clique)

Requisito: [Node.js](https://nodejs.org) 22.13 ou mais novo.

1. Dê dois cliques em **`Criar-atalho.cmd`** (só uma vez). Ele cria o atalho **Armes**, com ícone, na Área de Trabalho e no Menu Iniciar.
2. Daí em diante, abra o Armes pelo atalho. Não precisa de terminal nem de `npm run dev`.

Na primeira abertura (e depois de baixar uma versão nova do código) aparece uma janela por alguns minutos instalando e compilando; nas outras vezes o app abre direto. O que acontece por baixo:

- `Armes.vbs` é o que o atalho chama: abre o app **sem janela de terminal**. Se faltar instalar ou compilar algo, mostra o progresso numa janela e depois abre o app.
- `Armes.cmd` faz o mesmo com uma janela de terminal rápida; use se o `.vbs` for bloqueado.
- `scripts/launch.mjs` tem a lógica: instala (`npm install`) se faltar o Electron ou se o `package-lock.json` mudou, compila se o código é mais novo que o build, e abre o Electron. Também funciona em Mac/Linux: `node scripts/launch.mjs`.
- Erros do app ficam em `.armes/electron.log`.

O atalho aponta para esta pasta. Se você mover a pasta do Armes, rode `Criar-atalho.cmd` de novo.

### Pelo terminal (qualquer sistema)

```bash
npm install
npm run app          # compila e abre a tela Electron
```

O **modo demonstração** (`ARMES_MODE=demo`) simula as respostas (o provedor `faux` do pi-ai), mas todo o resto é real: Commander, workflow, aprovação, regras de parada, custo e log SQLite. No app de desktop sem chave e sem esse modo, o chat pede a chave.

### Windows: Smart App Control e a versão do Electron

O Electron está **fixado em 45.3.1** (sem `^`) de propósito. Na 45.6.0, o Smart App Control do Windows 11 bloqueou o módulo que extrai o Electron durante o `npm install`, e o app não abria; a 45.3.1 funciona. Não suba a versão sem testar no Windows com o Smart App Control ligado. Se algum dia o `npm install` falhar com "bloqueado" ou "blocked", confira se o `package.json` ainda tem `"electron": "45.3.1"`.

### Com modelos reais (OpenRouter)

Defina a chave **fora do repositório**, de um destes jeitos:

- Variável de ambiente do Windows (vale para o atalho): `setx OPENROUTER_API_KEY "sua-chave"`, depois feche e abra o Armes.
- Um arquivo `.env` na pasta do Armes com a linha `OPENROUTER_API_KEY=sua-chave` (o `.env` está no `.gitignore`; variáveis do sistema têm prioridade).
- No terminal: `export OPENROUTER_API_KEY=...` e `npm run app`.

Com a chave definida o modo muda sozinho para real (`ARMES_MODE=demo` força a simulação). Os modelos de cada nível ficam em [`armes.config.yaml`](armes.config.yaml); troque por qualquer id do OpenRouter.

### Outras formas

```bash
npm run cli -- "criar uma CLI de tarefas"   # terminal, pergunta antes de implementar (--yes aprova sozinho)
npm run serve                               # só o núcleo + UI em http://127.0.0.1:4317 (abre no navegador)
npm run ui:dev                              # Vite com hot reload (precisa do `serve` rodando)
npm test                                    # testes do núcleo (modo demo, sem rede)
```

Sobre o aviso do `node:sqlite`: ele ainda é experimental no Node 22 e imprime um aviso, que é esperado.
