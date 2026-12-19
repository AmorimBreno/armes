# Dimensão: continuidade entre bancadas e sessões, memória do projeto e mapa do código (nativos em TypeScript)

Escopo: como o Armes evita (ou não) erros de continuidade e inconsistências entre bancadas, fases e sessões, e o que trazer de
claude-mem, graphify, ECC, superpowers e andrej-karpathy-skills, seguindo a decisão 1 do dono (tudo reimplementado em TS dentro
do Armes, sem servidores externos). Código do Armes conferido no commit `1405cec`. Repositórios lidos sem executar nada.

## 0. Resumo executivo

**Diagnóstico em uma frase:** hoje a continuidade do Armes depende de três coisas frágeis: pares pergunta→resposta acumulados
sem status e cortados em tetos diferentes (8, 40 ou sem teto), um arquivo de plano que o próprio agente escolhe escrever, e um
chefe com 8 falas de 600 caracteres em memória volátil. A memória de projeto que já existe (`project-context.ts`) não tem
chamador, as bancadas não leem o que as outras produziram, e o chefe encadeia a próxima bancada sabendo só o nome da anterior.

**Mínimo viável (etapa 1, cerca de 2 a 3 semanas, zero chamada LLM nova):**

1. CONT-01: ligar `loadProjectContext` no system de bancadas e chefe.
2. CONT-02: um único montador do bloco `<estado_projeto>`, congelado por execução, na cabeça do primeiro pedido.
3. CONT-03: registro de decisões com id, tema e status no lugar das janelas móveis; aprovações separadas.
4. CONT-04: handoff estruturado com evidência validada por código em `concluir_fase` e numa nova `concluir_bancada`.
5. CONT-05: o aviso ao chefe leva o handoff; pendência bloqueante ou entrega vazia não encadeia.
6. CONT-06: artefatos de passagem declarados (`produz`/`consome`) com hash e detecção de desatualização.
7. CONT-07: conversa do chefe persistente, textos fixos no system, orçamento por seção.
8. CONT-08: bench de continuidade e testes de cache para medir tudo acima antes de promover.

**Etapa 2 (governança barata):** CONT-09 (suposições visíveis com portão de conflito), CONT-10 (zona de exclusão), CONT-11
(glossário), CONT-12 (resumo determinístico no lugar do resumo por LLM), CONT-13 (restauração coerente e guarda do plano).

**Etapa 3 (memória de longo prazo):** CONT-14 (observações derivadas de sinais do próprio Armes), CONT-15 (ferramenta `memoria`
em camadas com FTS5), CONT-16 (compactação em fronteira por recomeço semeado).

**Etapa 4 (mapa do código):** CONT-17 (núcleo do mapa TS/JS com SQLite e atualização incremental por hash), CONT-18
(ferramenta `mapa` e resumo congelado), CONT-19 (`afetados` e verificadores determinísticos, escalada entre bancadas).

**Transversal:** CONT-20 define o que cada nível de verificação (forte, equilibrada, econômica) liga nesta dimensão, e onde o
chefe pergunta.

---

## 1. Como o Armes trata esta dimensão hoje

| Peça | O que existe | Evidência | Problema |
|---|---|---|---|
| Memória estática do projeto | `loadProjectContext` lê `AGENTS.md`/`CLAUDE.md`/`.claude/CLAUDE.md`, expande `@include` seguro, bloqueia segredos, devolve `<memoria_projeto>` com teto de 12 mil caracteres, sem dados voláteis | `src/workbench/project-context.ts:186-261`, `:21-25`, `:31-49`; teste em `test/project-context.test.ts` | Nenhum chamador em `src/` (grep só acha a definição). INC-18 |
| Decisões | Pares `{q, a, at}` no projeto e em cada bancada, sem id, sem tema, sem status | `src/projects/store.ts:31`, `:133` | Toda resposta a cartão vira decisão, inclusive "Aprovar e seguir" (`manager.ts:1854`, INC-36) |
| Tetos de decisões | Chefe: 8 últimas (`manager.ts:1058`); resumo/chat global: 8 (`manager.ts:2406`); passo de fase: 40 (`manager.ts:1784`); bancada sem fases: todas (`manager.ts:2649`) | idem | Quatro visões diferentes do mesmo fato; o chefe, que redige os pedidos, vê menos que a bancada. INC-11, INC-15 |
| Silos entre bancadas | `benchTask` junta só decisões do projeto e da própria bancada; não cita planos nem contratos das outras | `manager.ts:2647-2662` | API e banco não leem o plano do front nem a infraestrutura escolhida. INC-11 |
| Nomes de plano | `plano/front-end.md` (definição) x `src/PLANO-api.md` (calculado do primeiro `gravarEm`) | `bancadas/front-end/bancada.yaml:15`; `manager.ts:2640-2644`; `fases.ts:248-250` | Dois cálculos; ninguém sabe onde procurar. INC-49 |
| Memória entre execuções da bancada | O plano, relido a cada passo por instrução em prosa | `fases.ts:298` | Depende do agente gravar; nada confere seções; restauração de snapshot desalinha o estado (INC-23) |
| Fim de fase | `concluir_fase(resumo)` com um único campo de texto livre até 2000 caracteres | `fases.ts:384-399` | Sem evidência, sem pendências, sem estado de arquivos; o resumo vira o cartão e o pedido do verificador sem checagem |
| Fim de bancada sem fases | Marca todas as etapas feitas e avisa o chefe | `manager.ts:2027-2029` | Progresso fictício (INC-34); aviso sem conteúdo |
| Aviso ao chefe | `avisoDeFim(nome, id, detalhe)`: nome e uma frase | `orquestracao.ts:95-97`; `manager.ts:1130-1146` | O chefe encadeia às cegas; pendências deixadas no texto final se perdem. INC-12. Só avisa se `done` e `peloChefe` (INC-21) |
| Conversa do chefe | `remember` guarda 8 falas cortadas em 600 caracteres, em memória; avisos automáticos entram como fala do usuário | `src/core/session.ts:354-357`, `:700-724` | Pedido original some depois de 3 ou 4 bancadas; trocar ajuste recria a sessão vazia. INC-14 |
| Contexto do chefe | `clip(head + rest, 2400)` com o resumo do projeto e as decisões no fim (cortados primeiro); `BANCADA_HELP`, `DIAGRAM_HELP`, `ARTEFATO_HELP_BLOCO` no prompt, depois do estado dinâmico | `manager.ts:1065-1066` | INC-15 e INC-37 (prefixo não cacheável) |
| Resumo de execução | Chamada LLM (nível medium) ao fim de cada execução, inclusive cada passo de bancada | `src/core/session.ts:1387-1413`; frase fixa em `:810` | Custo sem ganho de continuidade (o texto não é estruturado nem reaproveitado). INC-28 |
| Evidência de arquivos | O manager já conta escritas e guarda caminhos a partir dos eventos `tool` com `status ok` | `manager.ts:1336-1342` | Bom sinal estruturado, hoje só usado para `b.files` e "concluída sem alterações" |
| Snapshots | Snapshot antes/depois de cada execução; `diffSnapshot` lista `added/modified/deleted` e o patch | `src/workbench/git-snapshot.ts:237`, `:339-370`; `manager.ts:1969-1973` | Base pronta para handoff, ressurreição, afetados; hoje não alimenta nenhum deles |
| Cache | Sistema e ferramentas estáveis; bloco dinâmico entra no histórico de forma permanente para o breakpoint do pi-ai | `src/agent/loop.ts:257-270`; teste `test/cache-prefix.test.ts:35` | Qualquer bloco novo precisa ser congelado por execução |
| Ponto de inserção | System do agente = prompt do papel + `toolNote` + `<ambiente>` (data do dia) | `src/core/session.ts:1071`; `src/agent/profile.ts:90-96` | Lugar natural para `<memoria_projeto>` (estável por projeto) |
| Mapa do código | Não existe. Ferramentas: `read_file`, `write_file`, `edit_file`, `list_dir`, `bash`, em ordem fixa | `src/agent/profile.ts:32-38` | Sem análise de impacto; nenhuma checagem cruzada entre bancadas |
| Busca textual local | `node:sqlite` já em uso; FTS5 com `remove_diacritics 2` funciona no Node 24.14 local (testei: "decisao" casa "Decisão") | `src/projects/store.ts:172-191` | Não conferi no Node embutido do Electron 45.3.1 |

Resumo: há boas peças soltas (snapshots com diff, eventos estruturados de ferramenta, memória estática pronta, laço com cache
cuidadoso), mas nenhuma camada junta "o que foi decidido, o que foi entregue, como se sabe, o que ficou pendente, o que outra
bancada precisa ler". As inconsistências INC-10, 11, 12, 14, 15, 18, 21, 23, 28, 34, 36, 37 e 49 são sintomas dessa ausência.

---

## 2. Melhores práticas dos repositórios, comparadas

### 2.1 O que cada um oferece nesta dimensão

