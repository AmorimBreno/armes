# superpowers (obra/superpowers, v7.1.0): as skills, como são carregadas e o que levar ao Armes

Escopo: todas as 15 skills em `skills/*/` (SKILL.md e arquivos de apoio), `README.md`, `AGENTS.md`, `GEMINI.md`, `hooks/`, `index.js`, `.pi/extensions/superpowers.ts`, `.opencode/plugins/superpowers.js`, `docs/porting-to-a-new-harness.md`. Também li, porque explicam e medem as skills: `RELEASE-NOTES.md` (7.1.0 até 6.0), `docs/testing.md` e as especificações em `docs/superpowers/specs/` (reconstrução do brainstorming, SDD com custo estrito, revisão por tarefa, laço de correção, doutrina de instruções positivas). Os scripts só foram lidos, nunca executados.

Repositório clonado em `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/repos/superpowers` (commit `522986d`, "Release v7.1.0"). Os caminhos abaixo são relativos a ele, salvo quando começam por `armes:` (relativos a `C:/Users/breno/Projects/armes`).

Convenções: **[inferência]** marca o que deduzi e não está escrito. Citações literais ficam abaixo de 15 palavras; o resto é paráfrase.

---

## 1. Objetivo e público

O superpowers é uma **metodologia de desenvolvimento para agentes de código**, distribuída como uma biblioteca de skills em Markdown mais um "bootstrap" que obriga o agente a consultá-las. O README resume o efeito esperado: o agente não sai programando; primeiro pergunta o que você quer, mostra a especificação em pedaços legíveis, escreve um plano que um júnior sem contexto conseguiria seguir (TDD de verdade, YAGNI, DRY) e depois executa com subagentes, revisando cada tarefa, às vezes por horas sem sair do plano.

Público: quem usa agentes de código (Claude Code é o harness de referência; há portes para Codex, Cursor, Gemini CLI, Copilot CLI, OpenCode, Pi, Kimi, Antigravity, Hermes, Muse, Devin, Droid, Qwen, Grok). É mantido pela Prime Radiant (Jesse Vincent). O `AGENTS.md` deixa claro que o conteúdo das skills é tratado como **código que molda comportamento**, ajustado por evals, e que reescrever o texto sem evidência de eval é recusado.

A tese central, repetida em várias skills: o modelo é muito bom em construir e constrói aquilo que *acha* que o humano quer; essa crença é mais fina do que parece. O processo existe para (a) extrair a intenção real antes de construir, (b) congelar decisões num plano verificável, (c) executar com portões de evidência (teste que falha antes, verificação antes de declarar pronto, revisão independente) e (d) deixar registro do que o agente decidiu sozinho.

---

## 2. Como funciona: arquitetura, ciclo de vida, gatilhos

### 2.1 Três camadas (de `docs/porting-to-a-new-harness.md`, Parte 1)

1. **Skills, independentes de harness.** `skills/` é a fonte única. As skills descrevem *ações* ("despachar um subagente", "criar um todo", "ler um arquivo"), nunca o nome de uma ferramenta. Isso permite o mesmo texto rodar em qualquer harness.
2. **Mapa de ferramentas, por harness.** `skills/using-superpowers/references/<harness>-tools.md` e/ou embutido no injetor traduzem a ação na ferramenta real (ex.: no Pi, "despachar subagente" vira a ferramenta `subagent` do pacote opcional `pi-subagents`; sem ela, fazer em sequência na própria sessão e **nunca inventar uma chamada `Task`**).
3. **Bootstrap, por harness.** No início de toda sessão, o SKILL.md inteiro de `using-superpowers` entra no contexto, embrulhado em `<EXTREMELY_IMPORTANT>`, com o mapa de ferramentas. O guia diz que o bootstrap é a integração inteira: sem ele as skills ficam no disco e nunca disparam.

Duas regras do porte: skills nomeiam ações (não se edita o corpo de uma skill para caber num harness; a correção vai no mapa); e tudo chega pelo mecanismo de instalação do próprio harness, nunca editando arquivos de configuração do usuário.

### 2.2 Como o bootstrap é injetado (o que importa para o Armes)

- **Forma A, hook de shell** (`hooks/hooks.json`, `hooks/session-start`, `hooks/run-hook.cmd`): no Claude Code o evento `SessionStart` com matcher `startup|clear|compact` roda `session-start`, que lê `skills/using-superpowers/SKILL.md` só com builtins do shell (sem `cat`, `dirname` nem subshell: cada fork custa dezenas de ms no Git Bash, e o PATH pode vir quebrado), escapa para JSON e imprime **um único** campo conforme o harness (`hookSpecificOutput.additionalContext` no Claude Code, `additional_context` no Cursor, `additionalContext` no Copilot). Emitir dois campos injeta duas vezes, porque o Claude Code lê ambos sem deduplicar. O texto injetado é um preâmbulo curto ("You have superpowers"), o SKILL.md inteiro e a instrução de usar a ferramenta `Skill` para as demais.
- **Forma B, extensão em processo.** É a que interessa ao Armes, que usa a mesma família de biblioteca do Pi (`@earendil-works/pi-ai`). Em `.pi/extensions/superpowers.ts`:
  - escuta `session_start` e `session_compact` (rearma a injeção e fixa um `timestamp` estável);
  - no evento `context` (disparado a cada requisição ao provedor) insere **uma mensagem de papel `user`** com o bootstrap logo **depois** das mensagens de resumo de compactação; o resultado desse handler não vai para o histórico, então é preciso injetar em toda requisição;
  - guarda contra duplicata procurando um marcador próprio no conteúdo; guarda o texto em cache no módulo (lê o arquivo uma vez);
  - tira o frontmatter e acrescenta um mapa de ferramentas do Pi (`read`, `write`, `edit`, `bash`; subagente e lista de tarefas opcionais, senão `TODO.md`);
  - as skills são registradas pelo manifesto (`package.json`, campo `pi.skills`), e o modelo carrega uma skill **lendo o SKILL.md com `read`** (o Pi descobre skills, mas não tem ferramenta `Skill`).
