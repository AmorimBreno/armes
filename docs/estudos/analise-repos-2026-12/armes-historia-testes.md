# Armes: o que a história, os testes, o bench e a CI revelam sobre o fluxo de desenvolvimento

Escopo: histórico git (202 commits na `main`, de 2026-12-02 a 2026-12-14), `test/` (53 arquivos, 423 chamadas `test()`/`it()`, 698 casos contando os subtestes), `bench/` (README, RESULTADOS, hard, loop, routing, multi, vs-claude-code, industria) e `.github/workflows/`. Tudo foi lido no código, e as afirmações sobre comportamento foram conferidas na fonte. Rodei a suíte (`ARMES_MODE=demo npx tsx --test test/*.test.ts`): **698 passaram, 0 falharam, 1 pulado, em cerca de 197 s**. O repositório ficou intacto (git status igual antes e depois). Também rodei uma sonda descartável no scratchpad (`probe/probe.mts`) para confirmar o bug I1.

---

## 1. Resumo: como o escopo funciona de ponta a ponta

### 1.1 A história

- 202 commits. Prefixos mais comuns: `bench` (20, mais 8 `bench(T14/multi)`, 4 `bench/loop` e 5 `bench(routing)`/`bench/routing`), `feat(app)` 16, `fix(app)` 13, `docs` 13, `feat(catalogo)` 9, `feat(chat)` 8, `feat(bancadas)` 5, `feat(projetos)` 4, `style(app)` 4. São 26 commits `fix`.
- Duas eras. **De 03/12 a 08/12**: núcleo, bench, roteador, permissões, resiliência. É a era das medições, com um commit por experimento e o resultado escrito em `bench/*/RESULTADOS.md`. **De 08/12 a 14/12**: app (Electron e `design/catalogo`), projetos, bancadas, descoberta em fases, chefe. Nessa era quase não há medição com modelo real: os commits de fluxo trazem testes com roteiro (`scriptDriver`) e o corpo do commit conta uma sessão de uso real do dono que revelou a falha.
- Arquivo mais quente: `src/projects/manager.ts`, com **2.678 linhas**, presente em 28 dos commits que mexem em `src/`. Depois vêm `src/core/session.ts` (25), `src/server/server.ts` (19) e `src/agent/loop.ts` (14). Desde 10/12, todos os fixes de fluxo passam pelo `manager.ts`.

### 1.2 Os testes

- `npm test` = `tsx --test test/*.test.ts`. Tudo roda sem chave: o modelo é o `Llm(cfg, "demo")` (respostas de `src/core/demo.ts`), e os agentes de bancada seguem roteiros (`scriptDriver` com `fauxToolCall`/`fauxText` do pi-ai).
- Testes do fluxo de desenvolvimento:
  - `test/descoberta-fases.test.ts` (496 linhas, 13 testes): partes puras de `fases.ts` (`depoisDoPasso`, `decidirFase`, `lerParecer`, `fabricanteDe`). Pelo `ProjectManager`, cobre: perguntar → esperar → responder; `concluir_fase` vira cartão; aprovar avança; artefato no cartão; referências com imagem; verificador de outro provedor com rodada de correção; `definir_tarefas` vira tarefas com verificador e checkpoint; reinício com pergunta aberta; bloco `bancada`; chefe inicia bancadas; chefe segue sozinho; excluir projeto; limite de turnos; resposta dada ao chefe.
  - `test/chefe-global.test.ts` (6 testes): resumo de estado, chat global no demo e com `Llm` falso, repasse com confirmação, isolamento e HTTP.
  - `test/projetos.test.ts`, `test/projetos-recursos.test.ts`, `test/verificadores.test.ts`: criação, decisão (Planner → Implementer), bancada gravando só em `gravarEm`, snapshots, reinício com execução aberta, "concluída sem alterações", segurança das rotas.
  - `test/bancada.test.ts` (9) e `test/bancadas-config.test.ts` (10): carregamento e validação das definições, editor, técnicas, comandos, propostas, MCP, "testar esta bancada".
  - `test/limites-bancada.test.ts` (3): teto `stop.bancada` separado do chat.
  - Núcleo: `nucleo-loop`, `nucleo-tools` (23 testes, inclusive `check` do nó e queda no meio do nó), `nucleo-sessions`, `nucleo-server`, `session`, `graph-*`, `loop` (detectores, trapaça, funil), `verifier` (juiz com falha segura), `cache-prefix`, `profile` (v17 igual ao bench).
- O padrão dos testes de fluxo é a função `elenco()` (`test/descoberta-fases.test.ts:33-49`): uma fila de roteiros por agente, que guarda o pedido recebido para conferir o prompt montado. É bom para conferir montagem de pedido e máquina de estados. Por construção, porém, **não diz nada sobre o que um modelo real faz** com aquele prompt.

### 1.3 O bench

