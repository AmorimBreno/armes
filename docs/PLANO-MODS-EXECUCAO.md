# Mods: guia de execução

- **Para quem:** quem vai programar. O que é um mod, por que é assim e as decisões do dono estão em [PLANO-MODS.md](PLANO-MODS.md).
- **Estado:** nada foi implementado. Cada etapa só começa com o ok do dono.
- **Linhas de código:** conferidas em 22/12/2026 no commit `4ccad7e` mais o trabalho ainda fora do git. Se a linha andou, procure pelo nome da função.
- **Protótipos e medições:** [estudos/mods-2026-12/](estudos/mods-2026-12/). São código de teste: servem de referência, não para copiar inteiro.
- **Tamanhos** (P, M, G): os da seção 9 do plano.

## 1. Regras de toda etapa

1. **Três provas no fim:**
   - testes pela API HTTP do núcleo em modo demo;
   - `npm test` limpo;
   - quando a etapa mexe na janela (M0b a M0e e M1 a M8), um roteiro em `desktop/tools/` que abre o app em modo demo, com pasta de dados descartável, e sai com erro se algo falhar. O `npm test` é só Node: não vê janela, quadros, processo nem captura.
2. **Arquivo novo da tela** ganha a linha dele em `design/catalogo/components/app/app.html`. Sem ela não carrega, e também não entra no app empacotado: `desktop/scripts/stage-renderer.mjs` só leva o que o `app.html` referencia. Funcionaria em desenvolvimento e sumiria no instalado.
3. **Quem liga é a pessoa.** Ligar, confirmar e descartar são rotas da tela, e a ferramenta da IA não chega nelas. Só três coisas dela valem sozinhas, sempre com volta: um ajuste (cor, letra, abas); a versão nova de um painel já ligado, com os mesmos poderes; e desligar ou desfazer cor, aba ou painel. Se a versão nova pede poder a mais, abre um cartão só com o que aumentou.
4. **Nada pago** sem teto aprovado pelo dono. Cada etapa ganha um roteiro em `src/conversa/demo.ts`.
5. **Documentos:** rota nova entra em `docs/API.md`; mudança de política, em `docs/PERMISSOES.md`.

## 2. M0. Base

### M0a. Guardar o que existe (P)

- Um commit do chat simples, com o ok do dono. São mais de 50 arquivos e pastas mudados ou novos. Conferi em 22/12/2026: `npm test` passa (911 de 912; um é pulado neste computador), `npm run typecheck` também, e não achei chave nem arquivo de segredo entre eles.
- A E7 do plano anterior vira "remover o fluxo de bancadas", com lista de arquivos. `src/projects/` não pode sair inteira: cria a conversa (`manager.ts:1651`) e hospeda artefatos, captura (`imagens.ts`) e auditoria de tela (`auditoria-tela.ts`).

### M0b. Fechar as portas (M + M, o segundo é o filtro do terminal)

