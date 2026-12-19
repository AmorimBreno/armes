# Análise dos 3 artigos de docs/estudos

> **Nota (superado):** registro histórico de 2026-12-07. Recomendações aqui medidas como negativas ou contrariadas pelas medições do Armes — incluindo colocar descrições de ferramentas na mesma conta de prosa sem efeito (no bench elas deram +13 pontos), poda de histórico (+28% a +45% de custo), mostrar orçamento a cada turno (v10: 2,8× o custo), classificador prévio de dificuldade (AUC 0,50), verificador genérico v19 e juiz só textual (58% de falsos rejeites) — foram superadas pelas medições atuais e por [`docs/PLANO-FLUXO-DESENVOLVIMENTO.md`](PLANO-FLUXO-DESENVOLVIMENTO.md).

Data: 2026-12-07. Três agentes Opus (esforço alto) leram um artigo cada, só leitura. Os PDFs estão só no PC do Breno (`docs/estudos/`, sem commit). "Fato" = está no artigo; "inferência" = conclusão nossa. Os impactos e custos são estimativas dos agentes: nenhum artigo tem dados sobre Haiku nem sobre as 9 tarefas difíceis.

Meta: Armes a 90% nas 9 difíceis com Haiku (v12 = 81%; Pi 76%; Claude Code 100%). Uma tarefa vale ~11 pontos percentuais.

## Resumo por artigo

**1. "Harness Engineering: Anatomy, Architecture, and Evolution of Coding Agents"** (arXiv 2609.00006, jul/2026, 83 págs). Leitura do código-fonte de 11 harnesses (Claude Code, Codex, Gemini CLI, Vibe, OpenHands, Aider, Mini-SWE, Hermes, Pi, OpenCode, OpenClaw). Não roda benchmark. Achados: nenhum usa framework agêntico nem RAG com embeddings; 7 de 11 compactam contexto; skills (9/11) passaram MCP (8/11). Claude Code: prefixo estático em cache, leituras em paralelo (até 10) e escritas em série, agentes Explore/Plan/Verification, para em `end_turn` sem detector de travamento. Pi: loop de ~790 linhas, prompt de 30-40 linhas, sem limite de turnos nem verificação (delegada ao AGENTS.md). Hermes tem verify-on-stop. A análise do Claude Code é de um snapshot de março/2026.

**2. "Externalization in LLM Agents"** (arXiv 2604.08224, abr/2026, 54 págs). Revisão conceitual sobre memória, skills e protocolos. Sem experimentos nem números. Tese útil: o harness deve simplificar a decisão do modelo, não criar uma segunda; módulos disputam o mesmo orçamento de contexto (§7.1, §8.4); guias detalhados demais fazem o modelo perder a condição real de sucesso (§4.3.3). Dá uma taxonomia de falhas (§7.2): contexto errado, instrução de procedimento falha, chamada malformada.

**3. "Agentic Harness Engineering (AHE)"** (arXiv 2604.25850, 35 págs). Loop em que um agente edita o harness (7 tipos de componente, um commit por edição, manifesto com correções e regressões previstas). Terminal-Bench 2: 69,7% para 77,0% (GPT-5.4 high); SWE-bench-verified 75,6% vs 75,2% com 12% menos tokens. **Ganhos não se somam:** isolados somam +11,1 pp, juntos +7,3 pp (memória, middleware e prompt empurram para a mesma checagem de fechamento e gastam turnos em rechecagens). Só prompt regride (-2,3 pp); ferramenta +3,3, middleware +2,2, memória +5,6. Prever correções acerta ~5x o acaso, prever regressões só ~2x. Sem variância reportada.

## O que fazer, por impacto e custo de testar

Os três artigos convergem em uma explicação para o nosso problema: regras em prosa (prompt e descrições de ferramenta, como a v12) disputam atenção e não se somam; regras em código (bloqueio, verificação, aviso injetado) se somam melhor e custam menos tokens.