- `bench/` mede **tarefas de código isoladas com especificação explícita e testes ocultos**: básico, médio e difíceis (`tasks/`, `hard/h1..h9`), 14 tarefas de loop (`loop/`), 84 tarefas de roteamento (`routing/`), 6 tarefas "multi" de 600 a 1.500 linhas (`multi/`), polyglot-30 do Aider (`industria/`) e a comparação com Claude Code e Pi (`vs-claude-code/RODADAS.md`, rodadas 1 a 10).
- O que é medido: taxa de acerto nos testes ocultos, custo em US$, tokens e cache, turnos, falsos aceites e falsos rejeites de verificadores (`hard/FUNIL.md`), regras de parada (contrafactual em `loop/RESULTADOS.md`), acurácia do classificador de dificuldade (`routing/RESULTADOS.md`) e variantes do perfil do agente (v0 a v19).
- A única medição de "saber perguntar" é a tarefa `tasks/ambig` (ranking de clientes: se o requisito for ambíguo, escrever `QUESTION.md` e não implementar). Todos os modelos tiraram 100%, então ela não discrimina nada.
- **Não existe nenhuma medição da qualidade do produto final guiado pelo fluxo de bancadas.** Nada mede um app inteiro feito pelo chefe com descoberta em fases, banco e API, nem a qualidade das perguntas, a quantidade de correções do usuário ou a continuidade entre bancadas. `RODADAS.md:55` propõe "família B (produto) e C (sessão longa) com usuário simulado" como próximo passo, e isso nunca foi feito. A rodada 10 diz que o `toolTask` do app não foi medido com modelo real.

### 1.4 A CI

- `.github/workflows/windows.yml` roda em todo push e PR (windows-latest, Node 24): `npm ci`, `npm run typecheck` (núcleo e `ui/`), `npm test` e o bench em modo faux (`--tasks basic,medium --configs baseline,armes`), que só exercita a mecânica do laço.
- `.github/workflows/release.yml`, na tag `vX.Y.Z`: `npx tsc --noEmit` (só o núcleo), `npm test` com `ARMES_MODE=demo`, depois o instalador NSIS, o SHA-256 e o release.
- Fica de fora: o front real do app (`design/catalogo/components/app/*.js`, sem tipos nem testes), o smoke do desktop (`desktop/tools/smoke.mjs`, manual, exige GPU e PowerShell), lint, cobertura e qualquer eval com modelo. `bench/README.md` ainda diz que a CI "ainda não executado no GitHub". Pode estar desatualizado; não conferi no GitHub.

---

## 2. Mapa de falhas recorrentes (classificação dos commits)

| Família | Commits | O que se repete | Causa raiz (inferência marcada) |
|---|---|---|---|
| **A. Repasse entre usuário, chefe e bancada** (erro de continuidade) | `2dac82f` (pergunta do usuário virou ajuste da fase), `f70d14b` (resposta à pergunta da bancada fez o chefe tentar reiniciar a bancada, que recusou), `bd68e71` (protótipo: "aprovação fantasma"); **bug ainda aberto I1** | A intenção do usuário se perde ou é mal classificada no caminho entre chat, chefe, bloco `bancada`, cartão e passo seguinte | Protocolo em texto livre, com três campos opcionais (`pedido`, `aprovar`, `resposta`) e três camadas que precisam concordar (`extrairBancadas` → `lerPedidosDeBancada` → `iniciarPedidos`), sem schema compartilhado. Os testes pulam a camada do meio |
| **B. Limites dimensionados para o chat aplicados a trabalho longo** | `7a1ba18` (bancada parava em "limite de 8 iterações", o teto do chat), `779f369` (designer gastou os 30 turnos e parou antes de apresentar), `c5e0e47` (teto de tokens da resposta) | A bancada fica parada no meio da entrega "sem caminho óbvio" | Tetos globais sem perfil por tipo de trabalho. A correção cobriu só o limite de **turnos** (auto-retomada uma vez). Parada por tempo ativo (1.800 s), US$ ou repetição continua deixando a bancada "Parado" (lacuna L3) |
| **C. Estado de cartões e execuções após reinício ou corrida** | `1405cec` (cartão de permissão ficava aberto depois de fechar o app), `f71308d` (resposta rápida fazia o fim atrasado da execução anterior ler o passo novo como "terminou sem concluir"), `8a50d4a` e `eaf6937` (pergunta fora de ordem e presa numa doca), teste "reinício com execução aberta" | A tela e o núcleo divergem; o cartão fica preso ou é respondido duas vezes | Estado duplicado e sincronizado à mão: `ProjectMessage.ask` (cartão), `BenchRow.pending` (bancada) e `b.fase.passo` (passo), mais os eventos SSE com `?after=`. `reconcile()` (`manager.ts:1171-1225`) trata cada tipo de cartão de um jeito |
| **D. Qualidade de design genérica (AI slop) só percebida pelo dono** | `0f8e895` (o design system do PDF saiu genérico; designer e verificador viam só 900 de 3.163 px), `f9d1e77` (artefatos de celular num projeto web) | O verificador de outro provedor aprovou, ou não percebeu, uma entrega genérica | O verificador olhava uma captura parcial e o guia só cobrava ausência de erro. Nenhuma medição calibra o verificador de design (não se sabe a taxa de falso aceite nem de falso rejeite dele) |
| **E. Ambiente Windows** | `f29319a` (bash do WSL), `89eff2f` (caminho fora do workspace, timeout do bash), `6ede075` (`NODE_TEST_CONTEXT`), `a075ae9` (`%APPDATA%` virtualizado, WAL), `1a76546` (excluir com arquivos somente leitura e arquivo aberto) | Falhas de SO | Já bem tratadas: cada uma tem teste (`excluir projeto`, `banco.test.ts`) e a CI roda em Windows |
| **F. Polimento de UI** | 13 `fix(app)` (Novo projeto 5x, calendário 2x, saldo, atalhos, cartão do artefato, `fico`...) | Layout e alinhamento | O front (`design/catalogo`) não tem teste automatizado na CI. O smoke existe, mas é manual |