| Falha | Onde | Conserto |
|---|---|---|
| segredos no ambiente | `desktop/src/core.cjs:86` põe; `src/server/server.ts:131` e `src/projects/imagens.ts:115` leem; o terminal do agente herda (`src/agent/tools.ts:134` e `:210`) | mandar pela entrada do processo (abaixo) e tirar toda variável `ARMES_*` do ambiente do terminal |
| o filtro do terminal lê o comando diferente do bash | `src/agent/permissions.ts`: `tokenize` (`:205`), `expandBraces` (`:303`) e `expandVars` (`:482`) | inverter a regra: só passa sozinho o que o leitor entende por completo. Há um rascunho, que ainda não serve para entrar (abaixo) |
| no Windows, cada `\\` chega ao bash como `\`, e o comando é cortado depois de 8.186 letras | `src/agent/tools.ts:146` e `:212`: o Node cita os argumentos do jeito da Microsoft, e o Git Bash os lê do jeito do Cygwin | entregar o texto com `chamadaDoBash`, nova em `src/agent/bash-path.ts`, e recusar o que passa do limite. Patch pronto (abaixo) |
| arquivos que mandam em outros programas | `permissions.ts:362` (`protectedPath`), `:784` (ferramenta de arquivo) e `:510` (terminal) | as duas checagens hoje só sabem recusar: passam a saber perguntar. A do terminal não separa ler de gravar: separar, senão `cat AGENTS.md` pediria cartão |
| MCP sem permissão | `src/projects/bancada-config.ts:210` | chamar `ctx.autorizar` com a mesma conta dos comandos aprovados (`src/tecnicas/comandos.ts:43`), mandando em `command` a ferramenta e os argumentos, como `bancada-config.ts:191` já faz: o cartão só mostra `path` e `command`. Pede em Padrão e em "aceitar edições", passa no autônomo, recusa no planejar; auditoria em todos |
| depurador | `desktop/src/core.cjs` (argumentos do núcleo) e o executável | `--disable-sigusr1` antes do `--require`; e desligar a opção `EnableNodeCliInspectArguments` em `desktop/scripts/pack.mjs`. O pacote `@electron/fuses` já vem com o empacotador |
| artefato sai por WebRTC | `desktop/src/artefatos.cjs:34` | cabeçalho `Connection-Allowlist: ()` em toda resposta, inclusive as de erro |
| cartão corta o comando | `src/conversa/conversa.ts:684`; e, no fluxo de bancadas, `src/projects/manager.ts:2614`, que já recebe o comando cortado em 300 letras por `src/core/session.ts:1522` | comando inteiro nos dois, com rolagem se for longo (`.ce-perm pre`, em `chat-elements.css:194`) |

**Segredos pela entrada.** O app escreve uma linha JSON na entrada do núcleo, na abertura e em cada reinício, e avisa com uma opção que não é segredo (por exemplo, `--segredos-pela-entrada`).
- `desktop/src/core-watchdog.cjs` hoje descarta o que chega. Passa a guardar a primeira linha e continua vigiando o fechamento.
- `src/server/main.ts` espera os segredos antes de chamar `startServer`. **Se não chegarem em 5 s, ou vierem ilegíveis, o núcleo sai com erro.** Sem isso ele abriria a porta sem senha e aceitaria qualquer pedido local, o que é pior que hoje.
- Sem a opção (`npm run serve`, `scripts/demo-navegador.ts` e os testes), tudo segue como hoje, inclusive ler as duas senhas do ambiente (`server.ts:131` e `imagens.ts:115`). Com a opção, o que vier no ambiente é ignorado.
- Testei com o núcleo real, em pasta descartável: segredo na hora, 4 s depois, ilegível e nunca. Nos dois últimos ele saiu sozinho sem abrir a porta. O teste está em [prototipos/portas/](estudos/mods-2026-12/prototipos/portas/).

**O terminal, em dois passos.**
1. **Pronto para entrar:** [entrega-ao-bash.patch](estudos/mods-2026-12/prototipos/portas/entrega-ao-bash.patch), com `git apply`, sobre o código de hoje. O bash passa a receber exatamente o texto conferido, o comando que seria cortado é recusado com o motivo, e as variáveis `ARMES_*` saem do ambiente do terminal. Traz o teste. Numa cópia: dos 915 testes do repositório, 914 passam, nenhum falha e um é pulado neste computador.
2. **Por fazer: o filtro.** [leitor-do-terminal.patch](estudos/mods-2026-12/prototipos/portas/leitor-do-terminal.patch) é um rascunho, feito para entrar depois do primeiro. **Não aplique como está:** das 154 formas de [formas-do-terminal.json](estudos/mods-2026-12/prototipos/portas/formas-do-terminal.json), ele melhora 27 e piora 24, e ainda recusa comando comum que hoje passa.
   - **A regra:** lista do que pode, não do que é proibido. Passa sozinho o comando de forma simples (palavras, aspas, `;`, `&&`, `||`, `|`, gravação em arquivo do projeto, `$x` com valor escrito no próprio comando), com programa e opções conhecidos. O resto abre cartão no Padrão e em "aceitar edições". No autônomo é recusado, com o motivo e o pedido de escrever mais simples ou usar a ferramenta de arquivo.
   - **Antes de ligar,** medir em comandos reais quantos cartões a mais isso dá. Só pela forma, cerca de 87% de 14.248 comandos já são simples; falta contar programas e opções.
   - **O que aproveitar do rascunho:** a divisão do texto em comandos e o teste, que sorteia comandos, roda cada um no bash e exige que toda chamada tenha sido vista pelo leitor. O sorteio precisa gerar também as formas do JSON.

**Testes que mudam:** `test/permissions.test.ts`, `test/artefatos.test.ts`, `desktop/tools/core-check.mjs` e `desktop/tools/smoke.mjs`. Três nascem: `test/entrega-bash.test.ts`, que vem no patch pronto, `test/leitor-bash.test.ts`, que vem no rascunho, e o do token pela entrada, que abre o `src/server/main.ts` como processo (modelo: `prototipos/portas/provar.mjs`). O do token no ambiente (`test/projetos-recursos.test.ts:436`) continua valendo.

**Pronto quando:**
- um script rodado pelo agente não enxerga o token nem liga o depurador;
- nenhuma das 154 formas de `formas-do-terminal.json` passa sozinha, em nenhum modo, e os comandos comuns de lá passam ou pedem cartão;
- o teste que compara o leitor com o bash passa com três sementes novas no Windows, no macOS (bash 3.2) e no Linux;
- um texto com `\\`, aspas, `%` e quebra de linha chega ao bash idêntico;
- gravar `.vscode/tasks.json`, `.claude/settings.json`, `.mcp.json`, `.husky/*`, `.npmrc`, `AGENTS.md` ou `CLAUDE.md` abre cartão ou é recusado nos três modos que gravam, pela ferramenta de arquivo e por comando de terminal que cite o caminho (`>`, `cp`, `mv`, `tee`, `sed -i`); ler continua sem cartão;
- a chamada de MCP responde como a tabela acima, modo por modo;
- um artefato com WebRTC não entrega nenhum pacote a um servidor isca;
- o cartão mostra o comando inteiro.

**Limite conhecido:** um script (`node script.js`) ainda grava esses arquivos sem cartão. É a decisão 4 do plano.

**Se a decisão 4 for sim,** ela entra aqui, em `src/agent/permissions.ts`. No Padrão (`policyForMode`, `:845`), só passa sem cartão o comando de uma lista curta: os que só leem, mais `mkdir`, `touch`, `tee`, `sed` e `awk`; o resto pede, inclusive `node`, `python`, `make`, `pytest` e programa da própria pasta (é a versão que dá 0,98 cartão por mensagem; sem esses cinco na lista, o número sobe). A leitura do git se resolve em `analyze`, no trecho do git (`:608`) e na linha que hoje só olha a primeira palavra (`:743`): `git status`, `log`, `diff` e `show` deixam de pedir no Padrão e no "aceitar edições", menos com opção que grava ou executa (`--output`, `--ext-diff`). Mudam também `test/permissions.test.ts` e `docs/PERMISSOES.md`.

### M0c. Selo (G, depende da M0b)

Nasce `src/mods/selo.ts`: uma lista com a impressão digital de cada item aprovado e uma assinatura da lista inteira. As duas são conferidas juntas ([protótipo de 40 linhas](estudos/mods-2026-12/prototipos/selo/selo.ts)).

**O que ele cobre, e onde cada coisa é lida hoje:**

| Item | Onde |
|---|---|
| especialistas | `src/conversa/especialistas.ts:132` |
| skills do chat simples | `src/conversa/projeto.ts:92`, que usa `createSkillLoader` de `src/workbench/loader.ts` |
| técnicas (comandos e MCP) | `src/tecnicas/registry.ts` |
| ajustes | `src/ajustes/config.ts` |
| bancadas, enquanto o fluxo antigo existir | `src/workbench/biblioteca.ts` |
| projeto, cada coluna um item à parte: modo de permissão (`permission_mode`; a coluna `modo` é outra coisa: conversa ou bancadas), confiança na pasta (`pasta_confiavel`) e **o caminho dela** (`pasta_externa` e `slug`, de onde `dirOf`, `manager.ts:647`, tira a pasta do agente), instruções do Chefe (`chefe`) e técnicas aprovadas (`extras`) | hoje o modo é lido em `src/projects/manager.ts:1565` e `:1657` e em `src/projects/bancada-config.ts:763`; passa a um ponto só, em `src/projects/store.ts`, que devolve **o que vale agora separado do que está gravado** |
| mods | a partir da M1 |

**Quando não bate:**

| O que não bate | O que acontece |
|---|---|
| especialista, skill, técnica ou mod | fica desligado, com aviso e "usar assim mesmo" |
| o modo, a confiança, as instruções ou as técnicas do projeto | o projeto passa a **Planejar**, que só lê, ignora as instruções e as técnicas, e abre um cartão para a pessoa escolher o modo. Nunca Padrão: para quem estava em Planejar, isso seria ganhar poder |
| o caminho da pasta do projeto | nada é enviado nesse projeto até a pessoa conferir o caminho, com a mesma trava da última linha. Planejar não basta: ainda leria a pasta trocada, e toda mensagem grava nela o `.gitignore` e a cópia em `.armes/` |
| regra ou ajuste (`config.json`) | continua valendo a última versão aprovada, guardada em `.versoes`. Nunca o padrão: é em `limites` que mora o teto de gasto, e hoje um arquivo ilegível já o apaga (`SettingsFile.read`) |
| a lista inteira, ou a última versão aprovada | tudo desligado, projetos em Planejar, e o chat não envia nada até a pessoa conferir na tela da primeira abertura. A trava fica onde a mensagem entra: `Conversa.enviar` (`conversa.ts:323`, por onde também passa a resposta a uma pergunta), `checkCap` (`manager.ts:2870`, que cobre as mensagens e o começo de cada passo das bancadas) e `send` do chat global (`global.ts:351`). Na resposta a um cartão que faz o modelo seguir, conferir a trava em `decide` (`manager.ts:4576`), antes de fechar o cartão; senão o cartão fecha e a resposta se perde. No fluxo antigo, isso também fecha duas saídas que não passam por `checkCap`: retomar ou aprovar um plano parado (`:4664`) e o aviso automático ao Chefe (`:2261`) |

**Quando assinar.** Só quando a pessoa muda aquele item: criar projeto, trocar o modo (`manager.ts:1281`), confiar na pasta (`manager.ts:5819`), instruções do Chefe, ajustes, técnicas, biblioteca. Três cuidados:
- **Cada coluna do projeto é assinada sozinha.** Mudar as instruções do Chefe assina só as instruções, nunca o modo; ligar o conselho, que mora na mesma coluna (`manager.ts:1265`), não assina as instruções.
- **Gravação comum nunca assina nem escreve essas colunas.** `updateProject` (`store.ts:414`) grava a linha inteira do projeto a cada mudança pequena e é chamada em mais de 20 pontos: carimbaria um modo adulterado, ou apagaria o modo, as instruções e as técnicas de um projeto sem selo.
- **Quem escreve nelas é uma função própria,** chamada só pela ação da pessoa. Ela assina mesmo quando a escolha é igual à que já estava gravada (hoje `manager.ts:1282` ignora o modo repetido).

**A chave** nasce em `desktop/src/keystore.cjs` e segue para o núcleo pela entrada do processo. A cópia de segurança desse arquivo (`.bak`), que hoje só guarda a chave do OpenRouter e é apagada quando não há uma (`:44`), passa a guardar e devolver esta também, sempre; sem isso, um arquivo estragado vira "lista sem chave" e desliga tudo. Usar a API assíncrona do cofre: a síncrona sai no Electron 46.

**Primeira abertura.** Os itens que já existem, inclusive cada projeto com o modo, a pasta e a confiança nela, as instruções e as técnicas, aparecem numa lista com nome, poderes e data, nenhum marcado, e só vale o que a pessoa marcar. Projeto não marcado segue a tabela acima. Os ajustes aparecem com o teto de gasto à vista, e ela escolhe entre usar esses e voltar ao padrão; o chat espera a resposta. Numa instalação nova, sem nada para confirmar, a tela não aparece. Chave sem lista, ou lista sem chave, conta como lista adulterada. Se as duas sumirem, volta essa mesma tela, com a frase "Se você já tinha confirmado antes, algo apagou o registro". A tela é um cartão próprio na abertura (`app.js` e uma rota nova), porque a página Meu Armes só chega na M2.

**Os roteiros de janela** plantam o projeto de teste e as bancadas dele direto na pasta de dados (`desktop/tools/harness.mjs:76`), então abririam sempre nessa tela, com o chat parado. O `harness.mjs` passa a confirmar os itens pela mesma rota da tela antes de seguir, com uma opção para o roteiro que testa a própria primeira abertura. O selo não se desliga em modo de teste.

**Sem chave** (navegador, `npm run serve` e os testes que sobem só o núcleo, sem o app), o núcleo não confere nada e diz isso em `/api/health`. No app, mesmo em modo de teste, a falta da chave é erro.

**Pronto quando:**
- especialista, skill e técnica plantados não carregam;
- um modo trocado no banco deixa o projeto em Planejar, com aviso, também se ele já estava em Planejar ou em pasta não confirmada;
- um modo trocado no banco, seguido de uma gravação comum do projeto ou de uma mudança da pessoa nas instruções do Chefe, continua sem valer;
- se a pasta de um projeto for trocada no banco, o chat dele não envia nada até a pessoa conferir o caminho;
- num projeto sem selo, uma gravação comum não muda o modo, as instruções do Chefe nem as técnicas que estavam no banco;
- escolher Planejar no cartão assina, e o cartão não volta;
- ajustes estragados ou mudados por fora mantêm o teto de gasto aprovado;
- lista adulterada nunca é assinada de novo em silêncio, e nada é enviado ao modelo até a pessoa conferir;
- no uso normal, nenhum cartão a mais; abrir com 150 itens custa até 100 ms.

**Limite conhecido:** devolver uma lista antiga junto com os arquivos antigos religa o que valia naquele dia.

### M0d. Abrir mais rápido (M)

- `desktop/src/main.cjs:331`: hoje `await core.start(); createWindow();`. A janela nasce antes.
- `desktop/src/core.cjs`: porta e token decididos antes de o núcleo responder, porque a página e a CSP precisam deles.
- `core-link.js` e `app.js`: estado "subindo", sem o aviso falso de núcleo parado.
- `src/mapa/index.ts:3` e `src/core/loop/escopo.ts:2`: carregar `typescript` só quando for usado.
- `desktop/tools/perf.mjs` e os cenários, que ainda apontam para telas antigas. A M4 depende dessa régua; a M3 usa, se ela já estiver pronta.

**Pronto quando:** no app empacotado, em 6 aberturas, a mediana da primeira pintura fica até 750 ms e a dos dados até 1.500 ms; com o núcleo impedido de subir, a janela abre com o aviso e o botão Reiniciar.

### M0e. Tirar esperas (M)

- `src/conversa/conversa.ts:433`: a cópia do git corre junto com o modelo.
- A marca "pode ter gravado" passa a cobrir tudo o que pode gravar: arquivo, terminal, comando aprovado, MCP e `delegar` a quem tem alguma dessas. Cada uma espera a cópia ficar pronta. Hoje a marca `escreveu` (`:491` e `:786`) não vê MCP nem especialista que grava pelo terminal; isso não faz falta porque `revisarFim` compara a pasta sempre, mas com o atalho faria.
- A diferença do fim (`revisarFim`, `:619`) só roda com a marca.
- `design/catalogo/components/diagrams/diagram-kit.js:602`: `VP.fit` usa o tamanho que o `ResizeObserver` entrega; hoje ele é ignorado.
- `design/catalogo/components/app/app.js` com `board-app.js`: guardar o quadro montado ao ir para o chat, sem deixar de salvar. Hoje `projTeardown` (`:768`) o destrói e a volta monta outro (`:827`).

**Pronto quando:** com uma cópia falsa de 2 s, o modelo é chamado antes de ela terminar e a primeira gravação espera; um especialista que grava só pelo terminal, e uma chamada de MCP que grava, ainda passam pelas conferências do fim; ir ao Whiteboard e voltar quatro vezes não trava mais de 50 ms **[MEDIR]**.

## 3. M1. Cor e letra pelo chat

**a) Limpeza do CSS (M).** Vale sozinha.
- Cerca de 20 cores escritas à mão viram tokens. São 30 nas folhas, mas 11 são máscara (`mask-image`) e não aparecem.
- 37 tamanhos de letra que não crescem viram tokens: 29 em px e 8 que apontam para `--fs-11`, `--fs-13` e `--fs-24`, que não existem.
- Quatro tokens inexistentes são corrigidos: `--border`, `--muted`, `--r-3` e `--t-sm`.

**b) A ferramenta com o tema ao vivo (G).**
- *Nascem:* `src/mods/registro.ts` (pastas, versões, ligado), `src/mods/conferir.ts` (formato, contraste), `src/mods/ferramenta.ts` (`mudar_app`) e `src/server/mods-api.ts`.
- *Mudam no núcleo:* `manager.ts:1676` (onde o Chefe recebe ferramentas a mais), `server.ts:231` (lista fechada de rotas), `conversa.ts` (índice no texto do Chefe) e `src/conversa/demo.ts`.
- *Mudam na tela:* `core-link.js` (evento "tema mudou", que precisa sair no canal do projeto e no da Conversa com o Armes, e busca do tema ao abrir), `app.js` (troca as variáveis, no claro e no escuro), `components/harness/harness.js:88` (o aviso hoje some em 3,2 s; ganha Desfazer), `chat-view.js` (a mensagem do Chefe guarda um Desfazer que continua lá depois de reabrir) e `global-chat.js` (`permHtml`, `:306`, e o clique em `data-perm`, `:1175`: o cartão de permissão fica com as cores de fábrica em qualquer tema e não aceita clique no primeiro meio segundo).
- *Mudam na casca:* `main.cjs`, com o tema já no HTML servido (`localFonts`) e no fundo da janela (`BG`, linha 25, hoje fixo). E `scripts/demo-navegador.ts`, que serve o HTML por conta própria.

**Pronto quando:** no demo, o pedido 1 do plano muda a tela sem recarregar e mostra Desfazer; a próxima abertura já pinta na cor certa, sem piscar a antiga; cor sem contraste é recusada com sugestão; com um tema ligado, o cartão de permissão continua com as cores de fábrica; no modo planejar a ferramenta só lê; Desfazer funciona também depois de reabrir; um `tema.json` quebrado não impede o app de abrir.

## 4. M2. Meu Armes

**a) A lista (G).**
- *Nascem:* `meu-armes.js` e a pasta `mods/`, com três temas de fábrica e controle do tamanho da letra.
- *Mudam:* `settings-view.js` (aba nova), `main.cjs:162` (contar quedas; hoje só recarrega), `--sem-mods` e o atalho de modo seguro, tratados no processo principal, `stage-core.mjs` e `launch.mjs` (levar e vigiar `mods/`), e `src/projects/global.ts:239` (a ferramenta também na Conversa com o Armes, que é onde se pediria "deixa o app mais escuro").
- *Pronto quando:* trocar de tema na lista é na hora e sem custo; duas falhas simuladas na abertura fazem a terceira vir em modo seguro e dizer o que desligou; o atalho funciona com a página congelada, e `--sem-mods` abre do mesmo jeito.

**b) As abas (M).** `chat-view.js`: as abas da direita, hoje listadas em sete pontos do arquivo, viram um registro só.
- *Pronto quando:* o pedido 3 sai pelo chat e continua valendo ao reabrir; uma aba escondida volta pelo menu; as abas de fábrica se comportam como antes.

## 5. M3. Peças e Resumo novo

O próprio app desenha com as peças, sem processo e sem mod.

- *Nascem:* `design/catalogo/components/app/mods/` (pintor, peças e o ajudante `armes.js`) e `resumo-view.js`, com blocos com nome: `tarefas`, `custo`, `agentes`, `arquivos` e `verificacao`.
- *Mudam:*
  - `src/conversa/registro.ts`: soma por dia e por agente (o dado já está em `conversa_nos`) e duas informações novas, a última lista de tarefas e o resultado da última verificação;
  - `src/conversa/conversa.ts`: grava as duas. Hoje a lista só vive na memória: zera a cada mensagem (`:420`) e some quando tudo fica pronto (`:541`); e verificação que passou não é registrada;
  - `manager.ts:1219`: devolve sempre a última lista gravada, com a conversa aberta ou não. É ela que o Resumo mostra; a da memória, que o evento `equipe` leva, serve só ao chat enquanto trabalha;
  - `server.ts` (rota dos dados do painel) e `core-link.js`.
- O `renderSummary` antigo fica só para projeto de bancadas, até a E7.
- *Entram aqui* os defeitos de aparência da seção 7 do plano, e trocar um bloco passa a manter o cartão e o título dele.

**Pronto quando:** num projeto do chat simples, o Resumo mostra as tarefas da conversa e não fala de etapas nem bancadas; as tarefas continuam no Resumo depois de todas ficarem prontas, depois da mensagem seguinte e depois de o teste fechar e reabrir o núcleo; a soma dos dias bate com o custo total; teclado, claro, escuro e movimento reduzido conferidos; abrir o painel não fica mais lento que hoje (medir o de hoje antes de mexer; se a M0d ainda não saiu, com um roteiro próprio).

## 6. M4. O primeiro mod com código

- *Nascem:*
  - `desktop/src/mods.cjs` (páginas escondidas, canal, vigia) e `desktop/src/mod-preload.cjs`;
  - `src/mods/dados.ts` (tabelas de leituras e ações);
  - `src/mods/memoria.ts`: a memória de cada mod (`guardar` e `guardado` do guia da IA), um arquivo por mod na pasta de dados, fora da pasta do mod, com limite de tamanho; apagar o mod apaga a memória;
  - `design/catalogo/components/app/mods/casca.js`, na página do app: recebe o canal, busca os dados no núcleo, confere, pinta e executa a ação só depois do clique;
  - `mods/custo/` e um segundo mod, que muda o Resumo como no pedido 4 (base: [barra.js](estudos/mods-2026-12/prototipos/painel-existente/mods/barra.js)); os dois vêm desligados;
  - `test/mods-de-fabrica.test.ts`: roda no Node, sem janela, a lógica de cada mod de fábrica com os dados de exemplo das tabelas. Confere o `mod.json` (o que ele lê e faz existe nas tabelas) e a árvore de peças. O Node não acha `/kit/armes.js`: o teste aponta esse endereço para o ajudante e faz o papel da página no canal de mensagens.
- *Mudam:*
  - `main.cjs`: registrar o endereço `armes-mod:` antes de o app ficar pronto (hoje há uma chamada só de `registerSchemesAsPrivileged`, na linha 37); **fechar as páginas escondidas no `closed` da janela**, porque `window-all-closed` (`:335`) e `activate` (`:333`) contam todas as janelas. Testei: com uma escondida viva, o app fica aberto sem tela; encerrando-a, ele sai;
  - `preload.cjs`: entregar o canal à página;
  - `src/server/mods-api.ts`: rota de leituras;
  - `chat-view.js`: aba do mod e bloco do Resumo;
  - `desktop/scripts/stage-renderer.mjs`: levar também o `armes.js`, que só as páginas dos mods carregam.
- **Último desenho:** fica num arquivo da pasta de dados. O processo principal o entrega junto com o HTML, sem esperar o núcleo, e a página confere as peças antes de pintar.

### Como a página do mod é fechada

Contrato tirado dos testes de ataque. Cada linha é uma defesa que, desligada, deixou o ataque passar. O módulo e os ataques estão em [prototipos/isolamento/](estudos/mods-2026-12/prototipos/isolamento/).

| Defesa | O que acontece sem ela |
|---|---|
| **Um endereço por mod** (`armes-mod://<id>/`), registrado com `standard`, `secure` e `corsEnabled` | dividindo o endereço, os mods dividem o processo, e um travado segura os outros |
| **Cabeçalhos em toda resposta** desse endereço, inclusive 404 e erro: CSP que só cita o endereço do próprio mod, e `Connection-Allowlist: ()` | só com a CSP, a página ainda saiu por navegação e por WebRTC. Com a CSP citando o esquema inteiro (`armes-mod:`), um mod leu o código do outro |
| **Sessão própria, em memória** (`armes-mods`), que nega todo pedido e toda consulta de permissão | o Electron concede sozinho microfone, câmera, localização, avisos e área de transferência |
| **Preload que apaga `canvas`, `OffscreenCanvas` e WebGPU**, também em quadros criados lá dentro (`nodeIntegrationInSubFrames`) | um mod pesado na placa de vídeo derruba o app inteiro. `webgl: false` não cobre `OffscreenCanvas` nem WebGPU |
| **Navegação e janelas novas barradas** | o mod troca a própria página por outra |
| **Canal só de texto,** com até 256 mil letras por mensagem e 100 mensagens por segundo; passou disso, o mod é encerrado | mensagens de 8 MB encheram 1 GB na página do app em segundos |
| **Freio na pintura:** o app só pede o próximo desenho depois de pintar o anterior e de descansar três vezes o tempo que a pintura levou | com 900 peças e 100 desenhos por segundo, o app cai de 60 para 49 quadros; com 1.900 peças, para 31 |

**O vigia** roda no processo principal, uma volta a cada 0,5 s, e encerra o **processo** do mod (tirar a página da tela não para um laço infinito, que não gera evento nenhum) quando:
- ele fica cinco voltas sem responder. Contar voltas, e não segundos, evita acusar um mod quando o computador acorda;
- passa de 300 MB, ou a página do app cresce mais de 150 MB em 5 s com ele trabalhando.

Dois casos avisam na hora, sem esperar o vigia: o processo morreu (`render-process-gone`, em 5 ms) e a página foi para `about:blank`, que a barreira de navegação não segura (`did-navigate`). Isso vale para a página escondida, que é uma janela própria; num quadro dentro da página do app, nenhum dos dois avisa.

Três quedas em 10 minutos desligam o painel, com aviso; as regras do mesmo mod, que chegam na M6, continuam. A comparação de processo é sempre com os filhos deste app, e nunca com o da página do app.

**Só para quadro visível** (artefato, e o artefato fixado da M8; painel de mod não tem quadro na tela): raiz fechada (`attachShadow({ mode: "closed" })`), senão um quadro alcança o outro por `top`; a opção `BlockingFocusWithoutUserActivation` do Chromium, senão ele puxa o teclado sozinho; e um vigia da placa de vídeo, que esconde um quadro por vez para achar o que derruba os quadros por segundo e encerra o processo dele. Só esconder não basta: quem desenha fora do ritmo da tela segue pesando escondido. Esse vigia ainda não tem prova limpa; refazer o teste antes da M5, que é quando o artefato chega ao chat dos projetos. Limite sem conserto: por uns 5 s depois de um clique dentro dele, o quadro ainda consegue puxar o teclado de volta. Por isso nada sensível se digita com um quadro desses à vista.

**Pronto quando:** o painel abre em até 150 ms e responde a um clique em até 16 ms; sem nenhum mod ligado, não há processo a mais; com cinco painéis abertos, só quatro páginas ficam vivas; nenhum canal de rede chega ao servidor isca; com um mod em laço, o app segue a 60 quadros, o original volta em até 0,3 s e o aviso sai em até 3 s; quatro mods vivos somam até 100 MB; fechar a janela encerra tudo; ao reabrir, o último desenho já está na primeira pintura; trocar o nome de um bloco do app gera aviso e o resto do mod continua valendo; mudar o nome de uma peça, de um dado ou de uma ação que um mod de fábrica usa faz o `npm test` falhar.

## 7. M5. A IA cria e muda painéis

- *Nascem:* `src/mods/prova.ts` (o conferidor), o guia, quatro modelos prontos (números, lista, formulário, relógio) e `design/catalogo/components/app/mods/previa.js`, com Ligar, Ajustar e Descartar. O guia e o conferidor que passaram nos testes estão em [prototipos/conferidor/](estudos/mods-2026-12/prototipos/conferidor/).
- *Mudam:*
  - `chat-view.js` (abrir a prévia no lugar de verdade; o menu da aba do mod, com Ajustar, Desfazer, Desligar e Voltar ao original; e, no painel novo que falhou, Pedir conserto e Voltar à versão anterior) e `src/server/mods-api.ts` (ligar, descartar e voltar de versão);
  - `manager.ts:1676`, `:2967` e `:3000`, `src/projects/artefatos.ts:618`, `src/projects/imagens.ts`, `src/projects/files.ts` e `src/conversa/conversa.ts`: o chat simples ganha as ferramentas de ver imagem, fotografar a tela e apresentar artefato, que hoje só existem no fluxo antigo (o artefato, também na Conversa com o Armes) e são montadas para uma bancada; passam a funcionar sem ela. A foto do chat simples vai para `.armes/capturas/`, que a cópia do git já ignora: em `capturas/`, como hoje, ela contaria como arquivo mudado (o lint da M6 rodaria à toa) e entraria no projeto até em Planejar. `ver_imagem` passa a ler essa pasta, a única exceção em `.armes/`, que `safeResolve` (`files.ts:44`, pela regra `isProtected`, `:20`) hoje recusa inteira. Com isso, a página que o designer faz passa a aparecer no chat;
  - `artefato-embed.js` e `main.cjs`: as três defesas de quadro visível descritas na M4 (raiz fechada, opção de foco e vigia da placa), porque é aqui que o artefato chega ao chat dos projetos;
  - `desktop/src/captura.cjs` e `src/projects/imagens.ts`: hoje a captura só abre arquivo ou HTML e recusa outros endereços. Passa a abrir uma página de prova com o pintor do app e o mod, numa sessão própria sem rede; espera as animações; clica; roda a auditoria dentro da página e devolve as medidas junto com as fotos (hoje a captura só devolve imagem, e nada no app chama `SCRIPT_AUDITORIA_TELA`);
  - `src/projects/auditoria-tela.ts`: reprovar página vazia; entender `oklch` e `color-mix`.
- **Modelo sem visão:** o passo de olhar a imagem é pulado, o Chefe avisa, e a prévia mostra as duas fotos para a pessoa.

**Pronto quando:** de cinco defeitos plantados, cinco são pegos com arquivo e linha; no demo, os pedidos 2 e 4 chegam à prévia e ao Ligar; com modelo real e teto aprovado, 8 de 10 pedidos variados chegam à prévia com até dois consertos, e um juiz às cegas dá média 7 ou mais **[MEDIR]**; tempo e custo de cada painel ficam anotados.

## 8. M6. Jeito, skills e regras

**a) Jeito, skills e especialistas (M).** Nasce `src/mods/textos.ts`. Mudam:
- `systemPrincipal` (`conversa.ts:589`): identidade fixa, jeito trocável, instruções somadas. As ordens de avisar antes de cada grupo de ferramentas e de contar tudo no fim (`:593`) passam para o jeito;
- as listas de pastas de skills e especialistas (`manager.ts:1671`): lidas a cada mensagem, e "a do usuário ganha" nos dois casos (hoje a skill do usuário perde para a de fábrica);
- `global-chat.js` (`askHtml`, `:420`): um cartão novo com o antes e o depois inteiros, para jeito, skill, especialista e regra. O da regra diz também o que ela não pega; o de desligar um jeito ou uma regra diz o que deixa de valer.

**b) Regras, lint e push (M).** Nasce `src/mods/regras.ts`, com quatro tipos: `perguntar antes`, `dar opções`, `recusar` e `rodar ao terminar`. Mudam:
- `Workspace.autorizar` (`src/agent/tools.ts:93`): as regras entram num ponto só, depois da política, e valem para o Chefe, os especialistas e o MCP. `src/conversa/projeto.ts` entrega as regras;
- `matchWritePath` (`src/agent/permissions.ts:39`): hoje `**/*.sql` não pega `banco.sql` na raiz nem `DB/BANCO.SQL`;
- **`dar opções`:** `autorizar` só devolve sim ou não, e o cartão só tem Permitir e Negar. Por isso a primeira tentativa é barrada, com a ordem de usar `perguntar` com duas opções. Quando a pessoa responde àquela pergunta, a liberação vai presa à mensagem que leva a resposta: vale só enquanto essa mensagem roda, mesmo que outra da fila passe na frente, e a política normal continua valendo. Quem guarda a escolha é `conversa.ts`, junto da pergunta gravada, e não só na memória: se o app fechar no meio, a resposta volta por `manager.ts:1751`. Especialista barrado devolve a dúvida ao Chefe;
- **`rodar ao terminar` (lint):** roda em `conversa.ts`, em `rodar`, depois de gravar a resposta e antes de liberar a próxima mensagem da fila. Usa a diferença real da pasta, não a marca `escreveu`. A aprovação fica em `regras.ts`, coberta pelo selo e presa ao comando e à impressão digital do script e da configuração (`src/projects/verificacao-projeto.ts:133` hoje não conta o `eslint.config.js`). O resultado sai como mensagem do Armes, sem chamar o modelo;
- uma ferramenta de push do próprio app, sempre com cartão de ramo, destino e commits, reaproveitando o push do painel Git. Ela não é de mod, e nenhuma regra a libera.

**Pronto quando:** os blocos fixos continuam no texto com qualquer `textos.json`; em nenhum caso de `test/permissions-adversarial.test.ts` uma regra transforma recusa em permissão; no modo seguro, `perguntar antes`, `dar opções` e `recusar` continuam valendo, e `rodar ao terminar` fica parada; com o `regras.json` estragado ou mudado por fora, valem as regras da última versão aprovada; gravar `banco.sql` na raiz ou rodar `psql -c "drop table x"` é barrado até a pessoa escolher entre duas opções; o lint roda só quando arquivos mudaram, e pergunta de novo se o script ou a configuração dele mudar; pedir um push abre sempre um cartão com ramo, destino e commits, também no autônomo, e nada sai sem o Permitir (no teste, para um repositório local); no planejar, é recusado; o pedido 9 cria a skill e muda o especialista, cada um com o seu cartão.

## 9. M7. Oficina

- *Nascem:* `scripts/oficina.mjs` (cópia do repositório com `git worktree` e segunda janela) e a skill `guia-mexer-no-armes`.
- *Muda:* `main.cjs:28`, que hoje só aceita outra pasta de dados em modo de teste.
- Já testei o caminho: copiar o código leva 1 s, as dependências instaladas são aproveitadas por atalho de pasta, e a segunda janela abre em cerca de 3 s com o núcleo da cópia e dados próprios, sem tocar no original.
- **Cuidado ao apagar a cópia:** desfazer o atalho das dependências antes, senão a limpeza segue o atalho e apaga as do original.

**Pronto quando:** com o app aberto, a segunda janela mostra a tela e o núcleo da cópia; apagar a cópia não mexe em nada do app em uso; se a diferença toca em permissões, chave, gastos ou no botão Parar, `scripts/oficina.mjs` avisa em português antes de juntar; a mudança só entra com a diferença revisada e o `npm test` limpo.

## 10. M8. Mais lugares

- Tela inicial em peças, com a caixa de mensagem e a lista de projetos do próprio app como peças.
- Tela própria (`#/m/<mod>`).
- Clicar com o botão direito num bloco e escolher "Pedir mudança", que escreve na caixa o nome do painel e do bloco.
- Artefato fixado como aba, sem dados nem ações.
- Peça no Whiteboard.
- Peças `tabela`, `imagem` e `desenho` (formas simples, como o `Svg` dos mods do Claude Code).

**Pronto quando:** na tela inicial trocada, escrever e dar Enter cria o projeto, e o modo seguro abre a original.
