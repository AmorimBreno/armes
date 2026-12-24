# Plano dos mods: um Armes rápido e moldável pela própria IA

- **Para decidir, bastam as seções 1, 5, 9, 10 e 12.** As seis perguntas para você estão na 12.
- **Para programar,** o passo a passo de cada etapa (arquivos, cuidados e provas) está em [PLANO-MODS-EXECUCAO.md](PLANO-MODS-EXECUCAO.md).
- **Estado:** proposta, esperando a aprovação do dono. Nada foi implementado. Os testes citados rodaram fora do app. Seis protótipos estão guardados em [estudos/mods-2026-12/](estudos/mods-2026-12/); o resto rodou em pastas temporárias, como diz [MEDICOES.md](estudos/mods-2026-12/MEDICOES.md).
- **Base:** 22/12/2026, branch `main`, commit `4ccad7e`, mais o chat simples, que ainda não está no git. Continua o [PLANO-VERSAO-SIMPLES.md](PLANO-VERSAO-SIMPLES.md). O fluxo antigo de bancadas não ganha nada aqui.
- **Números:** o que está escrito como "hoje", "testei" ou "protótipo" foi medido neste computador entre 21 e 23/12/2026, com outros programas abertos: serve para comparar, não é promessa. O que se diz da Rattle vem do que está publicado; não rodei nada dela. **Alvo** e **Pronto quando** são metas. **Inferência** é leitura sem teste. **[MEDIR]** ainda precisa de medição.

---

## 1. Resumo

1. **Trocar o Armes para a Rattle: não, nem como piloto.** Na versão oficial, ela não roda no Windows e não traz janela, HTTP, conexão segura nem banco de dados, e o repositório avisa que não é mantida. "Feita para agentes de IA" quer dizer que a IA escreve o código junto com uma prova matemática de que ele está certo. Não quer dizer que um app feito nela possa ser mudado por uma IA (seção 2).
2. **A velocidade não está na linguagem.** A maior espera é o modelo: de 6 a 8 s cada vez que ele pensa, e uma resposta pode ter várias dessas vezes. No app, o ganho que você vai notar é na abertura: a janela aparece em cerca de metade do tempo. O Whiteboard e as esperas do git são ganhos menores (seção 3).
3. **Moldável vem de mods, como no Claude Code.** Os mods de lá são JavaScript, a linguagem que a tela do Armes já usa. Aqui, um mod é uma mudança que você pediu ao app: uma cor, uma aba escondida, um jeito de responder, uma regra, um painel (seção 4). No seu pedido, *widget* é o painel, e *prompt* é o jeito de falar do Chefe, as instruções a mais e o texto dos especialistas. Painel na tela inicial e no Whiteboard, só na M8.
4. **A IA descreve o painel e o app desenha.** O código do mod roda numa página escondida, sem internet e sem disco. O Armes pinta com o design e as animações dele. No começo o HTML livre saía mais bonito; depois que melhorei as peças do protótipo, elas passaram à frente, mas o HTML não foi refeito nessa última rodada. No app, as peças nascem na M3. O teste foi pequeno: três painéis, com notas dadas por outras IAs, nunca por uma pessoa (seção 4.3).
5. **A IA vai até quase tudo, em degraus.** Cada pedido usa o degrau mais baixo que resolve. O último é o código do próprio Armes, sempre numa cópia, e quem junta é você. Permissões, chave, limite de gasto e o botão Parar ficam fora do alcance de qualquer mod. Só a Oficina chega neles, porque ali está o código inteiro, e nada entra sem você juntar (seção 5).
6. **Duas coisas vêm antes.** Guardar num commit o chat simples, que hoje só existe no disco. E fechar falhas de segurança que já existem: em duas delas, um script do agente aumenta o próprio poder sem perguntar; em outra, um apóstrofo num comentário basta para esconder um comando proibido (seção 8.1).
7. **O que você vê primeiro:** o app abrindo mais rápido (M0) e "deixa mais escuro, com azul" mudando na hora pelo chat de um projeto (M1).

**Como vai ser no dia a dia.** Você pede no chat, em português:
- **Cor, letra ou abas:** muda na hora e aparece um Desfazer.
- **Painel novo, ou mudança num painel do app:** a IA monta, testa e mostra a prévia no lugar, com os seus dados. Você escolhe Ligar, Ajustar ou Descartar. Depois de ligado, uma mudança nele vale na hora, com Desfazer; só abre um cartão se ele passar a ler ou fazer algo a mais.
- **Jeito de falar, skill ou regra:** aparece um cartão com o antes e o depois, e você aprova.
- **Não gostou depois?** O menu da aba e a lista em Configurações › Meu Armes têm Desfazer, Desligar e Voltar ao original.
- **Deu problema?** Se era um painel do app, o original volta sozinho; se era um painel novo, fica o último desenho, com um botão para pedir conserto. E o app pode abrir sem as cores, os textos e os painéis dos mods. As suas regras que perguntam e recusam continuam valendo.

Quanto tempo e quanto dinheiro custa criar um painel dentro do app ainda não foi medido; a M5 mede.

## 2. A Rattle

Linguagem de sistemas parecida com a Rust, publicada pela Anthropic em 17/12/2026. O modelo escreve o código e a prova de que ele cumpre um contrato, e uma máquina confere a prova. A pessoa lê só o contrato, que o próprio projeto admite ainda ser difícil para quem não conhece a linguagem de prova. A meta declarada é servir a programas grandes. Hoje, na minha leitura, só compensa em peças pequenas em que um erro custa caro: criptografia, leitura de formatos, partes de sistema operacional.