**Meta-padrão.** Todo fix das famílias A, B e D nasce de uma sessão manual do dono com modelo real. O corpo do commit relata o que aconteceu ("Na fase Animações o designer gastou os 30 turnos", "O design system do PDF saiu genérico"). Depois entra um teste com roteiro que codifica a correção. Isso protege contra regressão daquele caminho exato, mas: (1) nada descobre essas falhas antes do dono; (2) o teste pode pular uma camada e deixar o bug vivo, como em I1; (3) não há medição de que a correção melhorou a entrega. É o oposto do "medir antes de promover" da era do bench.

### 2.1 Diffs mais reveladores

- `f70d14b`: o chefe ganhou "Pergunta aberta" no contexto (`manager.ts:1077`) e o bloco ganhou `resposta`, interpretada em `iniciarPedidos` (`manager.ts:1149-1176`) e `opcoesDaResposta` (`manager.ts:2669-2678`). O teste (`descoberta-fases.test.ts:472-495`) chama `(m as any).iniciarPedidos(...)` direto com a saída de `extrairBancadas`, sem passar pela resposta do chefe nem por `lerPedidosDeBancada`.
- `2dac82f`: removeu o atalho "texto do chat vira ajuste" e passou toda mensagem pelo chefe, com `aprovar:true` para aprovação dita no chat. O teste (`descoberta-fases.test.ts:178-217`) de novo chama `iniciarPedidos` direto. Para `aprovar`, só confere o `extrairBancadas`.
- `779f369`: `TURNOS_AUTOR=60` e `TURNOS_VERIFICADOR=30` (`fases.ts:57-60`), aviso "[turnos] Restam 5" injetado uma vez no histórico (`loop.ts`, perto da linha 258; não quebra o cache porque entra uma vez e fica), nota de continuação em `pedidoDoPasso` e auto-retomada só quando `parouPorTurnos` (`manager.ts:1998`) casa com o texto `limite de N turnos` (acoplamento por string com `session.ts:1165`).
- `7a1ba18`: `stop.bancada` (60 chamadas e 1.800 s por passo, `armes.config.yaml:102-103`, `config.ts:63-75`).
- `0f8e895`: captura da página inteira, autocrítica do designer, "Qualidade — buscar" no guia, nota de "caráter". Mudança de prompt sem medição: nenhum bench mede se a qualidade subiu.

---

## 3. Pontos fortes (preservar)

1. **Cultura de medição honesta no bench**: real separado de simulado, IC de Wilson, ameaças à validade, admissão de pós-hoc (juiz v2), correção pública de afirmação errada (o Pi "sem raciocínio" da rodada 7). As lições medidas são valiosas e estão bem documentadas (`vs-claude-code/RODADAS.md`, `hard/FUNIL.md`).
2. **Suíte verde e rápida para o tamanho**: 698 casos sem chave e sem custo. Há testes do fluxo de bancadas inteiro pelo `ProjectManager` com roteiros por agente (`elenco()`), inclusive reinício, corrida e exclusão com arquivo aberto no Windows.
3. **Todo fix vem com teste de regressão e um corpo de commit que narra a falha observada**, o que ajuda a reconstruir a causa raiz.
4. **Resiliência testada**: queda no meio do nó com restauração do histórico (`nucleo-tools.test.ts:451`), retomada de paralelo (`graph-session.test.ts`), banco corrompido (`verificadores.test.ts:458`), 134 casos adversariais de permissão com 0 falso bloqueio em 58 legítimos.
5. **Peças de verificação certas já existem**: verificador de outro fabricante, `MAX_RODADAS=2` (limita custo), plano como memória entre execuções, `check` do nó rodado pelo Armes (`nucleo-tools.test.ts:419`), hash de protegidos e funil barato-primeiro (`src/core/loop/`).
6. **CI no mesmo SO do dono**, com typecheck do núcleo e da UI.

---

## 4. Inconsistências encontradas (todas conferidas no código)

### I1. Aprovação e resposta repassadas pelo chefe se perdem antes de chegar à bancada
- **Tipo**: bug provável (confirmado por sonda). **Severidade**: alta.
- **Descrição**: `lerPedidosDeBancada` monta os pedidos válidos só com `bench` e `pedido`, e descarta `aprovar` e `resposta`, que `extrairBancadas` já tinha extraído. `iniciarPedidos` depende desses campos. Resultado no fluxo real, com o LLM do chefe:
  - `{"bench":"front-end","aprovar":true,"pedido":"pode seguir"}` vira **"Pedir ajuste" com o texto "pode seguir"**: o designer refaz a fase em vez de avançar.
  - `{"aprovar":true}` sem pedido dá erro: "diga o ajuste no pedido, ou aprove a fase".
  - `resposta` se perde, e a escolha cai na heurística de achar a opção citada no texto do `pedido`.