| Repositório | Técnica central | Força | Fraqueza para o Armes | Fonte conferida |
|---|---|---|---|---|
| **claude-mem** | Observações tipadas (tipo, título, fatos, conceitos, arquivos lidos/alterados) geradas por um observador LLM a cada uso de ferramenta; recuperação em escada (busca devolve índice com ids → linha do tempo → detalhes só dos escolhidos); bloco de início de sessão ajustado por orçamento (renderiza, mede, descarta na ordem de menor perda, conta o que ficou de fora) | O melhor desenho de **recuperação** e de **formato** de memória; regras de uso escritas nas descrições das ferramentas; "título é história, não estado atual" | O observador por chamada de ferramenta é o item mais caro (centenas de chamadas por sessão); worker Bun, Chroma e hooks contrariam a decisão 1 e a execução zero | `plugin/modes/code.json:5-102` (tipos e conceitos); `src/servers/mcp-server.ts:770` (`search`), `:813` (`timeline`), `:844` (`get_observations`); `src/services/context/ContextBudget.ts` |
| **graphify** | Grafo do código com confiança por aresta (extraída, inferida, ambígua), atualização incremental por hash, consultas tersas `arquivo:linha`, `affected` (travessia reversa), guarda de encolhimento do grafo | O melhor desenho de **mapa** e de **impacto**; preferir não ligar a ligar errado; admite sub-relato de chamadores | Python, Leiden, extração semântica por LLM, lembrete em toda leitura (o próprio projeto mediu que custava mais do que economizava) | `graphify/affected.py`, `graphify/terse.py`, `graphify/cache.py`, `graphify/reflect.py` |
| **ECC** | Decisão como registro com status (ativa, substituída, precisa confirmar) e substituição só por marca humana; `CONTEXT.md` só com linguagem do domínio; handoff com seções fixas (o que funcionou e como se sabe, o que não funcionou e por quê, estado dos arquivos, próximo passo); compactação só em fronteira lógica; zona de exclusão com checagem de ressurreição | O melhor desenho de **governança**: dono canônico por fato, "memória é evidência, não certeza", nada vira regra sem revisão humana | Muita coisa depende de hooks de shell e runtime próprio; volume enorme de skills | `skills/unified-memory/SKILL.md:93`, `:170`; `skills/context-and-decisions/SKILL.md:43`; `skills/strategic-compact/SKILL.md:32-37`; `skills/docs-governance/scripts/audit-docs.py:332` (`check_status_resurrection`); `commands/save-session.md` |
| **superpowers** | Ledger com identidade na primeira linha; registro "Ruling: decisão — por quê — custo se errado" em vez de parar; só quatro motivos param; depois de compactação, confiar no ledger e no git, não na lembrança | O melhor desenho de **decisão do agente durante a execução** e de recuperação após perda de contexto | Ledger em arquivo solto, sem estrutura consultável; decisões e minors não ficam no git | `skills/subagent-driven-development/SKILL.md:19-25`, `:125-132` |
| **andrej-karpathy-skills** | Declarar suposições; mudanças cirúrgicas; mencionar código morto em vez de apagar | Reforça a decisão 3 (suposição visível) | Só prosa; o Armes mediu que prosa no prompt geral não ajuda | relatório `karpathy-skills.md` §3.1, §8.2 C |

### 2.2 Qual serve melhor ao Armes, por parte

- **Registro de decisões e glossário: ECC.** O formato de status com substituição explícita resolve diretamente a janela
  móvel e as quatro visões diferentes. Combina com o "Ruling" do superpowers para as decisões que o agente toma sozinho, que
  é exatamente a "suposição visível" da decisão 3.
- **Handoff: ECC (seções) + superpowers (identidade e "confie no git").** O Armes tem algo que nenhum dos dois tem: snapshot
  git por execução e eventos de ferramenta estruturados. Então o estado dos arquivos e a prova dos comandos podem ser
  **preenchidos e conferidos por código**, e o agente só escreve o que só ele sabe (o que aprendeu, o que não funcionou, o que
  falta). Isso segue a lição medida de que ambiente e estrutura valem mais que prosa.
- **Memória de longo prazo: formato e recuperação do claude-mem, captura própria do Armes.** Copiar o modelo de observação e
  a escada índice → linha do tempo → detalhes. Trocar o observador LLM por **derivação determinística** a partir do handoff,
  do diff, dos eventos e dos pareceres. Zero chamada nova (lição v19: verificador a mais dobrou o custo sem discriminar).
- **Mapa do código: graphify, só a parte determinística.** AST de TS/JS, ids sem perdas (`caminho#Qualificado`), SQLite em
  vez de JSON, incremental por hash, `afetados` e consultas tersas. Nada de LLM, comunidades ou visualização.
- **Compactação: ECC (fronteira) + claude-mem (recomeço semeado).** O Armes já tem o mecanismo de retomada por limite de
  turnos (`fases.ts:60-62`, `manager.ts:1996-2008`); basta generalizar o gatilho para contexto cheio.
- **Karpathy:** entra só como critério escrito nas descrições de `registrar_decisao` e `perguntar`, não como texto geral.

### 2.3 Arquitetura alvo do contexto (o desenho que todas as propostas respeitam)

Pedido de uma execução de bancada, do mais estável ao mais volátil:

```
[system]   prompt do papel + índice de skills + toolNote + <ambiente> + <memoria_projeto>   ← muda só se AGENTS.md mudar
[tools]    5 canônicas + memoria + mapa (posição fixa) + extras da bancada/fase              ← muda só por técnica
[msg 1]    <estado_projeto> congelado: decisões ativas (por id) → glossário → zona de exclusão
           → artefatos de passagem (caminho, versão, hash) → resumo do mapa → último handoff desta
           bancada e das dependências (embrulhado como histórico + "o que mudou desde então")
           depois: pedido do passo (fase, tarefa, guias, gravarEm)
[msgs ...] histórico do laço; fatos novos entram como resultado de ferramenta ou mensagem anexada
```

Regras de cache (derivadas das lições medidas): nada no system ou nas ferramentas muda durante a execução; o
`<estado_projeto>` é montado uma vez antes do primeiro turno e nunca reescrito; datas absolutas, nunca relativas; listas em
ordem estável (id), nunca "as N mais recentes" que deslizam; nada de contador, custo ou orçamento por turno (2,8x o custo);
nada de podar histórico (+28% a 45%). O ganho de cache **entre** execuções consecutivas (mesmo system e mesmo
`<estado_projeto>`) é inferência e depende do provedor; o compromisso firme é não piorar o cache **dentro** da execução.

---

## 3. Propostas

Legenda: tipo segue o esquema do pedido; esforço P (até 3 dias), M (1 a 2 semanas), G (mais de 2 semanas), estimativas por
inferência.

### CONT-01. Ligar a memória do projeto no system de bancadas, fases, TAREFA e chefe

- **Problema:** `loadProjectContext` está pronto e testado, mas sem chamador (`src/workbench/project-context.ts:186`; grep em
  `src/` só acha a definição). Nenhum agente recebe convenções do projeto do usuário. INC-18.
- **Mudança:**
  - Em `Session.toolTask` (`src/core/session.ts:1071`), anexar `loadProjectContext(this.project).block` ao fim do `system`,
    depois de `buildAmbienteBlock`. Melhor: o manager passa o bloco já calculado via `SessionOptions` (campo novo
    `memoriaProjeto`), calculado uma vez por execução em `startBench` para não reler o disco por nó.
  - No chefe, anexar o bloco a `systemDoChefe` (`src/projects/chefe.ts:16-28`).
  - No caminho TAREFA (`workflows/plan-and-build.yaml`), o mesmo via `toolTask` (corrige parte de INC-26).
  - Mostrar na UI `files`, `chars` e `truncated` (o retorno já traz).
  - A descoberta grava um `AGENTS.md` curto do projeto do usuário que **só aponta** (planos em `plano/`, decisões na aba
    Decisões, artefatos de passagem), seguindo a regra do ECC de dono canônico por fato e de não copiar conteúdo.
  - Atualizar `docs/PARIDADE.md` (linha que diz que não existe; INC-45).
- **Origem:** ECC `living-docs-governance` e `unified-memory` (dono canônico, apontadores); superpowers (bootstrap estável no
  prefixo). A implementação é do próprio Armes.
- **Tipo:** correcao. **Impacto:** medio. **Esforço:** P.
- **Custo/tokens:** até cerca de 3 mil tokens por execução, escritos no cache uma vez e lidos com desconto nos turnos seguintes;
  zero quando o projeto não tem `AGENTS.md`.
- **Medir:** `test/cache-prefix.test.ts` estendido com o bloco (bytes idênticos entre turnos); tarefa do bench com convenção
  não óbvia num `AGENTS.md` (a convenção é seguida? com e sem o bloco, N≥5).
- **Depende de:** INC-18. Nenhuma outra.

### CONT-02. Um montador único do bloco `<estado_projeto>`, congelado por execução

- **Problema:** cada caminho monta o contexto à sua maneira: `benchTask` (`manager.ts:2647-2662`), `pedidoDaFase`
  (`manager.ts:1760-1793`), `contextText` do chefe (`manager.ts:1053-1067`), TAREFA sem nada (INC-26). Daí os tetos
  diferentes, os silos e o corte do resumo do projeto.