| O Armes precisa de | A Rattle hoje (22/12/2026) | O que o Armes já tem |
|---|---|---|
| rodar no Windows | oficialmente, só Linux de 64 bits. No Windows, a comunidade usa o WSL2; há portes de terceiros para Windows e navegador, com poucos dias de vida e sem prova do programa inteiro | Electron |
| janela, animação e texto bonito | nada na biblioteca oficial; só experiências de terceiros | o Chrome 156 inteiro |
| falar com modelos, git e banco | tem conexão de rede crua, mas não HTTP, conexão segura, JSON nem SQLite; não inicia outros programas | Node 24 |
| trocar código com o app aberto | não carrega código novo em execução | o JavaScript recarrega em 0,1 a 0,2 s |
| estar pronta para uso | prévia de pesquisa, "not maintained", 1 commit, nenhuma versão publicada | em uso |
| montar neste computador | o compilador leva de 4 a 6 h com 12 núcleos e pede 32 GB; aqui há 15,7 GB | nada a instalar |

As provas também pesam: nos três exemplos oficiais que contei, há de 2,4 a 7,9 linhas de prova para cada linha de código. E os mods do Claude Code, que são o seu modelo, não usam Rattle em lugar nenhum: são JavaScript e TypeScript.

**Quando vale reabrir a pergunta.** Só com as quatro juntas: versão oficial para Windows ou para o navegador (WASM); versão publicada, sem o aviso de "não mantida"; um jeito de ser chamada como função simples a partir do JavaScript; e um defeito caro numa regra pura do Armes que os testes não pegaram. Mesmo aí, só essa regra mudaria de linguagem, nunca o app.

**Dela vale copiar a ideia, não a linguagem:** a pessoa lê o contrato, não o código; a aprovação vale para o conteúdo exato; e a IA não pode mudar a conferência que a reprovou.

## 3. Velocidade

| Momento | Hoje | Alvo | O que muda |
|---|---|---|---|
| ver a janela ao abrir | 1.174 a 1.390 ms | até 750 ms | criar a janela antes de o núcleo responder (563 a 753 ms no protótipo) |
| dados na tela ao abrir | cerca de 1.300 ms | não melhora; no máximo 1.500 ms | carregar o pacote `typescript` só quando for usado compensa parte da mudança de cima; no protótipo os dados chegaram até 0,1 s depois de hoje |
| começar a responder uma mensagem | 0,14 a 0,23 s de git antes do modelo | 0 s em conversa sem gravação | copiar o estado em paralelo; ele só precisa estar pronto antes da primeira gravação |
| ir ao Whiteboard | trava de 80 a 140 ms | até 50 ms **[MEDIR]** | guardar o quadro montado em vez de refazer a cada visita |
| abrir um painel de mod | não existe | até 150 ms | protótipo: 108 a 184 ms |
| clicar num painel de mod | não existe | até 16 ms (um quadro) | protótipo: 0,7 ms, pior 2,1 ms |
| app sem nenhum mod | — | nenhum processo a mais | as páginas escondidas só nascem quando o painel aparece |

Dois avisos para não prometer demais:
- Num projeto pequeno, tirar a espera do git quase não se nota. Numa pasta de 5.000 arquivos, o git levava 0,4 s antes do modelo e mais 2,1 a 2,4 s no fim, mesmo sem nada gravado. Ali o ganho maior é não fazer a conta do fim à toa.
- O cache de compilação do Node ajudou o núcleo sozinho, mas o ganho sumiu no app inteiro. Fica fora.

Reescrever o núcleo em Rust ou Go, ou trocar o Electron por Tauri, não muda o tempo do modelo. O design até passaria, porque é HTML e CSS; o que se refaz é o que já funciona por baixo: num caso o núcleo inteiro, no outro as páginas isoladas e a captura de tela. E um programa novo sem assinatura esbarra no Smart App Control deste computador (inferência).

## 4. O que é um mod

**Mod é uma mudança que você pediu ao app.** Ele aparece numa lista, em Configurações › **Meu Armes**, com nome, uma frase, chave de ligar, versões e Desfazer. É a única palavra nova na tela. Por dentro é uma pasta; a IA preenche só o que o pedido precisa.

```
%APPDATA%\Armes\mods\
  custo\
    mod.json        identidade: nome, o que lê, o que faz, onde aparece      (obrigatório)
    tema.json       cores e tamanho da letra
    arrumacao.json  abas: ordem, esconder, fixar
    textos.json     jeito de falar do Chefe e instruções a mais
    regras.json     perguntar antes, dar opções, recusar, rodar ao terminar
    painel.js       a lógica de um painel
    skills\*.md, agentes\*.md   nos formatos que o app já lê
  .rascunhos\     o que ainda não foi ligado
  .versoes\       cópia de cada versão ligada (guarda 10)
  ligados.json    o que está ligado, com o selo da seção 8.3 (só o app grava)
```

Os mods ficam fora dos projetos de propósito: repositório baixado não traz mod.

### 4.1 Um painel inteiro

A identidade do painel diz o que ele lê e o que ele faz. É isso que você aprova:
```json
{ "api": 1, "id": "custo", "nome": "Custo", "descricao": "Gasto por dia e por agente",
  "painel": { "titulo": "Custo", "icone": "clock", "lugar": "direita" },
  "le": ["custo.dias"], "faz": ["conversa.preencher"] }
```