- **Evidência**: `src/projects/manager.ts:1117`, `else ok.push({ bench: b.id, pedido: p.pedido });` (linha escrita em `d1bdb35`, 10/12, antes de os campos existirem). A sonda devolveu `[{"bench":"front-end","pedido":"pode seguir"}]` para um bloco com `aprovar:true` e `resposta:"Pouco"`. Os testes que deveriam pegar isso chamam `iniciarPedidos` direto (`test/descoberta-fases.test.ts:204` e `:489`).
- **Sugestão**: `ok.push({ ...p, bench: b.id })`. Teste de regressão pela porta pública: estender o chefe do demo (`src/core/demo.ts`, `demoBancadaReply`) para responder "pode seguir" com `aprovar:true` quando o contexto tiver "Aprovação aberta", e testar com `m.send(pid, "pode seguir")` até o cartão da próxima fase. Mais estrutural: um tipo só (`PedidoDeBancada`) validado num lugar, ou o chefe com uma ferramenta de schema fixo (ver L6).

### I2. O verificador de design aprova quando a resposta vem vazia ou fora do formato (falha aberta), ao contrário do juiz do núcleo
- **Tipo**: bug provável / prompt-vs-código. **Severidade**: média.
- **Descrição**: `lerParecer` considera aprovado quando não há linha `VEREDITO` e nenhum item começando com "- ". Uma saída vazia, ou em prosa ("está bom, mas o botão está desalinhado"), passa como aprovada. O juiz do núcleo faz o contrário: resposta ilegível reprova (`test/verifier.test.ts:12`, "falha segura").
- **Evidência**: `src/projects/fases.ts:129-133`, onde `aprovado = m ? ... : !/^\s*-\s+\S/m.test(t)`.
- **Sugestão**: sem `VEREDITO` legível, tratar como "corrigir" uma vez, pedindo o formato, e se repetir mandar ao cartão marcado "parecer ilegível". Teste unitário com `""` e com prosa.

### I3. Tarefa de implementação reprovada pelo verificador nas 2 rodadas é marcada "feita", e o cartão do checkpoint esconde isso
- **Tipo**: lacuna de fluxo. **Severidade**: alta (é exatamente o "erro que segue adiante" que o dono quer evitar).
- **Descrição**: no verificador com `p.tarefa`, rodadas esgotadas e veredito "corrigir", o código chama `marcarFeita(e, p.tarefa, v.resumo)` e segue para a próxima tarefa. O resumo do checkpoint (`resumoDasTarefas`) lista só os títulos como "Tarefas concluídas". O `e.parecer` do cartão é o da **última** tarefa, que sobrescreve o da reprovada.
- **Evidência**: `src/projects/fases.ts:175-178` (`if (p.tarefa) { marcarFeita(e, p.tarefa, v.resumo); return proxTarefaOuCartao(); }`) e `fases.ts:186-189` (`Tarefas concluídas:` só com títulos).
- **Sugestão**: guardar `aprovada: boolean` na tarefa; no checkpoint, listar as reprovadas com o parecer delas; não deixar a próxima fase começar com tarefa reprovada sem decisão explícita do usuário ("aceitar assim" ou "refazer"). Teste no estilo de `descoberta-fases.test.ts:288`.

### I4. Nas bancadas finas, os agentes verificador e revisor estão declarados, documentados, e nunca rodam
- **Tipo**: config morta / doc-vs-código. **Severidade**: alta (a verificação independente que a doc promete não existe nas bancadas de API, banco, firmware etc.).
- **Descrição**: `benchWorkflow` monta um único nó `executar` com o agente principal. `verificadorDe` só é usado pelas fases. Assim, o `verificador` de `api` e `firmware` e o `revisor` de todas as bancadas finas (inclusive o `revisor` do front-end) não participam de nenhuma execução.
- **Evidência**: `src/projects/manager.ts:2603-2633` (um nó, `def.agentes.find((x) => x.principal)`); `bancadas/api/bancada.yaml:33-44` (verificador e revisor com prompts); `docs/BANCADAS.md:41`, que diz que o verificador entra onde há contrato ou caso de borda (API, Firmware).
- **Sugestão**: decidir (pergunta Q4). Ou um grafo de dois nós (implementador → verificador com `check` do contrato, depois volta com o relatório, máximo de 1 rodada), medido antes de virar padrão, ou tirar os agentes dos YAMLs e da doc para não prometer o que não roda.

### I5. A doc diz que a bancada para num cartão de escolha de modelo; o código escolhe sozinho o modelo mais forte de outro fabricante
- **Tipo**: doc-vs-código. **Severidade**: baixa (afeta a expectativa e o custo).
- **Evidência**: `docs/BANCADAS.md:56` ("a bancada para num cartão de escolha de modelo") contra `src/projects/manager.ts:1725-1757` (`checarOutroProvedor` ordena heavy primeiro e grava `outros[0]`) e o teste `descoberta-fases.test.ts:253` ("não pergunta o modelo").
- **Sugestão**: atualizar a doc. Avaliar também se "o mais forte" (heavy) é a escolha certa para cada verificação de cada tarefa: o custo dessa política nunca foi medido.