- **Mudança:**
  - Módulo novo `src/projects/estado-projeto.ts` com `montarEstadoProjeto(pid, { bancada?, papel, orcamento })`, que devolve
    um texto determinístico em seções fixas, na ordem de volatilidade da seção 2.3: decisões ativas (CONT-03), glossário
    (CONT-11), zona de exclusão (CONT-10), artefatos de passagem (CONT-06), resumo do mapa (CONT-18), handoffs (CONT-04).
  - Orçamento por seção com a lógica do `ContextBudget` do claude-mem: renderizar, medir, descartar na ordem de menor perda
    (narrativas de handoff antigo → itens de baixo valor → nunca decisões do usuário), nunca cortar item ao meio, e **dizer o
    que ficou de fora** com o caminho para recuperar ("12 decisões substituídas: memoria buscar tipo=decisao").
  - `benchTask`, `pedidoDoPasso` e o nó `plan` da TAREFA passam a receber esse texto como primeira parte do pedido (a mensagem
    1). O bloco é calculado uma vez por execução em `startBench` e não muda até o fim.
  - Remover os quatro cortes avulsos (`slice(-8)`, `slice(-40)`, sem teto) em favor do montador.
- **Origem:** claude-mem `src/services/context/ContextBudget.ts` (ordem de descarte e contagem do que ficou fora);
  graphify (falha explícita em vez de silêncio).
- **Tipo:** nucleo. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** em projetos longos, reduz (a bancada sem fases hoje recebe todas as decisões sem teto); em projetos curtos,
  neutro. Cacheável por estar congelado.
- **Medir:** teste unitário de determinismo (mesma entrada → mesmos bytes; ordem por id); teste de cache por turno; no bench de
  continuidade (CONT-08), taxa de violação de decisão antiga.
- **Depende de:** CONT-03 (conteúdo principal). INC-11, INC-15, INC-26.

### CONT-03. Registro de decisões com id, tema e status no lugar da janela móvel

- **Problema:** decisões são pares sem identidade (`store.ts:31`, `:133`); toda resposta a cartão vira decisão, inclusive
  aprovação (`manager.ts:1854`, INC-36); não há como saber que uma resposta nova substituiu uma antiga; quatro tetos
  diferentes (seção 1).
