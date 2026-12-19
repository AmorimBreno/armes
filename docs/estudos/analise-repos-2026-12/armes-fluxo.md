# Armes: o fluxo de desenvolvimento de ponta a ponta (como roda hoje no app)

**Escopo lido**: `src/projects/manager.ts` (inteiro, 2678 linhas), `src/projects/fases.ts`, `orquestracao.ts`, `chefe.ts`, `global.ts` (parte de ferramentas e repasse), `propostas.ts` (modelo), `bancada-config.ts` (ajuste efetivo, ferramentas da bancada), `store.ts` (tipos e limites de leitura), `src/core/session.ts` (roteador do chefe, execução, aprovação, resumo, recuperação, `toolTask`), `src/core/guard.ts`, `src/core/config.ts` (`limitesDaBancada`), `src/agent/loop.ts` (regras de parada e `encerrar`), `src/agent/profile.ts`, `src/ajustes/index.ts` (técnicas e medição), `src/workbench/bancada.ts`, `src/workbench/project-context.ts`, `workflows/*.yaml`, `armes.config.yaml`, as 7 `bancadas/*/bancada.yaml`, `bancadas/front-end/modelo-plano.md` e os guias da Front-end, e os trechos correspondentes de `docs/BANCADAS.md`, `docs/API.md`, `docs/PARIDADE.md`, mais `test/descoberta-fases.test.ts` onde cobre o repasse do chefe.

Convenção: tudo sem marca foi conferido no código (arquivo:linha). **[inferência]** = deduzido do código, não visto rodando.

---

## 1. Como o fluxo funciona hoje

### 1.1 Criação do projeto — `ProjectManager.create` (manager.ts:482-579)

1. Valida nome, tipo (`web | mobile | hardware`), resumo livre opcional (até 2000 caracteres) e modo de permissão (padrão `acceptEdits`).
2. Cria a pasta `<projectsDir>/<slug>`, `.gitignore` com `.armes/` e um `README.md` com nome e resumo.
3. Instancia as bancadas do tipo (`BANCADAS_DO_TIPO`, manager.ts:87-91): web = Front-end, Banco de dados, API; mobile = Interface (usa a definição `front-end`), API, Publicação; hardware = Esquemático, Firmware, Placa. O usuário pode escolher outras na criação (`benches`). Todas começam `idle`.
4. Grava a primeira fala do chefe, **texto fixo sem modelo**, com um cartão `menu` "Por onde você quer começar?" (manager.ts:557-576): "Começar pela descoberta do Front-end" (recomendada quando há bancada com fases), "Desenhar a arquitetura", "Mapear o fluxo de uso", "Montar o plano de execução". Cada opção carrega um texto (`runs`) que, escolhido, é mandado ao chefe como se o usuário tivesse digitado (manager.ts:2183-2186).

Não há nenhuma etapa de requisitos aqui: o insumo é nome, tipo e (talvez) um parágrafo.

### 1.2 O chefe do projeto (chat do projeto)

- É uma `Session` do núcleo fixa por projeto (`projeto:<id>:chat`, manager.ts:965-977), com `persona` = nome + `systemDoChefe` (chefe.ts:16-28) e `context` = `contextText` (manager.ts:1053-1067), e o workflow `workflows/plan-and-build.yaml` (server.ts:174).
- Cada mensagem passa por `Session.handle` (session.ts:700-751): **uma chamada sem ferramentas** ao modelo do nível do chat, com system do chefe e prompt = contexto + "Conversa recente" (até 8 falas de 600 caracteres, `remember`, session.ts:354-357) + a mensagem. Se a resposta começa com `TAREFA:` abre o workflow; senão vira a fala do chefe.
- O contexto do chefe (`contextText`): projeto, bancadas com estado, ids, foco; "Pergunta aberta"/"Aprovação aberta" (`aprovacaoParaOChefe`, manager.ts:1073-1093); o resumo de estado (etapas, pendências, últimas execuções, custo — `resumo`, manager.ts:2397-2434); as 8 últimas decisões; o resumo do projeto; e, fora do corte, `BANCADA_HELP`, `DIAGRAM_HELP` e `ARTEFATO_HELP_BLOCO`. O cabeçalho + estado + decisões + resumo é cortado em **2400 caracteres pelo fim** (manager.ts:1066).
- O chefe **não tem ferramentas**: não lê o plano, os arquivos nem a saída das bancadas. Ele age escrevendo blocos na resposta:
  - ` ```bancada {"bench","pedido","aprovar?","resposta?"}``` ` (orquestracao.ts:26-73; até 3 por resposta, pedido até 2000 caracteres) → `lerPedidosDeBancada` (manager.ts:1108-1124) → `iniciarPedidos` (manager.ts:1149-1176). Se a bancada espera aprovação de fase, o pedido vira "Aprovar" ou "Pedir ajuste"; se espera resposta a pergunta, vira a resposta; senão `startBench(..., {peloChefe: true})`.
  - ` ```diagrama``` ` e ` ```artefato``` ` (diagramas e HTML que ficam no chat/bancada).
  - `TAREFA: ...` → Planner (heavy, só leitura, 6 turnos) → aprovação humana → Implementer (light, ferramentas completas, 12 turnos) — `plan-and-build.yaml`.

### 1.3 Iniciar uma bancada — `startBench` (manager.ts:2209-2308)

1. Recusa se a bancada não tem definição, está rodando/esperando, há restauração ou o teto de gasto do projeto foi atingido (`checkCap`, manager.ts:1433-1437).
2. Bancada com fases: `prepararPasso` (manager.ts:1690-1723) escolhe o passo (pedido, passo interrompido ou o inicial da fase atual) e garante o verificador de outro fabricante (`checarOutroProvedor`, manager.ts:1730-1757 — escolhe sozinho o modelo **mais forte** de outro fabricante e avisa).
3. Marca `running`, tira snapshot git "antes" (`.armes/snapshots.git`), monta o pedido e chama `benchSession(...).startTask(texto)`.
   - Bancada fina (sem fases): `benchTask` (manager.ts:2647-2661) = "Registre o plano e o andamento em `<dir>/PLANO-<id>.md`" + projeto + resumo + etapas + decisões **desta bancada e do projeto** + pedido + caminhos permitidos.
   - Bancada com fases: `pedidoDaFase`/`pedidoDoPasso` (manager.ts:1760-1794, fases.ts:262-314) = plataforma, resumo, lista de fases com estado, plano (ler ou criar do modelo), fase atual com objetivo e entrega, tarefa, nota de continuação, parecer a corrigir, até 40 decisões, o que o usuário disse, como terminar, os guias da fase inteiros e caminhos permitidos.
