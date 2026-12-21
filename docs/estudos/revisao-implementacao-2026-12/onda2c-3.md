# Revisão onda2c-3 (Onda 2C e Onda 3) — commit 381e5d9

Estados: feito / parcial / solto / errado / ausente / n/v. "executado" = provado por script em `revisao/onda2c-3-scripts/`; "lido" = só leitura.

## 1. Tabela

| Item | Estado | Evidência | O que falta |
|---|---|---|---|
| CONT-06 + CHEF-09 contratos e espera | errado | manager.ts:4264-4292, 3332, 5378, 5424; ciclo.ts proximasProntas (executado c2) | Espera é pulada no caminho normal (fase com tarefas); bancada "Interface" do mobile nunca espera; ao surgir o contrato ninguém retoma; contrato mudado diz "vou ajustar" e nada roda |
| VERI-14b contratos cruzados | parcial | contratos.ts:203 | Colunas e tela plantada não conferidas; sem OpenAPI é só aviso e o item passa; não roda ao fim de cada bancada; reversão de migração só em teste |
| CHEF-11 fila de bancadas de código | errado | manager.ts:4293-4325, 5438-5448 (executado c1) | Pelo encadeamento normal (contrato -> implementação sem cartão) duas bancadas gravam ao mesmo tempo |
| CONT-10 zona de exclusão | parcial | permissions.ts:786; manager.ts:1721, 3798-3814 (executado c4) | write_file/edit_file recusam; bash grava sem recusa, aviso ou pendência em bancada com fases (todas as embutidas) |
| ECON-19c medição de produto | ausente | `bench/produto/` não existe | Tudo |
| CHEF-04 ciclo do projeto | parcial | ciclo.ts; manager.ts:1316 | Início fora da etapa não avisa nem oferece "Seguir mesmo assim"; "entregue" com bancadas paradas |
| CHEF-15b caminho curto | solto | manager.ts:2020-2080; orquestracao.ts:98 e BANCADA_HELP | Nenhum prompt ensina `caminho`/`falta`; TAREFA: ainda usa plan-and-build |
| CHEF-18 integração e revisão final | errado | manager.ts:4709-4768; entrega.ts:70,143 (executado a) | Pela tela nunca roda build/testes nem diff; "aprovada" sem conferir |
| CHEF-19 entrega | errado | manager.ts:4771, 4161-4205; entrega.ts:205 (executado a) | Diz "Tudo conferido" e marca entregue com testes quebrados e bancadas não iniciadas |
| CHEF-16b painel | parcial | chat-view.js | Sem custo por etapa/bancada/nível; pausa só em memória |
| CHEF-20 chat global | feito | manager.ts:4815; global.ts:133-153; global-panel.js:78-90 | Pendência abre o projeto, não o cartão |
| CHEF-22 abrir pasta existente | parcial | abrir-pasta.ts; manager.ts:4884, 1190, 4434 (executado b, b2, f) | Ver achados de junção, pasta aninhada e pasta repetida |
| DESC-15 reconhecimento | parcial | reconhecimento.ts; manager.ts:2880 | Parte de modelo/F0 ausente |
| CONT-14 observações | parcial | manager.ts:5208 | Não grava quando a bancada termina por aprovação de cartão |
| CONT-15 [MEDIR] memoria-busca | parcial | manager.ts:1625 (executado c3) | Liga e muda o comportamento; não entra na métrica da execução |
| CONT-17 mapa | feito | src/mapa/index.ts | Ver empacotamento (typescript) |
| CONT-18 [MEDIR] mapa-codigo / mapa-resumo | parcial | manager.ts:1637, 1916 (executado c3) | Liga e muda; não aparece na medição da bancada |
| CONT-19 mapa no diff | errado | manager.ts:5276-5310 (executado e) | Chamado sem o diff: export removido e ainda usado não é acusado |
| CONT-16 [MEDIR] recomeço na fronteira | solto | contexto-fronteira.ts (executado c3) | Técnica não é lida por código |
| VERI-12 [MEDIR] prova do vermelho | solto | prova-vermelho.ts:241 (executado c3) | idem |
| VERI-15 [MEDIR] conformidade final | solto | entrega.ts:627 (executado c3) | idem |
| VERI-18 auditoria de tela | solto | auditoria-tela.ts | Módulo sem importador |
| VERI-22 [MEDIR] segunda leitura de grave | solto | parecer.ts:530 (executado c3) | idem |
| EXEC-08b simplicidade | solto | escopo.ts:738 | `analisarSimplicidadeDiff` só em teste |
| CHEF-02 [MEDIR] ferramentas do chefe | errado | chefe-tools.ts:95; manager.ts:1758 (executado c3) | Ferramentas nunca entram; ligar apaga a descrição de write_file do chat |
| ECON-16 [MEDIR] lições | solto | licoes.ts:417, 221 (executado c3) | Coleta e aprova, mas lição aprovada não chega a agente nenhum |
| ECON-21 inventário de técnicas | parcial | scripts/stocktake-tecnicas.mjs | Determinístico feito; lote por modelo ausente |

## 2. Achados

