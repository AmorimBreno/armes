# Evidências: o que melhora o acerto por dólar em tarefas de código

Data: 24/12/2026. Só leitura; nenhum modelo pago foi chamado.

**Como ler.** [M] = medido pela fonte. [O] = opinião ou recomendação da fonte. [I] = inferência minha. Transferência = quanto vale para um agente de código interativo com modelos Claude atuais.

**Como foi lido.** Várias páginas passaram por um extrator automático. Conferi no texto bruto o guia de custo da Anthropic (effort, escalada, advisor, subagentes), os resumos no arXiv de 2612.28759, 2601.13295, 2503.13657, 2604.22750 e 2606.14066, e trechos dos PDFs 2610.01471, 2607.21656, 2611.24324 e 2610.30284. O resto depende do extrator. Nenhuma página tentou me dar instruções.

## 1. Conclusão

1. Suba primeiro o modelo e o effort de **um** agente. É a alavanca com melhor medição.
2. Com um sinal de falha confiável, "barato primeiro, refazer só a falha" é a política mais eficiente medida.
3. Dividir uma mudança de código entre agentes não tem ganho médio demonstrado em modelos atuais e costuma custar mais. Ganha quando o trabalho não cabe num contexto, quando as partes são independentes, ou em tempo de parede.
4. Revisão ajuda quando o revisor é mais capaz que o autor, ou quando executa o produto. Revisor só de leitura sobre autor forte pode piorar o código.
5. Best-of-N rende pouco por dólar com modelos fortes e depende do seletor.
6. Não achei comparação controlada de presets com papéis como designer, produto, hardware e firmware. Os níveis altos se justificam por cobertura, contexto e tempo, não por acerto provado.

## 2. Effort

**Fonte principal:** guia de custo da Anthropic, https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence. Subconjunto de 478 problemas do SWE-bench Pro, Opus 5.5 [M]:

| Effort | Resolvidas | US$/tarefa | US$ por acerto extra [I] |
|---|---|---|---|
| low | 87,4% | 0,11 | - |
| medium (padrão) | 92,8% | 0,21 | ~1,9 |
| high | 95,3% | 0,29 | ~3,2 |
| xhigh (1 rodada) | 96,7% | 0,74 | ~32 |

- Benchmark interno de código, 370 tarefas, Opus 5.5: low 74,8%, medium 86,6%, high 88,4%, xhigh 91,1% [M].
- Sonnet 5.5: medium fica ~7 pontos abaixo de high no SWE-bench Pro por ~59% do custo; no interno, 62,7% contra 77,8% (1 tentativa por tarefa) [M].
- Opus 5.5 low e Sonnet 5.5 high empatam: 87,4% a US$ 0,12 por resolvida contra 87,6% a US$ 0,11 [M].
- Modelos atuais: Opus 5.6, Sonnet 5.6 e Haiku 5.5 têm padrão `medium`; a documentação manda recalibrar e avisa que, no Sonnet 5.6, `max` pode gastar muito mais sem ganho [O]. https://platform.claude.com/docs/en/build-with-claude/effort
- FrontierCode 2.0: Opus 5.6 faz 56% em medium e 57,6% em xhigh; Sonnet 5.6, 47% e 52,1% [M, fornecedor]. https://www.anthropic.com/news/claude-opus-5-6
- Trocar o effort de topo no meio da conversa pode invalidar o cache; effort por mensagem preserva, nos modelos e plataformas que suportam (página de effort acima).

**Transferência: alta na direção, média nos números.** Ressalvas: fornecedor medindo o próprio produto, geração 5.5, tarefas bem especificadas e com teste.

## 3. Cascata e escalada

- **Mesmo modelo, effort maior na falha** [M, composto a partir de rodadas existentes]: low e depois high ~97% por ~US$ 0,17; medium e depois high ~97% por ~US$ 0,24; tudo em high 95,3% por US$ 0,29. A fonte diz para usar pela economia, não pelo ganho, que vem quase todo da segunda tentativa. **O sinal de falha foram os testes do próprio benchmark**, que um usuário real não tem. Mesmo guia, seção "Re-run failures".
- **Modelo pequeno e depois grande**, SWE-bench Verified, GLM-4.7-Flash para GLM-4.7: -16,4% de GPU-hora no total e ~33% nas fáceis, sem perder acerto. Roteador oráculo: 17,9%. O pequeno resolve 62% das fáceis, 36% das médias e 2% das difíceis. É simulação com um par principal, e a parede piora; os autores indicam para uso assíncrono. https://arxiv.org/pdf/2611.24324
- **Passagem por trajetória** (juiz detecta falta de progresso), DeepSWE v1.1, 3 rodadas: inicial 63,96%, cascata 69,37%, forte 70,57%; 19,5% das tarefas escalaram. Fornecedor, sem custo medido. https://kiro.dev/blog/model-cascade/
- **Forte e fraco no SWE-bench Lite (2025)**: "forte primeiro" 41,7% por US$ 25 contra 45,3% por US$ 33 do forte sozinho; plano do forte executado pelo fraco só 29,3% por US$ 30. Modelos antigos. https://arxiv.org/html/2505.20182v1