4. A sessão da bancada tem **um único nó** com o agente principal (ou o agente do passo) — `benchWorkflow` (manager.ts:2601-2637): system = prompt do agente + índice de skills + regra do verificador (técnica) + ajuda de diagrama/artefato; ferramentas do papel; `writePaths` = `gravarEm` + `artefatos/**`; `check` = comando da técnica verificador, se ligada; `verifyBeforeStop` do perfil v17 (desligado para não implementadores nas bancadas com fases); `maxTurns` 60 (autor) / 30 (verificador) nas bancadas com fases, 30 (padrão do perfil) nas finas.
5. Ferramentas extras: comandos e MCP ligados à bancada, `propor_*`, `apresentar_artefato`; nas bancadas com fases, `perguntar`, `concluir_fase`, `definir_tarefas` (só para agentes de fases de descoberta) e `ver_imagem`/`capturar_tela` (manager.ts:1002-1004).
6. Limites da execução: 60 chamadas e 1800 s por passo, mas **US$ 0,50 por execução** continua valendo (`limitesDaBancada`, config.ts:71-77; armes.config.yaml:94-104), salvo se o usuário mudar o teto em Configurações.
7. Toda execução do núcleo começa dizendo no chat "Entendi como uma tarefa. Vou rodar o workflow ..." (session.ts:810) e termina, se `done`, com um **resumo gerado por modelo médio** (`summarize`, session.ts:865 e 1387-1434).

### 1.4 Descoberta em fases (só a bancada Front-end)

Definição em `bancadas/front-end/bancada.yaml:28-93`. Lógica pura em `fases.ts`; cola em `manager.ts`.

| # | Fase | Agente | Tipo | Verificador de design |
|---|---|---|---|---|
| 1 | Referências | designer | descoberta | não |
| 2 | Design system | designer | descoberta | sim |
| 3 | Animações | designer | descoberta | sim |
| 4 | Fluxo do usuário | designer | descoberta | não |
| 5 | Infraestrutura | infra-front | descoberta | não |
| 6 | Resumo e tarefas | designer | descoberta | não |
| 7 | Layout em mockup | implementador | implementação | sim |
| 8 | Elementos | implementador | implementação | sim |
| 9 | Animações na interface | implementador | implementação | sim |
| 10 | Detalhes e acabamento | implementador | implementação | sim |

- **Um passo = uma execução.** O autor termina com `perguntar` (cartão com opções, recomendada, múltipla, texto livre, anexos) ou `concluir_fase` (cartão "Aprovar e seguir / Pedir ajuste"). As duas devolvem `encerrar` e o laço acaba na hora (loop.ts:347-348). A resposta do usuário começa o passo seguinte (`decidirDescoberta`, manager.ts:1842-1893 → `encadear`, manager.ts:1817-1836).
- **Verificação**: depois da entrega numa fase com `verificar`, roda o `verificador-design` (outro fabricante, só leitura, com captura de tela no app) que responde `VEREDITO / NOTAS / CORRIGIR / SLOP`. "corrigir" volta ao autor com o parecer, até `MAX_RODADAS = 2` (fases.ts:19, 170-179); depois vai ao cartão com o parecer, mesmo reprovado.
- **Tarefas**: na fase Resumo o designer chama `definir_tarefas` por fase de implementação; cada tarefa é uma execução (autor → verificador → correções) e no fim de cada fase de implementação há um cartão de checkpoint (fases.ts:151-155).
- **Memória entre execuções**: `plano/front-end.md` (criado de `modelo-plano.md`), as decisões (`b.decisions`) e o estado `b.fase` (`atual, aprovadas, puladas, tarefas, passo, entrega, parecer, modelos`).
- **Limite de turnos**: se o autor bate no limite antes de entregar, o app retoma sozinho uma vez (`MAX_RETOMADAS = 1`, manager.ts:1995-2009); depois a bancada para.
- **Fim**: todas as fases aprovadas → bancada `done` → aviso automático ao chefe se foi ele quem a iniciou (manager.ts:1868-1876).

### 1.5 Fim de execução — `onBenchEnd` (manager.ts:1963-2043)

Snapshot "depois"; detecta "concluída sem alterações" (`writes == 0` e árvore igual). Fases: decide o próximo movimento (`depoisDoPasso`). Fina: `done` marca **todas** as etapas como feitas (manager.ts:2025-2028) e avisa o chefe se `peloChefe`; parada/erro volta a `idle` sem aviso.

### 1.6 O chefe "segue sozinho" — `avisarChefe` (manager.ts:1130-1146)

Só para bancada `done` iniciada pelo chefe. O aviso (orquestracao.ts:95-97) diz apenas o nome da bancada e um detalhe curto ("todas as fases aprovadas; o plano está em ..." ou "terminou sem gravar arquivos"). Até 6 avisos seguidos sem o usuário falar (`MAX_AVISOS_SEGUIDOS`, orquestracao.ts:92).

### 1.7 Chat global (global.ts)

Fora dos projetos; só leitura (`listar_projetos`, `consultar_chefe`, `consultar_custos`) e `repassar_ao_chefe` com confirmação do usuário, que entra no chat do projeto como "Do chat global: ...". Não participa do fluxo de desenvolvimento.

### 1.8 Diagrama do fluxo (texto)