A lógica dele tem 19 linhas, sem cor, tamanho em pixel nem animação: isso é do app. Ela rodou no protótipo e passou no conferidor de teste: três telas, com dados e sem dados, clicando em cada botão ([exemplo/mod.js](estudos/mods-2026-12/prototipos/conferidor/exemplo/mod.js)). A identidade acima é do desenho final; o protótipo não a usava. O conferidor do app, na seção 6, vai exigir mais. Os três painéis abaixo foram escritos por um modelo pequeno, só com um guia de 60 linhas:

![Três painéis criados pela IA: custo, tarefas e relógio de foco](estudos/mods-2026-12/imagens/paineis-da-ia.png)

### 4.2 Mudar um painel que já existe

O painel do app entrega ao mod o próprio desenho, com nome em cada bloco, e o mod devolve outro. "Tarefas primeiro, e o custo como barra" saiu em cinco linhas ([barra.js](estudos/mods-2026-12/prototipos/painel-existente/mods/barra.js)):

![O painel Resumo do app e o mesmo painel com o mod ligado](estudos/mods-2026-12/imagens/resumo-antes-e-depois.png)

Medido no protótipo:
- atualizar o painel leva 0,2 ms sem o mod e 0,6 ms com ele no meio;
- os botões do bloco original continuam funcionando;
- se o mod dá erro, usa peça proibida ou trava, **o painel original volta sozinho** (0,8 ms no erro, 0,26 s na trava);
- se uma atualização do app muda o painel, o bloco novo aparece, o que ainda existe continua mudado e sai um aviso com o nome do bloco que sumiu.

Dois acertos para a versão final: trocar um bloco deve manter o cartão e o título dele (na imagem, a barra perdeu os dois); e, sem limite de gasto por projeto definido, que é o padrão do app, a barra única não tem medida, então o custo vira barras por dia.

Para isso funcionar, os painéis do app precisam nascer no mesmo formato. O Resumo de hoje fala de etapas e bancadas e, no chat simples, não mostra as tarefas. Ele seria refeito de qualquer jeito: é o primeiro da fila (M3).

### 4.3 Como o painel chega à tela

```
página escondida do mod                      página do Armes
(sem internet, disco nem senha do app)       (cores, molas, peças)
   painel.js  ── árvore de peças ─────────►  confere e pinta
              ◄── dados, cliques, original ─
```

1. Cada mod com código tem a própria página escondida, em processo separado. Ela nasce quando o painel aparece e gasta 22 MB. No máximo quatro ficam vivas; as outras mostram o último desenho e acordam em cerca de 0,1 s. Mod que só tem cores, abas, textos ou regras não cria processo nenhum.
2. O mod devolve uma árvore de peças de uma lista fechada: coluna, linha, seção, cartão, lista, título, texto, número, etiqueta, barra, gráfico, vazio, botão, campo, escolha, marcar e separador.
3. O app confere a árvore antes de pintar. Peça ou opção que não existe dá erro com a lista do que vale. Texto nunca vira HTML.
4. O app só pede o próximo desenho depois de pintar o anterior e descansar um pouco. Mod que redesenha sem parar não deixa o app lento: 60 quadros por segundo com esse freio, 13 sem ele. Painel gigante também fica em 60.
5. O último desenho fica guardado e aparece junto com a janela, antes de a lógica acordar.

**Por que o app desenha, em vez de o mod trazer HTML pronto.** Um modelo pequeno (Haiku) fez os mesmos três painéis (custo, tarefas e relógio) nos dois jeitos. Entre uma rodada e outra, corrigi só as peças e o guia:

| | O app desenha (escolhido) | HTML livre num quadro isolado |
|---|---|---|
| passou nas conferências automáticas | 9 de 9, na primeira tentativa | 6 de 6, na primeira tentativa |
| código que a IA escreve | 1,3 a 3,2 KB | 3,1 a 6,2 KB |
| nota de aparência, rodada 1 | 4,8 | 7,3 |
| rodada 2 | 6,7 | 7,2 |
| rodada 3 | **7,9** | 6,3 (os mesmos painéis da rodada 2) |
| "os três parecem do mesmo app?" | 9 | 5,9 |
| erro no nome de uma peça | a IA recebe a lista do que vale | ninguém avisa; aparece torto |
| conserto de aparência | num lugar só, vale para todos os mods | painel por painel |
| mod travado | o último desenho fica na tela | o quadro congela |
| visual único (jogo, simulação, desenho livre) | não faz | faz |

As notas são de outras IAs, que viram as imagens sem saber qual jeito era qual. Nenhuma pessoa julgou: a sua opinião sobre as imagens acima vale mais. O HTML livre não foi refeito na rodada 3, e esse é o ponto: melhorar as peças melhora todos os painéis de uma vez; no HTML seria preciso refazer um por um. Para visual único servem os **artefatos**. Hoje eles nascem na Conversa com o Armes e no fluxo antigo de bancadas; a M5 os leva para o chat dos projetos, e na M8 podem ser fixados como aba, sem dados nem ações.

### 4.4 Lugares, dados e ações

Três listas fechadas, numa tabela do núcleo. Cada linha tem o nome, o formato, um exemplo para os testes e a frase que a pessoa lê no cartão. Pedir algo fora da lista é erro.

| | Primeira versão | Depois |
|---|---|---|
| **Lugares** | aba no painel da direita; no lugar de um painel do app (`resumo`) | tela inicial, tela própria na barra lateral, peça no Whiteboard |
| **Lê** | `custo.dias`, `custo.tarefas`, `custo.total`, `custo.limite`, `tarefas`, `agentes`, `projetos`, `arquivos.mudados` | histórico do git, uso por modelo |
| **Faz** | `conversa.preencher` (escreve na caixa; quem envia é a pessoa), `arquivo.abrir`, `aba.abrir`, `projeto.abrir`, `copiar` | rolar até uma mensagem (o chat ainda não sabe) |