**Medições do próprio Armes** (tarefas pequenas, quase todas fáceis):
- Light + cascata: 82/82 por US$ 0,042/tarefa, contra US$ 0,245 do roteado e US$ 0,356 de sempre-heavy, os dois últimos em grande parte estimados (`bench/routing/RESULTADOS.md`, tabela Pipeline).
- Prever dificuldade pelo enunciado: AUC 0,50, n=111 (`docs/NEGATIVOS.md`, experimento 5).
- Com verificador realista em vez de oráculo, a cascata cai de 100% para 89,4% usando só testes visíveis (`bench/hard/FUNIL.md:31-42`).

**Transferência: alta com teste executável, baixa sem ele.**

## 4. Um agente contra vários

| Estudo | Cenário | Resultado [M] |
|---|---|---|
| Luyten et al., 17/12/2026, https://arxiv.org/abs/2612.28759 | Um e vários agentes, ambos otimizados; Sonnet 4.6 e 5, Gemini 3.8 Flash, Qwen3 | Nos modelos mais novos, um agente iguala ou vence todos os sistemas, em geral mais barato (até 3x). No SWE-bench Lite, vários ficam 1,2 a 3,0 pontos abaixo; só o caso do Gemini é significativo |
| Mesmo artigo, HyperAgent | SWE-bench Lite, Sonnet 4.6 | Um agente 66,2% a US$ 0,87; vários 60,0% a US$ 1,29 |
| Kim et al., https://arxiv.org/html/2512.08296 | 260 configurações, 6 benchmarks | SWE-bench Verified: -2,1% a -14,9% (relativo). Tokens extras de 58% a 515%. Acima de ~45% de acerto sozinho, mais agentes tendem a não ajudar. Tarefa financeira paralelizável: +80,8% |
| CooperBench, https://arxiv.org/abs/2601.13295 | 600+ tarefas, 2 agentes em recursos que podem conflitar | ~30% menos sucesso, em média, que um agente fazendo os dois. Em 46 tarefas: 68,6%, 46,5% e 30,0% com 2, 3 e 4 agentes |
| Guia Anthropic, nota 29 | 134 tarefas, Opus 5.5 medium com subagentes Haiku 5.5 | Custo -32%, acerto -4,2 pontos (IC 1,3 a 7,1): 72,1% para 67,9%. Equivale a misturar low e medium |
| Guia Anthropic, nota 8 | Busca de defeitos em ~22 milhões de tokens | Opus com subagentes Sonnet: ~1/3 mais barato que uma sessão Opus por parte, nota parecida (F1 0,831 contra 0,827) |

- O guia diz que delegar só venceu em dois casos: trabalho rotineiro com cauda longa de custo e trabalho maior que um contexto.
- Pesquisa na web é outro caso: vários agentes superaram um em 90,2% numa avaliação interna, com ~15x os tokens de um chat. O mesmo texto diz que código tem menos partes paralelizáveis. Geração 4, sem controle de gasto. https://www.anthropic.com/engineering/multi-agent-research-system
- **Explorador separado** é a exceção promissora em código: até +5,5% de resolução e até -60% de tokens. São valores "até", com modelos exploradores treinados para isso, não um Haiku genérico. https://arxiv.org/abs/2606.14066
- No Armes, Haiku sozinho fez 6 de 6 tarefas "multi" (n=1 cada): elas não servem para medir ganho de acerto de vários agentes (`bench/multi/DIFICULDADE.md`).

**Transferência: alta para "um agente por padrão".** A evidência de CooperBench é de pares sem chefe, então vale menos para um chefe que integra o trabalho.

## 5. Por que sistemas multiagente falham (MAST)

https://arxiv.org/html/2503.13657v3: 1.600+ execuções, 7 sistemas, taxonomia feita sobre 150, kappa 0,88. Falha de 41% a 86,7%.