### I6. `docs/BANCADAS.md` lista os agentes do Front-end como "implementador (principal), revisor"
- **Tipo**: doc-vs-código. **Severidade**: baixa.
- **Evidência**: `docs/BANCADAS.md:33` contra `bancadas/front-end/bancada.yaml:114-205` (designer, infra-front, implementador, verificador-design, revisor).
- **Sugestão**: atualizar a tabela.

### I7. Dois padrões diferentes para o arquivo de plano
- **Tipo**: doc-vs-código / duplicação. **Severidade**: baixa.
- **Descrição**: o comentário em `bancada.ts` diz que o padrão de `plano` é `planFileOf` (dentro da primeira pasta de `gravarEm`, ex.: `src/PLANO-api.md`). Mas `planoDe` (fases) usa `PLANO-<id>.md` na raiz. Uma bancada com fases sem `plano:` no YAML usaria um caminho diferente do que a doc e as bancadas finas usam.
- **Evidência**: `src/workbench/bancada.ts:99` ("padrão: `planFileOf`"); `src/projects/fases.ts:248-250` (`` def.plano ?? `PLANO-${def.id}.md` ``); `src/projects/manager.ts:2635-2640` (`planFileOf`).
- **Sugestão**: uma função só, e um diretório único para planos (`plano/<id>.md`) em todas as bancadas. Isso também ajuda em I9.

### I8. `docs/PARIDADE.md` está desatualizado sobre o próprio núcleo
- **Tipo**: doc-vs-código. **Severidade**: média (é o documento que guia as prioridades de lacunas).
- **Evidência**: `docs/PARIDADE.md:13` diz que o app "**não executa ferramentas**" e que o loop com ferramentas só roda no bench. Mas L1 foi entregue em `ddd92ed` (nó `task` com ferramentas, testado em `nucleo-tools.test.ts`) e as bancadas gravam arquivos. A linha 20 diz que a memória do projeto "NÃO TEM" e que o grep vem vazio, mas `src/workbench/project-context.ts` existe (ver I10).
- **Sugestão**: revisar o PARIDADE (L1 feito; memória parcial, não ligada).

### I9. A memória do projeto (`AGENTS.md`/`CLAUDE.md`) está implementada e testada, mas nenhum código de produção a chama
- **Tipo**: config morta. **Severidade**: média (é uma das lacunas que o dono listou; o trabalho está meio pronto).
- **Evidência**: `src/workbench/project-context.ts:186` (`export function loadProjectContext`). O grep em `src/` não acha nenhum chamador, só `test/project-context.test.ts`.
- **Sugestão**: ligar no prefixo estável do chefe e dos agentes de bancada (o teste `cache-prefix.test.ts` já garante o cache). Incluir os planos das outras bancadas (ver I10).

### I10. Continuidade entre bancadas: a API e o banco não leem o plano do front, e o front implementa antes de a API existir
- **Tipo**: lacuna de fluxo / prompt contraditório. **Severidade**: alta (é erro de continuidade estrutural).
- **Descrição**: no tipo web, a ordem é Front-end → Banco de dados → API (`BANCADAS_DO_TIPO`). As fases de implementação do front rodam inteiras antes de banco e API, e o prompt do implementador manda ligar cada tela à API pelo contrato que já existir e não inventar rotas, num momento em que esse contrato ainda não existe. Depois, `benchTask` (o pedido das bancadas finas) leva só resumo, etapas, decisões e o pedido do chefe. Não aponta `plano/front-end.md` (onde estão o fluxo, a infraestrutura escolhida e as "bancadas extras sugeridas"). Os prompts de `api` e `banco-de-dados` também não mencionam o plano do front. A seção "Infraestrutura" pode escolher "Local" (sem servidor), e o chefe do demo inicia Banco e API mesmo assim, na ordem da lista.
- **Evidência**: `src/projects/manager.ts:88`; `bancadas/front-end/bancada.yaml:151-157` ("Ligue cada tela à API pelo contrato que já existir (não invente rotas)"); `src/projects/manager.ts:2643-2659` (`benchTask` sem referência a outros planos); `src/core/demo.ts:66-73` (próxima bancada "parada" da lista, sem olhar a infraestrutura).
- **Sugestão**: (a) contrato antes: o resumo do front gera `plano/contrato-api.md` (rotas e entidades a partir do fluxo), que a API implementa e o front consome; (b) `benchTask` inclui a lista de planos existentes (`plano/*.md`) e manda lê-los; (c) o chefe só inicia API ou Banco se a infraestrutura escolhida pedir (decisão registrada).

