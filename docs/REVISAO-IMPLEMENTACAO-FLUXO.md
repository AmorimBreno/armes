# Revisão da implementação do plano de fluxo (ondas 0 a 3)

- **O que foi revisado:** commit `381e5d9`, contra [`PLANO-FLUXO-DESENVOLVIMENTO.md`](PLANO-FLUXO-DESENVOLVIMENTO.md). Antes: `1405cec`.
- **Como:** oito revisores independentes, um por fatia do plano, mais o uso da interface em modo demo. Os defeitos foram provados com modelo roteirizado, em cópias do repositório e sem gastar API.
- **Detalhe por item:** [`estudos/revisao-implementacao-2026-12/`](estudos/revisao-implementacao-2026-12/). Linhas sem arquivo são de `src/projects/manager.ts`.

## Situação depois dos consertos (20/12/2026)

Os oito críticos (C1 a C8) foram corrigidos na cópia de trabalho, com 14 testes em `test/criticos-revisao.test.ts`. Todos falham no commit `381e5d9` e passam agora. O núcleo empacotado sobe fora do repositório e, em modo demo, um projeto com Produto, Front-end e API vai do começo ao fim das bancadas.

Entraram junto, por dependerem do C3:
- Detectores: as 12 amostras limpas passam, e as chaves `sk_live_`, `github_pat_`, `AIza` e `xox` são barradas.
- O verificador recebe as mudanças do autor, e "Pedir correção" não esconde mais o que foi reprovado.
- A fase Detalhes da Front-end exigia os estados de tela no plano, que o agente dela não pode editar. Agora valem no resumo da entrega.

Depois foram corrigidos os itens de "Altos", com testes em `test/altos-revisao.test.ts`:

**Verificação**
- O revisor de código existe como técnica (`tecnicas/revisor-codigo`), desligada até ser medida. O cartão do nível só promete a revisão quando ela está ligada. Na Equilibrada, a fase inteira é revista depois da última tarefa.
- Veredito contraditório vira "inconclusivo".
- Comando que só cita o teste, engole o erro (`|| true`) ou não roda teste nenhum não vale como prova.
- Se quem implementa muda o plano aprovado, o texto aprovado volta e a versão alterada fica em `.scratch/`. Na Econômica, só avisa.

**Fluxo e continuidade**
- Bancadas em fases gravam a passagem (`plano/entregas/<id>.md`) e passam pelo portão. Pendência declarada como bloqueante abre cartão antes de o chefe seguir.
- Decisão trocada ou rejeitada não volta ao reabrir nem chega aos agentes. Respostas sem tema não se substituem. Projetos que a versão anterior duplicou são limpos na abertura.
- O plano antigo em `src/PLANO-<id>.md` vai para `plano/<id>.md` quando uma bancada começa.
- Parar deixa abertos os cartões de entregas prontas. Restaurar um snapshot fecha os cartões do trabalho que saiu da pasta.
- "Pedir ajuste" no plano espera a mensagem do usuário, e o cartão de execução interrompida oferece "Retomar" e "Encerrar".
- Só uma bancada escreve código por vez, também quando uma sai do plano para o código.
- O cartão do ajuste direto abre depois de ele rodar, com as fases da bancada intactas. "Desfazer" volta a pasta; se ela mudou depois, recusa e explica.

**Segurança e perda de dados**
- O painel Git não roda programa da configuração da pasta e só funciona depois de confirmar a confiança. Trocar de branch e receber commits pedem tudo parado. O commit de arquivos escolhidos não leva os outros já preparados.
- Uma pasta não vira dois projetos, e excluir não apaga pasta usada por outro.
- As skills do próprio usuário carregam, com aviso na tela Técnicas.

**Medição**
- O resultado é gravado depois de a execução ser tratada. Quem escreveu não conta como "aprovado" sem juiz nem comando.
- O custo cobrado pelo provedor fica separado do calculado pela tabela, e a conversa com o chefe entra no total.
- Um clique em "Pedir ajuste" conta uma vez, e mensagem antes da primeira entrega não é correção.
- Medições gravadas antes destes consertos continuam erradas. Não as use para promover técnica.