```
[Usuário cria projeto: nome, tipo, resumo opcional]
        |
        v
[create] pasta + README + bancadas do tipo (idle)
        |  fala fixa do chefe + cartão MENU (sem modelo)
        v
[Usuário escolhe opção / digita] ---------------------------------------------+
        |                                                                      |
        v                                                                      |
[CHEFE: 1 chamada sem ferramentas]                                             |
  contexto = estado (cortado em 2400 chars) + 8 falas recentes (600 chars)     |
        |                                                                      |
        +-- conversa / dúvida ---------> resposta no chat                      |
        +-- ```diagrama / ```artefato -> peça no chat (não vai às bancadas)    |
        +-- TAREFA: --> Planner(heavy, leitura) -> [APROVAR/REJEITAR] -> Implementer(light)
        |               (sem snapshot, sem contexto do projeto, teto 8 chamadas) -> resumo
        +-- ```bancada {bench, pedido} ---------------------------------------+
                                                                              |
           (bancada esperando cartão?) --sim--> aprovar/ajustar/responder     |
                         | não                                                |
                         v                                                    |
        [startBench] snapshot "antes" -> sessão da bancada (1 nó, 1 agente)   |
                         |                                                    |
     +-------------------+----------------------+                             |
     | bancada FINA (api, banco, publicacao,    | bancada COM FASES (front-end)
     | esquematico, firmware, placa)            |                             |
     | implementador faz tudo numa execução     |  designer: Referências -> perguntar/concluir
     | (sem perguntar, sem aprovação)           |      -> [cartão] -> Design system -> verificador-design (<=2 correções)
     | verifyBeforeStop (testes após edição)    |      -> [cartão] -> Animações -> verificador -> [cartão]
     | check (se técnica ligada)                |      -> Fluxo -> [cartão] -> Infra (infra-front) -> [cartão]
     | verificador/revisor da definição: NÃO    |      -> Resumo + definir_tarefas -> [cartão]
     |   rodam                                  |  implementador: por tarefa -> verificador-design
     |                                          |      -> checkpoint por fase (4 fases)
     +-------------------+----------------------+                             |
                         v                                                    |
        [onBenchEnd] snapshot "depois"; done -> etapas todas "feitas"         |
                         |                                                    |
          peloChefe && done? --sim--> "Aviso do Armes: X terminou" -----------+
                         | não (usuário iniciou, erro, limite, parado)
                         v
                  [fica parada; ninguém age até o usuário falar]