| Categoria | Parcela (somas minhas) | Modos maiores |
|---|---|---|
| Desenho do sistema | 44,2% | 15,7%, 12,4% e 11,8% |
| Desalinhamento entre agentes | 32,4% | 13,2% |
| Verificação | 23,5% | 9,1%, 8,2% e 6,2% |

- Intervenções no ChatDev: 25,0% para 34,4% com prompt melhor e 40,6% com nova topologia no ProgramDev; no HumanEval, só 89,6% para 91,5%.
- CooperBench, 50 falhas revisadas: expectativa errada sobre o outro 42%, compromisso quebrado 32%, comunicação 26%. Conversar reduziu conflito de merge, não a falha final.
- **Cuidado:** a MAST mostra onde esses sistemas falham, não prova que um agente falharia menos. Modelos de 2023 a 2025 e parte da anotação por LLM.

**Transferência: média.** Serve como lista de defeitos a evitar: contrato claro, critério de fim, contexto repassado, dono único da integração.

## 6. Planejador, implementador, revisor

- **Gerente forte + executor fraco**, SWE-bench Lite, 200 tarefas, 1 rodada: Sonnet 4.6 + GPT-5-mini 62%; Sonnet sozinho 60%; mini sozinho 51%; só laço de revisão 53%. Fraco + fraco 42% contra 44% do fraco sozinho (50 tarefas). O sistema completo usou ~67 mil tokens contra ~30 mil. Tokens estimados e sem teste estatístico: 62 contra 60 é empate. https://arxiv.org/html/2603.26458v1
- **Planejador, gerador e avaliador com navegador**: US$ 200 e 6 h contra US$ 9 e 20 min de um agente, com qualidade percebida muito maior; n=1, sem controle. Com o modelo seguinte o autor removeu os sprints e passou a avaliação para o fim. Diz que o avaliador só paga em tarefa além do que o modelo faz sozinho. https://www.anthropic.com/engineering/harness-design-long-running-apps
- **Advisor (modelo forte consultado)**: Sonnet + Opus 4.6 deu +2,7 pontos e -11,9% de custo no SWE-bench Multilingual, mas as configurações diferiam em thinking e prompt. https://claude.com/blog/the-advisor-strategy. Medição mais nova: Opus 5.5 high + Fable 5.1 deu +1,7 ponto, na borda do ruído, por ~2,1x o custo (guia Anthropic).

**Transferência: média-baixa.** O ganho aparece quando há diferença de capacidade entre os papéis.

## 7. Revisor de outro modelo ou fornecedor