**Continua aberto:** os itens médios das fatias, o código sem uso e o que não foi feito. Nada disto foi testado com modelos reais. O texto abaixo é o da revisão original, e os números de linha são do commit `381e5d9`.

## Veredito

**Não está pronto para uso nem para gerar instalador.** A maior parte das peças existe, mas muitas não estão ligadas ao app, e os portões principais deixam passar o que deveriam barrar. Os tipos passam e a suíte tem 854 testes verdes (1 pulado), porque boa parte deles testa as funções isoladas.

| Fatia | Feito | Parcial | Solto | Errado | Ausente | Não verificado |
|---|---|---|---|---|---|---|
| [Onda 0A: defeitos do fluxo](estudos/revisao-implementacao-2026-12/onda0a.md) | 4 | 5 | 0 | 5 | 0 | 0 |
| [Ondas 0B e 0C, painel Git](estudos/revisao-implementacao-2026-12/onda0bc-seguranca.md) | 9 | 10 | 0 | 1 | 1 | 0 |
| [Onda 1A: medição](estudos/revisao-implementacao-2026-12/onda1a.md) | 0 | 3 | 0 | 3 | 5 | 0 |
| [Onda 1B: portões automáticos](estudos/revisao-implementacao-2026-12/onda1b.md) | 0 | 6 | 5 | 3 | 2 | 0 |
| [Ondas 1C e 1D: continuidade e chefe](estudos/revisao-implementacao-2026-12/onda1cd.md) | 2 | 12 | 3 | 4 | 2 | 1 |
| [Ondas 2A e 2B: descoberta e níveis](estudos/revisao-implementacao-2026-12/onda2ab.md) | 3 | 13 | 1 | 6 | 4 | 0 |
| [Ondas 2C e 3: entrega e avançadas](estudos/revisao-implementacao-2026-12/onda2c-3.md) | 2 | 10 | 8 | 6 | 1 | 0 |
| **Total: 140 linhas** | **20** | **59** | **17** | **28** | **15** | **1** |

- **Solto:** o código existe, mas o app não o usa. **Errado:** faz diferente do plano ou tem defeito. **Parcial:** falta alguma condição do "Pronto quando".
- São linhas conferidas, não itens do plano: alguns itens foram agrupados e outros aparecem em duas fatias.
- A [interface](estudos/revisao-implementacao-2026-12/interface.md) foi conferida à parte, porque repete itens das outras: 4 feitos, 7 parciais e 1 solto.

## Críticos

| # | Defeito | Onde | Prova | Conserto |
|---|---|---|---|---|
| C1 | **O núcleo empacotado não sobe.** `typescript` é importado em produção, mas é dependência só de desenvolvimento. Dentro do repositório funciona, porque o Node acha a pasta `node_modules` da raiz | `src/core/loop/escopo.ts:2`, `src/mapa/index.ts:3`, `package.json:38` | `ERR_MODULE_NOT_FOUND` em 3 provas fora do repo: dois pacotes novos montados com `stage-core.mjs` e o que já estava em `desktop/dist` | Mover para `dependencies` (decisão D25) e testar a subida do pacote na CI |
| C2 | **Projeto novo trava no caminho recomendado.** A tela manda as bancadas em ordem alfabética; o chefe recomenda "Começar pela descoberta do API"; a API responde que espera o Produto e para, sem cartão | `create` (`:735-746`), `:4271-4288`, `app.js:334` | Na tela, em modo demo | Ordenar pelo fluxo (Produto primeiro) no núcleo; espera de contrato vira cartão e retoma sozinha (`:5424`) |
| C3 | **Tarefa é aprovada sem verificação.** `concluir_tarefa` não roda o comando da tarefa nem os portões e responde "tarefa concluída e verificada". Terminar com "Pronto", sem gravar nada, também aprova | `src/projects/fases.ts:1326`, `:321`; `:2645-2735` | Teste vermelho, chave secreta, `.only` e `catch {}` aprovados, por 3 revisores | Rodar conferência e portões dentro de `concluir_tarefa`; texto sem conclusão não aprova |
| C4 | **A entrega diz "Tudo conferido" sem conferir.** Integração, Revisão final e Entrega nunca passam um executor de comandos, e "inconclusivo" conta como ok | `:4714`, `:4746`, `:4780`; `src/projects/entrega.ts:72-85` | Na tela: build e testes falhando, e o app ofereceu "Gerar versão" e "Publicar" | Passar o executor real; inconclusivo não aprova; exigir bancadas concluídas |
| C5 | **Reabrir o app pula tarefas.** A migração grava `pendente`, e o fluxo só procura `aberta` | `src/projects/migracoes.ts:128`, `src/projects/fases.ts:187` | 3 tarefas, app fechado na 2ª: a 3ª nunca roda e aparece feita. 2 revisores, inclusive com banco gerado em `1405cec` | Migrar para `aberta` e converter também os bancos já abertos na versão nova |
| C6 | **"Aceitar assim" conclui a bancada inteira**, não só a tarefa | `:4126-4131` | 3 tarefas abertas, 1 aceita: as outras aparecem feitas. 3 revisores | Aceitar só a tarefa do cartão e seguir para a próxima |
| C7 | **Projeto antigo parado na fase Infraestrutura trava em silêncio.** A fase saiu da Front-end e a migração não recebe as fases válidas | `:2121` | Banco gerado em `1405cec` e aberto no código novo | Passar as fases válidas e mover para a próxima existente |
| C8 | **A retomada automática prende bancada sem fases em "trabalhando".** Só atinge bancadas criadas pelo usuário | `:3834-3846` | Executado com limite de tempo | Não marcar `running` antes de iniciar; não engolir o erro |