Etapas exibidas do projeto: Escopo -> <uma por bancada> -> Integração -> Entrega
(Escopo, Integração e Entrega são rótulos derivados do estado, sem nenhum agente por trás)
```

### 1.9 Respostas diretas às perguntas do escopo

- **Quem fala com quem, em que ordem**: usuário ↔ chefe (chat). Chefe → bancada (bloco). Bancada com fases ↔ usuário (cartões `perguntar`/fase, respondidos no cartão ou pelo chat via chefe). Bancada → chefe só pelo aviso automático de fim (nome + uma frase). Bancadas não falam entre si; o único canal é a pasta do projeto.
- **Perguntas e por quem**: (1) menu fixo na criação; (2) o chefe pode perguntar em texto livre (o `BANCADA_HELP` manda perguntar em uma frase só na dúvida pergunta × ajuste); (3) designer e infra-front pela ferramenta `perguntar` (uma por vez, com opções e recomendação); (4) o implementador da Front-end também tem `perguntar`. **As bancadas finas não têm como perguntar nada** (ferramentas de fase só com `temFases`, manager.ts:1002).
- **Aprovação humana**: cartão de cada uma das 10 fases da Front-end (aprovar/ajustar); aprovação do plano no caminho TAREFA (só Aprovar/Rejeitar); permissões de ferramenta (pelo modo); propostas de agentes (`propor_*`); "Retomar a execução interrompida?". **Nenhuma aprovação antes ou depois de API, Banco, Publicação, Esquemático, Firmware, Placa.**
- **Verificação**: (a) `verifyBeforeStop` — o laço devolve o turno se o agente tenta parar com arquivo alterado e não testado ou com o último bash falho (loop.ts:283-291); vale para quem grava, exceto designer/infra; (b) `check` — comando de uma técnica verificador ligada à bancada (session.ts:1187-1198); (c) `regra` — prosa da técnica verificador no system; (d) verificador de design LLM de outro fabricante em 6 das 10 fases da Front-end; (e) autocrítica do designer com `capturar_tela` (prompt); (f) detecção "concluída sem alterações". **Não há**: revisor de código rodando, verificador independente de API/firmware, teste de integração entre bancadas, revisão final do produto.
- **Informação entre bancadas**: só o que o chefe escrever no `pedido` (2000 caracteres, sem ele ter lido nada) e o que o agente decidir abrir na pasta. `benchTask` e `pedidoDaFase` levam só as decisões do projeto + da própria bancada (manager.ts:1784, 2649). O front não recebe contrato de API (ele roda antes); a API não recebe o esquema do banco nem o plano do front; o banco não sabe da API. Só o firmware tem uma dependência explícita no prompt (lê `hw/esquematico/`).
- **Continuidade**: plano por bancada (`plano/front-end.md`; `src/PLANO-api.md`; `db/PLANO-banco-de-dados.md`; `hw/esquematico/PLANO-esquematico.md`...), `b.decisions`, `b.fase`, snapshots (20 por bancada). Perde-se: a conversa do chefe ao recriar a sessão; o histórico do agente entre execuções (cada `startTask` começa do zero); o resumo do projeto e decisões antigas no contexto do chefe (corte de 2400 e janela de 8); os diagramas/arquitetura do chefe (não vão às bancadas).
- **Falhas**: limite de turnos na Front-end → retoma 1 vez; depois fica parada com motivo. Erro/limite/US$ na bancada fina → `idle` com `lastRun.reason`, sem retomada e sem aviso ao chefe. Ajuste pedido → "Pedir ajuste" reabre a fase com o autor (rodada 0), sobre o mesmo artefato. Fechar o app → bancadas voltam a parado; cartões de fase/pergunta continuam respondíveis; aprovações/permissões abertas fecham.
- **Como o chefe decide a próxima bancada**: pela regra em prosa "respeite a ordem natural: o plano do front, o banco" (orquestracao.ts:112) e "siga para a próxima bancada parada que o projeto precisa" (orquestracao.ts:113), lendo só o estado resumido. Nada no código impõe ordem, dependência ou pré-condição.

---

## 2. Pontos fortes (preservar)

1. **Descoberta em fases com uma intenção por execução** e o plano como memória explícita (fases.ts:4-16). É o desenho mais próximo de "brainstorm → spec → plano → execução" e já tem cartões bons (opções, recomendada, texto livre, anexos, múltipla).
2. **Perguntas como última ação, com encerramento por ferramenta** (`encerrar`): evita o agente continuar depois de perguntar e torna cada pergunta retomável depois de fechar o app (reconcile, manager.ts:1195-1206).
3. **Verificador de outro fabricante** com lista concreta de AI slop e critérios positivos (guias/design-verificacao.md), formato de parecer rígido e limite de 2 rodadas.
4. **Tarefas pequenas com foco "faz / não faz"** (guias/implementacao.md) e checkpoint por fase.
5. **Snapshots git antes/depois de cada execução**, com restauração protegida (nada rodando, backup antes de restaurar).
6. **Resiliência**: retomada automática no limite de turnos (uma vez), checkpoint do laço, cartões sobrevivem ao fechar o app, sessões ocupadas só são trocadas quando ficam livres.
7. **Escopos de escrita (`gravarEm`) e caminhos validados**, política de execução zero para conteúdo importado.
8. **Chefe orquestra sem ferramentas e sem modelo extra**: o resumo de estado é montado do banco, sem chamada paga (manager.ts:2392-2434); o roteamento é uma única chamada.
9. **Medição por execução** (modelo, custo, turnos, técnicas) já ligada ao fim de cada run (manager.ts:1408-1430).
10. **Detecção de "concluída sem alterações"** e mensagem explicativa (manager.ts:2033-2041).

---

## 3. Inconsistências encontradas (todas conferidas no código)

### I-01 — O repasse do chefe perde `aprovar` e `resposta` (bug provável, alta)
- **Evidência**: `lerPedidosDeBancada` reconstrói o pedido só com bench e pedido: `ok.push({ bench: b.id, pedido: p.pedido })` (manager.ts:1117). `extrairBancadas` lê os dois campos (orquestracao.ts:63-64) e `iniciarPedidos` depende deles (manager.ts:1156-1157, 1164).
- **Efeito**: no fluxo real (resposta do chefe → `onEvent` → `lerPedidosDeBancada` → `iniciarPedidos`), "o usuário aprovou" com `{"aprovar":true}` e pedido vazio falha com "diga o ajuste no pedido, ou aprove a fase"; com um comentário no pedido, vira **"Pedir ajuste"** e o designer refaz a fase aprovada. A `resposta` exata some e a escolha cai no casamento de palavras do texto (`opcoesDaResposta`), que falha se o usuário não repetiu a opção.
- **Por que os testes não pegam**: `test/descoberta-fases.test.ts:209` e `:491` chamam `iniciarPedidos` direto com a saída de `extrairBancadas`, pulando `lerPedidosDeBancada`.
- **Correção**: `ok.push({ ...p, bench: b.id })`; teste ponta a ponta pelo `send()` com o chefe em modo demo emitindo `aprovar:true`.

### I-02 — Verificador e revisor das definições nunca rodam (config morta, alta)
- **Evidência**: `benchWorkflow` cria um nó com um agente (manager.ts:2601-2634); não há delegação nem segundo nó. O comentário de `AgenteDef.principal` diz que os outros "são chamados por ele ou pelo workflow" (bancada.ts:35), o que não existe. `docs/API.md:386` admite que só o principal roda, mas `docs/BANCADAS.md:35` diz que o verificador entra em API e Firmware.
- **Afetados**: `api` (verificador + revisor), `banco-de-dados` (revisor), `firmware` (verificador), `esquematico`, `placa`, `publicacao` (revisor), `front-end` (revisor). Os prompts (ex.: "Você confere a API sem ter escrito nenhuma linha dela", api/bancada.yaml:39) e as skills deles são texto que nunca chega a um modelo.
- **Correção**: ou um nó de verificação por bancada (verificador independente com testes próprios em `.scratch/`, como os prompts já descrevem), ou tirar os agentes da definição e da UI até existirem.

### I-03 — Bancadas finas não podem perguntar nem pedir aprovação (lacuna de fluxo, alta)
- **Evidência**: `perguntar`/`concluir_fase` só com `temFases(def)` (manager.ts:1002); o workflow da bancada não tem nó `approval` (manager.ts:2617-2634).
- **Efeito**: API, Banco, Esquemático (tensões, fonte, componentes), Firmware, Placa e Publicação decidem tudo sozinhos numa execução e entregam. Contraria o objetivo "tirar todas as dúvidas".
- **Correção**: dar a todas as bancadas o mesmo par de ferramentas e uma fase mínima "Contrato/decisões" com cartão antes de implementar.

### I-04 — O front implementa antes de existir contrato de API ou banco (lacuna de fluxo, alta)
- **Evidência**: a Front-end só termina (e só então avisa o chefe) depois das 4 fases de implementação (manager.ts:1868-1876); o implementador manda ligar cada tela "pelo contrato que já existir" (front-end/bancada.yaml:154); o chefe é instruído a pôr o front e o banco antes (orquestracao.ts:112). Não há passo que gere contrato antes da implementação do front.
- **Efeito [inferência]**: o front inventa rotas ou mocks; a API, depois, define outro contrato; a integração não é verificada por ninguém (I-16).
- **Correção**: separar "descoberta + contrato" de "implementação" por bancada e ordenar: descoberta do produto → arquitetura e contratos (OpenAPI, esquema) → implementações → integração.

### I-05 — O contexto do chefe corta primeiro o resumo do projeto e as decisões (bug provável, alta)
- **Evidência**: `clip(head + rest, 2400)` com `rest` = aprovação aberta (até ~600 da entrega + modelos), estado, decisões e por último o resumo do projeto (manager.ts:1065-1066). As decisões podem ter até 2000 caracteres cada (manager.ts:1854). O comentário diz que o corte "pega o fim", e o fim é justamente o que o usuário escreveu sobre o app.
- **Efeito**: com uma aprovação aberta e poucas decisões longas, o chefe deixa de ver a descrição do produto e decisões que guiam a próxima bancada.
- **Correção**: orçamento por seção (resumo do projeto e decisões-chave fixos no topo, entrega da fase por último), ou um "documento de produto" curto e estável no prefixo.

### I-06 — A conversa do chefe é curta, volátil e é tomada pelos avisos automáticos (bug provável, alta)
- **Evidência**: `convo` guarda 8 falas de até 600 caracteres, só em memória (session.ts:354-357); a sessão fixa nasce com `convo` vazio (session.ts:223-227) e é recriada ao reiniciar o app, ao mudar qualquer configuração (`o.ajustes.onChange → refreshSessions`, manager.ts:326, 426-438), ao renomear o projeto (manager.ts:668, 980-985) e ao trocar a chave. Cada aviso de fim entra como fala do usuário (`avisarChefe` → `send` → `handle` → `remember`, manager.ts:1142; session.ts:705).
- **Efeito**: depois de 3-4 bancadas encadeadas, o pedido original do usuário saiu da janela; depois de mudar o modelo nas Configurações, o chefe esquece tudo o que foi conversado.
- **Correção**: restaurar as últimas falas da tabela de mensagens ao criar a sessão (como `resumeSession` faz, session.ts:537-553) e não contar avisos na janela, ou mantê-los num campo separado.

### I-07 — O chefe decide a próxima bancada sem saber o que a anterior fez (lacuna, média-alta)
- **Evidência**: `avisoDeFim` leva nome + detalhe de uma frase (orquestracao.ts:95-97); o chefe não tem ferramentas para ler o plano; o resumo gerado da execução vai para o chat como mensagem da bancada, não para a conversa do chefe.
- **Efeito**: o `pedido` para a próxima bancada é escrito às cegas; nada garante que a API receba "leia `plano/front-end.md`, seção Infraestrutura".
- **Correção**: um "relatório de entrega" estruturado por bancada (o que foi feito, arquivos, contratos, pendências) gravado e injetado no aviso e no pedido da bancada seguinte.

### I-08 — A escolha "infraestrutura local" não muda as bancadas que o chefe vai rodar (lacuna, média)
- **Evidência**: o guia de infra diz "Bancadas extras: nenhuma" no nível 1 (guias/infra.md:9); o projeto web sempre nasce com API e Banco (manager.ts:88); o chefe vê só 8 decisões (manager.ts:1058) e as aprovações de fase entram como decisões (manager.ts:1854), empurrando a de infraestrutura para fora; ele não lê o plano. O chefe também não pode anexar bancadas que o plano pede (mobile sem Banco: `lerPedidosDeBancada` recusa id desconhecido, manager.ts:1115-1116).
- **Efeito [inferência]**: um app local recebe API e banco; um app mobile que precisa de banco não ganha a bancada. O projeto só fica "concluído" quando **todas** as bancadas estão `done` (manager.ts:829), então bancadas desnecessárias deixam o projeto eternamente "em andamento".
- **Correção**: a fase de infra gravar uma decisão estruturada `bancadasNecessarias` que o manager aplica (marca as outras como "não se aplica" ou propõe anexar).

### I-09 — `concluir_fase` e `perguntar` furam o "testar antes de parar" e o `check` do implementador (bug provável, média)
- **Evidência**: ferramentas de fase vão para todo agente não verificador, inclusive o implementador (manager.ts:1002); `encerrar` termina o laço direto (loop.ts:347-348), antes da checagem de `verifyBeforeStop` (loop.ts:283-291) e do `review`/`check` (loop.ts:298). O verificador de design é só leitura e não roda testes.
- **Efeito**: numa tarefa de implementação, chamar `concluir_fase` (ou perguntar) encerra sem rodar testes; nenhum outro agente roda os testes depois.
- **Correção**: aplicar a regra de parada também quando a ferramenta pede `encerrar` em agente que grava (ou tirar `concluir_fase` do implementador nas tarefas).

### I-10 — Restaurar um snapshot não volta o estado da descoberta nem das outras bancadas (bug provável, média)
- **Evidência**: `restoreBench` só recalcula `files`, zera etapas e marca `restaurado` (manager.ts:2335-2349); `b.fase` (aprovadas, tarefas, passo), `b.decisions` e o estado `done` das outras bancadas ficam como estavam, embora o snapshot valha para a pasta inteira.
- **Efeito**: restaurar a Front-end para antes do design system apaga `plano/front-end.md`/artefatos, mas a fase continua "aprovada"; o próximo passo recebe "O plano ainda não existe: crie-o agora" (fases.ts:298) com fases marcadas como aprovadas. Outras bancadas seguem "concluídas" com arquivos revertidos.
- **Correção**: guardar `b.fase` e decisões junto do snapshot (ou no rótulo) e restaurá-los; avisar quais bancadas foram afetadas e voltá-las a "não concluída".

### I-11 — Caminho TAREFA no projeto: teto de 8 chamadas para Planner (6) + Implementer (12) (bug provável, média)
- **Evidência**: `stop.maxIterations: 8` global (armes.config.yaml:95) vale para o chat do projeto (só as bancadas usam `limitesDaBancada`); cada turno com ferramenta conta uma iteração (`toolTurnPaid` → `guard.record`, session.ts:1222; guard.ts:58, 66); `plan-and-build.yaml` dá 6 turnos ao Planner e 12 ao Implementer (linhas 20 e 44). O próprio arquivo diz que o fluxo usa ~6 só no demo.
- **Efeito [inferência]**: em modo real, o Implementer para por "limite de 8 iterações" depois de poucos turnos.
- **Correção**: limites próprios para o chat do projeto como os da bancada, ou somar `maxTurns` dos nós.

### I-12 — Aprovação do plano no caminho TAREFA não tem "Ajustar" (lacuna, média)
- **Evidência**: o cartão é criado com `["Aprovar", "Rejeitar"]` (manager.ts:1298) e `decide` só mapeia aprovar/rejeitar (manager.ts:2171-2173); o workflow tem `revise: plan` e `maxRevisions: 5` (plan-and-build.yaml:34-35); o núcleo aceita `revise` (session.ts:931-934) e a sessão principal o expõe (server.ts:594-600). O código até traduz `revised` para "Ajustar" (manager.ts:1303), caminho inalcançável.
- **Correção**: terceira opção com texto livre que manda `{kind:"revise", feedback}`.

### I-13 — Caminho TAREFA sem contexto do projeto, sem snapshot e sem escopo (lacuna, média)
- **Evidência**: `handle` chama `execute(text)` com a mensagem crua (session.ts:736-737); o Planner recebe só "Tarefa: {{task}}" (plan-and-build.yaml:25-27), sem resumo, decisões ou planos; snapshots só existem em `startBench`/`restoreBench`/teste (grep `createSnapshot`); o Implementer não tem `writePaths`.
- **Correção**: passar o contexto do chefe ao Planner e tirar snapshot antes de qualquer execução que grava.

### I-14 — Cada passo de bancada paga um resumo extra e põe duas mensagens de sistema no chat (economia, média)
- **Evidência**: `execute` sempre diz "Entendi como uma tarefa. Vou rodar o workflow ..." (session.ts:810) e, em `done`, chama `summarize` no nível médio (session.ts:865, 1409-1426), inclusive nas sessões de bancada, cujo nome é "Commander" (sem `persona`, session.ts:237-239, 1413).
- **Efeito**: na Front-end, cada pergunta, cada entrega, cada parecer do verificador e cada tarefa gera uma chamada paga a mais e duas mensagens de "workflow/resumo" no chat [inferência: a UI não filtra; não achei filtro em `design/catalogo/components/app/core-link.js`]. Também mistura "Commander" com "Chefe do projeto".
- **Correção**: desligar `summarize` e a frase inicial nas sessões de bancada (o manager já monta os cartões e o resumo de estado sem modelo).

### I-15 — Prompts que proíbem caminhos que o `gravarEm` permite (prompt contraditório, média)
- **Evidência**: API — prompt "Não grave fora de src/, test/ e openapi/" (api/bancada.yaml:33) × `gravarEm` com `package.json` (linha 30). Banco — "Grave só em db/, src/db/ e test/" (banco-de-dados/bancada.yaml:28) × `package.json` (linha 25). Front-end — "Não grave fora de src/, app/, public/, test/ e plano/" (front-end/bancada.yaml:156) × `index.html` e `package.json` (linha 148). E `benchTask`/`pedidoDoPasso` ainda acrescentam "Grave só nos caminhos permitidos: ..." com a lista completa (manager.ts:2657; fases.ts:310).
- **Efeito**: o agente recebe duas regras opostas; um app Vite precisa de `index.html` e dependências.
- **Correção**: tirar a lista de pastas do prompt e deixar só a frase gerada do `gravarEm`.

### I-16 — Prompt do implementador da Front-end exige em toda tarefa o que os guias deixam para depois (prompt contraditório, média)
- **Evidência**: o prompt manda "Faça SÓ a tarefa da vez" e "Não antecipe a fase seguinte", mas também que toda tela tenha carregando/vazio/erro, teclado, rótulos e testes passando (front-end/bancada.yaml:152-155). O guia diz que no layout os estados são blocos e acessibilidade/testes ficam em Detalhes (guias/implementacao.md:13-16, 33-35).
- **Correção**: mover as exigências por fase para o objetivo da fase e deixar o prompt neutro.

### I-17 — Skill de revisão anti-slop de código não chega a nenhum agente de código que roda; skill de arquitetura não é usada (config morta, média)
- **Evidência**: `08-code-review-anti-slop` está em `skills.usar` de api e front-end, mas atribuída só aos revisores (que não rodam, I-02); na Front-end, designer, infra-front e verificador-design não têm `skills` e por isso recebem o índice de todas as da bancada (bancada.ts:41, 360), incluindo a 08, enquanto o implementador recebe só 05 e 06 (front-end/bancada.yaml:147). `09-madr-evolutionary-arch` não está em nenhuma bancada (grep só acha manifesto, import e teste).
- **Correção**: dar 08 ao implementador (autocrítica) e a um revisor que rode; usar 09 numa fase de arquitetura/decisões.

### I-18 — Etapas "Escopo", "Integração" e "Entrega" são só rótulos (lacuna de fluxo, média)
- **Evidência**: `steps` (manager.ts:834-844): Escopo vira "feito" quando qualquer bancada sai de `idle`; Integração vira "agora" quando todas estão `done` e "feito" quando o status é `done` — que é a mesma condição, então pula direto; Entrega idem. Nenhum agente roda nessas etapas.
- **Correção**: dar a cada uma um responsável (especificação, testes de integração, revisão final + release) ou tirá-las da tela.

### I-19 — Bancada fina "concluída" marca todas as etapas como feitas e não relê o próprio plano (bug provável, baixa-média)
- **Evidência**: `b.steps = b.steps.map((s) => ({ ...s, done: true }))` em qualquer `done` (manager.ts:2027); `benchTask` diz "Registre o plano e o andamento em ..." mas não manda ler o plano antes (manager.ts:2651); cada execução começa sem histórico.
- **Efeito**: progresso falso (ex.: "Testar contra o contrato" feito sem teste); numa segunda execução a bancada pode recomeçar do zero e sobrescrever o plano.
- **Correção**: o agente marcar etapas por ferramenta (como `definir_tarefas`) e o pedido mandar ler o plano primeiro, como `pedidoDoPasso` faz.

### I-20 — Escopos de escrita das bancadas web se sobrepõem e nada impede bancadas em paralelo (lacuna, média)
- **Evidência**: Front-end `src/**, test/**, package.json` (front-end/bancada.yaml:148); API `src/**, test/**, package.json` (api/bancada.yaml:30); Banco `src/db/**, test/**, package.json` (banco-de-dados/bancada.yaml:25). O chefe pode iniciar até 3 bancadas por resposta (`BANCADA_LIMITES.porResposta`, orquestracao.ts:11) e `startBench` só confere o estado da própria bancada (manager.ts:2217-2219). O plano da API cai em `src/PLANO-api.md`, dentro da pasta que o front também grava (`planFileOf`, manager.ts:2640-2644).
- **Correção**: estrutura de pastas por bancada (ex.: `web/`, `api/`, `db/`) ou trava de escrita por caminho entre sessões do mesmo projeto.

### I-21 — Dois cálculos de "arquivo do plano" com padrões diferentes (duplicação, baixa)
- **Evidência**: `planFileOf` usa o primeiro `gravarEm` de pasta (manager.ts:2640-2644); `planoDe` cai em `PLANO-<id>.md` na raiz (fases.ts:248-250). Uma bancada com fases sem `plano:` gravaria o plano fora do `gravarEm` do designer. Os planos ficam espalhados por pastas diferentes por bancada.
- **Correção**: uma função só e uma pasta única `plano/<bancada>.md` para todas.

### I-22 — Documentação descreve um cartão e um verificador que não existem mais (doc-vs-código, média)
- **Evidência**: `docs/BANCADAS.md:30` lista a Front-end com "implementador (principal), revisor" e `gravarEm` sem `plano/**`; `:54` cita o botão "Pular para a implementação", mas `opcoesDoCartao` devolve só aprovar/ajustar (fases.ts:217) e `decide` recusa opção fora do cartão (manager.ts:2165); `:57` diz que a bancada para num cartão de escolha de modelo, mas `checarOutroProvedor` escolhe sozinho (manager.ts:1749-1756) e o ramo `modeloPara` de `decidirDescoberta` (manager.ts:1860-1862) nunca é criado. `docs/PARIDADE.md:13` ainda diz que o app não executa ferramentas; `:20` que não há memória de projeto (há código, I-23); `:31` que não há MCP (há, `toolMcp`, bancada-config.ts:180-202). O comentário `chatWorkflow` "o mesmo da config" (manager.ts:172) é falso: a config aponta `plan-and-implement.yaml` (armes.config.yaml:111) e os projetos usam `plan-and-build.yaml` (server.ts:174).
- **Correção**: atualizar BANCADAS.md e PARIDADE.md; tirar `OPC_PULAR` e `modeloPara` ou reexpô-los de propósito.

### I-23 — Memória de projeto implementada e nunca chamada (config morta, média)
- **Evidência**: `loadProjectContext` (project-context.ts:186-261) lê `AGENTS.md`/`CLAUDE.md` com `@includes` seguros e bloco para prefixo estável; nenhum arquivo importa a função (grep só acha a definição).
- **Correção**: injetar no system dos agentes das bancadas e no chefe (prefixo estável, sem quebrar cache), e fazer a descoberta gravar um `AGENTS.md` do projeto.

### I-24 — Campo `workflow` da definição de bancada é aceito e ignorado (config morta, baixa)
- **Evidência**: validado e guardado (bancada.ts:256-257, 319) e nunca lido (grep `def.workflow` vazio); `benchWorkflow` ignora. `docs/API.md:343` reconhece que trocar o grafo por bancada "fica para depois".
- **Correção**: recusar o campo até existir, ou implementá-lo (seria o lugar natural para o nó de verificação de I-02).

### I-25 — Medição atribui a técnica "verificador" a execuções em que ela não valeu (bug provável, média, porque contamina A/B)
- **Evidência**: na execução, o verificador só vale se estiver ligado à bancada (`primeiro("verificador", false)`, ajustes/index.ts:272); na medição, um verificador ativo e não ligado conta como usado (`tecnicasDaExecucao`, ajustes/index.ts:246, último termo do `||`). O perfil v17 também é atribuído aos passos do designer/infra, onde `verifyBeforeStop` foi zerado (manager.ts:2604, 2631).
- **Correção**: medir a partir do `usadas` efetivo da sessão e do perfil efetivo do nó.

### I-26 — Parecer sem "VEREDITO" e sem lista vira aprovado (bug provável, baixa)
- **Evidência**: `lerParecer` aprova quando não acha `VEREDITO` e não há linha começando com "- " (fases.ts:131-132); um parecer em prosa, truncado ou com erro de formato passa.
- **Correção**: falha segura (como `parseJudge`, session.ts:1362): sem veredito legível = corrigir, com uma nova tentativa de formato.

### I-27 — Decisões poluídas pelas aprovações de fase (bug provável, baixa-média)
- **Evidência**: toda resposta a cartão vira decisão, inclusive "Aprovar a fase X?" → "Aprovar e seguir" (manager.ts:1853-1854). O chefe vê as 8 últimas (manager.ts:1058); a fase vê as 40 últimas (manager.ts:1784).
- **Efeito**: decisões de produto (público, infra, navegação) são empurradas para fora pelas aprovações.
- **Correção**: separar `aprovacoes` de `decisoes` e guardar decisões com chave (tema) para substituir em vez de acumular.

### I-28 — Regras contraditórias do chefe para "arquitetura" e "plano" (prompt contraditório, baixa)
- **Evidência**: o menu manda "Desenhe a arquitetura do projeto" (manager.ts:561); o system do chefe diz que pedido de "projetar/planejar" vai para a bancada (chefe.ts:20); o contexto diz que desenhar arquitetura "NÃO é TAREFA: responda com o bloco diagrama" (manager.ts:1066); `BANCADA_HELP` manda iniciar a descoberta da Front-end primeiro quando o pedido é "construir, planejar ou desenhar o app" (orquestracao.ts:111).
- **Efeito [inferência]**: a mesma opção do menu pode virar um diagrama inventado sem leitura, ou o início da descoberta do front. O diagrama não é passado a nenhuma bancada (benchTask não inclui diagramas).

### I-29 — Orquestração para em silêncio quando o usuário inicia a bancada ou ela falha (lacuna, média)
- **Evidência**: `avisarChefe` exige `b.peloChefe` e `state === "done"` (manager.ts:1134); `startBench` sem `peloChefe` apaga a marca (manager.ts:2244-2247). Erro, limite de US$ ou de turnos (fora da retomada única da Front-end) deixam a bancada `idle` sem aviso.
- **Efeito**: o usuário vê "Concluído" ou "Parado" e não há próximo passo sugerido.
- **Correção**: avisar o chefe em todo fim (com o motivo), e o chefe propor retomar, ajustar ou seguir.

### I-30 — Verificador de design sempre no modelo mais caro de outro fabricante (economia, baixa-média)
- **Evidência**: `checarOutroProvedor` ordena por `nivelSugerido` com `heavy` primeiro e pega o primeiro (manager.ts:1735-1749). A lição medida do bench diz que verificador independente no fim dobrou o custo sem discriminar; aqui ele roda até 3 vezes por entrega em 6 fases e em cada tarefa de implementação.
- **Correção**: nível médio por padrão com a escolha do usuário, e medir taxa de reprovação útil por fase antes de ampliar.

Observações menores conferidas: `cartaoAberto` e `reconcile` leem as últimas 500 mensagens (store.ts:326), então um cartão muito antigo numa descoberta longa pode deixar de ser achado; `propor_*` está nas `extraTools` do chat, mas o roteador do chefe chama o modelo sem ferramentas (session.ts:720-734), então só o Planner/Implementer do caminho TAREFA as vê.

---

## 4. Lacunas em relação ao objetivo do dono

### G-01 — Falta uma especificação do produto com critérios de aceite
O "Escopo" é o resumo opcional da criação. A única especificação é a seção Visão do plano do front (modelo-plano.md), escopada à interface. Não há requisitos funcionais, fora de escopo do produto todo, critérios de aceite verificáveis por funcionalidade, nem um documento que todas as bancadas leiam. Sem isso, nenhum verificador tem contra o quê conferir além de estética.

### G-02 — Falta arquitetura e contrato entre bancadas
Nenhuma etapa produz arquitetura (componentes, fronteiras, stack, ADRs) nem contratos (OpenAPI, esquema do banco, pinagem no hardware) **antes** das implementações. A skill `09-madr` existe e está parada. O diagrama "Desenhar a arquitetura" do menu é feito pelo chefe sem ler nada e não vincula ninguém.

### G-03 — Falta memória de projeto compartilhada
Cada bancada só vê as próprias decisões e o próprio plano. `loadProjectContext` está pronto e desligado. Não há um arquivo único (tipo `AGENTS.md` do projeto) com stack, convenções, decisões e contratos, no prefixo estável de todos os agentes.

### G-04 — Bancadas finas sem metodologia
Seis das sete bancadas são "um prompt curto + etapas": sem perguntas, sem plano aprovado, sem tarefas, sem verificador rodando, sem TDD imposto além do `verifyBeforeStop` genérico. O contraste com a Front-end é grande; a qualidade do resultado depende do prompt de 3 linhas.

### G-05 — Falta verificação de integração e revisão final do produto
Não existe "front chama API que grava no banco" testado de ponta a ponta, nem um revisor final que leia o produto inteiro contra a especificação (continuidade, inconsistências entre bancadas, slop de código). A etapa "Integração" é rótulo.

### G-06 — Verificação pouco baseada em evidência executável
O único verificador que roda é LLM e visual (Front-end). As lições medidas dizem que juiz que só lê texto reprova soluções certas e que verificador no fim dobra o custo; o que discriminou foi o ambiente e os testes. Falta: testes de aceite gerados da especificação antes do código, comando de verificação do projeto (`check`) configurado por padrão nas bancadas (hoje só se o usuário ligar uma técnica), e evidência (saída do teste) anexada ao cartão.

### G-07 — Falta release
Web e hardware não têm etapa de publicação/entrega; mobile tem a bancada Publicação, fina. Não há build de produção verificado, checklist de entrega, README de uso ou changelog do projeto.

### G-08 — O usuário fica sem saber em pontos-chave
- Quando uma bancada fina começa, o que ela vai fazer e quando termina, sem nenhum cartão no meio.
- Quando a orquestração para (I-29).
- Por que uma bancada foi ou não iniciada depois da Front-end (o chefe não explica com base no plano, que não lê).
- O ruído de "Entendi como uma tarefa..." e resumos por passo esconde o que importa (I-14).
- O progresso das bancadas finas é falso (I-19) e as etapas do projeto também (I-18).
- Não há uma visão "o que já foi decidido e o que falta decidir" do produto todo.

### G-09 — As dúvidas tiradas são quase só visuais
A descoberta pergunta referências, design, animação, fluxo de telas e nível de infra. Não pergunta: público e casos de uso principais, regras de negócio, dados e entidades, autenticação e papéis, integrações externas, requisitos não funcionais (desempenho, privacidade, offline), critérios de pronto. O chefe não tem roteiro de perguntas de engenharia.

### G-10 — Economia: chamadas que não agregam e verificador caro
Resumo pago por passo (I-14); verificador sempre no nível pesado de outro fabricante (I-30); guias inteiros (até 20 mil caracteres cada) colados no pedido de todo passo, inclusive o modelo do plano na fase Resumo (fases.ts:308-309) [inferência: parte disso poderia ficar no prefixo estável do system, que é cacheado, em vez do prompt variável]. Do lado positivo, o chefe é barato (1 chamada sem ferramentas) e não há classificação de dificuldade prévia (lição AUC 0,50 respeitada).

### G-11 — Continuidade frágil entre execuções e restaurações
Conversa do chefe volátil (I-06); corte do contexto (I-05); decisões poluídas (I-27); restauração que desalinha estado e disco (I-10); bancada fina sem reler o plano (I-19).

---

## 5. Perguntas em aberto (só o dono responde)

1. A descoberta deve passar a ser **do projeto** (produto, requisitos, critérios de aceite, arquitetura, contratos) e não só do front? Quem conduz: o chefe com ferramentas de leitura/pergunta, ou uma bancada "Produto/Arquitetura" nova?
2. Para as bancadas finas, prefere uma fase mínima padrão (perguntas → contrato aprovado → implementação por tarefas → verificação) ou manter "uma execução" e só ligar um verificador por testes?
3. Verificadores LLM: aceita limitar a fases onde já provaram valor (visual) e investir em verificação executável (testes de aceite/contrato, fuzz barato) nas bancadas de código, dado o que o bench mediu?
4. A ordem padrão deve ser contratual (banco/API antes da implementação do front) mesmo que a descoberta visual comece primeiro?
5. O chefe pode ganhar ferramentas só de leitura (plano, relatórios de entrega) e de anexar/descartar bancadas, ou ele deve continuar sem ferramentas por custo/cache?
6. As bancadas do tipo devem ser decididas pela infraestrutura escolhida (local = só front) em vez de fixas na criação?
7. Qual o critério de "projeto concluído" e o que é "entrega" para web e hardware (build, deploy, README, pacote)?
8. Bancadas podem rodar em paralelo no mesmo projeto, ou prefere serializar até existir separação de pastas/trava de escrita?
9. Os resumos pagos por passo e as mensagens "Entendi como uma tarefa" nas bancadas têm algum uso para você, ou podem sair?
10. Quanto de autonomia o chefe deve ter para encadear bancadas sem confirmação (hoje até 6 seguidas)?