Quem muda um painel do app recebe também os dados daquele painel, sem declarar. Nenhuma ação envia mensagem, gasta dinheiro ou grava no projeto. E uma ação só vale logo depois de um clique da pessoa naquele painel. Além das três listas, cada painel tem uma memória pequena só dele (uma anotação, uma escolha), guardada fora da pasta do mod para não mexer no selo.

### 4.5 Em relação aos mods do Claude Code

A ideia é a mesma: a própria IA escreve, a lista de peças é fechada, quem pinta é o app, e um mod com defeito é pulado sem derrubar nada. São quatro diferenças:
- **Isolamento.** Lá o mod roda com as suas permissões; aqui ele fica fechado.
- **Código.** Lá tudo é código; aqui cor, abas, jeito de falar e regras são só dados.
- **Painel existente.** Lá o mod muda opções de uma peça, põe algo em volta ou troca a peça inteira, sem ver o que há dentro. Aqui ele recebe os blocos e pode mover ou trocar um só. Essa parte é desenho novo, sem modelo pronto para copiar.
- **Texto do sistema.** Lá um mod pode reescrever tudo; aqui os blocos de verificação e segurança ninguém tira.

## 5. Até onde a IA pode ir

A IA usa sempre o degrau mais baixo que resolve o pedido:

| Degrau | Exemplo | Quem decide | Quando vale | Sobrevive a uma atualização do app? |
|---|---|---|---|---|
| **1. Ajuste** (dados) | cores, letra, ordem e abas escondidas | vale na hora, com Desfazer no chat | na hora | sim |
| **2. Jeito** (texto) | jeito de falar, skill, especialista | cartão com o antes e o depois inteiros | próxima mensagem | sim |
| **3. Regra** (dados) | "pergunte antes de mexer no banco" | cartão com a regra em português | próxima mensagem | sim |
| **4. Painel** (código isolado) | painel de custo, Resumo diferente | prévia no lugar de verdade, com "Lê… Faz…" | ao ligar | sim, enquanto o formato dos painéis for o mesmo |
| **5. Oficina** (código do Armes) | mudar o chat, a barra lateral, uma animação | você revisa a diferença e junta | ao reabrir o app | é uma mudança no próprio app |

Regras que valem para todos:
- **A IA só faz valer sozinha três coisas, sempre com volta:** um ajuste (cor, letra, abas); uma versão nova de um painel que você já ligou, com os mesmos poderes; e desligar ou desfazer cor, aba ou painel. **Todo o resto só vale depois que você liga,** também no modo autônomo. No modo planejar, a IA só lê.
- **Poder a mais** num painel já ligado abre um cartão só com o que aumentou. Jeito, skill, especialista e regra mostram o antes e o depois a cada versão.
- **Desligar uma regra ou um jeito também é decisão sua.** A IA só pede, com um cartão que diz o que deixa de valer.
- **Regra de permissão só aperta.** Pode transformar "permitir" em "perguntar", e "perguntar" em "recusar". Nunca o contrário. *Rodar ao terminar* é a única que faz algo sozinha: roda só o comando que você aprovou, e pergunta de novo se ele mudar.
- **Arquivo mudado por fora** do app desliga o mod e avisa. As exceções são as regras e os ajustes do app, onde fica o teto de gasto: continua valendo a última versão que você aprovou.
- **Texto:** a IA troca só o jeito de falar do Chefe e soma instruções. Verificar, delegar, perguntar e segurança são fixos e ficam por último. Hoje duas ordens fixas fazem o Chefe falar bastante: avisar antes de cada grupo de ferramentas e contar tudo no fim. Elas passam para a parte que muda; senão, "responde mais curto" não funcionaria.

**Fora do alcance de qualquer mod:** cartões de permissão e de pergunta; botão Parar; chave, saldo, a conta do custo e os tetos (um painel pode mostrar o gasto, nunca mudar a conta nem o teto); modo de permissão e proibições; confiança na pasta; auditoria; atualização do app; a página Meu Armes, as aprovações e o modo seguro; o isolamento e o conferidor; excluir e arquivar; enviar mensagem, commit ou push sozinho.

**A Oficina.** O chat, o Git, o Whiteboard e a barra lateral por dentro só mudam no código. Testei: dois modelos (um pequeno e um médio) receberam o pedido "campo para filtrar a aba Arquivos", mexeram no código da tela e acertaram as 7 provas de primeira, em cerca de 70 s cada. Capacidade não falta. Faltam duas coisas para fazer isso no app em uso:
- **confiança:** o código da página tem a senha interna do app e poderia aprovar os próprios cartões;
- **validade:** mudança colada por cima do app para de encaixar quando o app se atualiza. No histórico do Armes, de 8% a 22% das pequenas (até 10 linhas) já não encaixavam na alteração seguinte do mesmo arquivo.

Por isso a Oficina é o repositório do Armes aberto como um projeto comum: cópia separada, testes, uma segunda janela com dados de teste para ver, e a mudança só entra quando você junta. Como o código é seu, não existe remendo para envelhecer.

## 6. Como a IA trabalha

Uma ferramenta só, `mudar_app`, entregue ao Chefe. A descrição dela fica sempre no contexto, com os degraus e a lista de lugares: num teste público da Vercel, o guia oferecido só como skill não foi aberto em 56% dos casos.

