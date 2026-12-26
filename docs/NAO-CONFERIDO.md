# O que não foi conferido

**Nada rodou com modelo de verdade.** Todo teste usou o modo demo ou modelos de mentira. Nenhuma chamada paga foi feita e
nenhuma chave real foi usada. Não se sabe quanto cada nível custa nem quanto acerta.

Lista escrita em 25/12/2026 e atualizada em 26/12/2026, depois dos consertos da revisão final e da conferência deles. Vale para os cinco níveis e o que veio junto. Cada item diz o que
fazer para conferir. Os itens de "Defeitos abertos" foram vistos no código ou em teste.

Ver a tela sem custo: `npx tsx scripts/demo-navegador.ts 5190` e abra `http://127.0.0.1:5190/`.

## Defeitos abertos

- **Três comandos que gravam passam por leitura:** `uniq - arquivo`, `sort --out=arquivo` e `sort "-o" arquivo`. A regra do
  projeto é não remendar o filtro forma por forma. Conferir: no Máximo, a conferência do que mudou ainda segura o cartão do
  plano se a pasta mudar.
- **Fechar o app com uma bancada rodando registra "Você interrompeu a execução"**, sem a pessoa ter clicado. Conferir: fechar
  e reabrir no meio de uma bancada e ler o chat.
- **Provedor compatível com OpenAI, pago e sem preço na tabela, registra custo zero.** O limite do mês não vê esse gasto.
  Conferir antes de usar um perfil assim: o modelo precisa ter preço na tabela.
- **Parar durante a espera entre tentativas perde o custo das tentativas que falharam** (`src/providers/chain.ts`, antigo).
- **O fluxo antigo ainda escreve dólar com ponto** (`handoff.ts`, `guard.ts`, `graph/engine.ts`, `tecnicas/`).
- **Comando que a pessoa negou e o Chefe resolveu por outro caminho** ainda deixa o trabalho como "Concluído em parte": o app só sabe que aquele
  comando não rodou.
- **Arquivo que o projeto ignora (.gitignore), sobrescrito antes do ok do plano,** não aparece no cartão, que diz "Nada foi construído ainda".
- **"Mudar", no cartão do contrato, e "Mudar o contrato", no recibo,** fazem a mesma coisa. Um basta.
- **Exportar um artefato salva o arquivo sem proteção de rede e sem aviso.** "Abrir no navegador" leva a proteção, mas WebRTC, link e mudança de
  endereço continuam saindo; o aviso diz isso.

## Segredos na saída dos comandos

- A saída esconde os valores do `.env` e dos outros arquivos de segredo do projeto. Não se sabe como um modelo de verdade reage ao ver
  `[segredo oculto pelo Armes]`. Gravar essas palavras num arquivo é recusado. Conferir na primeira verba.
- O que escapa está em [PERMISSOES.md](PERMISSOES.md), no fim.

## Modelo de verdade

- **O Chefe usa bem as ferramentas novas?** `contrato`, `propor_plano` (marco e parte por item) e `lista_de_itens` podem ser
  recusados várias vezes. Conferir com a primeira verba: um pedido por nível, e ler o registro das chamadas.
- **O revisor, o conferente e o crítico decidem bem?** Conferir: repetir a prova com os projetos de defeito plantado.
- **Os textos dos especialistas mudados depois da prova prática não foram provados de novo.** O explorador não rodou a
  segunda volta. O caso novo do designer ("Livro de deixas") não foi feito por ninguém. Os consertos dos dois guias de
  direção visual também não. Conferir: rodar de novo os casos de `bench/prompts/`.
- **O prazo de 15 s no guia de front** é escolha sem medida.
- **Revisor no modo de permissão padrão gravando prova em `.scratch/` pelo `bash`:** não se sabe se pede ok. Conferir no app.

## Custo, limite e rede

- **Busca na web nunca foi chamada** (é paga). O formato das citações e o preço estimado (US$ 0,007 por busca) vêm da
  documentação. O plugin `web` da OpenRouter está dado como obsoleto; a troca é `openrouter:web_search`. Conferir: uma busca
  real e comparar o custo cobrado com o registrado.
- **Limite do mês com dinheiro real:** conferir com um limite baixo (US$ 1) e uma chave com crédito pequeno.
- **Limite acabando no meio da leitura de um revisor**, e **tempo do nível acabando no meio da lista de itens**: só lidos no
  código. Conferir com teste que force os dois.
- **Comandos que usam a rede por dentro não são vistos:** `make install`, `mvn install`, `gradlew build`, `cargo build`,
  script do projeto que abre conexão. (`psql` e outros clientes de banco perguntam quando o servidor não é desta máquina.) No modo autônomo passam sem perguntar. Conferir: rodar um deles no chat.
- **Sem chave, responder cartão de menu, de plano ou de fase das bancadas antigas** ainda pode começar execução simulada.

## Telas e acessibilidade

O Alto e o Extra foram usados no navegador, em modo demo, em amostras de claro, escuro e 380 px.

