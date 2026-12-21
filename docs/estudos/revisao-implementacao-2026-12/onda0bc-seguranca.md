# Fatia onda0bc-seguranca

Suíte completa (suite.log): 855 testes, 854 ok, 0 falhas, 1 pulado. Scripts desta fatia: git-exp.mts, git-http.mts, seg01.mts, fase.mts, perm.mts, spill.mts (pasta revisao).

## 1. Itens

| Item | Estado | Evidência | O que falta |
|---|---|---|---|
| INC-31 | feito | tecnicas/ferramentas-app/tecnica.yaml; manager.ts:1754-1779 (chat), 5734 (bancada); profile.ts:42 intacto; test/onda0-portas.test.ts:298 | medição |
| INC-29 + INC-30 | parcial | YAMLs limpos, implementador do front sem `plano/**` | bancadas/front-end/guias/implementacao.md ("Ao terminar cada tarefa", passo 1) manda marcar o plano; o mesmo pedido diz "não edite plano/**" (executado) |
| INC-32 | parcial | manager.ts:5684-5693, 5733 | `tipoEntrega: documento` de bancada do usuário é ignorado (executado) |
| INC-52 | feito | fases.ts:786-800 | |
| INC-08 (parte) | parcial | índice sem promessa (bancada.ts, promptDoAgente); cartões 02, 03, 05, 07, 08 corrigidos; 09 ligado | não há teste que compile os blocos CORRETO nem que os confronte com o "Evite" (a sintaxe passou em checagem minha) |
| INC-54 | feito | firmware sem 05/06; front sem 05/06 | |
| INC-02 (etapa 1) | feito | bancada-config.ts:666-676, bench-config.js:122 | |
| INC-24 | errado | manager.ts pedidoDaFase anexa sempre guias/design-verificacao.md no front | o pedido do layout traz os critérios mas também "Aprovar só sem nota abaixo de 4 (inclusive qualidade e caráter)" (executado) |
| INC-53 | feito | manager.ts:426-429, 1784-1814; global.ts:280-315 | |
| INC-48 | parcial (textos coerentes) | manager.ts:1814, orquestracao.ts:189 | teste de referências não encontrado |
| INC-51 | parcial | guia corrigido, plataformas.ts | projeto web-responsivo: "valide os tamanhos de referência" e "capture em desktop" no mesmo pedido (fases.ts, bloco verificar; tamanhoPadrao em manager.ts:2569); sem teste de referências |
| ECON-05a | feito | session.ts:894, 958; onda0-portas.test.ts:178 | |
| INC-58 | parcial | manager.ts:5663-5677; session.ts:1405 | nomes `leitura-N.txt` e `saida-N.txt` colidem entre bancadas simultâneas |
| INC-59 | feito | release.yml:47 | |
| INC-61 | feito | manager.ts:1622 (`propor: !!a.principal`) | |
| INC-50 | feito | bancada.ts:436-438; biblioteca.ts:40-63; carrega com aviso (executado) | |
| INC-41 (config) | parcial | armes.config.yaml sem `routing`; nada em src lê | src/commander não foi anotado como biblioteca do bench |
| SEG-01 + INC-60 | parcial | import-ecc.mjs, ecc-sanitizer.ts; teste por furo em seguranca-importador.test.ts | varredura vale para skill do próprio usuário, sem caminho de exceção; importação do layout atual do ECC sobrescreve cartões entre si |
| LIC-01 | ausente | nenhum THIRD_PARTY_NOTICES.md; bancadas/ecc/LICENSE igual ao de antes; package.json sem `license` | tudo (só a licença do próprio Armes dependia de D33) |
| ECON-10 | parcial | session.ts:1208-1224; manager.ts:1482, 1718 | corte funciona; "o resto está em .scratch/" falha com duas bancadas ao mesmo tempo |
| INC-44/45/46/62/63/64 | parcial | carimbos nos 3 docs, handoffs e README corrigidos | docs/BANCADAS.md:33, 51, 53 erradas; memória do usuário ainda manda commit na base-harness; DIVISAO-CONTAS.md sem carimbo |

## 2. Achados