| Verbo | O que faz |
|---|---|
| `ler` | mostra o estado de agora: cores, abas, blocos de cada painel, dados com exemplo, ações, mods ligados; para painel, traz o guia e um modelo pronto |
| `gravar` | recebe os arquivos do mod e a versão de onde partiu, confere e cria outra versão; recusa se a base já mudou. Ajuste, e versão nova de painel já ligado com os mesmos poderes, entram valendo; o resto abre a prévia ou o cartão |
| `desligar`, `desfazer` | valem na hora para cores, abas e painéis; para regra e jeito, abrem um cartão |

Não há verbo "ligar": quem liga é a pessoa. A IA também não ganha acesso à pasta dos mods; quem grava é a ferramenta.

**Quem faz é o próprio Chefe, sem especialista novo.** O guia, o código, as respostas do conferidor e duas imagens somam pouco texto, cerca de 5 mil tokens (inferência). Um especialista não ouviu o que você disse na conversa, hoje só recebe texto, e cada repasse soma turnos de 6 a 8 s.

**Do pedido ao painel pronto:**
1. **Escolher o degrau.** Se um ajuste resolve, não nasce código.
2. **Partir de um modelo que já roda** (números, lista, formulário, relógio), nunca da folha em branco. Ele já aparece no lugar, com os seus dados.
3. **Gravar.** O conferidor abre o painel de verdade, numa janela escondida, e não gasta modelo:
   - formato, peças, dados e ações declaradas, com arquivo e linha do erro;
   - quatro telas: 360 e 920 px, claro e escuro;
   - dados vazios, normais e exagerados;
   - clica em cada botão, digita em cada campo, fecha e reabre;
   - contraste, texto cortado, largura estourada, página vazia.
4. **Olhar.** Se o modelo da conversa aceita imagem, a IA vê a clara e a escura e responde cinco perguntas: o que domina? qual opção está ativa? dá para ver onde se escreve? o tempo corre para o lado certo? algo está desalinhado ou esticado? Se o modelo não aceita imagem, o Chefe avisa que não olhou, e a prévia mostra as duas para você.
5. **Consertar no máximo duas vezes.** Depois disso mostra à pessoa o que falhou e pergunta.
6. **Mostrar a prévia** no lugar de verdade, com os dados da pessoa e os botões sem efeito: **Ligar**, **Ajustar** ou **Descartar**.

O que cada passo provou nos testes:
- O guia curto (60 linhas), as peças prontas e o conferidor que clica fizeram um modelo pequeno acertar: os 15 painéis passaram já na primeira conferência.
- Olhar a imagem com perguntas concretas corrigiu três defeitos reais que as medidas não pegavam. Pedir só "veja se ficou bom" não corrige: um agente viu um defeito e o achou aceitável.
- O conferidor garante que o painel funciona, cabe e se lê. Não garante que é o que você queria. Por isso a prévia existe.

## 7. Movimento e design

- **A animação é do app.** Número que conta, barra que cresce, item que entra, sai e muda de lugar usam as molas que o Armes já tem e respeitam o movimento reduzido. O mod não escreve animação e não consegue estragar as que existem.
- **A aba do mod entra como qualquer outra,** com título, ícone e margens desenhados pelo app. No menu: Ajustar, Desfazer, Desligar, Voltar ao original.
- **O tema muda** fundo, superfícies, tinta, linhas, foco e tamanho da letra (0,9 a 1,25). **Não muda** formas, molas nem as cores que têm significado (erro, alerta, certo).
- **Contraste conferido.** Cor que deixa o texto difícil de ler é recusada com a conta e uma sugestão pronta. Só entram na conta os pares que o tema mexeu, porque o app de hoje já tem um par pouco abaixo do mínimo de 4,5:1 (4,45 no escuro e 4,28 no claro).
- **Antes do primeiro tema,** o CSS precisa de uma limpeza, senão ele fica manchado: cerca de 20 cores escritas à mão, 37 tamanhos de letra que não crescem e quatro cores e medidas que apontam para nomes que não existem. Essa limpeza é a primeira metade da M1 e já vale sozinha.
- **Defeitos de aparência que sobraram nas peças,** para consertar na M3: cartão dentro de cartão, título repetido, texto escuro sobre a etiqueta azul, número que nasce vazio antes de contar.

## 8. Segurança e falhas

### 8.1 Falhas de hoje, antes de qualquer mod

Repeti todas em cópias ou pastas descartáveis em 22 e 23/12/2026, menos a última, que conferi lendo o código. O conserto de cada uma, com arquivo e linha, está no guia de execução (M0b e M0c).