1. **Crítico — O app empacotado não sobe** (executado). `src/mapa/index.ts:3` e `src/core/loop/escopo.ts:2` importam `typescript`, que é devDependency; `desktop/scripts/stage-core.mjs` só leva produção. O núcleo já empacotado, copiado para fora do repositório, falha com `ERR_MODULE_NOT_FOUND 'typescript'`. Correção: `typescript` em `dependencies` e fumaça do pacote fora do repo.
2. **Crítico — Entrega aprovada sem verificar nada** (executado, a-entrega). `manager.ts:4771`, `entrega.ts:205`, `chat-view.js:494`. Projeto com build e teste `process.exit(1)` e bancadas `idle`: integração "aprovada", revisão "aprovada", cartão "Tudo conferido", "Gerar versão" marca `entregue`. Agravante: mesmo com `rodarComandos: true` nenhum comando roda, porque `rodarG0` é chamado sem `executar` (manager.ts:4714, 4746, 4780; executado A5): nenhum caminho da entrega executa build ou testes da raiz. Cartão antigo continua valendo: com o README quebrado depois (gate reprova), "Gerar versão" ainda marca entregue (executado g G4). Correção: passar executor ao G0 do gate, tratar `inconclusive` como não pronto, exigir integração/revisão/bancadas e reavaliar ao decidir.
3. **Alto — Duas bancadas gravam código ao mesmo tempo** (executado, c1). `manager.ts:4293-4325` ignora a fila quando o passo é encadeado. Pico de 2 agentes gravando. Correção: checar a fila também no encadeamento.
4. **Alto — Espera de contrato pulada no caminho normal** (executado, c2). `manager.ts:4264` (`!opts.passo?.tarefa`). Front entra em "elementos" sem contrato da API. Correção: checar na entrada da fase.
5. **Alto — Espera terminada não retoma e contrato mudado não ajusta** (executado, c2). `manager.ts:5424`, `5378`. Correção: reiniciar a bancada ou abrir cartão.
6. **Alto — Restaurar apaga junções/links do usuário sem volta** (executado, b2). `git-snapshot.ts` passo 1 do restore; o backup não os recria. Alvo do link fica intacto. Correção: preservar links que já existiam.
7. **Alto — Mesma pasta em dois projetos; excluir o interno apaga a pasta usada pelo outro** (executado, b). `manager.ts:4884`, `1190`. Correção: recusar pasta já registrada ou dentro de `projectsDir`.
8. **Médio — Export removido e usado não é acusado** (executado, e). `manager.ts:5276`. Correção: passar `diffTexto`.
9. **Médio — Zona de exclusão furada por bash** (executado, c4). `manager.ts:3798`. Correção: conferir o diff também em bancada com fases.
10. **Médio — Restaurar reverte só parte de sub-repositório git e diz ok** (executado, b2 R4): conteúdo mexido permaneceu. Correção: avisar.
11. **Médio — Seis técnicas [MEDIR] não mudam nada ao ligar** (executado, c3) e as três que mudam não aparecem na métrica da bancada.
12. **Médio — Nenhum handoff gravado em bancadas com fases** (executado, c1b): pendência bloqueante nunca chega ao gate.

13. **Médio — "Desfazer" do ajuste direto se perde em silêncio** (executado, h). `manager.ts:2080-2105, 4203-4207`. O cartão "Ajuste direto aplicado / Nenhum arquivo alterado" abre antes de o agente trabalhar; clicar "Desfazer" com a bancada rodando responde ok, o 409 da restauração é engolido, o arquivo fica mexido e o snapshot sai do mapa. Além disso o "direto" roda o planejador duas vezes antes da mudança. Médio porque nenhum prompt ensina o chefe a emitir `caminho`. Correção: abrir o cartão ao terminar e relatar falha ao desfazer.
14. **Médio — Pasta em "só leitura" termina bancada como concluída** (executado, g G1): todas as gravações foram negadas e a bancada ficou `done`. Correção: não iniciar bancada de código sem confiança.
15. **Baixo — Restauração segue se o backup falhar** (só lido; `manager.ts:4450`). Tentei provar com subpasta git sem commit: a restauração foi recusada e o trabalho ficou. Correção: abortar se `backup.ok` for falso.

Nota ao achado 6: `git-snapshot.ts` não mudou neste commit; o comportamento ficou perigoso porque agora vale para a pasta do usuário.

### Derrubado / funciona
- Abrir pasta existente não mexe em HEAD, índice nem arquivos; só acrescenta linhas ao `.gitignore` (executado). Pasta não confiada: write_file e bash recusados, nada gravado (executado). A hipótese de rodar comandos sem confiança pela integração caiu: nenhum comando roda.
- Excluir projeto de pasta externa preserva a pasta (teste e2e, lido; o achado 7 é a exclusão do projeto interno cuja pasta foi reaberta).
- Entrega não faz `git init`, commit nem publicação sozinha (executado: sem `.git` após "Gerar versão").
- Desfazer uma restauração pelo backup traz de volta os arquivos do usuário; só os links não voltam (executado).

## 3. Não conferido
- Aparência das telas, FTS5 no instalador, medições pagas, macOS/Linux, pastas gigantes (varredura síncrona só lida), pacote refeito a partir do commit (usei o que já estava em `desktop/dist`).