### I11. O chefe segue para a próxima bancada mesmo quando a anterior terminou sem gravar nada
- **Tipo**: lacuna de fluxo. **Severidade**: média.
- **Evidência**: `src/projects/manager.ts:2028`: `if (run.status === "done") queueMicrotask(() => this.avisarChefe(pid, bid, semAlteracoes ? "Ela terminou sem gravar arquivos." : ""))`. O aviso (`orquestracao.ts:83-85`) diz para decidir e iniciar a próxima, e o guia (`BANCADA_HELP`) manda seguir para a próxima bancada parada. O chefe do demo ignora o detalhe.
- **Sugestão**: "concluída sem alterações" não conta como "done" para encadear. Abrir um cartão ao usuário ou devolver à bancada com a nota.

### I12. Paradas por tempo, US$ ou repetição deixam a bancada com fases "Parado", sem retomada e sem avisar o chefe (a família B continua)
- **Tipo**: lacuna de fluxo. **Severidade**: média.
- **Evidência**: auto-retomada só para `parouPorTurnos` (`manager.ts:1998`, regex `limite de \d+ turnos` em `fases.ts:62`). Os outros motivos (`guard.ts:58-60`: `limite de N iterações`, `limite de Ns de tempo ativo`) caem em `d.acao === "parar"`, a bancada vai a `idle` e `avisarChefe` só dispara com `state === "done"` (`manager.ts:1132`). Um designer com 60 turnos de capturas pode bater nos 1.800 s antes dos 60 turnos (inferência: depende da latência das capturas).
- **Sugestão**: tratar toda parada antes de entregar do mesmo jeito: nota de continuação, um cartão "continuar / ajustar / parar" com o motivo, e um aviso ao chefe. Trocar o acoplamento por regex por um código de motivo estruturado (`stopKind: "maxTurns" | "time" | "usd" | "repeat"`).

### I13. A orquestração do chefe só é testada contra um chefe de regex, e o protocolo existe em parte para servir a esse demo
- **Tipo**: lacuna de teste / prompt-vs-código. **Severidade**: média.
- **Descrição**: `chefe.ts`/`orquestracao.ts` dizem que o bloco é texto, e não ferramenta, porque "o chefe não tem ferramentas, o formato serve ao modo demo". As regras de quando responder, repassar ajuste, aprovar, responder pergunta ou iniciar ficam em prosa no `BANCADA_HELP` (`orquestracao.ts:92-106`). É o formato que o bench mediu como **não** ajudando (regras em prosa no prompt geral). O chefe dos testes (`demo.ts:58-85`) decide por regex sobre o texto do contexto e não implementa "Pergunta aberta" nem "Aprovação aberta". Por isso os testes dessas situações chamam métodos privados.
- **Evidência**: `src/projects/orquestracao.ts:1-10`, `src/core/demo.ts:58-85`, `test/descoberta-fases.test.ts:204,489`.
- **Sugestão**: eval de roteamento do chefe com modelo real e barato (seção 6, nível 1). Se a acurácia for baixa, migrar para uma ferramenta `bancada({bench, acao: iniciar|ajuste|aprovar|responder, ...})` com regras na descrição (o formato que ganhou +13 pontos no bench). O demo continua possível com `fauxToolCall`.

### I14. O release confere menos tipos que a CI
- **Tipo**: config / inconsistência. **Severidade**: baixa.
- **Evidência**: `.github/workflows/release.yml` roda `npx tsc --noEmit` (só o `tsconfig.json` do núcleo); `.github/workflows/windows.yml` roda `npm run typecheck` (núcleo e `ui/tsconfig.json`, `package.json`).
- **Sugestão**: usar `npm run typecheck` no release.

### I15. `bench/README.md` diz que a CI nunca rodou no GitHub
- **Tipo**: doc possivelmente desatualizado. **Severidade**: baixa.
- **Evidência**: `bench/README.md:18` ("**Ainda não executado no GitHub**"). O workflow existe desde `3d0d3be` e o release já usa Actions (`6e5ede1`). Não conferi o histórico de execuções.
- **Sugestão**: conferir e atualizar.

### I16. O bloco `bancada` duplicado para a mesma bancada some sem aviso
- **Tipo**: bug menor. **Severidade**: baixa.
- **Evidência**: `src/projects/orquestracao.ts:66` (`if (pedidos.some((p) => p.bench === ...)) return "";`, sem `erros.push`).
- **Sugestão**: registrar em `erros`, para o chefe e o usuário verem.

---

## 5. Lacunas de teste do fluxo (o que tem e o que não tem)

**Tem (com roteiro, sem modelo):** máquina de estados das fases; montagem dos pedidos (plano, plataforma, guias, rodada de correção, continuação); cartões (pergunta, fase, artefato) e reinício; verificador de outro fabricante (escolha e rodada); tarefas de implementação e checkpoint; chefe do demo iniciando e encadeando bancadas; limites de turnos e de chamadas; escopo de gravação; snapshots e restauração; permissões; chat global.