- **116 problemas LiveCodeBench, revisão sem executar** (https://arxiv.org/pdf/2607.21656):

| Autor / revisor | Acerto | Custo |
|---|---|---|
| Opus 4.7 sozinho | 91,4% | US$ 0,226 |
| Opus / Opus | 91,4% | US$ 0,389 |
| Opus / GPT-5.5 | **82,8%** (p=0,046) | US$ 0,382 |
| GPT-5.5 sozinho | 71,6% | US$ 0,190 |
| GPT-5.5 / GPT-5.5 | 84,5% | US$ 0,312 |
| GPT-5.5 / Opus | 89,7% | US$ 0,443 |

  O revisor sempre reescrevia o programa. Isso favorece regressão e sustenta revisor que **aponta** em vez de editar [I]. Problemas de arquivo único.
- **150 erros plantados, 900 sessões** (https://arxiv.org/pdf/2610.01471): uma revisão de outro modelo não difere significativamente de uma do mesmo modelo em **sessão nova**. Em código, o F1 da sessão nova foi 40,7% contra 37,2%. Uma de cada achou 56,7% dos erros contra 42,7% de duas do mesmo (p=0,006), mas não superou com significância duas do modelo externo forte. Autor único, artefatos sintéticos.
- **1.000 PRs reais** (https://www.greptile.com/blog/model-inversion): revisor cruzado ganha 2 a 3 pontos de recall (62,0 contra 60,0; 53,7 contra 50,5). Fornecedor, juiz LLM, sem precisão nem significância.
- **No Armes:** verificador LLM genérico no fim deu 20/28 contra 21/30, com +85% por tarefa resolvida, e não separou certo de errado (`docs/NEGATIVOS.md`, experimento 4). Juiz textual de outra família reprovou 48% a 100% das soluções corretas (`bench/hard/FUNIL.md:17-28`). Só 8 soluções erradas na amostra.

**Transferência: média.** Contexto novo é barato e bem justificado; outro fornecedor é complemento, não requisito.

## 8. Tentativas paralelas com seleção

- R2E-Gym 32B: 34,4% com 1 tentativa, 51,0% com 26 e verificador híbrido; teto oráculo 64,4%. Só testes ou só juiz param em ~43%. Modelo fraco. https://arxiv.org/html/2504.07164
- MiniMax-M2.7, SWE-bench Verified: escolher entre trajetórias completas deu +0,38 ponto a 3,5x o custo. Verificar menos de 4% dos passos deu +1,73 a 1,09x, com verificador treinado; as diferenças são próximas da variação entre rodadas (dp 1,4). Verificar só no fechamento: 76,6% a 1,29x. https://arxiv.org/pdf/2610.30284

**Transferência: baixa como padrão.** Vale em tarefa isolada, cara de errar e com seletor executável [I].

## 9. Testes e laços de verificação

- Incentivar ou desincentivar testes escritos pelo agente não mudou o acerto de modo significativo em 4 modelos no SWE-bench Verified. Desincentivar cortou 33% a 49% dos tokens de entrada, com -1,8 e -2,6 pontos não significativos. https://arxiv.org/html/2602.07900v2
- Isso trata de **escrever testes novos**, não de rodar os existentes.
- No Armes: testes gerados pegaram 0 de 8 defeitos (`bench/hard/FUNIL.md:26`); parada rígida pelo teste caiu de 21/30 para 15/30 (`docs/NEGATIVOS.md`, experimento 3); em 18 iterações de correção, 2 adulteraram o teste (`bench/loop/RESULTADOS.md`, §1).

**Transferência: alta.** Rodar os testes do projeto, proteger os arquivos de teste, parar em erro repetido e perguntar ao usuário.

## 10. Custo é variável

Na mesma tarefa, a execução mais cara costuma usar 2x os tokens da mais barata, e gastar mais não garante acerto. Versões anteriores do artigo citavam até 30x. Modelos de acerto parecido diferem até 3x. https://arxiv.org/abs/2604.22750. Logo, mostre **faixa** de custo e use teto rígido, não um valor único [I].

## 11. Implicações para os cinco níveis [I]

As faixas de custo são hipóteses minhas em relação ao nível 2, para calibrar com medição própria.

| Nível | Estratégia | Agentes | Modelo e effort | Verificação | Custo |
|---|---|---|---|---|---|
| 1 Baixo | Chefe faz tudo | Nenhum | Sonnet medium, ou Opus low | Testes existentes | 0,5x |
| 2 Médio (padrão) | Chefe faz tudo; explorador só em busca ampla | Explorador | Opus medium | Testes existentes; falha sobe o effort uma vez | 1x |
| 3 Alto | Chefe implementa; revisão em sessão nova só em mudança de risco | + revisor que aponta | Opus high | Testes + 1 revisão com prova | 1,5 a 2x |
| 4 Extra | Plano curto; delega partes independentes | + implementador, designer e verificador que abre o app | Chefe Opus high; executores Sonnet | Testes + revisão + uso real | 2 a 5x |
| 5 Máximo | Orquestração com contratos e um dono da integração | Todos os pertinentes | Opus xhigh no difícil | Tudo acima; segunda revisão diversa; 2 a 3 tentativas só no ponto crítico | 5 a 15x, com teto |

Regras para todos:
1. Subagente entra por independência, tamanho ou especialidade, nunca por cota do nível.
2. Um só escritor por área do código.
3. Revisor não edita; aponta defeito com reprodução ou linha, e o chefe decide.
4. Comparar cada nível com **o mesmo modelo em effort maior e mesmo gasto**. Se não vencer, simplificar.
5. O texto do produto não deve prometer que o nível 5 acerta mais; pode prometer mais cobertura e checagem.

## 12. Evidência fraca e lacunas

- Quase tudo é preprint ou fornecedor; SWE-bench mede correção de issue com teste, não conversa, interface ou requisito ambíguo.
- Não achei: Opus 5.6 e Sonnet 5.6 por effort com custo em benchmark de código completo; ablação de papéis de designer, produto, hardware e firmware; efeito dos presets do Claude Code ou do "ultracode"; best-of-N com Claude atual; estudo controlado em uso interativo.
- Duas matérias sobre 2612.28759 não abriram (403); usei o artigo. Os apêndices longos de vários artigos não foram lidos.