| # | Ação | Origem | Impacto | Custo |
|---|------|--------|---------|-------|
| 1 | **Diagnosticar antes de criar outra melhoria:** classificar cada falha da v12 nas 3 classes (contexto errado, orientação falha, chamada malformada) e comparar rodadas que passam e falham na mesma tarefa | A2 §7.2, A3 B.2 | alto | baixo |
| 2 | **Verify-on-stop:** se o turno editou código sem teste/build depois, a resposta final vira continuação com lembrete | A1 (Hermes) fato; uso no Haiku inferência | alto | baixo |
| 3 | **Regras críticas viram código:** bloquear edição sem leitura prévia, proteger entregável já verificado, erro estruturado com contexto, validar argumentos antes de executar | A1 p.24, A3 C.1.2, A2 §5.3.1 | alto | médio |
| 4 | **Lembrete injetado antes da próxima chamada do modelo**, não no fim do output da ferramenta (avisos no output foram ignorados no AHE; promover destravou 4 tarefas) | A3 C.2.4 | alto | baixo |
| 5 | **Protocolo de teste da não-aditividade:** cada mudança como variante isolada (v12+X) com manifesto (arquivo, padrão de falha, tarefas previstas, tarefas em risco); depois combinações; medir sempre por tarefa contra v12; k≥3 por tarefa; aceitar só sem regressão | A3 (inferência nossa para 9 tarefas) | alto | baixo |
| 6 | **Medir tokens fixos** que cada variante adiciona e testar combinações com orçamento fixo; auditar redundância (regra de fechamento no prompt + ferramenta + memória) | A2 §7.1, A3 §4.4.1 | alto | baixo-médio |
| 7 | **Teste/lint automático após cada edição**, erro anexado ao resultado (estilo Aider/OpenCode) | A1 | alto | médio |
| 8 | **Detectores no middleware** (validação rasa, validador próprio como proxy, mesmo erro repetido, timeouts repetidos), deduplicados e com teto por rollout | A3 C.2.3, A2 §6.2.4, A1 Hermes | médio-alto | médio |
| 9 | **Ablação fatorial da v12** (raciocínio medium, regras nas descrições, o resto) um a um e em pares, várias seeds | A2 §8.6 | alto | médio |
| 10 | **Prompt curto vs v12:** versão de 30-40 linhas só com orientações das ferramentas ativas (estilo Pi) | A1 + A3 (prompt sozinho regride) | médio | baixo |
| 11 | **Reescrever regras das descrições como heurísticas** ("tente X; se falhar, Y") com contraexemplos curtos | A2 §4.1.2, §4.3.1 | médio | baixo |
| 12 | **Rechecar timeout e step budget** junto com raciocínio medium; `timeout_ms` por chamada no shell com dica de recuperação | A3 §4.3, C.2.1 | médio | baixo |
| 13 | **Proteção contra resposta cortada** e compactar-e-tentar-de-novo (Pi); aviso de 3 chamadas idênticas | A1 | médio | baixo |
| 14 | **Debugger de trajetórias em camadas** (relatório por tarefa + overview, modelo forte analisa, Haiku executa) | A3 §3.2 | alto | médio |
| 15 | **Plano/estado persistente** com retrato curto reinjetado por N passos ou troca de fase | A2 §3.3, §8.1 | médio-alto | médio |
| 16 | **Compactação melhor:** fundir com resumo anterior, listas de arquivos lidos/modificados, reinjetar a tarefa original, restaurar arquivos quentes | A1 p.32-33 | médio (tarefas longas) | médio |
| 17 | **Subagente só para explorar** (só leitura, devolve resumo); implementação no principal. Multiagente custa ~15x tokens | A1 Rec.12 | médio (tokens) | baixo |
| 18 | **Prefixo estático e estável para cache**; leituras em paralelo, escritas em série; ferramentas sob demanda só acima de ~15 | A1 | economia/latência | baixo-médio |

Cuidados: (a) com 9 tarefas, 1 tarefa = ~11 pp, então ruído domina; separar 2-3 tarefas difíceis nunca analisadas para validar e testar também em outro modelo além do Haiku. (b) Proibir lógica específica de tarefa e engenharia reversa dos testes a partir dos traces (B.2 do AHE). (c) Item 4 e 2 podem interagir com o que a v12 já faz bem (regra colada ao ponto de ação): testar contra a v12, não no lugar dela.

## Ordem sugerida

Primeiro 1, 5 e 6 (baratos, dizem onde está o gargalo e por que não somam). Depois 2, 4, 12, 13 (código barato). Depois 3, 7, 8 (médio custo, alto impacto). 9, 10, 11, 14 em seguida. 15 a 18 só se a falha medida apontar para contexto longo ou custo.

## Descartar

- Loop de auto-evolução totalmente autônomo (AHE, 10 iterações, 96 rollouts): custo alto, +7 pp em 89 tarefas; com 9 tarefas superajusta. Usar o método manualmente.
- Memória longa com "lições" do bench: com 9 tarefas vira vazamento de respostas (inferência). Skills destiladas de trajetórias: mesmo risco.
- Playbooks só de prompt (ACE, TF-GRPO): pioraram na transferência e gastaram mais tokens.
- Token de override como escape de um bloqueio: virou brecha no AHE.
- Protocolos A2A/ACP/ANP/AG-UI etc., marketplaces, MDM, meta-harness, sandbox de SO, governança, event sourcing e árvore de sessões: não movem a nota (úteis só para UX/segurança depois).
- Memória adaptativa/hierárquica (MemGPT, GraphRAG, MemRL): as 9 tarefas são de uma sessão.
- RAG com embeddings e frameworks agênticos: nenhum dos 11 usa.
- Cascata fuzzy de edição em 9 estágios: só se falha de edição for medida; Haiku provavelmente vai bem com contrato exato.
- Imitação de identidade do Claude Code pelo Pi (só serve a OAuth), matriz de transportes por provedor (OpenRouter cobre), números de SWE-bench dos artigos (autodeclarados, não comparáveis), regras de contagem de palavras do Claude Code (só builds internas), hierarquia de restrições do apêndice B.3.2 do AHE (exemplo, não resultado).