## Altos

**Verificação**
- O verificador nunca recebe o diff: a base é o snapshot tirado depois do trabalho do autor (`:4376`). Os testes usam snapshot falso e não veem.
- O revisor de código de API e Banco não tem como ligar: depende da técnica `revisor-codigo`, que não existe em `tecnicas/` (`src/projects/verificacao.ts:25`). O cartão do nível promete essas revisões mesmo assim.
- "Pedir correção" apaga a violação da vista: a nova base já contém o problema (`:4112-4118`).
- Veredito contraditório ("VEREDITO: aprovado" com lista de correções) aprova (`src/projects/fases.ts:226`).
- `echo npm test` conta como teste rodado (`src/core/loop/comando.ts:22`).
- Os detectores erram muito: 9 de 12 amostras limpas reprovadas, e chaves `sk_live_`, `github_pat_` e `AIza` passam. Criar um `package.json` com `scripts.test` num projeto novo conta como violação. **Consertar isto junto com o C3**, senão todo projeto do zero trava.
- Quem implementa consegue reescrever o próprio critério pelo `bash`.

**Fluxo e continuidade**
- Bancadas com fases, que são todas as embutidas, não gravam handoff nem passam pelo portão de encadeamento (`:3656-3735`).
- Decisão trocada volta ao reabrir o app, e as duas versões chegam às outras bancadas (`:2110`, `:3381`).
- O plano antigo em `src/PLANO-<id>.md` é ignorado e a bancada recomeça a descoberta: `migrarPlanoLegado` só é chamado em teste.
- Respostas sem tema caem em `geral` e cada uma substitui a anterior: de 3, só a última chega às outras bancadas.
- Parar apaga os cartões de aprovação e de pergunta de todas as bancadas (`:4505-4530`).
- "Pedir ajuste" no plano pode ser consumido por um aviso automático, e o plano é refeito com o texto errado.
- Duas bancadas gravam código ao mesmo tempo no caminho encadeado (`:4293`).
- O cartão "Ajuste direto aplicado" abre antes de o ajuste rodar, e "Desfazer" pode não fazer nada e não avisar (`:2080-2112`, `:4203`).

**Segurança e perda de dados**
- Abrir o painel Git executa código da configuração de uma pasta não confiada (`src/workbench/git-projeto.ts`, `execGit`; falta desligar `core.fsmonitor`, como `git-snapshot.ts:81` já faz).
- Trocar de branch é aceito com bancada trabalhando (`src/server/git-api.ts`).
- "Commit com 1 arquivo selecionado" leva também o que já estava preparado, por exemplo um `.env`.
- A mesma pasta pode virar dois projetos, e excluir um apaga a pasta do outro (`:4884`, `:1190`).
- Skills do próprio usuário que carregavam antes agora são recusadas (`src/tecnicas/registry.ts`).