**Não tem:**
1. **A camada `lerPedidosDeBancada`**, entre a resposta do chefe e `iniciarPedidos`. Por isso I1 está vivo.
2. **Nenhum teste ou eval com o LLM real do chefe**: se ele obedece ao `BANCADA_HELP`, se distingue pergunta de ajuste de aprovação, se repassa `resposta` exata, se respeita a ordem natural, se evita TAREFA quando uma bancada cobre o pedido.
3. **Fail-open do parecer** (I2), **tarefa reprovada que segue** (I3) e **paradas que não são por turnos** (I12).
4. **Bancadas finas**: só se testa que carregam e "terminam" no demo. Nenhum teste do conteúdo do pedido delas (que não cita o plano do front, I10) nem dos agentes declarados que não rodam (I4).
5. **Continuidade entre bancadas**: nada confere que decisões do plano (design system, infraestrutura, fluxo) aparecem no código das fases seguintes ou nas outras bancadas.
6. **Invariantes da máquina de estados sob sequências aleatórias** (property/fuzz): responder, reiniciar, mandar mensagem durante a execução, parar, restaurar snapshot. Os bugs da família C são exatamente desse tipo e foram achados um a um.
7. **O front real do app** (`design/catalogo/components/app/*.js`): sem testes na CI, e 13 `fix(app)`. O smoke do desktop é manual.
8. **`capturar_tela` e a visão do verificador**: nos testes não há captura, e o verificador "avalia pelo código". O caminho que mais importa para a qualidade visual (`0f8e895`) não é exercitado automaticamente.
9. **Economia do fluxo**: nenhum teste ou medição do custo de uma descoberta completa, de cada rodada de verificação (verificador heavy por tarefa) nem da mensagem extra ao chefe a cada interação durante aprovações (`2dac82f`).

---

## 6. Lacunas em relação ao objetivo do dono

1. **Não se mede o objetivo central** ("melhor produto final com menos correções"). O bench mede o laço de agente em tarefas fechadas. Nada mede quantas correções o usuário precisou, se as perguntas foram as certas, ou se o app final funciona e é coerente. A era do fluxo (desde 08/12) abandonou o "medir antes de promover": mudanças de prompt como `0f8e895` e `eaf6937` entraram sem medição.
2. **A verificação existe só no front-end com fases, e só de design.** Na implementação, o verificador (`verificador-design`, ferramentas `read`) não roda testes nem build. O `check` determinístico do nó só vem de ajuste do usuário (`manager.ts:2630`, `aj.check`), e nenhuma `bancada.yaml` define um. O "teste antes de parar" do implementador é a única barreira objetiva. As bancadas finas não têm verificação nenhuma (I4).
3. **Erros de continuidade estruturais entre bancadas** (I10) e dentro da bancada (I3, I11).
4. **Tirar dúvidas** existe só na descoberta do front (perguntar com opções e recomendação, uma por vez). As bancadas finas não perguntam nada: não têm `perguntar` nem fases. A qualidade das perguntas não é medida (só `tasks/ambig`, saturada).
5. **AI slop** tem guia e verificador visual no front. Não há verificação anti-slop de **código** rodando (o `revisor` com a skill 08 nunca é chamado, I4), nem de consistência plano↔código.
6. **Economia**: o fluxo não tem contabilidade por fase nem teto por descoberta. O verificador escolhido é sempre o heavy de outro fabricante. Nada disso foi medido, ao contrário das camadas do laço.
7. **Telemetria de processo desperdiçada**: o `ProjectStore` já guarda cartões, respostas, "Pedir ajuste", rodadas, retomadas e custo por execução, mas nada vira métrica (correções por fase, rodadas do verificador, perguntas por fase, US$ por fase).

---

## 7. Proposta: eval de ponta a ponta do fluxo de desenvolvimento (no espírito "medir antes de promover")

Quatro níveis, do grátis ao caro. Cada mudança de fluxo, prompt de bancada ou política de verificação só vira padrão depois de passar pelos níveis que cabem a ela, com a mesma disciplina de `RODADAS.md`: n declarado, IC e ameaças à validade.

### Nível 0: contrato do fluxo, determinístico, na CI, US$ 0
- **Testes pela porta pública**: `m.send()` e `m.decide()`, nunca métodos privados. Estender o chefe do demo para "Pergunta aberta" e "Aprovação aberta" (responder com `resposta`/`aprovar`). Isso pegaria I1.
- **Invariantes** checados depois de cada teste de fluxo e num fuzz de sequências (`decide`, `send`, `close`/`mk`, parar, restaurar): todo cartão aberto tem uma bancada `waiting` apontando para ele; nenhuma bancada `idle` com pergunta aberta; nenhuma tarefa `feita` sem parecer aprovado ou marca de reprovação; nenhum pedido de bancada sem campos perdidos (o objeto que entra em `iniciarPedidos` é igual ao que `extrairBancadas` produziu); o custo não duplica no reinício.
- **Testes de parecer**: vazio, prosa e `VEREDITO` com markdown.