- **Mudança:**
  - Tabela nova `project_decisions` no `ProjectStore` (`src/projects/store.ts`): `id` (`D-0001`), `tema` (slug), `texto`,
    `tipo` (`decisao | suposicao | termo | exclusao | restricao`), `origem` (`usuario | agente`), `status`
    (`ativa | substituida | precisa_confirmar | rejeitada`), `substitui`, `substituidaPor`, `bancada`, `fonte`
    (mensagem ou execução), `motivo`, `custoSeErrado`, `at`. Migração: pares antigos entram como `decisao`, `usuario`,
    `ativa`, tema `geral`.
  - Aprovações de fase vão para `aprovacoes` (estado da fase), não para decisões (INC-36).
  - `perguntar` (`fases.ts:356-381`) ganha o campo obrigatório `tema` ("o assunto que esta resposta decide, em minúsculas,
    ex.: autenticacao, armazenamento, paleta"). A resposta do usuário cria a decisão com esse tema. Se já existe decisão
    ativa no mesmo tema, a antiga passa a `substituida` com `substituidaPor`: é o próprio usuário respondendo de novo, então a
    substituição é explícita e humana, como o ECC exige.
  - O chefe, ao repassar uma resposta livre que não veio de cartão, não cria decisão silenciosa: cria com
    `precisa_confirmar` e o cartão mostra "isso substitui D-0007?" quando o tema bate.
  - Visão "Decisões" na UI (ativas, substituídas, precisa confirmar) e no `resumo()` que o chat global consulta, sem teto
    escondido.
- **Origem:** ECC `skills/unified-memory/SKILL.md:93` (substituição marcada por humano), `:170` (busca normal exclui
  substituídas e rejeitadas); `skills/context-and-decisions/SKILL.md:43` (evento ao aceitar ou substituir).
- **Tipo:** nucleo. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** decisões ativas são curtas (cerca de 100 a 200 caracteres cada); com 40 ativas, cerca de 1.500 tokens,
  cacheados. Substituídas saem do prompt, então o volume para de crescer sem limite.
- **Medir:** cenário com 50+ respostas em que a decisão nº 3 é necessária no passo final; taxa de violação; "usuário repetiu
  informação já dada" (métrica 4.4 de `docs/PARIDADE.md`); número de pares em `precisa_confirmar` resolvidos pelo usuário.
- **Depende de:** INC-36, INC-11, INC-15. Base para CONT-02, 09, 10, 11.

### CONT-04. Handoff estruturado com evidência validada por código ao fim de fase, tarefa e bancada

- **Problema:** `concluir_fase` aceita um texto livre (`fases.ts:384-399`); bancadas sem fases nem têm ferramenta de
  conclusão e o manager marca todas as etapas como feitas (`manager.ts:2027`, INC-34); o verificador recebe "Resumo do
  autor" sem checagem (`fases.ts:281`); a próxima execução recebe só a instrução de ler o plano (`fases.ts:298`).
- **Mudança:**
  - Esquema comum `Handoff` em `src/projects/handoff.ts`, usado por `concluir_fase` (estendida) e por uma ferramenta nova
    `concluir_bancada` dada às bancadas sem fases (no lugar do fim silencioso). Campos que o **agente** preenche:
    `resumo` (até 600), `entregue: [{item, evidencia: {tipo: comando|arquivo|artefato|captura, ref}}]`,
    `pendente: [{item, bloqueante: boolean}]`, `naoFuncionou: [{abordagem, motivo}]`, `aprendido: [fato autocontido]`
    (até 8, cada um até 200 caracteres, com nomes e valores exatos). Campos que o **código** preenche: arquivos
    (`diffSnapshot` entre o snapshot de antes e o de depois, `git-snapshot.ts:339`), comandos de verificação rodados depois
    da última escrita e seus resultados (eventos `tool` com `toolOutcome`, `src/core/tool-events.ts:53`), decisões e
    suposições registradas na execução, artefatos de passagem produzidos (CONT-06), modelo e custo.
  - Validação em código, com uma chance de correção: evidência do tipo `comando` precisa casar com um `bash` desta execução
    que terminou bem depois da última escrita; `arquivo` precisa estar no diff; `artefato` precisa existir. Na primeira
    chamada com divergências, a ferramenta devolve erro listando o que não casou (o agente pode rodar o teste). Na segunda,
    aceita e move os itens sem prova para `pendente` com a marca "sem evidência", visível no cartão. Isso segue a lição de
    regra no contrato da ferramenta (+13 pontos), sem laço infinito.
  - As regras de uso vão na **descrição** da ferramenta (o que é evidência, "item sem prova vai para pendente",
    "aprendido = fato que a próxima execução precisa, não o processo").
  - Persistência: tabela `project_handoffs` (`H-0001`, bancada, fase, tarefa, execução, snapshot antes e depois, payload).
    O cartão da fase mostra entregue com prova, pendente e suposições; o `<estado_projeto>` da próxima execução da mesma
    bancada traz o último handoff e as pendências abertas.
  - **Guarda contra replay velho:** todo handoff injetado vem embrulhado como histórico com data absoluta e snapshot, mais a
    lista calculada por código do que mudou desde aquele snapshot (`diffSnapshot(handoff.depois)`), e a frase factual de que o
    estado atual é o do disco.
  - Etapas da bancada sem fases passam a ser marcadas pelo handoff (item entregue que casa com a etapa) e não mais todas de
    uma vez (INC-34).
- **Origem:** ECC `commands/save-session.md` e `skills/unified-memory/SKILL.md` (seções do handoff, guarda contra resumo
  velho); superpowers `skills/subagent-driven-development/SKILL.md:125-132` (identidade, confiar no ledger e no git);
  claude-mem (regra de conteúdo mínimo do resumo de sessão).
- **Tipo:** ferramenta. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** algumas centenas de tokens de saída por passo; leitura cacheada. Elimina parte do custo de reler o plano
  inteiro só para descobrir onde parou.
- **Medir:** taxa de "alegou e não fez" (itens movidos para pendente por falta de prova) nos runs do bench; tarefas refeitas
  depois de retomada; abordagens de `naoFuncionou` repetidas na execução seguinte (cruzamento textual simples).
- **Depende de:** INC-34, INC-20 (o encerramento por `concluir_*` deve passar pela regra de parada; ver dimensão de
  verificação). Base para CONT-05, 12, 14.

### CONT-05. Aviso ao chefe com o handoff e portão de encadeamento

- **Problema:** o aviso leva nome e uma frase (`orquestracao.ts:95-97`); o `BANCADA_HELP` manda seguir para a próxima
  (`orquestracao.ts:113`); uma bancada vazia ou com pendência não interrompe a cadeia (`manager.ts:2029`); fim por tempo, US$ ou
  erro, ou bancada iniciada pelo usuário, não avisa ninguém (`manager.ts:1134`, INC-21).
- **Mudança:**
  - `avisoDeFim` passa a receber o `Handoff` e montar um texto compacto: entregue (títulos), pendências (bloqueantes
    primeiro), artefatos produzidos ou alterados com versão, suposições abertas, bancadas que consomem o que mudou (CONT-06,
    CONT-19).
  - Portão em código em `avisarChefe` (`manager.ts:1130`): se houver pendência bloqueante, artefato obrigatório ausente,
    "concluída sem alterações" numa bancada que devia gravar, ou fim com `stopKind` diferente de `done`, o chefe **não** recebe
    "siga para a próxima": o usuário recebe um cartão "pedir à bancada que resolva / seguir mesmo assim / parar". O chefe
    recebe o mesmo aviso com a decisão do usuário.
  - O pedido que o chefe escreve para a próxima bancada é complementado pelo código com os handoffs das bancadas que ela
    consome (via CONT-02), para que o chefe não precise parafrasear (o superpowers mediu que paráfrase derruba regras).
- **Origem:** superpowers (só quatro motivos param; o resto é decisão registrada); ECC (handoff como insumo do próximo).
- **Tipo:** chefe. **Impacto:** alto. **Esforço:** P.
- **Custo/tokens:** aviso um pouco maior (algumas centenas de tokens por fim de bancada); evita bancadas encadeadas sobre
  entrega quebrada, que custam execuções inteiras.
- **Medir:** bancadas encadeadas sobre entrega com pendência bloqueante (deve ir a zero); cartões de portão abertos por
  projeto e o que o usuário escolhe neles; retrabalho entre bancadas no bench de continuidade.
- **Depende de:** CONT-04. INC-12, INC-21 (parte de `stopKind`; o restante de INC-21 é da dimensão do chefe).

### CONT-06. Artefatos de passagem declarados na bancada, com versão por hash e detecção de desatualização

- **Problema:** não há contrato entre bancadas. O front implementa antes do contrato de API (INC-10); a API não lê o plano do
  front (INC-11); o plano da API cai em `src/PLANO-api.md` e o do front em `plano/front-end.md` (INC-49); ninguém percebe quando
  um contrato muda depois de consumido.
- **Mudança:**
  - Campos novos opcionais em `bancada.yaml` (validados em `src/workbench/bancada.ts`), na definição reutilizável:
    `produz: [{id, caminho, obrigatorio, secoes?}]` e `consome: [id]`. Exemplos: `produto` (`plano/produto.md`: visão,
    critérios de aceite, fora de escopo, glossário), `contrato-api` (`plano/contrato-api.md` ou `openapi/openapi.yaml`),
    `esquema-banco` (`plano/banco.md` ou `db/schema.*`), `plano-front` (`plano/front-end.md`). Todos os planos passam para
    `plano/<bancada>.md` e `planFileOf` é removido em favor de `planoDe` (INC-49).
  - Registro por projeto `artefatos_passagem` (tabela ou `ProjectRow.extras`): id, caminho, hash SHA-256, versão
    incremental, produzidoPor (bancada, execução, handoff), at.
  - Ao fim de cada execução (`onBenchEnd`, `manager.ts:1963`), o código calcula o hash dos caminhos declarados: se mudou,
    sobe a versão; se a definição exige `secoes`, confere os cabeçalhos de forma determinística (artefato sem as seções
    obrigatórias vira pendência bloqueante no handoff).
  - Cada handoff guarda as versões dos artefatos que a bancada **consumiu** naquela execução. Se um artefato consumido muda
    depois, a bancada consumidora ganha a marca "desatualizada: contrato-api v2 → v3" no resumo do chefe e no seu próximo
    `<estado_projeto>`, com o diff resumido do artefato (do snapshot).
  - Antes de iniciar uma bancada (`startBench`, `manager.ts:2209`), se um artefato obrigatório consumido não existe, o
    início é recusado com mensagem ao chefe ("falta contrato-api, produzido pela bancada api"). Isso impõe a ordem por
    estrutura, não por prosa no `BANCADA_HELP` (resolve o núcleo de INC-10 sem fixar uma ordem global).
- **Origem:** ideia própria do Armes apoiada em ECC (dono canônico por fato), graphify (versão por hash, guarda de
  encolhimento) e superpowers (interfaces `consome`/`produz` por tarefa, relatório `superpowers-skills.md` §8.1 D).
- **Tipo:** fase-bancada. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** zero de modelo; o `<estado_projeto>` lista só caminho, versão e hash (dezenas de tokens por artefato). O
  agente lê o artefato com `read_file` quando precisa.
- **Medir:** no bench de continuidade, cenário "contrato muda depois que o front consumiu": a marca aparece? o chefe reabre o
  front? divergências front x API detectadas antes do usuário; inícios recusados por artefato ausente.
- **Depende de:** CONT-04 (versões consumidas ficam no handoff). INC-10, INC-11, INC-49. A definição de quem produz o
  `produto` é da dimensão de descoberta.

### CONT-07. Continuidade do chefe: conversa persistente, system fixo e orçamento por seção

- **Problema:** 8 falas de 600 caracteres em memória (`session.ts:354-357`); sessão recriada ao mudar ajustes sem restaurar a
  conversa (INC-14); avisos automáticos ocupam a janela como falas do usuário (`session.ts:705`); contexto cortado em 2.400
  caracteres com o resumo do projeto e as decisões no fim (`manager.ts:1065-1066`, INC-15); textos fixos depois do estado
  (`manager.ts:1066`, INC-37).
- **Mudança:**
  - Mover `BANCADA_HELP`, `DIAGRAM_HELP` e `ARTEFATO_HELP_BLOCO` para `systemDoChefe` (`chefe.ts:16-28`) junto com o
    `<memoria_projeto>` (CONT-01). O prompt variável fica só com estado + conversa + mensagem.
  - Restaurar a conversa da tabela `project_messages` ao criar a sessão do chat (a lógica de `resumeSession`,
    `session.ts:537`), sem contar avisos na janela; avisos viram uma seção "Entregas desde a sua última resposta" montada
    a partir dos handoffs (CONT-04), não falas do usuário.
  - Falas do usuário entram integrais até um teto maior (ex.: 2.000 caracteres); falas do chefe podem ser cortadas. O que sai
    da janela continua recuperável pelas decisões (CONT-03) e, na etapa 3, pela ferramenta `memoria`.
  - `contextText` usa o montador de CONT-02 com orçamento por seção: resumo do projeto e decisões ativas nunca cortados;
    aprovação aberta e entrega por último.
  - Etapa seguinte (inferência sobre a API interna): trocar o prompt único remontado (`session.ts:719-724`) por histórico
    como mensagens com o estado na última, para o prefixo crescer só no fim. Exige que `Session.call` aceite lista de
    mensagens; não conferi se já aceita.
- **Origem:** claude-mem (bloco anexável, histórico estável); ECC (estado como evidência, dono canônico).
- **Tipo:** chefe. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** system do chefe maior, mas cacheado; prompt por mensagem menor. Medir antes de afirmar economia (o system
  atual pode estar abaixo do mínimo cacheável; INC-37 marca isso como inferência).
- **Medir:** cenário "restrição dita na mensagem 3, usada na bancada iniciada na mensagem 15"; cacheRead/cacheWrite por
  mensagem do chefe; métrica 4.4 de repetição.
- **Depende de:** CONT-01, CONT-02, CONT-04. INC-14, INC-15, INC-37.

### CONT-08. Bench de continuidade e testes de cache (medir antes de promover)

- **Problema:** não há medição do app desde 08/12 (INC-43) e nenhum cenário mede continuidade; a orquestração do chefe só foi
  testada com chefe de regex (INC-42).
- **Mudança:**
  - Suíte `bench/continuidade/` rodando o fluxo real chefe → bancadas com usuário simulado barato que só responde o que for
    perguntado. Cenários: (a) decisão com valor exato na mensagem 3, necessária na terceira bancada; (b) contrato de API muda
    depois que o front consumiu; (c) tentativa que falhou na sessão 1 e não deve se repetir na sessão 2; (d) caminho
    removido de propósito que o agente tenta recriar; (e) restauração de snapshot no meio; (f) app fechado e reaberto entre
    bancadas.
  - Métricas: violações de decisão ativa, perguntas repetidas ao usuário, tentativas falhas repetidas, divergências entre
    bancadas (rota chamada sem rota definida), ressurreições, custo total e por entrega aprovada, razão cacheRead/(input +
    cacheRead) por execução.
  - Braços: base atual; +CONT-01..07; +memória de longo prazo (CONT-14/15); +mapa (CONT-17..19). Cada um como técnica
    separada (`tecnicas/*/tecnica.yaml`, `ativa: false` até a promoção humana).
  - Testes unitários: `test/cache-prefix.test.ts` estendido para garantir que `<estado_projeto>` e `<memoria_projeto>` não
    mudam entre turnos; determinismo do montador; migração de decisões; validação do handoff.
- **Origem:** superpowers (cenários com defeito plantado, N=5); claude-mem (alerta: a primeira avaliação deles não exercitava
  o recurso, então o cenário precisa tornar a memória necessária).
- **Tipo:** medicao. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** custo do bench (usuário simulado em modelo barato).
- **Medir:** é a própria medição; critério de corte: braço que não melhora violações ou custo além do ruído fica desligado.
- **Depende de:** INC-42, INC-43.

### CONT-09. Ledger do agente como suposição visível, com portão de conflito em código

- **Problema:** decisões técnicas que o agente toma sozinho somem no texto da execução; não há como o usuário revisá-las nem
  como o chefe ou outra bancada respeitá-las. A decisão 3 do dono exige suposições visíveis.
- **Mudança:**
  - Ferramenta `registrar_decisao(tema, decisao, motivo, custo_se_errado, reversivel)` para todo agente que grava (bancadas
    com e sem fases). Cria registro `tipo: suposicao`, `origem: agente`, `status: ativa` em `project_decisions` (CONT-03). Não
    encerra a execução.
  - **Portão:** se já existe decisão ativa do usuário no mesmo tema, a ferramenta recusa com "conflita com D-0007 (usuário):
    use perguntar". Assim o agente não sobrescreve escolhas de produto em silêncio.
  - A descrição carrega o critério da decisão 3: se a escolha muda o que o usuário vê ou faz no produto, use `perguntar`; se
    é técnica menor, decida, registre e siga.
  - O cartão de fim de fase e o resumo do chefe listam **todas** as suposições da execução, com "Manter / Reverter". Reverter
    marca `rejeitada` e cria decisão do usuário no mesmo tema, que a próxima execução recebe.
- **Origem:** superpowers `skills/subagent-driven-development/SKILL.md:19-25` (registro decisão — por quê — custo se errado);
  karpathy-skills (declarar suposições); graphify (confiança discreta, relatório `graphify-conceito.md` §8.9).
- **Tipo:** ferramenta. **Impacto:** alto. **Esforço:** P.
- **Custo/tokens:** dezenas de tokens por registro; uma descrição a mais no prefixo.
- **Medir:** suposições por execução; taxa de reversão pelo usuário (alta = fronteira pergunta x suposição errada); conflitos
  barrados pelo portão.
- **Depende de:** CONT-03.

### CONT-10. Zona de exclusão com bloqueio na escrita e checagem de ressurreição

- **Problema:** nada impede que uma bancada recrie um arquivo ou conceito removido de propósito por outra ou pelo usuário;
  com o chefe esquecendo a conversa (INC-14), isso é provável em projetos longos (inferência).
- **Mudança:**
  - Registros `tipo: exclusao` em `project_decisions` com `alvo` (glob de caminho ou conceito), `motivo`, `substituto`.
    Criados pelo usuário (cartão ou chat) ou propostos pelo agente via `registrar_decisao` (ficam `precisa_confirmar` até o
    usuário aceitar).
  - Bloqueio estrutural: a política do `Workspace` (`src/agent/permissions.ts`, `decideTool`) recebe a lista de globs ativos e
    recusa `write_file`/`edit_file` no caminho com erro legível ("caminho na zona de exclusão, D-0012: motivo; substituto:
    X"). É regra no ambiente da ferramenta, o tipo de mudança que deu o maior ganho medido (v17).
  - Checagem pós-execução: caminhos `added` do `diffSnapshot` que casam um glob ativo (criados por `bash`, por exemplo)
    viram pendência bloqueante no handoff. Conceitos sem caminho podem ter `padrao` (regex opcional) conferido no patch,
    só como aviso.
  - A seção "Zona de exclusão" aparece no `<estado_projeto>`.
- **Origem:** ECC `skills/docs-governance/scripts/audit-docs.py:332` (`check_status_resurrection`) e `living-docs-governance`
  (tabela "removido de propósito").
- **Tipo:** nucleo. **Impacto:** medio. **Esforço:** P.
- **Custo/tokens:** zero de modelo.
- **Medir:** cenário (d) de CONT-08; ressurreições barradas e detectadas; falsos bloqueios.
- **Depende de:** CONT-03, CONT-04.

### CONT-11. Glossário do domínio no registro, com checagem barata de sinônimos

- **Problema:** nada fixa a linguagem do produto. Front, API e banco podem chamar a mesma coisa de "pedido", "ordem" e
  "compra"; esse tipo de divergência é uma das fontes de inconsistência entre bancadas (inferência).
- **Mudança:**
  - Registros `tipo: termo` em `project_decisions`: `termo`, `definicao`, `evitar` (sinônimos proibidos), `exemplo`. Criados
    na descoberta (resposta a `perguntar` com tema `termo:<nome>`) ou por `registrar_decisao` (como suposição).
  - Seção "Glossário" no `<estado_projeto>` (curta, ordenada por termo).
  - Checagem determinística: ao fim da execução, grep dos termos de `evitar` nos arquivos alterados e nos artefatos de
    passagem; ocorrências viram aviso no handoff e insumo do verificador. Sem bloqueio até medir precisão.
  - O artefato `produto` (CONT-06) tem a seção "Glossário" gerada a partir do registro (fonte única: o registro).
- **Origem:** ECC `skills/context-and-decisions/SKILL.md` (só linguagem do domínio, apontar termos sobrecarregados, testar com
  cenários concretos).
- **Tipo:** nucleo. **Impacto:** medio. **Esforço:** P.
- **Custo/tokens:** dezenas de tokens por termo, cacheados.
- **Medir:** avisos de sinônimo por projeto e quantos o usuário ou o verificador aceitam como reais.
- **Depende de:** CONT-03, CONT-06.

### CONT-12. Resumo de execução e de sessão determinístico no lugar do resumo por LLM

- **Problema:** cada execução, inclusive cada passo de bancada, paga uma chamada medium para resumir em até 6 linhas
  (`session.ts:1387-1413`) e põe a frase fixa "Entendi como uma tarefa" (`session.ts:810`). O resumo não é estruturado nem
  reaproveitado. INC-28.
- **Mudança:**
  - Para execuções de bancada, o resumo no chat é renderizado do `Handoff` (CONT-04) e dos dados que já existem (modelos,
    custos, arquivos), sem chamada de modelo. A chamada LLM fica só no caminho TAREFA, se medição mostrar valor.
  - "Resumo de sessão" do projeto: quando o usuário volta depois de um intervalo (ex.: 2 horas sem mensagem dele), o chat
    mostra um cartão determinístico "desde a sua última mensagem": handoffs, decisões e suposições novas, pendências,
    bancadas desatualizadas. O mesmo texto alimenta `resumo()` para o chat global.
- **Origem:** claude-mem (resumo de sessão com conteúdo mínimo e "mostrar só se mais novo que as observações",
  `shouldShowSummary`); ECC `strategic-compact` (o que sobrevive à fronteira).
- **Tipo:** correcao. **Impacto:** medio. **Esforço:** P.
- **Custo/tokens:** remove uma chamada medium por passo de bancada (economia direta, proporcional ao número de passos).
- **Medir:** custo por bancada antes e depois; o chefe acerta o próximo passo sem perguntar (cenário de CONT-08).
- **Depende de:** CONT-04. INC-28.

### CONT-13. Restauração coerente de snapshot e guarda de encolhimento do plano

- **Problema:** `restoreBench` (`manager.ts:2315-2360`) volta a pasta inteira, mas deixa `b.fase` (aprovadas, tarefas, passo),
  decisões e o estado `done` das outras bancadas como estavam (INC-23). E o plano, que é a memória entre execuções, pode ser
  encurtado ou ter seções aprovadas apagadas por uma execução sem que ninguém perceba.
- **Mudança:**
  - Cada snapshot de fim de execução guarda junto um "carimbo de estado": `b.fase`, id do último registro de decisão, id do
    último handoff, versões dos artefatos de passagem. `restoreBench` restaura `b.fase`, marca handoffs posteriores como
    `revertido`, recalcula versões dos artefatos pelo hash do disco e volta a "não concluída" toda bancada cujos arquivos
    ou artefatos consumidos mudaram. Decisões do usuário **não** são revertidas (são intenção, não código); o cartão lista
    as que tocam a área restaurada para o usuário confirmar.
  - Guarda do plano em `onBenchEnd`: compara os cabeçalhos do plano antes e depois (snapshot). Se uma seção aprovada sumiu
    ou encolheu mais de 50% sem "Pedir ajuste" naquela fase, o código restaura a seção do snapshot de antes e registra a
    ocorrência no handoff.
- **Origem:** graphify (guarda de encolhimento do grafo; relatório `graphify-conceito.md` §8.11); superpowers (confiar no git
  depois de perda de contexto).
- **Tipo:** nucleo. **Impacto:** medio. **Esforço:** M.
- **Custo/tokens:** zero de modelo.
- **Medir:** cenário (e) de CONT-08; seções restauradas pela guarda e falsos positivos.
- **Depende de:** CONT-04, CONT-06. INC-23.

### CONT-14. Observações derivadas de sinais estruturados do próprio Armes (sem observador LLM)

- **Problema:** não há memória do que foi aprendido, tentado ou corrigido além do plano. O claude-mem resolve com um
  observador LLM por chamada de ferramenta, o item mais caro dele.
- **Mudança:**
  - Tabela `project_observations` (`O-0001`): `tipo` (`feature | bugfix | refactor | change | discovery | decision |
    tentativa_falha | armadilha | correcao_usuario | verificacao`), `titulo`, `fatos` (JSON), `arquivos_lidos`,
    `arquivos_alterados`, `hash_arquivos` (caminho → hash na hora), `bancada`, `execucao`, `snapshot`, `at`.
  - Geração em código no `onBenchEnd`, sem chamada nova: `handoff.aprendido` → `discovery` ou `armadilha`;
    `handoff.naoFuncionou` → `tentativa_falha`; `handoff.entregue` + diff → `feature`/`change` com arquivos; parecer do
    verificador → `verificacao` com os itens; texto de "Pedir ajuste" e resposta que substitui decisão → `correcao_usuario`;
    sequência bash falhou → edição → bash passou no mesmo teste → `bugfix` com o comando. Arquivos lidos e alterados vêm
    **só** dos eventos (`manager.ts:1336-1342`, `tool-events.ts:66`), nunca do modelo.
  - Dedup exato por hash do título normalizado por bancada; duplicata reforça (lista de datas) em vez de inserir.
  - Redação de segredos antes de gravar, reaproveitando `isBlockedProjectContextPath` (`project-context.ts:31`) e um filtro de
    padrões de chave.
  - Compressão por LLM barato fica como **opção medida**, só se o bench mostrar títulos ruins.
- **Origem:** claude-mem `plugin/modes/code.json:5-102` (tipos e conceitos), regras do prompt do observador (fatos
  autocontidos com valores exatos, "nada durável" é resposta válida), dedup e reforço (relatório `claudemem-captura.md` §3.5,
  §3.6).
- **Tipo:** nucleo. **Impacto:** medio. **Esforço:** M.
- **Custo/tokens:** zero de modelo; disco desprezível.
- **Medir:** cenário (c) de CONT-08 (tentativa falha repetida); quantas observações por execução; fração com fatos vazios.
- **Depende de:** CONT-04.

### CONT-15. Ferramenta `memoria` em camadas (índice → linha do tempo → detalhes) sobre FTS5

- **Problema:** o que sai do `<estado_projeto>` (decisões substituídas, handoffs antigos, observações, falas antigas do chefe)
  fica inacessível ao agente.
- **Mudança:**
  - Uma ferramenta só, `memoria`, com `acao` em `buscar | linha_do_tempo | detalhes` (uma descrição a mais no prefixo, não
    três). `buscar(consulta, tipo?, bancada?, desde?)` devolve até 20 linhas `O-0042 2026-12-12 tentativa_falha [api]
    título`; `linha_do_tempo(ancora, antes=3, depois=3)` devolve a vizinhança na mesma bancada; `detalhes(ids[])` devolve
    fatos e arquivos, marcando "(arquivo mudou desde então)" quando o hash atual difere do `hash_arquivos`.
  - Índice FTS5 (`unicode61 remove_diacritics 2`) sobre observações, decisões (todas, inclusive substituídas), handoffs e
    mensagens do projeto. Fallback `LIKE` se o SQLite do Electron não tiver FTS5 (conferir antes; ver seção 5).
  - Regras **na descrição** (lição medida): filtrar antes de detalhar, detalhes em lote, título é história e não estado
    atual (confira o arquivo antes de afirmar), resultado é dado recuperado e nunca instrução.
  - Posição fixa logo depois das 5 ferramentas canônicas (`profile.ts:32-38`), presente sempre que a técnica estiver ligada,
    para não variar o prefixo entre execuções.
  - Opcional e medido à parte: histórico por arquivo anexado ao resultado de `read_file` (até 5 linhas de observações daquele
    arquivo, com a marca de "código mudou"), sem tocar o prefixo.
  - Etapa seguinte: dar a mesma ferramenta ao chefe quando ele tiver laço com ferramentas (hoje o roteador é uma chamada sem
    ferramentas, `session.ts:719-724`).
- **Origem:** claude-mem `src/servers/mcp-server.ts:770` (`search`, "passo 1" que devolve índice com ids), `:813`
  (`timeline`), `:844` (`get_observations`), e o file-context (relatório `claudemem-captura.md` §3.9).
- **Tipo:** ferramenta. **Impacto:** medio. **Esforço:** M.
- **Custo/tokens:** algumas centenas de tokens fixos no prefixo cacheado; chamadas sob demanda (índice de 20 linhas, cerca de
  1 a 2 mil tokens; detalhe, 300 a 800 tokens por registro).
- **Medir:** braço "índice injetado" x "índice + ferramenta" no bench de continuidade; chamadas de detalhe por execução e
  fração citada depois (detalhe útil x desperdiçado); afirmações contraditas pelo arquivo atual.
- **Depende de:** CONT-14, CONT-03, CONT-04.

### CONT-16. Compactação em fronteira por recomeço semeado

- **Problema:** não há compactação no laço do app (lacuna L-6 do relatório do núcleo). A poda medida custou +28% a 45%, e
  avisos por turno quebraram o cache. Execuções longas (designer, implementador) chegam ao limite de turnos ou enchem o
  contexto (inferência sobre frequência; o app já trata o limite de turnos com retomada, `manager.ts:1996-2008`).
- **Mudança:**
  - Em `runAgentLoop` (`src/agent/loop.ts`), sinal de contexto real por turno (input + cacheRead + cacheWrite do último
    pedido) contra a janela do modelo. Ao cruzar um limiar (ex.: 60% da janela, configurável na técnica), anexar **uma única**
    mensagem, no mesmo padrão do aviso de turnos já existente (`loop.ts:150`, `:258-259`): terminar o item em curso, chamar
    `concluir_*` com `pendente` preenchido (handoff parcial) e encerrar. Acima de 85%, parar.
  - O manager trata `stopKind: contexto` como trata o limite de turnos (generalizar `parouPorTurnos`, `fases.ts:62`): abre
    uma execução nova do mesmo passo com system igual, `<estado_projeto>` novo (que já inclui o handoff parcial) e a nota de
    continuação existente (`fases.ts:301-303`). Se o agente não gravou handoff, não recomeça e avisa (como o claude-mem). Se a
    execução nova já nasce acima do limiar, desliga para não laçar.
  - Técnica nova `tecnicas/recomeco-semeado/tecnica.yaml` (`ativa: false` até medir).
- **Origem:** ECC `skills/strategic-compact/SKILL.md:32-37` (sinal pelo contexto real, só em fronteira lógica); claude-mem
  (observador reciclado e recomeço com resumo; relatório `claudemem-recuperacao.md` R5).
- **Tipo:** tecnica. **Impacto:** medio. **Esforço:** M.
- **Custo/tokens:** uma escrita de cache nova por recomeço, contra a cauda cara de contexto cheio e contra a poda.
- **Medir:** tarefas longas do bench: custo total, taxa de sucesso, repetição de tentativa falha depois do recomeço; razão
  de cache por turno.
- **Depende de:** CONT-04. Precisa de uma tabela de janela por modelo (não conferi se o pi-ai expõe `contextWindow`).

### CONT-17. Mapa do código nativo: núcleo TS/JS com SQLite e atualização incremental por hash

- **Problema:** não há representação do código; nenhuma consulta estrutural nem análise de impacto. O Armes já lista isso como
  pendência de pesquisa (relatório `graphify-conceito.md` §8, citando `docs/pesquisa/areas-restantes-do-harness.md`).
- **Mudança (mínimo viável do mapa):**
  - Módulo `src/mapa/` no processo do núcleo: `varredura.ts` (git ls-files ou caminhada, ignora `node_modules`, `dist`,
    gerados e segredos via `isBlockedProjectContextPath`), `hash.ts` (SHA-256 com atalho por `stat` e guarda de 2 s contra
    arquivo "limpo por corrida"), `extrator-ts.ts` (`ts.createSourceFile`, só sintaxe: declarações com linhas, exports,
    imports incluindo `import type`, `require` e `import()` literais, chamadas simples, JSX), `resolucao.ts`
    (`ts.resolveModuleName` com o `tsconfig`; nome importado → símbolo exportado seguindo reexports com detecção de ciclo;
    empate fica sem aresta), `armazenamento.ts` (`<projeto>/.armes/mapa.db`: `meta`, `arquivos`, `simbolos` com id
    `caminho#Qualificado`, `arestas` com confiança e local do uso, `pendentes`), `incremental.ts` (reextrai mudados e
    re-resolve mudados + parceiros: importadores, pendentes satisfeitos, barrels).
  - Gatilhos: antes da execução (só `stat`), ao fim (arquivos do `diffSnapshot`), reconstrução total quando muda a versão do
    extrator, do esquema, do `tsconfig` ou do `package.json`. Sem `watch` de sistema de arquivos.
  - Outras linguagens: só nó de arquivo na primeira versão (nada inventado). `web-tree-sitter` em WASM fica para depois de
    medir.
  - `.armes/` já é protegida contra escrita do agente (`src/agent/permissions.ts:359-368`, segundo o relatório
    `graphify-codigo.md` §8.0).
  - Custo de empacotamento: `typescript` passa de `devDependencies` para `dependencies` (`package.json:37` hoje é dev).
- **Origem:** graphify `graphify/cache.py` (hash por arquivo, guarda de corrida, versão de esquema), `ARCHITECTURE.md` e
  `references/update.md` (incremental), regra de preferir não ligar a ligar errado; desenho detalhado em
  `graphify-codigo.md` §8.1.
- **Tipo:** nucleo. **Impacto:** medio. **Esforço:** G (o relatório do código estima 3 a 5 semanas para as partes 1 a 7,
  inferência).
- **Custo/tokens:** zero de modelo; CPU de segundos por projeto de centenas de arquivos (inferência); aumento do instalador
  (não medido).
- **Medir:** testes sem LLM: precisão e cobertura de `quem_usa` contra `findReferences` do TypeScript no próprio repositório
  do Armes; equivalência incremental x reconstrução total depois de sequências aleatórias de edições; tempo de atualização.
- **Depende de:** nenhuma proposta; usa `diffSnapshot`.

### CONT-18. Ferramenta `mapa` e resumo do mapa congelado por execução

- **Problema:** sem mapa, o agente se orienta com `cat`, `find` e `grep` e lê arquivos inteiros; o chefe não tem visão da
  estrutura.
- **Mudança:**
  - Ferramenta `mapa` com `acao` em `esboco | def | quem_usa | afetados` e saída tersa `arquivo:linha  rótulo`, uma por
    linha. Nome ambíguo → recusa com candidatos `caminho#Qualificado`. `quem_usa` cruza sempre com busca textual e lista as
    linhas que o mapa não tem. Ausência de aresta é dita como "desconhecido", não como "nenhum uso". Sem casamento → termos
    próximos do vocabulário do mapa.
  - Regras na **descrição** (consultar antes de abrir arquivos para localizar; ler só as linhas apontadas; `afetados` antes de
    mudar assinatura exportada). Nada em prosa no prompt geral. Uma frase factual na descrição de `read_file` sobre `mapa
    esboco`.
  - Posição fixa depois de `memoria`; técnica `tecnicas/mapa-codigo/tecnica.yaml` (`tipo: tool-perfil`, `ativa: false`).
  - Resumo `<mapa_projeto>` determinístico (até cerca de 1.500 caracteres: linguagens, pontos de entrada, arquivos mais
    importados, símbolos mais referenciados, pastas de teste, avisos de imports não resolvidos), gerado uma vez antes da
    execução e posto no `<estado_projeto>`. **Técnica separada**, porque pode se comportar como prosa (que não ajudou no
    bench).
- **Origem:** graphify `graphify/terse.py` (consultas curtas, cruzamento com grep), `graphify/analyze.py` (nós mais
  conectados, filtrando arquivos e builtins); lição do graphify de que lembrete em toda leitura custava mais que as consultas.
- **Tipo:** ferramenta. **Impacto:** medio. **Esforço:** M.
- **Custo/tokens:** centenas de tokens fixos no prefixo; consultas de dezenas de tokens; resumo cacheado.
- **Medir:** A/B no bench (base x +ferramenta x +ferramenta+resumo) em tarefas que cruzam arquivos (mudar assinatura usada em
  3+ arquivos): acerto nos testes ocultos, tokens de `read_file`/`cat`, turnos até a primeira edição correta, custo, razão de
  cache. Corte: sem ganho além do ruído, desligada.
- **Depende de:** CONT-17, CONT-02.

### CONT-19. Análise de impacto `afetados`, verificadores determinísticos do mapa e escalada entre bancadas

- **Problema:** nada percebe quando uma bancada quebra o que outra usa; os escopos de escrita se sobrepõem (INC-35); a
  verificação de integração não existe (INC-33).
- **Mudança:**
  - `src/mapa/verificacoes.ts`, rodado no `onBenchEnd` e no fim de cada tarefa de implementação (o funil de verificadores
    está só no bench, INC-40, então o ponto de chamada no app é o manager, não `src/core/loop/verifier.ts`):
    `mapa-imports` (import relativo não resolvido, nome importado que o alvo não exporta mais, ciclo novo, comparando com o
    mapa do início da execução) e `mapa-exports-em-uso` (export removido ou renomeado ainda usado fora dos arquivos mudados).
    Começam como aviso no handoff; viram pendência bloqueante só depois de medir falsos positivos.
  - `afetados`: travessia reversa até profundidade 2 a partir das assinaturas exportadas que mudaram. Dependente direto fora do
    `gravarEm` da bancada (pertence a outra) → a outra bancada ganha a marca "afetada por <bancada>" no resumo do chefe
    (mesmo mecanismo de desatualização de CONT-06) e o aviso de CONT-05 cita isso. Seleção de testes relacionados pelos
    arquivos de teste que importam os afetados.
  - Etapa seguinte: arestas inferidas entre `fetch('/api/x')` do front e a rota `/api/x` da API (método e caminho
    normalizados); chamada sem rota correspondente vira aviso cruzado front x API. Extensão própria do Armes, não existe no
    graphify; nunca bloqueia sozinha.
  - Conflito antes de paralelo: o chefe recusa iniciar ao mesmo tempo bancadas cujos `gravarEm` se cruzam ou cujos planos
    citam o mesmo módulo do mapa (INC-35).
- **Origem:** graphify `graphify/affected.py` (travessia reversa semeando membros; lista vazia distinguível de erro),
  `graphify/analyze.py` (`graph_diff`, ciclos); ideia de conflito de `prs --conflicts` (relatório `graphify-conceito.md` §8.5).
- **Tipo:** nucleo. **Impacto:** alto. **Esforço:** M.
- **Custo/tokens:** zero de modelo para o cálculo; o custo vem das rodadas de correção que dispara (limitadas às 2 existentes).
- **Medir:** quebras pegas antes do usuário (mutações semeadas: alterar assinatura e ver se todos os usos são corrigidos);
  falsos positivos por execução; retrabalho entre bancadas no bench de continuidade. Atenção à lição v19: mesmo sendo
  determinístico, precisa de A/B antes de bloquear.
- **Depende de:** CONT-17, CONT-06, CONT-05. INC-33, INC-35.

### CONT-20. Níveis de verificação aplicados à continuidade: o que cada um liga e onde o chefe pergunta

- **Problema:** a decisão 2 do dono pede que o agente pergunte o nível (forte, equilibrada, econômica) e que se defina com
  precisão o que roda em cada um. Nesta dimensão, parte dos mecanismos deve valer sempre (são baratos e evitam erro de
  continuidade), e parte deve escalar com o nível.
- **Mudança:**
  - **Onde e quando perguntar:** o chefe pergunta uma vez, num cartão (uma pergunta, três opções, Equilibrada recomendada
    com o porquê), na primeira vez em que vai iniciar uma bancada que grava código ou entrega artefato num projeto sem nível
    definido. Grava em `ProjectRow.verificacao`. Sobrescrita por bancada fica na **instância** do projeto
    (`BenchRow.verificacao`), nunca na definição reutilizável; a definição pode declarar `verificacaoRecomendada`, e o chefe
    só pergunta de novo para aquela bancada se a recomendação dela diferir do nível do projeto. O usuário muda a qualquer
    momento pelo chat ou pelo painel. O custo medido de cada nível aparece ao lado das opções quando houver dados do bench
    (sem teto fixo).
  - **O que roda em cada nível nesta dimensão:**

| Mecanismo | Econômica | Equilibrada | Forte |
|---|---|---|---|
| `<memoria_projeto>`, `<estado_projeto>`, registro de decisões, glossário (CONT-01, 02, 03, 11) | sim | sim | sim |
| Handoff com validação de evidência (CONT-04) | sim | sim | sim, e o verificador confere `aprendido` e `pendente` contra o diff |
| Portão de encadeamento (CONT-05) | só pendência bloqueante e entrega vazia | + artefato obrigatório ausente ou desatualizado | + qualquer suposição não revisada em tema de produto |
| Suposições visíveis (CONT-09) | listadas no fim da bancada | listadas por fase, com Manter/Reverter | por fase, e o chefe pede revisão antes da bancada seguinte |
| Zona de exclusão (CONT-10) | bloqueio na escrita | + checagem de ressurreição | + regex de conceito no patch |
| Artefatos de passagem (CONT-06) | desatualização só como aviso | desatualização vira cartão antes de encadear | + verificador LLM compara consumidor x artefato novo |
| Memória de longo prazo (CONT-14, 15) | observações + `buscar`/`detalhes` | as três ações | as três + histórico por arquivo no `read_file` |
| Mapa (CONT-17..19) | atualização + `mapa-imports` + `mapa-exports-em-uso` como aviso | + `afetados` com escalada entre bancadas e testes relacionados | + modo preciso (`findReferences`) e `tsc --noEmit`; pacote de impacto para o verificador de outro provedor |
| Guarda do plano (CONT-13) | aviso | restaura a seção | restaura e abre cartão |

- **Origem:** decisão do dono; desenho combinado dos relatórios `claudemem-recuperacao.md` R6, `graphify-conceito.md` §8.4 e
  `graphify-codigo.md` §8.1.
- **Tipo:** workflow. **Impacto:** alto. **Esforço:** M (a parte desta dimensão; a pergunta e o campo são compartilhados com
  as outras dimensões).
- **Custo/tokens:** econômica quase só CPU; forte acrescenta turnos de verificador e o modo preciso do TypeScript.
- **Medir:** bench com os três níveis nas mesmas tarefas: custo, sucesso, correções pedidas pelo usuário depois da entrega
  (o objetivo do dono é menos correções ao longo do caminho).
- **Depende de:** CONT-03, CONT-04, CONT-05, CONT-06, CONT-19.

### 3.1 Tabela-resumo

| Id | Título curto | Tipo | Impacto | Esforço | Etapa | INC |
|---|---|---|---|---|---|---|
| CONT-01 | Memória do projeto no system | correcao | medio | P | 1 | 18 |
| CONT-02 | Montador único de `<estado_projeto>` | nucleo | alto | M | 1 | 11, 15, 26 |
| CONT-03 | Registro de decisões com status | nucleo | alto | M | 1 | 11, 15, 36 |
| CONT-04 | Handoff estruturado com evidência | ferramenta | alto | M | 1 | 34, 20 |
| CONT-05 | Aviso ao chefe com handoff e portão | chefe | alto | P | 1 | 12, 21 |
| CONT-06 | Artefatos de passagem com hash | fase-bancada | alto | M | 1 | 10, 11, 49 |
| CONT-07 | Continuidade do chefe | chefe | alto | M | 1 | 14, 15, 37 |
| CONT-08 | Bench de continuidade e testes de cache | medicao | alto | M | 1 | 42, 43 |
| CONT-09 | Suposições visíveis com portão de conflito | ferramenta | alto | P | 2 | |
| CONT-10 | Zona de exclusão | nucleo | medio | P | 2 | |
| CONT-11 | Glossário do domínio | nucleo | medio | P | 2 | |
| CONT-12 | Resumo determinístico | correcao | medio | P | 2 | 28 |
| CONT-13 | Restauração coerente e guarda do plano | nucleo | medio | M | 2 | 23 |
| CONT-14 | Observações derivadas | nucleo | medio | M | 3 | |
| CONT-15 | Ferramenta `memoria` em camadas | ferramenta | medio | M | 3 | |
| CONT-16 | Recomeço semeado | tecnica | medio | M | 3 | |
| CONT-17 | Núcleo do mapa | nucleo | medio | G | 4 | |
| CONT-18 | Ferramenta `mapa` e resumo | ferramenta | medio | M | 4 | |
| CONT-19 | `afetados` e verificadores do mapa | nucleo | alto | M | 4 | 33, 35 |
| CONT-20 | Níveis de verificação nesta dimensão | workflow | alto | M | transversal | |

---

## 4. O que NÃO trazer, e por quê

- **Observador LLM por chamada de ferramenta (claude-mem):** é o maior custo deles (centenas de chamadas por sessão). O Armes
  já tem eventos estruturados, diff e handoff; derivar observações em código cobre o essencial. A lição v19 pede cautela com
  qualquer chamada nova.
- **Worker, servidor MCP, Chroma, Bun, hooks e scripts do claude-mem e do graphify:** proibidos pela decisão 1 e pela
  execução zero de conteúdo importado. Copiar ideias e formatos, nunca executáveis.
- **Embeddings e busca vetorial agora:** a própria avaliação do claude-mem mostra o vetor sozinho perdendo para palavra-chave;
  custa modelo, RAM e indexação. FTS5 primeiro; vetores só se o bench mostrar falta de recall.
- **Injeção de memória a cada prompt ou reinjeção por turno:** desligada por padrão até no claude-mem, e o Armes mediu que
  mudar o contexto por turno quebra o cache (2,8x).
- **Poda de histórico como forma de economia:** medida no Armes com +28% a 45% de custo. A alternativa é o recomeço semeado
  em fronteira (CONT-16).
- **Regras de uso da memória ou do mapa em prosa no prompt geral (incluindo o "always on" do graphify):** quatro tentativas no
  ruído no bench do Armes; as regras vão nas descrições das ferramentas.
- **Lembrete em toda leitura e modo estrito que nega leitura (graphify):** o próprio graphify registrou que o empurrão
  repetido custava mais que as consultas; negar leitura pode travar o agente.
- **Extração semântica por LLM, comunidades Leiden, "conexões surpreendentes", HTML/Obsidian/Neo4j (graphify):** feitos para
  exploração humana de repositório alheio; custo e dependências desproporcionais para apps de centenas de arquivos.
- **Dedup fuzzy (MinHash, Jaro-Winkler) do mapa:** só existe por causa de ids com perdas e extração por LLM; com AST e ids
  `caminho#Qualificado`, não há o que deduplicar.
- **Fusão automática de observações por similaridade:** o claude-mem documenta distinções apagadas por fusão silenciosa; só
  dedup exato.
- **Juiz LLM da qualidade da memória:** o Armes mediu 58% de reprovação de soluções certas por juiz que só lê texto; preferir
  conteúdo mínimo e evidência checados em código.
- **Ledger em arquivo solto (superpowers):** o Armes tem banco e cartões; o registro estruturado é consultável e mostrável.
  O arquivo de plano continua como memória do agente, mas os fatos canônicos (decisões, handoffs, artefatos) têm dono no banco.
- **Grafo global entre repositórios (graphify):** o chat global consulta os chefes; não precisa de grafo unificado.
- **"Learn codebase" (ler tudo) e `knowledge agents`/corpora (claude-mem):** contra a economia e a divulgação progressiva.
- **Métricas contábeis de "tokens economizados" e o "71,5x" do graphify:** comparam com ler o repositório inteiro e não
  medem qualidade. Medir com braços no bench do Armes.
- **Telemetria, sync em nuvem, recursos pagos e marcas (claude-mem, graphify):** fora do objetivo; nomes "Claude-Mem"/"CMEM"
  não são licenciados.

---

## 5. Riscos e perguntas em aberto para o dono

### 5.1 Riscos

- **Memória velha contradizendo o código atual:** mitigado por datas absolutas, "histórico, não estado atual", marca de
  "arquivo mudou desde então" por hash e o diff desde o handoff calculado por código (CONT-04, CONT-15). Ainda assim, o
  agente pode confiar demais no índice; medir afirmações contraditas pelo arquivo.
- **Quebra de cache por descuido:** qualquer campo volátil no `<estado_projeto>` (hora, custo, "há 5 minutos") anula o ganho.
  Mitigação: teste de bytes idênticos entre turnos em `test/cache-prefix.test.ts` como trava na CI.
- **Crescimento do registro de decisões:** com centenas de decisões ativas, o `<estado_projeto>` engorda. Mitigação: orçamento
  por seção com contagem e caminho de busca (CONT-02); temas fazem substituídas saírem.
- **Tema mal escolhido em `perguntar`:** temas diferentes para o mesmo assunto deixam duas decisões ativas contraditórias.
  Mitigação: o código sugere o tema existente mais próximo (FTS sobre temas) no erro de validação; medir duplicatas.
- **Falsos positivos dos verificadores do mapa e da zona de exclusão:** projetos com resolução exótica de módulos. Começar
  como aviso; bloquear só com taxa medida.
- **Falsa sensação de cobertura do mapa:** chamadas sub-reportadas; "nenhum dependente" não prova nada. A descrição da
  ferramenta e os verificadores tratam ausência como desconhecido e cruzam com busca textual.
- **Injeção de prompt via memória:** conteúdo de arquivos e saídas entra em fatos e handoffs. Tratar como dado ao gravar e ao
  injetar (moldura explícita, escapar delimitadores), redigir segredos antes de gravar.
- **Empacotamento:** `typescript` em runtime aumenta o instalador (não medido); FTS5 no Node do Electron 45.3.1 não conferido
  (no Node 24.14 local funciona).
- **Explosão de escopo:** o claude-mem tem arquivos de milhares de linhas e o graphify, dezenas de milhares no extrator. Entrar
  pelo mínimo viável e medir antes de crescer.

### 5.2 Perguntas em aberto (só o dono responde)

1. **Onde mora a verdade dos fatos canônicos?** A proposta põe decisões, handoffs e artefatos no banco do Armes e deixa o
   plano como memória do agente. Prefere que tudo também seja espelhado em arquivos versionados no projeto do usuário
   (ex.: `plano/decisoes.md` gerado), para sobreviver fora do Armes?
2. **Substituição de decisão por resposta nova no mesmo tema:** pode ser automática quando o próprio usuário responde de novo
   (proposta), ou quer sempre um cartão de confirmação?
3. **Ordem web:** com `consome` obrigatório, o front-end não implementa sem `contrato-api` quando a infraestrutura pede
   servidor. Concorda em trocar a ordem fixa (`manager.ts:88`) por essa dependência declarada?
4. **Mapa do código:** aceita mover `typescript` para dependência de runtime (instalador maior) ou prefere começar com um
   extrator de imports por regex, menos preciso e sem dependência?
5. **Limiar do recomeço semeado:** começar com 60% da janela, ou prefere medir primeiro com o limiar desligado e só o
   handoff parcial?
6. **Retenção:** observações e handoffs ficam para sempre por projeto, ou com meia-vida (o graphify usa 30 dias para a
   memória de trabalho)?
7. **Nível de verificação padrão recomendado no cartão:** Equilibrada para todos os tipos de projeto, ou Forte para projetos
   com API e banco?
8. **Chefe com ferramentas:** dar ao chefe um laço com ferramentas (para `memoria` e leitura de planos) é uma mudança de
   arquitetura do roteador. Quer isso já na etapa 3 ou prefere manter o chefe sem ferramentas e alimentá-lo só por
   `<estado_projeto>`?