**Medição**
- A métrica de sucesso sai trocada: a verificação que reprovou conta como sucesso e a que aprovou, como falha (`:2382-2395`).
- Custo informado pelo provedor é gravado como estimativa de tabela, a conversa com o chefe fica fora da conta e o indicador de correções sai inflado (`src/tecnicas/retrabalho.ts:356`).
- Até consertar isso, não use esses números para promover técnica.

## Código que existe e o app não usa

- Auditoria de tela (`src/projects/auditoria-tela.ts`), prova do vermelho, freio de três correções, segunda leitura de achado grave, recomeço em fronteira, conformidade final, lições aprovadas, simplicidade do diff e ferramentas do chefe.
- Ligar `conformidade-final`, `licoes-automaticas`, `prova-vermelho`, `recomeco-fronteira`, `segunda-leitura-grave` ou `chefe-ferramentas` na tela de Técnicas não traz o que elas prometem. A última ainda piora a descrição de `write_file`.

## O que não foi feito

- Bancos de medição: `bench/micro`, `chefe`, `app`, `intencao`, `verificadores`, `continuidade` e `produto`.
- `THIRD_PARTY_NOTICES.md` (LIC-01), EXEC-18, EXEC-21, VERI-11b, ECON-14 e ECON-07.
- CHEF-14: contexto do chefe por seções.
- Nenhum documento lista isso como pendente, e o commit diz "implementa ondas 0 a 3".

**Confirmar com o dono:** `docs/NEGATIVOS.md` traz "Assinatura humana: Breno" e orçamentos que não aparecem em documentos anteriores.

## O que está bom

- INC-01: aprovar e responder pelo chat funciona nos 5 casos. A reprodução antiga (`repro-inc-01.test.ts`) precisa gravar o plano antes de concluir a fase.
- Limites de gasto por tipo de modelo, com o limite do usuário mandando.
- Parecer vazio ou em prosa não aprova mais; tarefa reprovada na última rodada aparece como reprovada.
- Paradas no meio da execução viram cartão com "Continuar de onde parou".
- API e Banco agora planejam antes de construir.
- Abrir uma pasta existente não mexe nos arquivos, e nada roda sem a confirmação de confiança, fora o caso do painel Git.
- Todas as rotas que a tela chama existem, e o texto de modelo não entra como HTML.
- As técnicas em medição estão desligadas por padrão.

## Ordem de conserto

1. ~~**C1, C5, C6 e C7:** pontos pequenos e localizados.~~ Feito, junto com o C8.
2. ~~**C2:** ordem das bancadas e cartão de espera.~~ Feito.
3. ~~**C3 e C4, junto com os detectores:** ligar os portões de verdade, por um caminho só.~~ Feito.
4. ~~Base do diff do verificador e **revisor de código**.~~ Feito; o revisor nasce desligado.
5. ~~**Painel Git e pasta repetida.**~~ Feito.
6. ~~**Handoff, decisões e "Parar".**~~ Feito.
7. ~~**Métricas.**~~ Feito. As medições pagas ainda não foram feitas.
8. Ligar ou remover o código sem uso.

Cada conserto deve vir com um teste que entra por `send`, `decide`, `startBench` ou pela rota HTTP, com git real.

## Outros sinais vistos na tela

- A linha do tempo do Resumo mostra "Entrega" concluída antes da Integração.
- O chefe diz "o projeto chegou ao fim" quando as bancadas terminam, com Integração, Revisão e Entrega por fazer e sem cartão que leve a elas.
- No modo demo, a bancada Produto nunca termina: o roteiro não escreve a seção "Intenção" que a fase exige.
- Os testes criam pastas `appciclo-*` em `.armes/projetos` (`test/onda2-e2e.test.ts:690`).

## O que não foi conferido

Modelo real, app desktop instalado, macOS e Linux, login e rede do Git, medições pagas.