### Nível 1: componentes do fluxo com modelo real e barato, sob demanda, menos de US$ 1 por rodada
- **Eval de roteamento do chefe**: um conjunto de cerca de 40 a 60 situações (contexto do projeto gerado por `contextText` + mensagem do usuário), cada uma com a ação esperada: responder, ajuste com o pedido reescrito, aprovar, responder com a opção X, iniciar Y, TAREFA. Métrica: acurácia por classe e custo. Braços: o `BANCADA_HELP` atual em prosa contra uma ferramenta com regras na descrição. Esse é o teste direto da lição medida, aplicado ao chefe.
- **Eval de perguntas da descoberta**: briefs com **lacunas plantadas** (informação crítica só aparece se perguntada) e **informação já dada** (não deveria ser perguntada). Métricas: recall das lacunas, perguntas redundantes, perguntas por fase. É a `tasks/ambig` em escala de produto.
- **Calibração do verificador de design**: um banco de artefatos rotulados pelo dono (bons, genéricos, com slop plantado), com o mesmo desenho de `hard/FUNIL.md`: falso aceite e falso rejeite por modelo verificador. Sem isso, a regra "aprovar só com nota 4 ou mais" é um número sem calibração (lição do juiz que reprovou 58% das soluções certas).

### Nível 2: produto de ponta a ponta com usuário simulado, antes de promover mudanças de fluxo, US$ 3 a 10 por rodada (precisa de ok do dono)
- **Briefs de produto** (3 a 5, escolhidos pelo dono): por exemplo, o leitor de PDF com anotações (já usado nas sessões reais), uma lista de tarefas com contas, um painel com API e banco. Cada brief tem uma **persona simulada** (LLM barato) com preferências escondidas e respostas determinísticas sempre que possível. Ela responde os cartões, aprova ou pede ajuste segundo critérios escritos no brief e registra cada correção que precisou pedir.
- **Execução**: o chefe e as bancadas reais, via a API do núcleo (`/api/projects`, SSE), numa pasta temporária, com teto de US$ e de tempo.
- **Métricas do produto** (o "teste oculto" do produto):
  - testes de aceitação ocultos por brief (Playwright no app gerado: os fluxos do brief funcionam), build e testes do próprio projeto passando;
  - acessibilidade automática (axe) e estados vazio, carregando e erro presentes;
  - **consistência plano↔código**: tokens do design system usados no CSS, rotas do contrato presentes na API e consumidas pelo front, nível de animação respeitado (checagens estáticas simples).
- **Métricas do processo**: correções pedidas pela persona (o KPI "menos correções"), perguntas feitas, perguntas redundantes, rodadas do verificador, retomadas, estados presos (bancada `idle` com trabalho pela metade), erros de repasse do chefe, US$ e tempo por fase e no total.
- **Uso**: comparar braços com n ≥ 3 por brief. Exemplos: verificador heavy contra medium; bancadas finas com e sem verificador (I4); contrato antes contra o fluxo atual (I10); chefe por ferramenta contra bloco de texto. Promover só o que melhorar o produto ou as correções sem estourar o custo, como foi feito com v12 e v17.

### Nível 3: telemetria do uso real, contínua, US$ 0
- Um relatório por projeto calculado do SQLite que já existe (`ProjectStore`, `Store`): correções por fase, rodadas do verificador, perguntas por fase, retomadas, paradas por motivo, US$ por fase e por bancada.
- As sessões reais do dono viram dados comparáveis entre versões do fluxo, e não só narrativas em corpo de commit. As respostas reais do chefe também viram fixtures de replay para o nível 0 (regressão sobre conversas gravadas).

**Ordem sugerida**: corrigir I1 com o teste pela porta pública, depois I3, I2 e I12 (nível 0). Em seguida o eval do chefe e a calibração do verificador (nível 1, baratos). Depois, com o ok do dono, o nível 2 com 3 briefs para medir I4 e I10 antes de mudar as bancadas finas. O nível 3 pode começar a qualquer momento.

---

## 8. Perguntas em aberto (só o dono responde)

1. O chefe pode virar um agente com ferramenta (schema fixo para iniciar, ajustar, aprovar e responder) em vez de bloco de texto? O demo continuaria possível com `fauxToolCall`, mas muda o protocolo e os testes.
2. Qual orçamento por rodada aceita para o eval de produto com usuário simulado (nível 2), e com que frequência (antes de cada mudança de fluxo, semanal)?
3. Quais 3 a 5 briefs de produto representam os apps que você quer construir com o Armes?
4. Nas bancadas finas, os agentes verificador e revisor devem rodar (custo a mais por bancada) ou saem dos YAMLs e da doc?
5. Uma tarefa reprovada pelo verificador nas 2 rodadas deve bloquear e perguntar a você, ou seguir marcada como pendência?
6. O chefe deve seguir sozinho quando a bancada anterior terminou sem gravar nada, ou parar e perguntar?
7. A ordem web Front → Banco → API deve virar "contrato primeiro" (resumo do front gera o contrato da API antes da implementação)? E o chefe deve pular API e Banco quando a infraestrutura escolhida for "Local"?
8. Como você define o KPI "menos correções": cliques em "Pedir ajuste", mensagens suas por fase, ou retrabalho medido em arquivos alterados de novo?
9. Para o verificador de design, você topa rotular um pequeno banco de artefatos (bons, genéricos, com slop) para calibrar o aprovador?
10. O smoke do desktop (`desktop/tools/smoke.mjs`) deve entrar na CI (precisa de runner com GPU ou aceitar renderização por software só para erros e texto sobreposto)?