| Falha | O que muda |
|---|---|
| Um script do agente lê a senha interna do app e troca o próprio modo para autônomo, **sem nenhum cartão** | a senha sai do lugar onde os scripts enxergam |
| Um script troca o modo, as instruções do Chefe ou a pasta do projeto **direto no banco de dados**, sem cartão, e vale na mensagem seguinte | selo; se não bater, o projeto passa a só ler até você escolher o modo de novo. Se foi a pasta, o chat para até você conferir o caminho |
| O filtro do terminal lê o comando de um jeito, e o bash, de outro. Um apóstrofo num comentário (`# it's`) esconde a linha seguinte, e `X="comando proibido"; $X` também passa, **em todos os modos que rodam comando** | só passa sozinho o comando que o filtro entende por completo; o resto pede cartão ou é recusado |
| No Windows, o comando chega alterado ao bash: cada `\\` vira `\`, e o que passa de 8.186 letras é cortado. Um arquivo grande gravado pelo terminal sai pela metade, só com um aviso | o texto chega exato, e comando longo demais é recusado |
| O agente grava sem perguntar arquivos que mandam em outros programas ou nele mesmo (`.vscode/tasks.json`, `.claude/settings.json`, `.mcp.json`, `AGENTS.md`, `CLAUDE.md`). Pela ferramenta de arquivo, em "aceitar edições" (o modo dos projetos novos) e no autônomo; pelo terminal, até no Padrão | sempre perguntar, pela ferramenta de arquivo e pelo terminal; de dentro de um script ainda passa (decisão 4) |
| Ferramenta de MCP não pede permissão nem aparece na auditoria | passa pela mesma porta das outras |
| Um script tira o **teto de gasto** do projeto: basta estragar o arquivo de ajustes, e o app volta ao padrão, que é sem teto, na abertura seguinte | selo; continua valendo o último teto que você aprovou |
| Um arquivo plantado na pasta de dados toma o lugar de um especialista de fábrica sem aviso (no teste, o teto de US$ 0,40 virou US$ 50) | selo, e confirmação para substituir |
| Qualquer script liga o depurador do núcleo e lê a memória dele | depurador desligado no app |
| Artefato "sem internet" consegue sair por um canal de vídeo (WebRTC) | canal fechado |
| O cartão de permissão mostra só as primeiras 120 letras do comando | mostra o comando inteiro |

**O terminal tem um conserto pronto e outro por fazer.** O do texto alterado ou cortado está pronto e testado numa cópia ([entrega-ao-bash.patch](estudos/mods-2026-12/prototipos/portas/entrega-ao-bash.patch)); não apliquei no app. O do filtro, não: escrevi um leitor novo, e três revisores juntaram 154 formas de furá-lo. O app de hoje aprova 109 delas, e o meu rascunho, 106. Remendar forma por forma não resolve. Recomendo inverter a regra na M0b: listar o que pode, em vez do que não pode. Mesmo assim será um filtro, não uma parede: barra engano e truque conhecido, não quem queira mesmo furar.

### 8.2 Contra o que o desenho protege

- **Protege** contra erro da IA e contra texto malicioso que ela leia num site ou arquivo.
- **Não protege** contra um programa malicioso rodando na sua conta do Windows: esse já pode tudo o que você pode.
- **A fronteira:** código escrito pela IA que roda sem cartão já tem o alcance da sua conta. Hoje `node script.js` roda sem cartão, e isso está declarado em [PERMISSOES.md](PERMISSOES.md). O selo impede que passe a valer o que esse código plantar nas coisas do Armes (a lista está na seção 8.3). Ele não cobre os arquivos do seu projeto, como o `AGENTS.md`, que o Chefe lê a cada mensagem, nem impede o estrago direto, como apagar um arquivo. A decisão 4 diminui esse risco no modo Padrão; fechar de vez, só com o isolamento da seção 13.

A tela Meu Armes diz isso com estas palavras: "O Armes desliga o que mudou sem passar por ele. Ele não protege contra outros programas que rodam na sua conta."

### 8.3 Como cada mod é contido

- **Sem saída:** a página do mod não tem internet (inclusive WebRTC), disco, câmera, microfone, área de transferência, senha do app nem acesso às páginas do app ou de outros mods. Testei cada canal com um servidor isca.
- **Poder só pelo que foi aprovado:** cada leitura e cada ação é conferida contra o conteúdo exato que a pessoa ligou.
- **Selo:** um lacre. Quando você liga ou aprova algo, o app anota exatamente o conteúdo aprovado, numa lista que só ele sabe assinar. Se um arquivo mudar sem passar pelo app, o lacre não bate e o item fica desligado até você confirmar. Vale para mods, especialistas, skills, técnicas, ajustes e, em cada projeto, o modo, a pasta e a confiança nela, as instruções do Chefe e as técnicas aprovadas. Assinar a lista e conferir o conteúdo vão juntos: no teste, cada um sozinho foi furado. Custo: nenhum cartão no uso normal e cerca de 70 ms para 150 itens. Só na primeira abertura depois da M0, se você já tiver projetos, especialistas, skills, técnicas ou ajustes seus, aparece uma tela com eles, com o modo e a pasta de cada projeto e com o teto de gasto. Só continua valendo o que você marcar, e o chat espera a sua resposta.
- **Regra e configuração do app nunca caem por causa do selo,** porque voltar ao padrão afrouxaria o app: sumiria uma proibição ou o teto de gasto. Vale a última versão aprovada; se nem ela bater, o chat não envia nada até você conferir.
- **Cartões de permissão com as cores originais,** qualquer que seja o tema, e sem aceitar clique no primeiro meio segundo.

### 8.4 O que acontece quando algo dá errado

| Falha | O que a pessoa vê |
|---|---|
| erro no código do mod | painel do app: volta o original. Painel novo: fica o último desenho, com "Pedir conserto" e "Voltar à versão anterior" |
| mod travado | o app segue a 60 quadros; o vigia encerra a página e avisa; o painel fica como na primeira linha desta tabela |
| mod que manda mensagem sem parar ou enche a memória | o vigia encerra a página e avisa; o painel fica como na primeira linha desta tabela |
| três quedas em 10 minutos | o painel desliga sozinho, com aviso; as regras do mesmo mod continuam |
| arquivo do mod ilegível | só ele é pulado; se for o das regras, vale a última versão aprovada. O núcleo sobe do mesmo jeito |
| o app não abre direito duas vezes seguidas | a terceira abertura vem em **modo seguro**: sem cores, textos e painéis de mods, mas com as regras que perguntam e recusam, e diz o que foi desligado. Também há `--sem-mods` e um atalho de teclado que funciona com a página congelada |

## 9. Etapas

**Tamanho** é o da mudança, não um prazo. **P**: um ou dois arquivos e o teste. **M**: um módulo novo, ou de 3 a 6 arquivos com testes. **G**: módulo novo que toca a tela, a casca do Electron e o núcleo.

| Etapa | O que você ganha | Pronto quando | Depende de | Tamanho |
|---|---|---|---|---|
| **M0. Base** | a janela aparece em cerca de metade do tempo, a resposta não espera mais o git, e as falhas da seção 8.1 fechadas, duas só em parte (o filtro do terminal e a decisão 4) | a janela abre em até 750 ms; um script do agente não consegue mudar o próprio modo | — | cinco partes, de P a G |
| **M1. Cor e letra pelo chat** | "deixa mais escuro, com azul" muda na hora, com Desfazer, no chat de um projeto; na Conversa com o Armes, a partir da M2 | o pedido 1 sai pelo chat e o app já reabre na cor certa | M0a (se vier antes da M0c, o tema entra sem selo, e a M0c passa a cobri-lo) | M + G |
| **M2. Meu Armes** | lista das suas mudanças, três temas prontos sem IA, abas do seu jeito, modo seguro | trocar de tema na lista é na hora; duas aberturas com defeito fazem a terceira vir em modo seguro | M1 | G + M |
| **M3. Peças e Resumo novo** | um Resumo que fala do chat simples: tarefas, custo por dia, agentes e arquivos | as tarefas aparecem e continuam lá depois de fechar e abrir o app | M0a | G |
| **M4. O primeiro mod com código** | um painel Custo e uma mudança no Resumo, feitos à mão, provam o mecanismo dentro do app | com um mod travado de propósito, o app segue a 60 quadros e o painel original volta em até 0,3 s | M0b, M0c, M0d, M2, M3 | G |
| **M5. A IA cria e muda painéis** | pedir um painel, ou uma mudança num painel do app, e receber pronto, com prévia; e a página que o designer faz passa a aparecer no chat | com modelo de verdade, 8 de 10 pedidos variados chegam à prévia com até dois consertos **[MEDIR]** | M4 | G |
| **M6. Jeito, skills e regras** | "responda mais curto", "pergunte antes de mexer no banco" | os pedidos 5, 6, 7 e 9 dão certo, e nenhuma regra libera o que o app proíbe | M0c, M2 | M + M |
| **M7. Oficina** | mudar o código do próprio Armes numa cópia, com janela de teste | a segunda janela mostra a cópia, e apagar a cópia não mexe no app em uso | M0a | M |
| **M8. Mais lugares** | tela inicial, telas próprias, apontar na tela e pedir, artefato fixado como aba | na tela inicial trocada, escrever e dar Enter ainda cria o projeto | M5 | G |

**Ordem.** M6 e M7 podem passar na frente. A M3 já vale sozinha se a M4 atrasar. Dá para parar depois da M2, da M3 ou da M5 sem perder o que foi feito.

**A M0 tem cinco partes:**
- **a) Guardar o que existe (P):** um commit do chat simples. São mais de 50 arquivos e pastas fora do git; sem isso, erro não tem volta.
- **b) Fechar as portas (M + M)** e **c) Selo (G)**, o lacre que acusa o que mudou sem passar pelo app: as falhas da seção 8.1. A parte c depende da b.
- **d) Abrir mais rápido (M)** e **e) Tirar esperas (M):** a tabela da seção 3.

**Muda no plano anterior:** a E7 previa apagar o fluxo antigo inteiro. A pasta `src/projects/` não pode sair inteira, porque é ela que cria a conversa e hospeda artefatos e captura de tela. A E7 vira "remover o fluxo de bancadas", com lista de arquivos.

## 10. Pedidos de prova

O plano só está certo se estes pedidos, feitos em português no chat, derem certo:

| # | Pedido | Como sai | Etapa | Limite honesto |
|---|---|---|---|---|
| 1 | "Deixa mais escuro, com azul no lugar do preto e letra um pouco maior" | ajuste; muda na hora | M1 | muda as cores e o tamanho da letra; o tipo da letra e as formas, não |
| 2 | "Quero um painel com o gasto por dia e um botão para perguntar sobre os dias caros" | painel novo | M5 | o botão escreve na caixa; quem envia é você |
| 3 | "Esconde Arquivos e deixa o Git sempre aberto" | ajuste | M2 | em janela estreita o painel cobre o chat, então fica recolhido |
| 4 | "No Resumo, põe as tarefas em cima e troca o número do custo por uma barra" | painel do app mudado | M5 | sem limite de gasto por projeto definido, vira barras por dia |
| 5 | "Responde mais curto, e antes de mexer no banco me dá duas opções" | jeito e regra | M6 | "mais curto" é pedido ao modelo, não garantia; um script que mexe no banco por dentro escapa da regra |
| 6 | "Quando terminar de mexer em código, roda o lint" | regra | M6 | só em projeto que tem lint |
| 7 | "Sempre me pergunte antes de dar push" | ferramenta de push do app | M6 | hoje o push do agente é recusado em todos os modos |
| 8 | "Refaz a tela inicial como neste desenho" | tela em peças | M8 | organiza blocos do app; ilustração livre só pela Oficina |
| 9 | "Cria uma skill com o meu jeito de escrever commit, e deixa o Revisor mais rigoroso" | skill nova e especialista mudado, cada um com cartão de antes e depois | M6 | a IA segue a skill, mas não é garantia |

## 11. Riscos

| Risco | Como tratar |
|---|---|
| As peças não cobrem um pedido | a IA diz o que falta e oferece artefato ou Oficina; peça pedida duas vezes entra no app |
| Painel bonito com número errado | a prévia usa dados reais; cada leitura tem um exemplo com resultado conhecido, conferido no teste |
| Nomes de peças, dados e ações viram contrato | `api: 1` no manifesto; a lógica dos mods de fábrica roda no `npm test` e quebra primeiro |
| Uma instrução escondida num site pede um mod | sem internet, sem gravação, cartão em português com o que lê e faz, e ação só depois de clique |
| Regra dá falsa segurança | o cartão da regra diz o que ela não pega; o que não pode falhar fica na política do app |
| O selo desliga algo que você mesmo editou à mão | o item aparece na lista com o motivo e o botão "usar assim mesmo" |
| O plano vira obra grande demais | cada etapa vale sozinha, e há três pontos de parada (seção 9) |
| Antivírus ou Smart App Control barra binário novo | nenhum programa novo: tudo é JavaScript no Electron 45.3.1 já instalado. A única mudança no executável é uma opção desligada; testei uma cópia assim e ela abriu neste computador |
| Um modelo barato erra mais que nos testes | a amostra foi pequena (15 painéis, 3 pedidos); a M5 só fecha com 10 pedidos variados e modelo real |

## 12. Decisões do dono

1. **Posso guardar o trabalho de hoje num commit, como base?** Recomendo que sim: o chat simples inteiro está fora do git. Os testes do repositório passam, e não achei senha nem chave nos arquivos.
2. **"Quase tudo" inclui o código do próprio Armes?** Recomendo que sim, pela Oficina: a IA mexe numa cópia e você junta. Nunca no app em uso. A cópia traz o código inteiro, inclusive o das permissões; se a mudança tocar nele, o Armes avisa em português antes de você juntar.
3. **O que vem primeiro depois dos temas: painéis (M3 a M5) ou jeito e regras (M6)?** Recomendo painéis, que é o centro do seu pedido. Jeito e regras é menor e mais barato.
4. **Código escrito pela IA deve pedir cartão antes de rodar?** O risco de deixar como está: esse código tem o alcance da sua conta do Windows. Pode apagar arquivos, ler outras pastas e usar a internet sem você ver (seção 8.2). Hoje roda direto em todos os modos, menos no planejar, que não roda comando nenhum. Recomendo pedir só no modo Padrão, para quem quer mais controle. Na prática, nele só passaria sem cartão uma lista curta de comandos do terminal, quase todos de leitura; o resto pediria, porque não dá para listar tudo o que roda código. Atenção: projeto novo nasce em "aceitar edições", então nele nada muda. Junto, recomendo parar de pedir cartão para comandos do git que só leem, no Padrão e no "aceitar edições" (o autônomo já não pede). Se for sim, entra na M0b.
   - *Quanto pesa:* refiz 286 mensagens de sessões do Claude Code neste repositório, que servem para comparar, não para prever. Contei só os cartões do terminal, que hoje são os mesmos no Padrão e no "aceitar edições"; no Padrão, cada arquivo gravado já pede outro, fora desta conta. A leitura do git liberada baixa de 0,82 para 0,62 cartão por mensagem; com o cartão para código, que valeria só no Padrão, sobe para 0,98.
   - *Pode ser provisória:* há um isolamento da Microsoft que limitaria o estrago em vez de só perguntar, mas ainda depende de uma versão de teste do Git (seção 13).
5. **O Armes vai para outras pessoas?** Se for, o app precisa de assinatura digital, e os mods, de regras para importar. Recomendo decidir antes da M8.
6. **Quanto posso gastar para testar com modelo de verdade na M5?** São 10 pedidos de painel; sem um valor, só dá para testar no modo demo, que não prova a qualidade. Recomendo liberar primeiro um painel só, e decidir os outros nove com o custo real na mão. Cada mensagem já tem teto hoje: US$ 2 para o Chefe e mais uns US$ 3 se ele chamar especialistas. Um painel pode levar mais de uma mensagem. A E6 do plano anterior espera o mesmo tipo de valor.

## 13. O que ficou de fora de propósito

| Ideia | Por que ficou de fora | Volta se |
|---|---|---|
| Mod com internet | é a porta de saída dos seus dados; nenhum dos nove pedidos precisa | um pedido seu precisar de um site específico |
| Mod com código no núcleo ou gancho em código, como o `tool.call` do Claude Code | as regras em dados cobrem os pedidos | uma regra real não couber em dados; a mesma página escondida responde em 0,38 ms |
| Especialista só para mudar o app | o Chefe faz com uma ferramenta; repasse soma turnos | os painéis encherem demais a conversa |
| Loja, importar ou compartilhar mods | depende da decisão 5 | o Armes for para outras pessoas |
| React, A2UI ou o SDK do MCP Apps | 17 peças próprias resolvem, sem etapa de build; do MCP Apps vale copiar os nomes das mensagens | as peças passarem de umas 40 |
| IA julgando a aparência a cada pedido | custa a cada vez; a pessoa vê a prévia | os painéis saírem feios com modelo real |
| Isolar o terminal do agente pelo Windows | é a única barreira completa contra script, mas a da Microsoft (MXC) só passou a rodar o Git Bash, que é o terminal do agente, numa versão de teste do Git para Windows (2.98.0-rc0, de 03/12/2026). A estável de hoje não traz a correção, e eu não testei | o Git para Windows 2.98 sair estável; aí vale um protótipo, antes de fechar de vez a decisão 4 |
| Atualizar o Electron | a 45.6.0 foi bloqueada pelo Smart App Control neste computador | o app tiver assinatura digital |

## 14. Fontes e medições

Estão em [estudos/mods-2026-12/](estudos/mods-2026-12/): as medições e como foram feitas, os seis protótipos que dá para repetir, os relatórios e os links de origem.