- **Máximo, cartão de plano e cartão da lista de itens:** não há registro de terem sido vistos inteiros no navegador com o
  núcleo de verdade. Conferir no demo: um pedido no Máximo até o recibo, e um com "Muitos itens iguais".
- **Cartões de contrato, MCP, plano e ultracode sem leitor de tela.** Conferir com o Narrador do Windows e só o teclado.
- **Botões do recibo, respostas do cartão de limite, salvar Chefe e limites, criar projeto com nível e o uso do mês** em
  Configurações e no menu: conferir um a um no demo (`ARMES_DEMO_GASTO_MES=29.9` chega perto do limite).
- **"Conferido na tela" e o aviso de tela mentida** (`[demo:mente-tela]`) nunca apareceram na tela: o demo no navegador não
  captura. As marcas `[demo:quebra]` e `[demo:quebra-uma]` também não foram vistas na tela.
- **A linha "busca na web" em Medições:** testado o registro, não a tela.

## App de desktop e instalador

- **Trava contra o depurador** (um script do projeto podia ler na memória a chave do app): testada numa cópia do `electron.exe`. O executável do
  pacote não foi gerado. Em desenvolvimento (`npm start`) o processo principal continua sem a trava.
- **Nada dos níveis foi usado no Electron de verdade** com uma conversa. Captura de tela real e uso real por marco também não.
  Conferir: abrir o app, pedir uma tela no Extra e no Máximo, e ver as capturas.
- **`capturar_tela` com `tema`, `voltar` e `recarregar`** está no código; quem escreveu esta lista não rodou. Conferir: uma
  captura em cada tema, e um filtro que sobrevive a voltar e recarregar. O tema claro de nenhuma tela gerada foi visto ainda.
- **Captura em JPEG real** não tem teste. A cor de texto miúdo pode não aparecer nas medidas (a ferramenta avisa).
- **Fechar o app:** conferido no Electron fora da tela. Falta o app empacotado, o atualizador (`updater.cjs`) e fechar com
  conversa ou processo em segundo plano ativo.
- **Abrir o atalho enquanto o app fecha** não deve fazer nada: só lido no código.
- **Se o app cair no Windows**, os processos das conversas só são limpos na próxima abertura. Queda de energia e processo
  morto foram só simulados. Conferir: matar o app no Gerenciador de Tarefas com um processo em segundo plano.
- **Instalador:** um teste confere que textos, skills e MCPs vão no pacote. Nenhum instalador foi gerado nem instalado.

## Artefatos (páginas do designer)

- **WebRTC barrado nos artefatos:** `desktop/tools/smoke.mjs` passou inteiro e com `--artefatos` em 25/12, e as tentativas de furar não mandaram nada para
  fora. Falta ver o mesmo no app empacotado.
- "Abrir no navegador" só foi testado no Edge. Chrome e Firefox, não.
- Nenhuma página feita por um designer de verdade, com três direções, foi aberta.
- Clique de mouse real no caminho do arquivo, "Abrir no navegador", "Exportar" e o app empacotado: abrir e clicar.
- Os testes de fuga não usam link simbólico de arquivo.

## MCP e programas de fora

- **Servidor MCP de Configurações no chat:** passou a pedir ok (`5f5848d`). Testado com servidor de mentira. Conferir: ligar
  um de verdade, ver o cartão antes da primeira chamada e, no Máximo, a recusa antes do ok do plano.
- **Nenhum servidor MCP real foi aberto.** As dependências dos pacotes deles não foram auditadas (o `npx` não as fixa).
  Conferir: ligar um do catálogo numa pasta de teste e ler o que ele baixou.
- **Efeito de um servidor fora da pasta** não aparece na conferência do que mudou.
- **Docker, FFmpeg, Blender, Playwright, Next, SvelteKit e Vue não rodaram.** As receitas dos guias vêm da documentação
  oficial. Cada guia diz o que foi rodado.

## Casos sem teste

- Máximo em pasta onde a foto dos arquivos falha (o cartão avisa que não deu para conferir).
- Área sensível com o conselho ligado (três leitores ao mesmo tempo).
- Processos em segundo plano ao passar o projeto para bancadas (o teste só confere o servidor MCP).
- Dois testes falham às vezes no Windows, por carga da máquina: `costuras.test.ts` ("diffSnapshot: dois ao mesmo tempo") e o
  teste 9 de `conversa-falhas.test.ts`. Sozinhos, passam.

## Limites conhecidos do desenho

Não são defeitos. Mudam o que o recibo consegue prometer.

- No Máximo, a parte do Chefe conta como pronta quando ele gravou e o último comando de conferência saiu com 0. O app não
  confere se foi o teste escrito no plano.
- Se outro trabalho mudar a pasta enquanto o plano espera, a revisão do marco lê essas mudanças também.
- Com arquivo mudado fora do plano antes do ok, qualquer resposta a uma pergunta do Chefe libera o cartão do plano.
- Desempenho percebido (página lenta) não é de nenhum revisor, e o recibo não promete.