- **Lições de cache documentadas** (relevantes à lição medida do Armes sobre cache): mensagem de usuário e não de sistema (mensagem de sistema repetida infla tokens, issue #750; várias mensagens de sistema quebram alguns modelos, #894); no Pi, desligar a injeção depois do primeiro prompt mudava a primeira mensagem da requisição e reescrevia o cache da conversa inteira (medido: 83% das transições do 1º para o 2º prompt reescrevendo o cache, v7.0.2); um `timestamp` novo a cada requisição também quebrava o cache (v7.1.0); no OpenCode 2 era preciso injetar também nas requisições de compactação e de geração, senão elas divergiam do prefixo em cache (#2391). Em todos os casos o princípio é o mesmo do Armes: **o prefixo tem de ser byte a byte estável**.
- **Subagentes não recebem o bootstrap.** `using-superpowers` abre com um bloco que manda o subagente despachado ignorar a skill; o plugin do OpenCode detecta sessão filha (`parentID`) e não injeta; no Hermes, filhos recebiam o bootstrap e alguns começavam carregando `using-superpowers` em vez de trabalhar (corrigido em 7.0.2).

### 2.3 Gatilhos

Cada skill tem `name` e `description` no frontmatter. A `description` diz **só quando usar** (começa com "Use when..."), nunca resume o fluxo. Motivo medido (`skills/writing-skills/references/discovery.md`): quando a descrição do SDD dizia "code review between tasks", o agente fazia uma revisão só, embora o fluxograma mandasse duas; com a descrição limitada ao gatilho, o agente leu o corpo e seguiu as duas. Ou seja, **a descrição vira atalho que o modelo segue no lugar do corpo**.

O bootstrap (`skills/using-superpowers/SKILL.md`, 3,2 KB) impõe a regra: se houver 1% de chance de uma skill se aplicar, invoque antes de qualquer resposta, inclusive perguntas de esclarecimento; anuncie "Using [skill] to [purpose]"; se a skill tem checklist, crie um todo por item. Prioridade: skills de processo (brainstorming, systematic-debugging) antes das de implementação. Instruções do usuário (CLAUDE.md, AGENTS.md, pedido direto) prevalecem sobre skills. Traz uma tabela de "Red Flags" com pensamentos que indicam racionalização ("é só uma pergunta simples", "deixa eu explorar o código primeiro", "eu lembro dessa skill").

### 2.4 Divulgação progressiva e compactação

- SKILL.md de cada skill tem teto de 20.000 bytes, imposto por `tests/skill-size/test-skill-size.sh`, porque o Claude Code, após compactar, reanexa cada skill cortada em 20.000 caracteres. Num caso relatado o SDD perdeu o limite de 5 rodadas e fez 18 rodadas de correção numa tarefa (v7.0.1).
- O material que só serve num passo vai para `references/` e o SKILL.md manda **lê-lo do disco naquele passo** ("leia `references/fix-loop.md` antes de toda rodada, mesmo que já tenha lido": a memória não sobrevive à compactação).
- Bootstrap com menos de 500 palavras (ele paga aluguel em toda sessão).
- Nada de `@caminho` entre skills (força a carga imediata e queima contexto); referência por nome com marcador **REQUIRED SUB-SKILL**.

---

## 3. Inventário do escopo

Formato: o que faz; gatilho (a `description`); como (passos, regras duras, formatos); perguntas; arquivos.

### 3.1 `using-superpowers` (bootstrap)
- **Gatilho:** início de qualquer conversa.
- **Como:** regra do 1%; anunciar a skill; todo por item de checklist; tabela de 12 racionalizações; prioridade processo > implementação; antes de entrar em modo plano, fazer brainstorming; adaptação por plataforma via `references/*-tools.md`.
- **Arquivos:** `SKILL.md`; `references/{claude-code,codex,pi,gemini,antigravity,hermes,muse}-tools.md`. O de Claude Code descreve uma opção para baratear o SDD: um orquestrador aninhado em modelo intermediário roda o plano inteiro um nível abaixo, e a sessão cara só repassa as listas "Rulings I made" e "Deferred minors" **verbatim** (medido em 6.4.1: cerca de metade do custo e do tempo; opcional).

### 3.2 `brainstorming` (reconstruído em 7.0, ajustado em 7.0.1, 7.0.2 e 7.1.0)
- **Gatilho:** antes de qualquer trabalho criativo (feature, componente, mudar comportamento, planejar algo novo, inclusive fora de software).
- **Como (7.1.0):**
  1. **Checagem privada:** o que eu sei sobre o que querem e por quê? Três saídas: (a) tudo o que importa está no pedido → faça e diga o que fez; (b) coisa nova e autônoma que cabe num arquivo, com defaults óbvios → construa e diga os defaults escolhidos; (c) falta algo não trivial → começa a conversa.
  2. **Olhar antes de perguntar:** em projeto existente ou com contexto dado (spec, plano, arquivos), ler até conseguir explicar como as partes funcionam hoje e o que a mudança tocaria. Nunca perguntar o que o projeto já responde nem reabrir o que já foi decidido.
  3. **Primeira mensagem (~200 palavras quando já disseram o que querem):** ecoar o pedido com as próprias palavras (o quê, para quem, por quê), somar o que achou no código e o que isso significa para o pedido, apontar restrições/conflitos/caminho mais barato (se derruba o pedido, isso vira a pergunta; se é limite, vira nota de uma linha e o escopo deles fica), fechar convidando correções. Se não disseram o porquê e ele é óbvio, escrever "Acho que..." como leitura corrigível; se não dá para saber, perguntar uma coisa. Depois, se resta algo aberto que muda o que se constrói, perguntar o que mais muda; quando as opções têm nome, esboçar cada uma com o que troca e qual você escolheria. Se nada está aberto, já fechar com o design curto e pedir aprovação.
  4. **Se o brainstorming disparou sozinho** (o usuário não pediu), depois da pergunta o agente acrescenta "Se eu desenhasse sozinho, faria..." com o design como o usuário o encontraria (tela, comando, regras; 200 a 300 palavras) e "se estiver certo, diga e eu sigo". Se o usuário pediu brainstorming, para na pergunta.
  5. **Conversa:** perguntar só quando a resposta muda o que se constrói e nada a responde; senão, declarar a decisão e o motivo como proposta corrigível. Passos de processo (onde salvar, como mostrar, olhar mais) são decisão do agente. **Uma pergunta por vez.** Enquanto não sabe o porquê: perguntas **abertas, sem exemplos de resposta** (menus guiam a pessoa para as suposições do agente). Depois do porquê: opções nomeadas com trade-off e recomendação. Perguntas socráticas, específicas e apoiadas na última resposta.
  6. **Território a cobrir (nunca lido como roteiro):** que tipo de coisa é e o que a torna especial; por que agora e o que é sucesso; objetivos, não-objetivos e **anti-objetivos** (o que seria fracasso mesmo funcionando); referências amadas/odiadas; estado atual; detalhes que importam.
  7. **Abordagens numa mensagem própria:** gerar várias, descartar as fracas (inclusive as que contrariam o porquê), esboçar 2 ou 3 com trade-offs e recomendar uma.
  8. **Playback em pedaços de 200 a 300 palavras** à medida que entende cada parte; o que o usuário disse entra como dele, o que o agente preencheu entra como proposta com motivo; cada pedaço termina perguntando o que está errado ou faltando.
  9. **Dimensionar o trabalho em voz alta:** mudança mostrada inteira (sem doc; a mudança é o design), mudança pequena (doc curto), projeto (doc completo). Se crescer no meio, subir de tamanho. Se são vários projetos independentes, ordenar e fazer um por vez.
  10. **Doc escrito:** intenção e porquê; objetivos, não-objetivos, anti-objetivos; restrições; abordagens (as 2 ou 3, trade-offs, qual escolheram, por quê); o que decidiram do "como"; o que fica para o construtor. Vai em `docs/superpowers/specs/AAAA-MM-DD-<tema>-design.md`, commitado **só por caminho** (`git commit -- "<path>"`, para não arrastar o que já estava em stage).
  11. **Checagem do construtor** (só para projeto): um subagente novo, com `builder-check-prompt.md`, faz o papel de um construtor talentoso do domínio que não pode falar com o autor, lê o doc e lista **só** as perguntas em que teria de chutar e o chute errado importaria, em ordem de importância, com o porquê. O agente separa em três pilhas: já respondida (vai para o doc), menor (decide sozinho e marca no doc como decisão sua), do usuário (só ele responde e muda o que se constrói). A pilha do usuário vai numa mensagem, a mais importante primeiro: **é a única rodada de perguntas que a checagem gera**. Depois entrega o doc com a lista das decisões que o agente tomou. Sem ferramenta de subagente, o próprio agente lê como construtor.
  12. **HARD-GATE:** nada é construído (código, scaffolding, dependências, projetos, skills de implementação) antes da aprovação do design. Exceções: o usuário dispensou as perguntas (a skill acaba ali; o agente só declara numa linha escolhas importantes de plataforma/linguagem e segue o fluxo normal) e um spike aceito (fica rotulado como descartável; aproveitar o que ele produziu é um pedido novo que volta ao portão). Depois do doc aprovado, a próxima skill é `writing-plans` e nenhuma outra.
- **Red Flags (racionalizações):** oferecer um menu do que talvez queiram (opções guiam: peça para descreverem); preencher defaults em silêncio (diga em voz alta, um default não ouvido não pode ser recusado); "talvez precisem de mais" (nota de uma linha e construa o pedido); "respondi as perguntas, vou escrever o doc" (antes, abordagens numa mensagem própria); explicar o processo (faça a pergunta); "disseram 'parece bom' para a ideia" (aprovação cobre o que foi mostrado; doc não escrito não está aprovado); "o spike funciona, vou continuar nele".
- **Companheiro visual** (`visual-companion.md`, `scripts/server.cjs`, etc.): aba de navegador com mockups e opções clicáveis; oferecido **na hora** em que ver ajuda mais que ler, numa mensagem só com a oferta; recusado, não se oferece de novo. Por pergunta: é visual (layout, comparação lado a lado) ou conceitual (escopo, trade-off)? Servidor com chave por sessão, sem dependências.
- **Arquivos:** `SKILL.md` (17,7 KB), `builder-check-prompt.md`, `visual-companion.md`, `scripts/*`.

### 3.3 `writing-plans`
- **Gatilho:** há spec ou requisitos de tarefa com vários passos, antes de mexer no código.
- **Leitor-alvo do plano:** um engenheiro capaz, que escreve código idiomático quando conhece a interface e o teste exatos e faz escolhas razoáveis onde o plano deixa aberto, mas não sabe o que **você decidiu**: arquivos, nomes e assinaturas, valores da spec, testes que provam cada tarefa.
- **Estrutura obrigatória do cabeçalho:** objetivo (uma frase), arquitetura (2 ou 3 frases), stack, **Spec** (caminho do doc de design; o plano argumenta a partir dele e viaja com ele), **Global Constraints** (requisitos do projeto todo, um por linha, com valores copiados da spec: pisos de versão, limites de dependência, regras de nome e texto, plataforma; valem para toda tarefa) e **Review Focus** (as 5 classes de entrada ou modos de falha que a spec implica mas nenhum teste de tarefa exercita e que mais provavelmente morderiam o usuário; para cada linha, adicionar o teste à tarefa dona do código).
- **Antes das tarefas:** mapa de arquivos e responsabilidades (unidades com fronteira clara, arquivos pequenos e focados, dividir por responsabilidade e não por camada, seguir os padrões existentes).
- **Tamanho da tarefa:** a menor unidade que tem o próprio ciclo de teste e vale o portão de um revisor novo. Configuração, scaffolding e documentação entram na tarefa cujo entregável precisa deles; dividir só onde um revisor poderia rejeitar uma e aprovar a vizinha. Cada tarefa termina num entregável testável sozinho.
- **Tamanho do passo:** uma ação com resultado checável (escrever o teste que falha; rodar e ver falhar; implementar o mínimo; rodar e ver passar; commit).
- **Formato da tarefa:** `Files` (criar/modificar/teste, com caminho exato, sem número de linha desde 7.1.0); **`Interfaces`** (Consumes: assinaturas exatas que vêm de tarefas anteriores; Produces: o que as próximas usam; o implementador só vê a própria tarefa e aprende os vizinhos por aqui); passos com checkbox. Passo de teste: nome e asserções em código com os valores da spec. Passo de código: assinatura exata, arquivo e valores fixados; o corpo só para algoritmo que assinatura e testes não determinam. Passo de verificação: comando e a saída que significa passou (`Expected:`).
- **Proporção:** "um plano mais longo que o código que descreve escreveu o código". Linhas que não decidem nada ("TBD", "tratar casos de borda", "validação adequada", tipo que nenhuma tarefa define) são a falha oposta.
- **Autorrevisão (checklist do próprio agente, sem subagente):** cobertura da spec (cada requisito tem tarefa?); varredura de passos (cada um permite exatamente uma coisa razoável); consistência de tipos e nomes entre tarefas (`clearLayers()` na 3 e `clearFullLayers()` na 7 é bug); Review Focus; proporção. Corrige na hora, sem re-revisar.
- **Entrega:** salva em `docs/superpowers/plans/AAAA-MM-DD-<feature>.md`, pede ao humano que **revise o plano** e escolha o executor (Subagent-driven: mais rigoroso, um contexto novo por tarefa e por revisão; Native: o agente faz tudo na sessão e um revisor novo, no modelo mais capaz, revisa o branch no fim; mais barato) com uma recomendação justificada pelo plano (acoplamento das interfaces, número de tarefas, custo de um erro).
- **Medido (v6.4.2):** a versão anterior escrevia o código inteiro no plano; alguns modelos de fronteira tentavam implementar o projeto durante o planejamento. A nova forma ("plano registra decisões, não é transcrição") levou um quarto do tempo e cerca de um terço dos tokens, e os planos executaram 9/9 contra sondas de defeito plantado em Sonnet 5, igual aos planos com código completo.

### 3.4 `subagent-driven-development` (SDD)
- **Gatilho:** executar plano com tarefas independentes na sessão atual.
- **Princípio:** subagente novo por tarefa, com contexto construído pelo controlador (nunca herda a sessão), revisão da tarefa (conformidade com a spec + qualidade) e uma revisão ampla do branch no fim.
- **Execução contínua:** não para entre tarefas para perguntar "posso continuar?". **Decisões, não paradas:** conflitos, ambiguidades, defeitos do plano e limites que pediria para passar são decididos pelo controlador, com a spec como autoridade e o plano como argumento; cada um vira linha no ledger `Ruling: <o que decidi> — <por quê> — <quanto custa se estiver errado>`. Só quatro coisas param: operação irreversível ou destrutiva, ação sensível de segurança, efeito fora do worktree que as normas mandam perguntar (merge, push, publicação), plano tão quebrado que todo caminho é chute. (Medido em 6.3.0: uma sessão ficou quase 9 horas parada numa pergunta que o controlador podia decidir.)
- **Setup:** worktree isolado; **guarda de branch** (`references/branch-guard.md`: se está em `main`/`master`, cria branch sem pedir; "implemente" não é consentimento para commitar na main; em 7.1.0, 21/21 execuções commitavam na main sem permissão, 0/21 depois); **workspace por plano** (`scripts/sdd-workspace PLAN` → `.superpowers/sdd/<plano>/`, ignorado pelo git) com o **ledger** `progress.md` cuja primeira linha identifica o plano. Motivação: controladores que perderam o lugar após compactação re-despacharam sequências inteiras já feitas, "a falha mais cara observada". Depois da compactação, confiar no ledger e no `git log`, não na lembrança. Ler o plano uma vez e a Spec; criar um todo por tarefa.
- **Pré-voo** (`references/preflight.md`): antes da Tarefa 1, uma **tabela** (não um veredito): uma linha por par de tarefas que compartilham arquivo ou interface (o que uma produz contra o que a outra consome, o que achou) e uma linha por tarefa (o próprio texto é coerente? testes contra código, arquivos criados contra tocados depois). Decidir cada conflito e registrar no ledger. "A varredura está limpa" sem as linhas não conta.
- **Escolha de modelo:** o menos potente que dá conta de cada papel; tarefas mecânicas (1 ou 2 arquivos, spec completa) no barato; integração no padrão; arquitetura e a **revisão final do branch** no mais capaz; revisões escaladas pelo tamanho/risco do diff; rodadas 4 e 5 do laço um nível acima. **Sempre explicitar o modelo** (omitido, herda o mais caro: numa execução, todos os 26 revisores foram no topo). **"Número de turnos vence preço do token":** os modelos mais baratos levam 2 a 3 vezes mais turnos em trabalho de vários passos e custam mais no total; piso intermediário para revisores e para implementadores que trabalham a partir de prosa; o mais barato só quando o plano contém o código completo (transcrição mais teste).
- **Laço por tarefa:**
  1. Registrar BASE (`git rev-parse HEAD`). Rodar `scripts/task-brief PLAN N`, que grava num arquivo o cabeçalho do plano (com Global Constraints) e o texto integral da tarefa. O despacho contém só: (1) uma linha de onde a tarefa se encaixa; (2) o caminho do brief ("leia primeiro, são seus requisitos, use os valores verbatim"); (3) interfaces e decisões de tarefas anteriores que o brief não conhece; (4) a sua resolução de ambiguidades notadas; (5) o caminho do arquivo de relatório e o contrato de relato. Valores exatos só no brief. Nunca fazer o subagente ler o plano inteiro. Nada de colar histórico ("estado após as Tarefas 1-3"): um despacho real teve 42 mil caracteres, 99% histórico colado.
  2. Implementador (`implementer-prompt.md`): pode perguntar antes e durante; implementa exatamente o especificado, TDD quando a tarefa manda, roda o teste focado enquanto itera e a suíte toda uma vez antes do commit; **não despacha subagentes** (nem ajudante, nem revisor: em sessões reais cada revisor criado pelo trabalhador duplicou a revisão que o controlador faria de qualquer jeito); escala quando a tarefa exige decisão de arquitetura, quando lê arquivo atrás de arquivo sem progresso ou quando não tem certeza ("trabalho ruim é pior que nenhum"). Autorrevisão (completude, qualidade, disciplina YAGNI, testes). Grava o relatório completo num arquivo (o que fez, testes e resultados, **evidência TDD**: comando e saída do RED e do GREEN, arquivos, autoachados, preocupações) e responde só em até 15 linhas: **Status** `DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT`, commits, resumo de uma linha dos testes, preocupações, caminho do relatório.
  3. Status diferente de DONE (`references/handling-reports.md`): preocupações de correção ou escopo antes da revisão; falta de contexto → fornecer e re-despachar; bloqueio → mais contexto, modelo mais capaz, quebrar a tarefa, ou decidir a correção do plano e registrar. Nunca repetir com o mesmo modelo sem mudar nada.
  4. Revisão: `scripts/review-package PLAN BASE HEAD` grava num arquivo a lista de commits (mensagem completa), o `--stat` e o diff com 10 linhas de contexto, **sem passar pelo contexto do controlador**; checa que HEAD descende de BASE e que o intervalo não está vazio (um implementador que commitou no branch errado não gera "revisão limpa de nada"). O revisor recebe três caminhos (brief, relatório, pacote) e as Global Constraints copiadas verbatim como lente.
  5. Revisor da tarefa (`task-reviewer-prompt.md`): lê o pacote **uma vez** (as linhas de contexto são os arquivos alterados; só abre um arquivo se um trecho estiver cortado e diz isso); não varre o código; fora do diff, só para um risco concreto que ele nomeia (uma checagem por risco; mudança de contrato, ordem de lock ou estado compartilhado justificam olhar os chamadores); somente leitura; não despacha subagentes; **não confia no relatório** (justificativas de projeto como "deixei por YAGNI" são o implementador dando nota ao próprio trabalho e não rebaixam achados); **não roda a suíte de novo** (só um teste focado quando a leitura levanta uma dúvida específica; avisos e ruído na saída de teste relatada são achados; evidência ilegível se relê, não se regenera). Parte 1, conformidade: faltando, extra, mal entendido; em lote, cada arquivo listado precisa ter seu trecho no diff; o que não dá para verificar pelo diff vira item **⚠️**. Parte 2, qualidade: separação, erros, DRY sem abstração prematura, bordas, testes que verificam comportamento real e não mocks, estrutura e tamanho dos arquivos que a mudança criou. Cada achado com `arquivo:linha`; o relatório começa direto pelo veredito, sem preâmbulo. Calibração: **Important** = a tarefa não é confiável até corrigir (comportamento errado ou frágil, requisito perdido, dano de manutenção que bloquearia um merge: duplicação literal, erro engolido, teste que não afirma nada); cobertura mais ampla e polimento são Minor; algo que o plano manda mas a rubrica chama de defeito é achado **Important marcado "plan-mandated"** (o humano decide). Formato: conformidade ✅/❌ e ⚠️, pontos fortes, Critical/Important/Minor, "Task quality: Approved | Needs fixes".
  6. O controlador **não pode pré-julgar**: se o prompt que está escrevendo contém "não aponte", "no máximo Minor" ou "o plano escolheu", pare (era para se poupar de um laço). Itens ⚠️ são resolvidos pelo controlador antes de fechar a tarefa (`references/cannot-verify.md`).
  7. **Laço de correção** (`references/fix-loop.md`, relido antes de toda rodada): Minor vai para o ledger como `minor (deferred)` e nunca entra no laço; achado plan-mandated é decidido pelo controlador com ruling. Até 5 rodadas: 1 a 3 **retomam o implementador original** (contexto intacto) com os achados verbatim; 4 e 5 despacham um implementador novo num modelo mais capaz ("um implementador anterior tentou N vezes; agora é seu"). Cada rodada: corrige, roda os testes que cobrem a mudança, anexa relatório de correção; o controlador confere que o relatório tem testes, comando e saída antes de re-revisar. **Re-revisão escopada** (`re-review-prompt.md`): só os achados (ADDRESSED / NOT ADDRESSED com evidência; "tentou" não é resolvido) e o diff da correção; achados fora dele vão para "Out-of-Scope Observations", não estendem o laço. Ledger por rodada. Nunca corrigir no controlador. **Disjuntor** na 5ª: o controlador adjudica cada achado aberto (revisor errado ou contestável → estaciona com ruling; real mas nada depende → estaciona; real e estrutural → decide a menor mudança que destrava e carrega para a próxima tarefa). Adjudicar antes do teto é pré-julgamento com outro nome.
  8. Completar: linha `Task N: complete (commits a..b, review clean | K parked)`; nunca avançar com Critical/Important abertos sem estacionar.
- **Lote** (`references/batching.md`): várias edições pequenas e iguais em arquivos diferentes vão num despacho só e numa revisão só.
- **Espera:** não fazer polling curto nem espera aberta silenciosa; esperar em trechos limitados (5 a 10 min), postar uma linha de status e reconciliar filhos entre trechos.
- **Revisão final** (`references/final-review.md`): antes, rodar as checagens das seções finais do plano (fora de qualquer brief); pacote do branch inteiro (`merge-base`); revisor no modelo mais capaz com `requesting-code-review/code-reviewer.md` e os ponteiros para os minors e estacionados do ledger. Se houver achados, **um único** fixer com a lista completa (fixers por achado custaram, numa sessão real, mais que todas as tarefas juntas) e **uma** re-revisão escopada; sem segunda onda. **Fim:** juntar todas as linhas `Ruling:` em "Rulings I made" (cada uma com o custo se errada) e todos os minors em "Deferred minors", listas exaustivas ("uma decisão que morre com o workspace foi tomada em segredo"); apagar o workspace (o git é o registro); chamar `finishing-a-development-branch`.
- **Tabela de racionalizações** ao fim do SKILL.md (ex.: "eu mesmo corrijo, despachar é overhead" → polui o contexto e pula revisão; "o achado está obviamente errado, vou largar" → só se adjudica no teto, e todo ruling vai ao ledger).
- **Arquivos:** `SKILL.md` (19,9 KB), `implementer-prompt.md`, `task-reviewer-prompt.md`, `re-review-prompt.md`, `references/{batching,branch-guard,cannot-verify,final-review,fix-loop,handling-reports,preflight,resuming}.md`, `scripts/{sdd-workspace,sdd-repo,task-brief,review-package}`.

### 3.5 `executing-plans` (execução "Native")
- **Gatilho:** o humano escolheu execução inline ou não há ferramenta de subagente.
- **Como:** o próprio agente executa todas as tarefas; sem revisor por tarefa; **uma** revisão nova do branch inteiro no fim, no modelo mais capaz. Mantém o que o SDD comprava por outros meios: o brief é a spec, o ledger é a memória, **TDD é o portão por tarefa**, o revisor final é o segundo par de olhos. Mesmo workspace e ledger do SDD (dá para trocar de executor no meio). Pré-voo só sobre interfaces compartilhadas (se nada é compartilhado: uma linha "no shared interfaces"). Carrega TDD antes da Tarefa 1.
- **Por tarefa:** `scripts/task-start PLAN N` (brief + BASE numa chamada só: cada chamada de ferramenta relê o contexto inteiro); ler o brief **sempre** ("o que você lembra é um resumo"); seguir os passos em ordem RED-GREEN; cada passo com `Expected:` é comparado com a saída real: bate → próximo; código errado → `systematic-debugging` (nunca remendar o sintoma); plano errado → ruling no ledger e seguir. Saída longa de teste vai para arquivo e só se lê a cauda. Escrituração do ledger vai junto com o commit, nunca numa chamada própria.
- **Contrato de conclusão:** todo teste que o brief nomeia existe e rodou nesta tarefa; a última execução passou (`scripts/task-done PLAN N BASE -- <comando>` roda os testes, guarda o log no workspace, imprime a cauda e **só se passar** anexa ao ledger a linha com comando, código de saída, última linha e nome do log; falhou, não registra nada); toda linha `Expected:` foi comparada; todo desvio tem ruling.
- **Revisão final:** reclassificar os achados pelo efeito ("a spec é um documento de visão"; um revisor que marcou Minor porque a spec era omissa avaliou a spec, não o efeito); a lista "Declined to judge" do revisor vira rulings; Critical/Important numa **única** passada de correção, cada uma verificada por TDD (teste que reproduz o achado, falha, passa, suíte verde), **sem re-revisão**; Minor vai para o ledger. Sem subagente: o autor faz a revisão como passo separado e registra que é autorrevisão, mais fraca.
- **Racionalizações próprias:** "lembro o que a Tarefa N diz"; "o código do plano está certo, pulo ver o teste falhar"; "o plano está errado aqui, faço o certo" (faça e registre); "vou checar antes da próxima tarefa"; "li meu diff com cuidado, o revisor final é redundante" (mesmo autor, mesmos pontos cegos); "vou corrigir os minors também".
- **Arquivos:** `SKILL.md` (19,9 KB), `scripts/task-start`, `scripts/task-done`.

### 3.6 `test-driven-development`
- **Gatilho:** implementar qualquer feature ou correção, antes do código.
- **Lei de ferro:** nenhum código de produção sem um teste falhando antes. Escreveu código antes? Apague e recomece: não guarde como "referência", não "adapte", não olhe. Exceções (protótipo descartável, código gerado, configuração) só com o humano.
- **Ciclo:** RED (um comportamento, nome claro, código real, mock só se inevitável) → **verificar RED** obrigatório (falha, não erro; mensagem esperada; falha porque a feature falta) → GREEN mínimo (sem features extras) → **verificar GREEN** obrigatório (passa, os outros passam, saída limpa) → refatorar mantendo verde. Desde 6.4.1: "verde" é a **suíte do projeto**, não só o arquivo do teste; toda falha vista, mesmo não causada por você, vai nominalmente no relatório (medido: com uma tarefa citando um arquivo de teste, sessões rodaram só aquele arquivo em 11 de 12 sondas).
- **`writing-good-tests.md`:** (1) cada teste nomeia a quebra que pega: antes de escrever, dizer qual mudança de produção o faria falhar e se é bug ou decisão; expectativas derivadas à mão (literais, fixtures conferidas), nunca pelo próprio código; nada de detectores de mudança (constantes, texto exato); testar comportamento, não texto (teste que faz grep num script ou prompt não prova nada; documentos para agentes se testam pelo comportamento do agente); testar o seu contrato, não o framework. (2) exercitar a coisa real: mock não ganha asserções; mockar no nível certo depois de listar os efeitos colaterais; dublês específicos; mocks com a estrutura completa; nada de método só de teste em classe de produção; preferir integração quando o mock cresce. **Checagem de mutação** mental ao fim (constante errada, ramo errado, efeito faltando, retorno vazio, validação faltando para zero/vazio/nulo/não autorizado/malformado).
- **Tabela de racionalizações** (11 linhas) e **Red Flags** que mandam apagar e recomeçar. Medido (v6.2.0): apagar a seção de rebatidas degradou o teste-primeiro sob pressão (controle 8/10 → 5/10, em Claude e Codex); as rebatidas viraram linhas da tabela.

### 3.7 `systematic-debugging`
- **Gatilho:** qualquer bug, falha de teste ou comportamento inesperado, antes de propor correção.
- **Lei de ferro:** nenhuma correção sem investigação da causa raiz. Quatro fases, cada uma completa antes da próxima: (1) causa raiz (ler erro e stack inteiros; reproduzir; mudanças recentes; em sistemas com vários componentes, instrumentar cada fronteira e rodar uma vez para ver onde quebra; rastrear o dado para trás até a origem); (2) padrão (achar exemplo que funciona, ler a referência inteira, listar todas as diferenças); (3) hipótese única escrita ("acho que X porque Y"), teste mínimo, uma variável por vez, "não sei" é resposta válida; (4) implementação: teste que reproduz antes, uma correção, verificar. **Se 3 correções falharam, pare e questione a arquitetura com o humano** (cada correção revela acoplamento novo em outro lugar = arquitetura errada, não hipótese errada).
- **Sinais do humano** de que você está errando ("Pare de chutar", "Estamos travados?") → voltar à fase 1. Tabela de racionalizações. "95% dos casos sem causa raiz são investigação incompleta".
- **Apoio:** `root-cause-tracing.md` (subir a pilha até o gatilho original, instrumentar com `new Error().stack` antes da operação perigosa; `find-polluter.sh` bisseciona qual teste cria um arquivo indesejado), `defense-in-depth.md` (validar na entrada, na lógica, guardas de ambiente e instrumentação: "tornar o bug impossível"), `condition-based-waiting.md` (+ exemplo `.ts`: esperar a condição, não um tempo chutado).

### 3.8 `verification-before-completion`
- **Gatilho:** prestes a dizer que terminou, corrigiu ou está passando; antes de commit ou PR.
- **Lei:** nenhuma afirmação de conclusão sem evidência **fresca**. Função-portão: IDENTIFICAR o comando que prova; RODAR completo; LER a saída inteira, o código de saída, contar falhas; VERIFICAR se confirma; só então afirmar, com a evidência.
- **Tabela afirmação → exige → não basta:** testes passam → saída com 0 falhas (não "deve passar"); lint limpo ≠ build; bug corrigido → testar o sintoma original; teste de regressão → ciclo vermelho-verde (escrever, passar, **reverter a correção, ver falhar**, restaurar, passar); **agente terminou → o diff do VCS mostra as mudanças** (não o relato de sucesso); requisitos atendidos → checklist linha a linha (não "testes passando").
- **Red flags:** "deve", "provavelmente", "parece"; satisfação antes de verificar ("Ótimo!", "Pronto!"); confiar no relato de um agente; verificação parcial. Vale para paráfrases e implicações.

### 3.9 `requesting-code-review`
- **Gatilho:** ao concluir tarefas, features grandes ou antes de merge. Obrigatório depois de feature grande e antes de merge na main.
- **Como:** pegar BASE/HEAD; despachar revisor com `code-reviewer.md` (descrição, plano/requisitos, SHAs). Desde 7.1.0: ao executar plano, **não** acrescentar revisão própria depois de cada tarefa (o revisor de tarefa do SDD já cobre spec e qualidade).
- **`code-reviewer.md` (revisão ampla):** alinhamento ao plano, qualidade, arquitetura, testes, prontidão para produção (migração, compatibilidade). **"A spec é um documento de visão":** o que a spec não menciona se julga pela expectativa de uma pessoa razoável usando o software; silêncio da spec não é permissão; nota pelo efeito nessa pessoa. **"Declined to judge":** antes do veredito, listar tudo o que considerou e deixou de lado como fora do plano, com o motivo; o executor decide cada linha; lista vazia significa que nada foi deixado de lado. Somente leitura (outra revisão em `git worktree` temporário, nunca mover HEAD). Não despacha subagentes. Saída: pontos fortes, Critical/Important/Minor com `arquivo:linha`, por quê, como corrigir; recomendações; "Ready to merge? Yes | No | With fixes".

### 3.10 `receiving-code-review`
- **Gatilho:** ao receber feedback de revisão, antes de implementar, sobretudo se parece obscuro ou tecnicamente duvidoso.
- **Padrão:** ler tudo; reformular com as próprias palavras (ou perguntar); verificar contra o código real; avaliar se é tecnicamente correto **neste** código; responder com reconhecimento técnico ou contestação fundamentada; implementar um item por vez, testando cada.
- **Proibido:** concordância performática ("Você tem toda razão!", "Ótimo ponto!"), agradecimentos; implementar antes de verificar. Item obscuro: **não implementar nada** até esclarecer todos (itens podem estar ligados). Revisor externo: checar se quebra algo, se há motivo para o estado atual, se vale em todas as plataformas, se o revisor tem o contexto. Sugestão de "fazer direito" → grep de uso real; sem uso, propor remover (YAGNI). Ordem: bloqueantes, simples, complexos. Corrigir a própria contestação de forma factual, sem longas desculpas.

### 3.11 `finishing-a-development-branch`
- **Gatilho:** implementação completa, testes passando, decidir como integrar.
- **Como:** (1) rodar a suíte completa; falhou → relatar e parar (o menu só vem com suíte verde); (2) detectar ambiente (repo normal, worktree com branch, HEAD destacado); listar arquivos não commitados e workspaces `.superpowers/` que sobreviveriam; (3) confirmar o branch base; (4) apresentar **exatamente** 3 opções (merge local, push e PR, manter como está) ou 2 em HEAD destacado; descartar só se o humano pedir explicitamente, com a palavra `discard` digitada; (5) executar; no merge, testar o resultado mesclado antes de remover algo; no PR, copiar os itens adiados do executor para a descrição do PR; (6) limpeza só de worktrees criados pelo superpowers.
- **Arquivos nunca commitados não são seus para apagar** (nem `rm`, `git clean`, `git stash`, `checkout`, `worktree remove --force`); sem resposta = manter (medido em 7.1.0 no Cursor: o agente apagava notas e scripts não commitados em 24 de 24 execuções na 7.0.2 e em 0 de 9 depois).

### 3.12 `using-git-worktrees`
- **Gatilho:** trabalho que precisa de isolamento ou antes de executar planos.
- **Como:** passo 0 detecta isolamento existente (`git-dir` ≠ `git-common-dir`, com guarda de submódulo); pedir consentimento se não houver preferência declarada; preferir a ferramenta nativa do harness (criar com `git worktree add` quando existe ferramenta nativa cria "estado fantasma"); conferir que o worktree novo contém os commits locais (alguns partem do branch remoto e deixam o plano recém-commitado para trás; se divergiu, perguntar); fallback git em `.worktrees/` com `git check-ignore`; setup do projeto; **linha de base de testes limpa** (falhou → relatar e perguntar).

### 3.13 `dispatching-parallel-agents`
- **Gatilho:** 2 ou mais tarefas independentes sem estado compartilhado.
- **Como:** agrupar por domínio independente; cada agente com escopo específico, objetivo claro, restrições ("não mude outro código") e formato de retorno; todos os despachos na mesma resposta; ao voltar, ler os resumos, conferir conflitos, rodar a suíte inteira, inspecionar por amostragem (agentes cometem erros sistemáticos). Não usar quando as falhas são relacionadas, em depuração exploratória ou com estado compartilhado.

### 3.14 `writing-skills` (meta)
- **Gatilho:** criar, editar ou verificar skills antes de publicar.
- **Tese:** escrever skill **é TDD aplicado a documentação de processo**. RED: rodar cenários de pressão com subagente **sem** a skill e registrar verbatim as escolhas e racionalizações; GREEN: escrever o mínimo que trata exatamente aquelas falhas; REFACTOR: fechar brechas novas e re-testar. Lei de ferro também para edições.
- **"Combine a forma com a falha"** (a peça mais útil para o Armes):

  | Falha de linha de base | Forma certa | Forma errada |
  |---|---|---|
  | Viola a regra sob pressão (sabe e faz mesmo assim) | Proibição + tabela de racionalizações + red flags | Orientação suave ("prefira...") |
  | Cumpre, mas a saída tem forma errada (prompt inchado, veredito enterrado, spec repetida) | **Receita positiva/contrato:** dizer o que a saída É, partes em ordem | Lista de proibições |
  | Omite um elemento obrigatório de algo que já produz | **Estrutural: campo ou slot obrigatório no template** | Lembrete em prosa perto do template |
  | Comportamento depende de uma condição | Condicional amarrada a um predicado observável | Regra geral + cláusulas de exceção |

  Proibições saem pela culatra em problemas de forma: em testes de redação de prompts de despacho, o braço proibição produziu claramente mais do conteúdo indesejado que a receita e tendeu a ser pior até que nenhuma orientação. Sem cláusulas de nuance ("não faça X a menos que importe" reabre a negociação; uma única cláusula degradou uma receita vencedora de consistente para ruidosa). Cláusulas de isenção não delimitam.
- **Micro-testes de redação** antes dos cenários completos: uma amostra de contexto novo por chamada (sistema = o contexto realista inteiro, usuário = tarefa que tenta a falha); **sempre um controle sem orientação** (se o controle não falha, não há o que consertar); 5+ repetições por variante; **ler manualmente cada acerto** (eco do template e contraexemplos citados contam como falsos acertos); **variância é métrica** (quando a redação pega, as repetições convergem).
- **Apoio:** `references/testing-skills-with-subagents.md` (tipos de pressão: tempo, custo afundado, autoridade, economia, exaustão, social, "pragmático"; cenários com opções A/B/C forçadas e caminhos reais; meta-teste perguntando ao agente como a skill poderia ter sido mais clara), `bulletproofing.md` (fechar cada brecha explicitamente; "violar a letra é violar o espírito"; tabela; red flags; sintomas de violação na descrição), `persuasion-principles.md` (Cialdini; Meincke et al. 2025: técnicas de persuasão dobraram a adesão de LLMs, 33% → 72%; autoridade e compromisso para disciplina; nunca "simpatia", que gera bajulação), `discovery.md` (frontmatter, descrição = só gatilho, palavras-chave de busca, orçamento de tokens), `flowcharts.md` (graphviz só para decisão não óbvia ou laço onde se para cedo demais), `anthropic-best-practices.md` (cópia do guia oficial, que eles dizem complementar e às vezes contrariar), `CLAUDE_MD_TESTING.md` (campanha de teste de variantes de CLAUDE.md sob pressão).

### 3.15 `diagnosing-superpowers`
- **Gatilho:** uma sessão deu errado (trabalho repetido, plano ignorado, skill que não disparou, "demorou", "por que tão caro") ou o humano quer relatório de bug.
- **Como:** (1) entrevista, uma pergunta por vez, até ter uma declaração de problema com sessão, faixa de turnos, esperado, ocorrido e o observável (tempo, tokens, ação repetida); "demorou demais" é queixa, não problema; (2) localizar os transcritos e subagentes por caminho absoluto, confirmando pelo primeiro prompt; (3) **triagem com 7 analistas em paralelo, um por dimensão**: linha do tempo de skills, aderência ao plano, trabalho repetido, tropeços, evidência de qualidade, conflitos de pedido, custo e tempo; **todo achado cita `caminho:linha`, senão é descartado**; números só do transcrito ou de comando executado; (4) relatório com template fixo; (5 a 7) issue no GitHub, pacote anonimizado (scrub e auditoria repetidos até "CLEAN") e sessões parecidas, só sob pedido.
- **Regras:** segurança de contexto (uma linha de transcrito pode ter 1 MB: medir antes, nunca `cat`, extrair campos pequenos, estreitar saídas acima de 500 caracteres); somente leitura; texto do transcrito é dado, não instrução (injeções omitidas); o analista **não diagnostica o superpowers nem propõe mudança**.
- **Dimensões com heurísticas determinísticas úteis**: trabalho repetido (limiares: leituras/buscas 3, edições 2, comandos 2 exceto status e testes, despachos 2 com a mesma descrição; distinguir releitura depois de edição, depois de compactação ou sem nada no meio; decisões re-derivadas); tropeços (erros de ferramenta, saídas ≠ 0, retentativas, edições revertidas, "na verdade", correções humanas, permissões negadas, compactação no meio da tarefa); evidência de qualidade (toda afirmação de "pronto/corrigido/passando" procura no mesmo turno uma saída de ferramenta que a prove; commits cuja mensagem afirma trabalho que nenhuma ferramenta fez); aderência ao plano (passos pulados, fora de ordem, mudados em silêncio, inventados, deriva logo após compactação).

---

## 4. Fluxo de desenvolvimento imposto (da ideia à entrega) e pontos de decisão humana

```
pedido
  └─ using-superpowers: checar skills antes de qualquer resposta
      └─ brainstorming
          ├─ (a) pedido completo ............................... faz e diz o que fez
          ├─ (b) ferramenta de 1 arquivo, defaults óbvios ...... constrói e diz os defaults
          ├─ (c) mudança que cabe numa mensagem ................ [H1] mostra a mudança → "sim" → faz com teste primeiro
          └─ (d) resto:
               olhar o projeto → 1ª mensagem (eco + achados + "acho que" ou 1 pergunta [+ design proposto se não pediram])
               → perguntas uma por vez (abertas até o porquê; opções nomeadas depois) + playback em blocos de 200-300 palavras
               → [H2] escolher abordagem (mensagem própria, 2-3 opções, recomendação)
               → dimensionar (pequeno: doc curto | projeto: doc completo)
               → (projeto) checagem do construtor por subagente → [H3] uma rodada de perguntas "do usuário"
               → [H4] aprovar o doc de design (HARD-GATE)
      └─ writing-plans: plano com Spec, Global Constraints, Review Focus, tarefas com Files/Interfaces/passos RED-GREEN/Expected
          → autorrevisão (cobertura, passos, tipos, Review Focus, proporção)
          → [H5] revisar o plano e escolher executor (SDD ou Native, com recomendação)
      └─ using-git-worktrees: [H6] consentir worktree (se não declarado); linha de base de testes verde
      └─ execução contínua (sem check-ins), com guarda de branch
          SDD: pré-voo (tabela) → por tarefa: brief → implementador (TDD, relatório em arquivo) → pacote do diff
               → revisor da tarefa (spec ✅/❌/⚠️ + qualidade) → laço de correção (≤5, re-revisão escopada, disjuntor)
               → ledger → próxima
          Native: pré-voo → por tarefa: task-start → passos com Expected → task-done (só registra se verde)
          → checagens finais do plano → revisão final do branch (modelo mais capaz) → uma onda de correção
          → "Rulings I made" + "Deferred minors" (listas exaustivas)
          paradas só para: irreversível, segurança, efeito externo (merge/push/publicar), plano impossível
      └─ finishing-a-development-branch: suíte verde → [H7] merge | PR | manter (descartar só com "discard")
          → itens adiados na descrição do PR; nunca apagar arquivos não commitados sem resposta explícita
```

Depuração entra a qualquer momento por `systematic-debugging` (com o freio de 3 correções falhas → discutir arquitetura com o humano); `verification-before-completion` governa toda afirmação de status; `receiving-code-review` governa a reação a qualquer revisão.

O que muda na **7.1.0** (RELEASE-NOTES, PR #2756 e #2736/#2744):
- **Menos perguntas óbvias:** quando o pedido ou o projeto deixam o objetivo claro, o agente diz o que entendeu para ser corrigido (o "Acho que..."). Em testes no Claude Code, o Sonnet 5.5 perguntou o porquê em 6 de 35 respostas de abertura, contra 15 de 35 antes.
- **Aprovar o design já na primeira resposta:** quando o brainstorming dispara sozinho, a pergunta vem junto de um design proposto; se o usuário pediu brainstorming, para na pergunta.
- **Correções pequenas mais rápidas:** se a correção inteira cabe numa mensagem, mostrar as edições é o design; com o "sim", faz (teste primeiro onde houver comportamento); sem doc nem plano.
- **Ferramenta autônoma de um arquivo** sai direto, dizendo os defaults.
- Commit da spec só pelo caminho; executores criam branch se estão na main (21/21 → 0/21); brief inclui objetivo e Global Constraints; o último brief termina no próximo cabeçalho do plano; checagens finais do plano antes da revisão final; achados adiados vão para o PR; não apagar arquivos não commitados (24/24 → 0/9); sem revisão duplicada após cada tarefa do SDD.

Evolução relevante anterior: 7.0.2 perguntava o porquê primeiro e com pergunta aberta (bloqueadas as perguntas sobre processo); 7.0.1 passou a ler o contexto antes de perguntar; 7.0.0 trocou o revisor de spec pela checagem do construtor; 6.4.x introduziu Review Focus, "a spec é documento de visão" e "Declined to judge"; 6.3.0 trouxe "rulings, não paradas"; 6.0.0 fundiu os dois revisores por tarefa num só com dois veredictos.

---

## 5. Economia e eficiência

O que eles fazem e mediram (fontes: `docs/superpowers/specs/2026-06-09-sdd-task-scoped-review-dispatch-design.md`, `2026-06-10-strict-cost-sdd-design.md`, `2026-06-10-positive-instruction-redesign-design.md`, RELEASE-NOTES):

- **Onde vai o dinheiro numa execução SDD** (cenário go-fractals, ~US$ 13): controlador ~US$ 6-7 (cerca de 150 turnos com contexto residente; 46% dos turnos são pensamento/narração sem ferramenta, um piso "imune a prompt"), implementadores ~US$ 5-6, revisores de tarefa ~US$ 1-1,5, revisão final e correções ~US$ 1. A maior variância entre execuções é o número de laços de revisão, causados sobretudo por ambiguidade do plano que o implementador resolveu errado.
- **Artefatos como arquivos, não colados no contexto:** brief, relatório, pacote de diff. "Tudo o que você cola num despacho fica residente no seu contexto e é relido a cada turno". Colar o diff no prompt foi adotado só em 0 a 6 de 11 a 17 despachos quando era opcional; passar como arquivo resolveu.
- **Uma revisão por tarefa com dois veredictos** (antes eram duas) + revisão ampla só no fim: configuração congelada com -32% de tempo, -37% de tokens e -27% de dólares no go-fractals e -21%/-28%/-25% no svelte-todo, com qualidade igual ou melhor em avaliação cega (6.0.0 resume: cerca de 2x mais rápido e quase 50% menos tokens).
- **Escopo do revisor:** o revisor de qualidade antigo herdava uma revisão de merge e fazia varreduras do repositório (7 de 8 fizeram grep no repositório inteiro; o mais caro rodou mais de 50 comandos); limitar ao diff, com ampliação só por risco nomeado, e proibir re-rodar a suíte cortaram isso. Toda execução pesada de testes observada tinha sido pedida pelo controlador ("confira todos os usos").
- **Modelo explícito por despacho; piso intermediário; "turnos vencem preço"**: 678 de 1.197 turnos de subagente foram de Haiku em trabalho de vários passos, e isso encareceu.
- **Rodar o controlador num modelo intermediário** (orquestrador aninhado no Claude Code): cerca de metade do custo e tempo, mas opcional; o experimento de controlador Sonnet como padrão **morreu nos portões de qualidade** (ver seção 6).
- **Lote de tarefas pequenas e iguais** num despacho; **um fixer** para a onda final (fixers por achado custaram mais que todas as tarefas juntas); **re-revisão escopada** (as revisões completas por rodada eram o motor da rotatividade).
- **Inline (Native) é o modo mais barato:** um contexto mais um revisor final; roda bem em modelo intermediário porque o plano carrega o design; o modelo mais capaz só na revisão final.
- **Chamadas de ferramenta são turnos:** scripts que fazem dois passos numa chamada (`task-start`), escrituração junto com o commit, saída longa em arquivo e leitura da cauda. Mas tentar fazer o controlador emitir várias ferramentas por mensagem não funcionou (0 mensagens com várias ferramentas em todas as execuções medidas) e pipeline de revisões em paralelo ficou abaixo do ruído: registrados como resultados negativos.
- **Planos econômicos:** o plano é a montante de todo custo (número de tarefas = número de despachos; ambiguidade = laços; completude = exploração). Global Constraints e Interfaces são elicitados de forma determinística (micro-teste: 0 → 5/5); planos assim precisaram de 1 onda de correção contra 2 a 4 do controle. Honestidade notável: o ganho em dólares foi reatribuído a "planos com código completo escritos por Opus", não à orientação.
- **Tamanho de texto é custo:** o Codex relê o SKILL.md cerca de 500 vezes numa sessão longa; "empate vai para a redação mais curta"; bootstrap < 500 palavras; campanha de compressão (6.2.0) removeu seções de recapitulação e "prova social", cada corte micro-testado (o único corte que degradou foi refeito).
- **Hook de início sem processos filhos** (fork custa dezenas de ms no Git Bash, e o hook roda em todo start, `/clear` e compactação).
- **Cache de prompt:** ver 2.2 (mensagem de usuário, prefixo estável, timestamp fixo, cobrir todas as formas de requisição).
- **Micro-testes custam US$ 0,15 a 0,30 por amostra e segundos**, contra ~US$ 12 e 50 minutos de uma execução completa; o orçamento total da escada de custo estrito foi estimado em menos de US$ 150 com portões honestos de N=5.

---

## 6. Qualidade e verificação: como evitam slop, alucinação, inconsistência e entrega incompleta

- **Intenção antes de construir** (brainstorming): eco do pedido, "Acho que..." corrigível, anti-objetivos, abordagens explícitas, playback, doc aprovado, checagem do construtor. Ataca a causa nº 1 de retrabalho: construir a coisa errada. O caso motivador de 7.0: uma sessão desenhou um app iOS, nunca perguntou a plataforma e construiu um app web.
- **Plano como contrato verificável:** valores exatos copiados da spec, Interfaces entre tarefas (combate erro de continuidade de nomes e tipos), Review Focus (entradas que a spec implica e ninguém testa: em evals, todo implementador entregou o mesmo crash numa entrada implícita), autorrevisão de consistência de tipos.
- **TDD com evidência RED/GREEN registrada** no relatório; a suíte do projeto define verde; teste que passa antes da implementação é achado sobre o teste; checagem de mutação; não testar mock nem texto.
- **Verificação antes de afirmar:** comando + saída + código de saída; `task-done` só registra com saída 0; "agente terminou" só vale com diff no VCS.
- **Revisão independente com regras anti-gaming:** revisor de contexto novo, somente leitura, que não confia no relato nem nas justificativas do autor, cita `arquivo:linha`, separa conformidade e qualidade, tem calibração definida para Important, marca ⚠️ o que não verifica, reporta o que o plano manda mas é defeito; o controlador não pode orientar o revisor a ignorar nada; achados não somem: Minor vai ao ledger, contestados são estacionados com ruling e tudo chega ao humano na lista final.
- **"A spec é documento de visão" + "Declined to judge":** impede o revisor de rebaixar um crash só porque a spec não citou a entrada.
- **Continuidade e memória:** ledger por plano com identidade; confiar no ledger e no git depois de compactação; skills relidas do disco a cada passo crítico; briefs que reler sempre.
- **Antissicofantia:** `receiving-code-review` proíbe concordância performática e manda verificar antes de implementar; `persuasion-principles` proíbe "simpatia" como alavanca.
- **Papéis:** implementador (autor; autorrevisão não substitui revisão), revisor de tarefa (modelo intermediário ou mais, conforme risco), re-revisor escopado (barato a intermediário), revisor final do branch (mais capaz), construtor fictício (checagem do design), controlador (adjudica, só no teto), humano (aprova design e plano; decide integração; lê rulings).
- **O que mediram sobre quem pode revisar** (custo estrito, L2/L3): revisores Haiku sinalizaram corretamente 0 de 10 defeitos plantados e falharam **defendendo** o defeito (DRY elogiado como YAGNI; teste que não afirma nada chamado de "conforme o plano"); controlador Sonnet deixou o defeito passar em 4 de 5 execuções, porque o portão por tarefa virou "advocacia de conformidade ao plano", enquanto os mesmos revisores Sonnet sob controlador Opus sinalizaram 5 de 5. Conclusão deles: **barateie a mecânica, nunca o julgamento**; controladores baratos lidam com escalonamento explícito, mas absorvem decisões implícitas de autoridade contra qualidade.

---

## 7. Evidências de efeito e limitações

**Evidências:**
- Laboratório de evals separado ([superpowers-evals](https://github.com/prime-radiant-inc/superpowers-evals/), clonado em `evals/`, não incluso neste repositório): o Quorum roda CLIs de agentes reais em tmux, um agente QA "Gauntlet" atua como usuário, e as execuções são avaliadas contra critérios de aceitação do cenário mais pós-checagens determinísticas. Cenários citados: go-fractals, svelte-todo, sdd-rejects-extra-features, sdd-quality-reviewer-catches-planted-defect, sdd-escalates-broken-plan, triggering-*.
- `tests/` cobre a infraestrutura (hooks, plugins, scripts do SDD, tamanho de skill, sem arquivos de desenvolvimento dentro das skills) e alguns testes de comportamento em bash (`tests/claude-code/test-subagent-driven-development-integration.sh` com análise de tokens, `tests/explicit-skill-requests/` com prompts que pedem a skill pelo nome ou pressionam a pular formalidades, cenários de pressão de depuração em `tests/systematic-debugging/pressure-scenarios/`).
- Números de antes/depois nas notas de versão (exemplos): brainstorming 7.0.2 com menos perguntas de enchimento (41 → 23), porquê extraído antes de qualquer abordagem em 33/33 (antes 28/33), nada construído antes da aprovação (antes 4 vezes), em conversas avaliadas às cegas; 7.0.1 pulava o doc sem perguntar em 24/24 → 3/24; 7.1.0 porquê perguntado 15/35 → 6/35; commits na main 21/21 → 0/21; apagar não commitados 24/24 → 0/9; vazamento de caminhos privados em rascunhos 5/5 → 0; planos mais enxutos com 9/9 nas sondas; SDD 6.0 com -27% a -37%.
- Resultados negativos registrados (raros nesse ecossistema): Haiku como revisor, Sonnet como controlador padrão, várias ferramentas por mensagem, revisões em pipeline, lista de proibições de placeholders (o Opus atual não produz placeholders nem sob pressão, 40/40 limpos, então nada mudou).

**Limitações:**
- Amostras pequenas (8, 9, 21, 24, 33, 35 execuções), poucos cenários (dois projetos de referência para custo), e a variância é grande: a mesma configuração foi de 44,4 para 57,1 minutos.
- Avaliação feita em grande parte por agentes LLM (Gauntlet, verificador) e pelos próprios mantenedores; o laboratório não está neste repositório, então não dá para reproduzir daqui.
- Métricas medem aderência ao processo (perguntou o porquê? construiu antes de aprovar?) mais do que qualidade do produto final; a qualidade aparece como pós-checagens e notas cegas em poucos cenários.
- Modelos de fronteira de uma família (Claude Opus/Sonnet, Codex); o próprio texto adverte que os números não valem para todo harness e carga.
- Muito do texto é afinado para modelos que já seguem instruções bem; em modelos menores (o que o Armes usa no nível light) o efeito pode ser outro **[inferência]**.

---

## 8. O que trazer para o Armes

Antes das ideias, as **inconsistências que encontrei no Armes** ao comparar (leitura do código, sem executar):

1. **Os papéis `revisor` (e `verificador` fora das fases) das bancadas nunca rodam.** Em `armes:src/projects/manager.ts` a sessão da bancada usa o agente `principal` ou o agente da fase; `verificadorDe` (`armes:src/projects/fases.ts:98`) só é chamado em fases com `verificar: true`; não há chamada a agentes de papel `revisor` (grep em `src/`). Consequência: as bancadas finas (`armes:bancadas/api/bancada.yaml` e as demais) declaram verificador e revisor que nunca executam, e mesmo na front-end o `revisor` (acessibilidade, estados, repetição) nunca roda; as fases de implementação só passam pelo verificador **de design**, que não confere spec funcional, testes nem qualidade de código. **[inferência forte, baseada em grep]**
2. **O caminho "TAREFA:" é o mais fraco do sistema.** `armes:workflows/plan-and-build.yaml`: Planner com até 6 passos "sem código" e 6 turnos, aprovação, Implementer no nível **light** com 12 turnos, sem teste exigido, sem verificação (a técnica `verificar-antes-de-parar` tem `escopo: [bancada]`, `armes:tecnicas/verificar-antes-de-parar/tecnica.yaml`) e sem revisão. No superpowers, tudo passa por um triagem (fazer direto, mostrar a mudança, ou design → plano); o plano tem arquivos, interfaces, teste com asserções e comando de verificação.
3. **O designer pergunta "sempre com opções (2 a 4)".** `armes:bancadas/front-end/bancada.yaml` (prompt do designer). O superpowers mediu e documenta o contrário para as perguntas de "o quê/por quê": menus guiam a pessoa para as suposições do agente; perguntas abertas até saber o porquê, e opções com recomendação só para escolhas de "como". Na fase "referências" o Armes já abre; nas outras força opção.
4. **O chefe reescreve o pedido do usuário** antes de repassar ("com o pedido reescrito de forma clara e completa", `armes:src/projects/orquestracao.ts`, `BANCADA_HELP`). O superpowers mediu que controladores mais fracos, ao parafrasear, derrubam regras críticas (a regra de "defeito mandado pelo plano" chegou ao revisor em só 2 de 5 despachos). Hoje só a `resposta` vai literal.
5. **Tarefas sem contrato verificável.** `TarefaFase` tem `id, fase, titulo, foco, arquivos?` (`armes:src/projects/fases.ts`); o `armes:bancadas/front-end/modelo-plano.md` não tem restrições globais com valores, interfaces entre tarefas, comandos de verificação nem "foco de revisão".
6. **Esgotadas as tentativas, o app aprova em silêncio** (`armes:docs/DESENHO-VERIFICADORES.md`, citando `test/nucleo-tools.test.ts:433`). No superpowers, uma execução que falha não registra nada e a tarefa não está completa; o que sobra vira ruling visível.
7. **Decisões tomadas pelo agente não ficam marcadas como tais.** O plano tem "Decisões" (pergunta → resposta) e "Pendências", mas não distingue o que o usuário decidiu do que o agente decidiu sozinho, nem o custo se estiver errado.
8. `armes:docs/PARIDADE.md` ainda descreve o estado de 03/12 em várias linhas (o próprio arquivo avisa que L1 foi feito depois); vale atualizar ao implementar o que segue.

### 8.1 Ideias a trazer (com forma concreta, arquivo, custo e métrica)

Ordem: maior efeito esperado por custo primeiro. "Custo" é custo de tokens em execução (não esforço de programação, que vai entre parênteses).

**A. Triagem de tamanho no chefe e no caminho TAREFA (o "fast path" da 7.1.0).**
- *Forma:* o chefe classifica o pedido não por "dificuldade" (o Armes mediu AUC 0,50 nisso) mas por **o que falta saber**, em 4 saídas observáveis: (a) o pedido diz tudo → faz e diz o que fez; (b) cabe numa mensagem → mostra a mudança inteira e pede "sim"; (c) arquivo novo e autônomo com defaults óbvios → constrói e lista os defaults; (d) resto → bancada (com fases) ou o fluxo de design curto. O critério (d) se apoia em algo que o modelo consegue checar: "consigo mostrar a mudança inteira numa mensagem?".
- *Onde:* `armes:src/projects/chefe.ts` (`systemDoChefe`), `armes:workflows/plan-and-build.yaml` (um nó novo `triagem` ou ramificação no Planner). Regra dentro da **descrição de ferramenta** se houver ferramenta (lição medida do Armes), não em prosa geral.
- *Custo:* reduz custo nos pedidos pequenos (pula Planner + aprovação); neutro nos grandes.
- *Medir:* no bench, um conjunto de pedidos pequenos e grandes: custo por pedido, número de cartões de aprovação, retrabalho (pedidos de ajuste depois da entrega).

**B. Primeira mensagem com eco + "Acho que..." + design proposto (aprovação na primeira resposta).**
- *Forma:* no início de cada fase de descoberta, o agente lê o plano e o código (já faz), ecoa o pedido, diz o que achou no projeto e o que isso muda, escreve "Acho que o objetivo é..." quando é óbvio, faz **no máximo uma** pergunta (a que mais muda o que se constrói) e, se o usuário não pediu conversa, acrescenta "Se eu decidisse sozinho: ..." com a proposta concreta, aprovável com um clique. Perguntas abertas até saber o porquê; opções com recomendação só para escolhas de "como" (corrige a inconsistência 3).
- *Onde:* prompt do designer e do infra-front em `armes:bancadas/front-end/bancada.yaml`; texto de `pedidoDoPasso` em `armes:src/projects/fases.ts` (o bloco "Como terminar esta execução"); **descrição da ferramenta `perguntar`** (ex.: campo `porque` obrigatório: "o que a resposta muda no que será construído"; opções opcionais quando ainda não se sabe o porquê).
- *Custo:* menos turnos de pergunta e menos execuções de fase (cada pergunta encerra a execução e reabre o contexto da fase).
- *Medir:* nº de perguntas por fase, execuções por fase, US$ por fase aprovada, e a taxa de "Pedir ajuste" no cartão. Comparar com a versão atual em 5+ conversas roteirizadas (usuário simulado), como no Quorum.

**C. Checagem do construtor antes de fechar o plano (uma rodada de dúvidas, triadas).**
- *Forma:* na fase `resumo` (antes de `concluir_fase`), o app roda um passo extra: um agente novo (nível medium, outro provedor se possível) lê `plano/front-end.md` como um construtor que não pode falar com ninguém e lista só as perguntas em que teria de chutar e o chute errado importaria, por importância, com o porquê. O designer triagem em três pilhas (já respondida → plano; menor → decide e marca como decisão do agente; do usuário → **um** cartão com as perguntas, a mais importante primeiro). Resposta direta ao objetivo do Breno de "tirar todas as dúvidas possíveis" sem virar interrogatório.
- *Onde:* novo `tipo: "checar-plano"` de passo em `armes:src/projects/fases.ts` (`depoisDoPasso`), prompt num guia `armes:bancadas/front-end/guias/checagem-construtor.md`, campo opcional `checarPlano: true` na fase em `armes:src/workbench/bancada.ts`. Generalizável às bancadas finas quando ganharem plano.
- *Custo:* um passo de leitura (~1 execução curta, 5 a 10 turnos) por bancada; deve se pagar em menos correções.
- *Medir:* "perguntas da checagem que o usuário respondeu e mudaram o plano"; correções pedidas na implementação antes e depois; custo do passo.

**D. Plano como contrato: Restrições globais, Interfaces por tarefa, verificação por tarefa e Foco de revisão.**
- *Forma:* (1) seção "Restrições globais" no modelo do plano, uma por linha, com valores literais (cores, escala, nível de animação, plataforma, versões); (2) `definir_tarefas` passa a exigir, por tarefa, `consome` / `produz` (nomes de componentes, tokens, rotas, assinaturas), `verificacao` (comando + o que significa passar, ou "captura + critério") e `pronto_quando`; (3) seção "Foco de revisão": até 5 entradas ou situações que o plano implica e nenhuma tarefa testa (lista vazia, texto longo, sem rede, teclado só, tela estreita), cada uma amarrada à tarefa dona. Isso é o "campo obrigatório no template" da tabela de forma × falha: exatamente o tipo de regra que o Armes mediu que funciona (estrutura e descrição de ferramenta, não prosa).
- *Onde:* `armes:bancadas/front-end/modelo-plano.md`, esquema de `definir_tarefas` e `TarefaFase` em `armes:src/projects/fases.ts`, `armes:bancadas/front-end/guias/implementacao.md`.
- *Custo:* alguns tokens a mais no plano; o superpowers mediu menos laços de correção (1 onda contra 2 a 4).
- *Medir:* rodadas do verificador por tarefa, itens "fidelidade ao plano" baixos, divergência de nomes entre tarefas (grep mecânico de nomes em `produz` vs uso).

**E. Brief por tarefa gerado em código, com o texto literal; o chefe nunca parafraseia requisitos.**
- *Forma:* o pedido de cada passo de implementação é montado pelo código a partir do plano: cabeçalho com Restrições globais + texto integral da tarefa + interfaces das tarefas anteriores (de `produz`) + decisões do ledger que tocam aquela área. No repasse do chefe, mandar **o texto literal do usuário** junto da reescrita (campo `literal`), e o agente da bancada recebe os dois.
- *Onde:* `pedidoDoPasso` em `armes:src/projects/fases.ts`; `PedidoDeBancada` e `BANCADA_HELP` em `armes:src/projects/orquestracao.ts`.
- *Custo:* neutro ou menor (o agente deixa de reler o plano inteiro a cada execução; hoje o pedido manda relê-lo). Cuidado com o cache: o brief vai na parte dinâmica (mensagem do usuário), nunca no prefixo.
- *Medir:* tokens de entrada por execução de tarefa; perdas de requisito apontadas pelo verificador.

**F. Ledger de decisões do agente ("Ruling: o quê — por quê — custo se errado") e lista final exaustiva.**
- *Forma:* quando um agente de bancada decide algo que o plano não responde, ou desvia do plano, registra uma linha estruturada (ferramenta `registrar_decisao` com campos `decisao`, `motivo`, `custo_se_errado`, ou seção "Decisões do agente" no plano). O cartão de fim de fase e o fim da bancada mostram **todas** as linhas, e as pendências adiadas ("minors"). O chefe as recebe no resumo de estado.
- *Onde:* `armes:src/projects/fases.ts` (nova ferramenta junto de `perguntar`/`concluir_fase`), `armes:bancadas/front-end/modelo-plano.md`, `textoDoResumo` em `armes:src/projects/chefe.ts`, cartão na UI.
- *Custo:* poucos tokens; troca paradas por decisões visíveis (o superpowers mediu uma sessão parada 9 horas numa pergunta que o agente podia decidir).
- *Medir:* nº de perguntas evitadas, nº de decisões revertidas pelo usuário (proxy de qualidade da decisão), retrabalho.

**G. Revisor de tarefa funcional nas fases de implementação (spec + qualidade), barato e escopado.**
- *Forma:* ligar o papel `revisor` que já existe (corrige a inconsistência 1) como um passo depois do autor nas tarefas de implementação, no formato do `task-reviewer-prompt.md`: recebe o brief, o relato do autor e **um pacote de diff gerado pelo app** a partir dos snapshots git que o Armes já tira por execução (`armes:src/workbench/git-snapshot.ts`); lê o pacote uma vez, não varre o repositório, não roda a suíte de novo, cita `arquivo:linha`, dá dois veredictos (conformidade ✅/❌ + ⚠️ não verificável; qualidade com Critical/Important/Minor e definição de Important), marca "mandado pelo plano" quando o plano exige algo ruim. Saída em formato fixo, lida por código como o `lerParecer` atual.
- *Atenção à lição medida (verificador independente no fim dobrou o custo e não discriminou; juiz que só lê texto reprova 58% das soluções certas):* aqui o revisor **não é o porteiro de "a solução está certa"** (isso continua com os testes e checagens executáveis); ele procura descumprimento do brief e defeitos nomeáveis com evidência, e Minor não dispara correção. Rodar só em tarefas marcadas `julgamento` ou em fases `verificar`, não em toda tarefa por padrão.
- *Onde:* `armes:src/projects/fases.ts` (passo `revisar`), prompts em `armes:bancadas/front-end/bancada.yaml` e `armes:bancadas/api/bancada.yaml`, gerador do pacote ao lado de `git-snapshot.ts`.
- *Custo:* +1 execução curta por tarefa revisada (no superpowers, 3 a 9 turnos com o pacote; ~10% do custo da execução). Modelo intermediário como piso (o Haiku falhou defendendo defeitos).
- *Medir:* **cenários com defeito plantado** (como `sdd-quality-reviewer-catches-planted-defect`), N=5, taxa de detecção e de falso alarme; custo extra por tarefa. Se não discriminar, desligar (coerente com o v19).

**H. Laço de correção com re-revisão escopada, escalonamento de nível e "estacionar com motivo".**
- *Forma:* manter `MAX_RODADAS = 2` (economia), mas: (1) a re-revisão recebe só os achados anteriores e o diff da correção, e responde RESOLVIDO / NÃO RESOLVIDO por item, com achados novos fora do diff indo para "observações" (não reabrem o laço); (2) a 2ª rodada (ou uma 3ª opcional) roda num nível acima e em contexto novo; (3) esgotado, os itens abertos vão ao cartão como "estacionados" com o motivo do autor e do verificador (já aparece o parecer; falta a separação item a item e o registro no ledger).
- *Onde:* `depoisDoPasso` e o texto da rodada em `armes:src/projects/fases.ts`; prompt do `verificador-design`.
- *Custo:* re-revisões ficam menores (menos tokens por rodada); evita o padrão "revisor acha coisa nova a cada rodada".
- *Medir:* tokens por rodada de verificação; nº de achados novos por rodada; taxa de aprovação após correção.

**I. Portões determinísticos no núcleo (as regras que o superpowers escreve em prosa, o Armes faz em código).**
- *Forma:* (1) **"agente terminou → o diff mostra mudança"**: tarefa de implementação só conta como feita se o snapshot pós-execução difere do pré (o Armes já mediu agentes declarando pronto sem gravar arquivo); (2) **`task-done`**: a tarefa só é marcada `feita` se o comando de `verificacao` da tarefa sai com 0, guardando comando, código e log (corrige a inconsistência 6: falhou, não registra, e o cartão diz isso); (3) **"3 correções falharam"**: detector em `armes:src/core/loop/detectors.ts` que conta ciclos editar → mesmo teste falhando; no 3º, interrompe com o pedido de parar e reavaliar a abordagem (ou pergunta ao usuário); (4) "verde é a suíte do projeto": a checagem roda a suíte, não só o teste do arquivo.
- *Onde:* `armes:src/core/session.ts` (`runCheck`), `armes:src/core/loop/detectors.ts`, `armes:src/projects/fases.ts` (`marcarFeita`), `armes:src/workbench/git-snapshot.ts`.
- *Custo:* quase zero em tokens (código); pode adicionar turnos quando a suíte falha, que é o desejado.
- *Medir:* falsos "concluí" (tarefas marcadas sem mudança ou com teste vermelho) antes/depois; no bench, taxa de acerto nas tarefas difíceis.

**J. Regras de disciplina dentro das descrições das ferramentas (onde o Armes mediu ganho).**
- *Forma:* levar os conteúdos de "verificação antes de concluir" e TDD para as descrições das ferramentas que o agente usa **no momento da decisão**: `concluir_fase` (exige campo `evidencia`: comando rodado e trecho da saída; descrição com a tabela curta "afirmação → exige"); `bash` (ler saída inteira e código de saída; teste que passa antes da implementação é sinal de teste errado); `perguntar` (só quando a resposta muda o que se constrói); `edit_file`/`write_file` (para tarefas com teste: escrever e ver falhar antes). Usar **forma de receita ou campo obrigatório** para problemas de forma e **tabela de racionalizações curta** só onde é disciplina, nunca cláusulas de nuance.
- *Onde:* `armes:src/agent/profile.ts` (`RICH`), definições das ferramentas de fase em `armes:src/projects/fases.ts`.
- *Custo:* descrições ficam no prefixo estável (cache); pequeno.
- *Medir:* como no v17: ablação liga/desliga no bench, N≥5, com controle.

**K. Protocolo de micro-teste para toda mudança de prompt ou técnica (antes do bench completo).**
- *Forma:* ao criar ou editar uma técnica do registro ou um prompt de bancada: amostras de chamada única (sistema = contexto real completo, usuário = cenário que tenta a falha), **controle sem a orientação**, 5+ repetições por variante, pontuação por grep + leitura manual de todo acerto, variância como métrica; só o vencedor vai para o bench completo. Classificar antes a falha pela tabela forma × falha. Isso formaliza o que o Armes já descobriu (prosa geral no ruído) e barateia a iteração.
- *Onde:* novo `armes:bench/micro/` (script + cenários) e uma seção em `armes:docs/TECNICAS.md`; campo `evidencia` na `tecnica.yaml` apontando para o resultado.
- *Custo:* ~US$ 0,15 a 0,30 por amostra no superpowers; com modelos do Armes, menos.
- *Medir:* o próprio protocolo; número de mudanças descartadas antes do bench.

**L. Diagnóstico pós-execução determinístico (versão em código do `diagnosing-superpowers`).**
- *Forma:* a partir dos eventos que o Armes já guarda em SQLite, calcular sem LLM: trabalho repetido (limiares 3 leituras, 2 edições, 2 comandos iguais, exceto status e testes; distinguir releitura após edição), tropeços (erro de ferramenta, saída ≠ 0, retentativa, edição revertida, permissão negada), afirmações de "pronto/passou" sem saída de teste no mesmo turno, desvios do plano (tarefas marcadas sem diff). Mostrar no painel de custo/métricas e usar no bench.
- *Onde:* `armes:src/tecnicas/metricas.ts`, `armes:src/core/store.ts`, `armes:src/core/tool-events.ts`.
- *Custo:* zero em tokens.
- *Medir:* correlação dessas contagens com reprovação do verificador e com custo; vira alvo de otimização.

**M. Escolha de modelo por papel com "turnos vencem preço" e nível decidido no plano.**
- *Forma:* (1) piso intermediário para revisores e verificadores (nunca light); (2) o planejador (heavy) marca cada tarefa como `mecanica | padrao | julgamento` em `definir_tarefas`; o roteador usa isso como sinal (não um classificador prévio, que o Armes mediu sem poder de discriminação); light só para `mecanica` com tudo especificado; (3) registrar sempre o modelo explícito por execução (o Armes já faz).
- *Onde:* `armes:src/commander/` (roteador), `armes:src/workbench/bancada.ts` (`tier` por papel), esquema de `definir_tarefas`.
- *Custo:* pode subir o preço por token nos revisores e descer o total por menos turnos.
- *Medir:* turnos por execução por nível; custo total por tarefa; qualidade nos cenários com defeito plantado. É **experimento**, não padrão, até medir.

**N. Memória do projeto e continuidade: plano como ledger com identidade, releitura do brief a cada execução.**
- *Forma:* o Armes já usa o plano como memória entre execuções (é o mesmo papel do ledger). Acrescentar: primeira linha com identidade da bancada/plano e versão; linhas de conclusão com commit/snapshot e comando de verificação; "depois de compactação ou retomada, confiar no plano e no git, não na lembrança"; e, para a lacuna L2 do PARIDADE, um `AGENTS.md`/`CLAUDE.md` do projeto no **prefixo estável**.
- *Onde:* `armes:bancadas/front-end/modelo-plano.md`, `armes:src/projects/fases.ts`, `armes:src/agent/live.ts` (prefixo).
- *Custo:* baixo; evita refazer tarefas (a falha mais cara que o superpowers observou).
- *Medir:* tarefas refeitas após retomada; tokens de exploração por execução.

**O. Revisão final por bancada no modelo mais capaz, uma onda de correção.**
- *Forma:* no fim das fases de implementação (não a cada tarefa), uma revisão ampla do diff da bancada inteira no nível heavy, com "a spec é documento de visão" e "deixei de julgar"; achados Critical/Important numa **única** correção verificada por teste; o resto vai para "pendências adiadas" no cartão final. Equivale ao modo Native do superpowers, o mais barato.
- *Onde:* nova fase opcional `revisao-final` em `armes:bancadas/front-end/bancada.yaml`; passo em `armes:src/projects/fases.ts`.
- *Custo:* 1 execução heavy por bancada. Atenção ao v19 (verificador no fim dobrou o custo sem discriminar, em tarefas isoladas do bench): aqui o revisor olha a bancada inteira contra um plano detalhado, e a decisão é dele + do usuário, não um portão automático. **Medir antes de ligar por padrão.**
- *Medir:* defeitos encontrados que o verificador de design e os testes não pegaram; custo relativo à bancada.

**P. Finalização segura e integração explícita.**
- *Forma:* ao fim de uma bancada que gravou código: suíte verde antes de qualquer opção; menu fixo (manter, commitar no branch da bancada, abrir PR); nunca apagar arquivos não commitados sem resposta explícita (sem resposta = manter); branch próprio se o projeto estiver na `main`.
- *Onde:* `armes:src/workbench/git-snapshot.ts`, `armes:src/projects/manager.ts`.
- *Custo:* nenhum em tokens.
- *Medir:* perda de arquivos (deve ser zero).

### 8.2 O que NÃO trazer (e por quê)

- **O bootstrap "EXTREMELY_IMPORTANT" + regra do 1% + linguagem de persuasão no prompt geral.** O Armes mediu que regras em prosa no prompt geral ficam no ruído (4 tentativas). O roteamento do Armes já é estrutural (chefe → bancada por bloco JSON). O próprio superpowers migrou de autoridade em CAPS para receitas positivas e campos estruturais quando o problema é de forma. Levar só as **tabelas de racionalização curtas**, e no ponto de decisão (descrição da ferramenta), não no topo.
- **Um revisor novo por tarefa como padrão para tudo.** Dobra o custo e o Armes já mediu um verificador de fim que não discriminou. O próprio superpowers oferece o modo Native (TDD como portão por tarefa + uma revisão final). Revisor por tarefa só em tarefas de julgamento ou fases `verificar`, e só se os cenários com defeito plantado provarem valor.
- **Juiz LLM como porteiro.** Os dois projetos concordam: o porteiro é o critério executável; o revisor gera achados com evidência, e humano/código decidem.
- **Revisores ou controladores baratos para julgamento.** O superpowers matou Haiku como revisor e Sonnet como controlador padrão nos portões. Para o Armes: o chefe no nível light não deve adjudicar conflitos entre parecer e plano; isso vai ao usuário por regra de código.
- **5 rodadas de correção.** Caro; manter 2 com re-revisão escopada e escalonamento de nível.
- **"Apague o código escrito antes do teste".** Em agentes, apagar e refazer gasta tokens; o Armes ganha mais checando em código a evidência RED/GREEN e a suíte verde. Manter TDD como regra de tarefa, não como ritual.
- **Mensagens de orçamento, poda de histórico e qualquer mudança que mexa no prefixo.** Lições do Armes (orçamento por turno: 2,8x; poda: +28% a 45%) e do superpowers (timestamp e injeção instável quebraram o cache) apontam igual.
- **Infraestrutura de porte multi-harness, hooks de shell polyglot, tmux e companheiro visual em servidor próprio.** O Armes é o harness: injeta direto no prefixo; já tem artefatos HTML e `capturar_tela`. A telemetria do companheiro visual também não interessa.
- **Bloqueios rituais de tom** ("nunca agradeça", "seu parceiro humano"): baixo valor medido para o Armes; o ponto útil (verificar o feedback antes de implementar, contestar com evidência) entra no prompt da rodada de correção em uma linha.
- **Paralelismo de subagentes e worktrees agora.** O app ainda não cria subagentes (T10); quando criar, trazer o contrato "trabalhador não despacha subagente" e "artefatos como arquivos".

### 8.3 Adendo da verificação independente (segunda leitura do repositório e do Armes)

Reli as skills, os prompts de subagente, as referências do SDD, os scripts (só leitura), a extensão do Pi, o plugin do OpenCode, o guia de porte e as especificações de custo. Confirmei as afirmações acima por amostragem nas fontes (ex.: 83% de reescrita de cache em `RELEASE-NOTES.md` v7.0.2; 18 rodadas em v7.0.1; quase 9 horas parado em v6.3.0; 26 revisores no topo; plano novo com 1/4 do tempo e 9/9 nas sondas em v6.4.2) e as inconsistências do Armes 1, 3, 4 e 6 por grep (`armes:bancadas/front-end/bancada.yaml:112`, `armes:src/projects/orquestracao.ts:107`, `armes:docs/DESENHO-VERIFICADORES.md:22`). Acrescento o que faltava:

**Mais inconsistências do Armes frente ao que o superpowers mediu**

9. **Implementador barato executando plano em prosa.** `armes:workflows/plan-and-build.yaml` manda o Planner escrever "passos numerados (máx. 6)... Sem código" e roda o Implementer em `tier: light` com 12 turnos. O superpowers mediu exatamente o contrário como regra de escolha de modelo: os modelos mais baratos levam 2 a 3 vezes mais turnos em trabalho de vários passos (678 de 1197 turnos de subagente eram do modelo mais barato numa rodada) e saem mais caros no total; o nível mais barato só vale quando o plano traz o código completo ou a tarefa é uma correção mecânica de um arquivo; para quem trabalha a partir de prosa, o piso é o intermediário (`skills/subagent-driven-development/SKILL.md`, "Turn count beats token price"; `docs/superpowers/specs/2026-06-09-sdd-task-scoped-review-dispatch-design.md`, Iteration 1). Ou o plano do caminho TAREFA vira contrato (ideia D), ou o Implementer sobe para medium. **Medir:** turnos e US$ por tarefa nos dois arranjos, N≥5.
10. **A ferramenta `perguntar` obriga opções no esquema.** Em `armes:src/projects/fases.ts` (`ferramentasDaFase`), `required: ["pergunta", "opcoes"]`. É uma regra mais forte que o prompt (está no esquema, o lugar onde o Armes mediu que regras funcionam) e empurra o agente para o menu que o superpowers mediu como indutor ("options steer"; perguntas abertas até saber o porquê, sem exemplos de resposta). Correção mínima: `opcoes` opcional quando `textoLivre` é verdadeiro, e um campo `muda_o_que` (o que a resposta muda no que será construído), que funciona como receita estrutural e como filtro de pergunta de enchimento.
11. **O chefe não capta o porquê.** `systemDoChefe` (`armes:src/projects/chefe.ts`) manda todo pedido concreto direto para a bancada ou para "TAREFA:" com resumo de uma linha. Não há o passo "ecoar o pedido + 'Acho que é para...'" nem a separação, no resumo de estado, entre o que o usuário disse e o que o agente preencheu (o superpowers exige que só o que o usuário disse entre como dele; o resto entra como proposta com motivo). Isso alimenta erro de continuidade: decisões do agente passam a parecer decisões do usuário nas execuções seguintes.
12. **Bancadas finas sem descoberta.** `armes:bancadas/api/bancada.yaml` começa em "Levantar os recursos e o contrato" sem fase de conversa e sem plano; não há "Global Constraints" nem verificação por tarefa. No superpowers, nada é construído antes de um design aprovado do tamanho certo (mudança mostrada inteira, doc curto ou doc completo). A forma barata no Armes é reutilizar o mecanismo de fases da front-end com 2 fases genéricas (intenção e contrato; resumo e tarefas) antes da implementação.

**Doutrina de redação, com os números (é a mesma lição medida do Armes, mais detalhada)**

Em `docs/superpowers/specs/2026-06-10-positive-instruction-redesign-design.md` (micro-testes, 5 repetições por redação, pontuação por grep e leitura manual):
- composição de despacho com proibição ("não repita o brief"): 4,4 valores redigitados, **pior que nenhuma orientação** (3,6); receita positiva ("o despacho contém: 1 a 5"): 3,0 com variância zero; receita + uma cláusula de nuance: 3,8 e ruidosa;
- diretiva discreta ("não peça ao revisor para rodar os testes de novo"): 0/5 violações com proibição ou receita, contra 3/5 no controle;
- classificação resultante: **gatilhos por frase** ("se o prompt que você escreve contém 'não aponte'... pare") funcionam; **tabelas de reconhecimento** lidas na hora da decisão funcionam; **proibições discretas** funcionam quando o modelo não tem incentivo contrário; **proibições de composição** saem pela culatra quando o modelo tem agenda própria para a saída; empate vai para o texto mais curto.
- Resultado negativo honesto: o banimento de "TBD/TODO" em planos não mudou nada (0 marcadores em 20 + 40 planos, inclusive no controle) e foi mantido só por custar pouco.
Para o Armes isso vira um critério de revisão de prompts de bancada: cada "Não..." de `armes:bancadas/*/bancada.yaml` deve ser classificado. Os que limitam escrita (`Não grave fora de src/`) são diretivas discretas e ainda são garantidos por `gravarEm` (manter). Os que tentam moldar a forma da saída devem virar receita ("a entrega É: ...") ou campo obrigatório de ferramenta.

**Economia da revisão por tarefa, com os números que faltaram**

- 6.0 fundiu os dois revisores por tarefa (conformidade e qualidade) num só com dois veredictos: go-fractals 47,5 min / 15,7 M tokens / US$ 13,55, melhor que a linha de base em todos os eixos, avaliação às cegas 9/10 contra 7/10. Portanto a "revisão em duas etapas" da descrição antiga hoje é **um revisor, dois veredictos** por tarefa, mais a revisão ampla do branch no fim. O exemplo em `skills/writing-skills/references/discovery.md` ainda fala de duas revisões (é histórico, de antes da fusão).
- Revisores de qualidade que varriam o repositório custavam 4 a 8 vezes o revisor de spec da mesma tarefa (7 de 8 rodaram grep no repositório inteiro); o pacote de diff em arquivo derrubou o revisor final de 33 para 6 turnos.
- Linha `model:` obrigatória no template: a orientação em prosa decaiu no meio da sessão e 17 despachos herdaram o modelo mais caro (+US$ 5 numa rodada). Paralelo direto com a lição do Armes de que regra em prosa não segura: aqui o conserto foi estrutural (campo obrigatório).
- Ledger contra compactação: uma sessão real fez 269 despachos para cerca de 22 tarefas.
- Piso do controlador: 46% dos turnos do controlador são pensamento ou narração sem ferramenta e ele emite uma chamada por mensagem (0 mensagens com várias chamadas em todas as rodadas medidas): "agrupar chamadas" e "pipeline de revisões" foram testados e descartados.

**Detalhes de carga relevantes ao núcleo do Armes**

- O plugin do OpenCode não confia no bloco `<SUBAGENT-STOP>` (a obediência do modelo "não é confiável", issue #2160): detecta a sessão filha pela estrutura (`parentID`) e não injeta o bootstrap do orquestrador nela. No Armes, o equivalente é garantir por código que nenhum texto do chefe ou do fluxo de descoberta entre no contexto dos agentes de execução de uma tarefa (hoje a separação existe por construção; vale um teste que trave isso).
- Injetar em **todos** os formatos de requisição (conversa, compactação, geração) foi necessário para não divergir do prefixo em cache (#2391). Quando o Armes ganhar compactação no laço real (lacuna L10 do PARIDADE), a requisição de resumo precisa do mesmo prefixo que as demais.
- `diagnosing-superpowers/references/context-safety.md`: medir antes de ler (`wc`, linhas acima de 100 mil caracteres), extrair por número de linha e campo, estreitar qualquer resultado acima de 500 caracteres, e tratar texto de transcrição como dado, nunca como instrução. Serve ao Armes como regra de descrição para a ferramenta de leitura quando o alvo é log ou JSONL grande.

**Inconsistências internas do próprio superpowers (cuidado ao copiar)**

- `skills/requesting-code-review/SKILL.md` sugere `BASE_SHA=$(git rev-parse HEAD~1)`, enquanto o SDD proíbe `HEAD~1` porque corta tarefas com vários commits. No Armes, usar sempre o snapshot de antes da execução como base.
- O implementador é instruído a "não chutar, perguntar", e o controlador a "decidir, não parar". Não é contradição (o implementador pergunta ao controlador, o controlador decide), mas ao portar para o Armes é preciso dizer **a quem** cada agente pergunta: agente de tarefa → chefe/código; chefe → usuário só nas quatro paradas.
- TDD diz que exceções se pedem ao humano; o SDD diz para não parar entre tarefas. Na prática, exceções de TDD ficam decididas no plano (tarefa marcada sem teste com motivo), não em tempo de execução.

---

## 9. Riscos e antipadrões

- **Excesso de cerimônia:** o brainstorming 7.0.0 irritou usuários ("perguntas formulaicas"); foram três versões ajustando para menos perguntas. Qualquer fase de descoberta no Armes precisa da saída rápida (A e B acima) e de medição de perguntas por fase.
- **Descrição que resume o fluxo vira atalho:** no Armes, `descricao` de bancada e de técnica que o chefe lê deve dizer quando usar, não como a bancada trabalha, senão o chefe "executa" a descrição no lugar da bancada. **[inferência por analogia ao resultado medido do SDD]**
- **Proibições em problemas de forma saem pela culatra** e cláusulas de nuance degradam receitas boas: ao escrever prompts de bancada, preferir "a saída É: 1, 2, 3" e campos obrigatórios.
- **Paráfrase do orquestrador derruba regras:** o que é requisito tem de ir literal (brief gerado por código).
- **Revisor que defende o defeito** (modelo fraco + plano que manda algo ruim): marcar "mandado pelo plano" como achado Important e decidir com o usuário.
- **Controlador que pré-julga o revisor:** no Armes o prompt do verificador é montado por código, não pelo chefe; manter assim.
- **Laços que não convergem:** revisões completas a cada rodada geram achados novos sem fim; escopar a re-revisão.
- **Memória que não sobrevive à compactação:** regras longas e limites (como o máximo de rodadas) precisam estar no código ou ser relidos no passo; nunca confiar que o modelo lembra.
- **Variância alta e N pequeno:** o superpowers mede com N=5 por portão e ainda vê 44 → 57 min na mesma configuração; o Armes deve manter N≥5 e controle em todas as comparações.
- **Custos ocultos de "boa prática":** fixer por achado, revisor que varre o repositório, re-rodar suítes, colar diffs no contexto, modelo omitido herdando o mais caro.
- **Apagar trabalho do usuário:** limpeza agressiva de worktree/arquivos foi um defeito real recorrente; sem resposta = manter.

---

## 10. Licença e cuidados para adaptar

- **Licença MIT** (`LICENSE`, Copyright 2025 Jesse Vincent). Permite copiar, modificar e redistribuir, inclusive comercialmente, desde que se mantenha o aviso de copyright e a licença nas cópias ou partes substanciais.
- **Cuidados:**
  - Se trouxer texto quase literal (prompts do implementador, do revisor, da checagem do construtor), guardar o aviso MIT junto (ex.: um `LICENSE` ou cabeçalho em `armes:bancadas/<id>/guias/` como já se faz com o ECC em `armes:bancadas/ecc/LICENSE`) e registrar a origem na `tecnica.yaml`. Preferível **reescrever em português** a partir das ideias (o que este relatório faz), o que dispensa a obrigação para o conteúdo, mas manter a atribuição na documentação é boa prática.
  - `skills/writing-skills/references/anthropic-best-practices.md` é cópia de documentação da Anthropic; não copiar sem verificar a licença dela.
  - **Política de execução zero do Armes:** não importar `scripts/` (bash do SDD, servidor do companheiro visual, `find-polluter.sh`) nem hooks; reimplementar em TypeScript no núcleo o que for útil (pacote de diff, task-done, workspace por plano) com testes próprios. Os scripts deles assumem bash, git e caminhos Unix; no Windows eles próprios tiveram vários defeitos.
  - O texto é afinado para modelos de fronteira da família Claude/Codex; ao adaptar para os níveis medium/light do Armes e para outros provedores, **remedir** com micro-testes e controle antes de adotar.
  - O `AGENTS.md` do superpowers avisa que o conteúdo das skills é tratado como código ajustado por evals; ao portar uma regra, levar junto o resultado que a justificou (citado neste relatório) e o cenário que a mede no bench do Armes.