1. ALTO. Abrir o painel Git de uma pasta ainda não confiada executa código da pasta. git-projeto.ts:213 (execGit) não desliga core.fsmonitor, diff.external nem hooks; git-api.ts:51-74 não consulta pastaConfiavel. Cenário: abrir pasta baixada com `.git/config` preparado, clicar em Git: o comando roda, embora o cartão diga "Nenhum comando da pasta roda antes da sua confirmação". Commit sem confiar também roda o hook. Executado por HTTP (git-http.mts). git-snapshot.ts:81-82 já faz a proteção certa. Correção: exigir confiança nas rotas e passar `-c core.fsmonitor=false`, `--no-ext-diff`, `--no-textconv`.
2. ALTO. Skills do usuário somem depois da atualização. registry.ts (sanitizarSkill) aplica a varredura do importador. Com URL comum, com a palavra `iex` ou com mais de 110 linhas, carregavam em 1405cec e são recusadas em 381e5d9. A tela Técnicas lista a recusa. POST /api/settings/skills com link para react.dev devolve 400. Executado nas duas versões (seg01.mts). Correção: varredura completa só para conteúdo importado; para o usuário, aviso.
3. ALTO. Commit de arquivos selecionados leva também o que já estava preparado. git-projeto.ts gitCommit: `git add -- files` e depois `commit -m` sem pathspec. A tela diz "Commit com 1 arquivo(s) selecionado(s)". Executado (entrou secreto.env). Correção: `git commit --only -- <arquivos>`.
4. ALTO. LIC-01 ausente. Lido.
5. MÉDIO. Trocar para uma "branch" com nome de arquivo ou pasta apaga mudanças não commitadas e responde ok. gitBranch usa `git checkout <nome>`. Executado por HTTP. Na tela só ocorre se a branch listada deixou de existir. Correção: `git switch`.
6. MÉDIO. INC-24: verificador do layout recebe o guia que cobra caráter. Executado.
7. MÉDIO. Duas bancadas ao mesmo tempo gravam o mesmo `.scratch/leitura-1.txt`; ver resultado de spill.mts na seção 4. Correção: id da execução no nome.
8. MÉDIO. Commit com pre-commit acima de 15 s é cortado, com erro cru "Command failed: git -c ...". Executado (hook de 20 s). Correção: prazo maior para commit.
9. MÉDIO. Zona de exclusão (CONT-10) falha aberta no Windows por diferença de maiúsculas (`SRC/Legado/x.ts` liberado). Executado em decideTool. E trocar o modo de permissão durante a execução descarta excludePaths (session.ts:646). Só lido.
10. MÉDIO. "Inicializar" + commit padrão inclui `.env` e `node_modules`: o .gitignore do projeto novo só tem .armes/ e .scratch/. Executado.
11. BAIXO. A tela diz que agentes não fazem commit; no modo autônomo `git commit` e `git checkout -- .` são liberados. Executado em decideBash.
12. BAIXO. Pasta dentro de um repositório aparece como "não é repositório" e o botão cria repositório aninhado. Executado.
13. BAIXO. Push sem --force ainda força se o `.git/config` tiver refspec com `+`. Executado.
14. BAIXO. Token na query da URL do remoto aparece no status. Executado.
15. BAIXO. Importar `skills/<nome>/SKILL.md` (3 cartões) diz "Importados 3" e deixa 1. Executado.
16. BAIXO. `.scratch/` entra no commit geral quando só `.armes/` já está ignorado. Executado.

Conferido e correto: branch com `-` recusada, `..` recusado no diff e no commit, origem estranha 403, corpo não JSON 415, credencial user:senha@ mascarada em status e erro, pull só fast-forward, troca de branch com conflito recusada sem perda, push pelo agente negado.

## 3. Não conferido
- Interface clicada no app; autenticação real (GCM, SSH); push e pull em rede.
- Prazo de 30 s de push com janela de login do GitHub.
- Pull enquanto uma bancada trabalha (só lido; a troca de branch foi provada na seção 4).
- Todos os docs do repositório quanto a técnica negativa sem carimbo.
- `integracao` com rodarComandos em pasta não confiada: o teste da pasta não rodou no meu ensaio; não investiguei o motivo.
- Multiplataforma: li plataformas.ts e atualizarPlataformas; valores inválidos são descartados em silêncio.

## 4. Complementos (gravados conforme avanço)
- Achado 7 provado (spill.mts, ProjectManager real com duas bancadas): A e B foram avisadas do mesmo `.scratch/leitura-1.txt`; B sobrescreveu o conteúdo de A e, ao terminar, apagou o arquivo. A volta a ler e recebe "ARQUIVO APAGADO".
- Fora da fatia, visto ao investigar `rodarComandos`: nenhum chamador em src passa `executar` a rodarG0 (manager.ts:4714, 4746, 4780; verificacao-projeto.ts:267), logo Integração, Revisão final e Entrega nunca rodam build/testes mesmo com `rodarComandos: true` (só lido até aqui; prova abaixo se houver).
- Achado 0 (ALTO, fora da fatia). PROVADO por HTTP (integ.mts): projeto com build e teste que falham, POST integracao e revisao-final com `rodarComandos: true` devolvem ok, "Integração aprovada." e "Revisão final aprovada.", sem rodar comando nenhum.
- Achado 9 (2a parte) PROVADO (corrida.mts): antes de trocar o modo, a gravação em src/legado é barrada pela zona de exclusão; depois da troca no meio da execução, essa regra some (a recusa passa a vir só de writePaths, avaliado depois). Em caminho permitido ao agente, gravaria. session.ts:646.
- Achado 17 (ALTO) PROVADO (corrida.mts): POST git/branch com a bancada em `running` responde 200, troca a árvore inteira e src/app.ts some debaixo do agente, que continuaria gravando na branch errada. restoreBench (manager.ts:4442) recusa nesse caso; git-api.ts:74 não. O pull usa a mesma rota sem checagem (só lido). Correção: mesma trava de "há trabalho rodando" em branch e pull.
- Itens da seção 3 resolvidos aqui: Git com bancada trabalhando; motivo de rodarComandos não rodar.
