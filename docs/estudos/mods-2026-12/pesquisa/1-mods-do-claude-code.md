# Como funcionam os mods do Claude Code

Relatório de um agente leitor, 21 e 22/12/2026. Os números e caminhos valem para a base `4ccad7e` mais o chat simples. `<rascunho>` é a pasta temporária dos testes, que não foi guardada.

## resumo
Um mod do Claude Code é uma pasta de plugin com manifesto, hooks.json e um módulo JS/TS que exporta register(on, options), sem build. O código roda em um worker compartilhado, sem DOM e sem Node, e só alcança o resto por $. Cada evento é uma cadeia ($, e, next): observar, reescrever ou responder. A tela é uma árvore de componentes fechados, em dados, que cada app pinta no próprio estilo. A IA não edita o código do app: escreve um módulo ao lado, guiada por uma skill com tipos e exemplos. Ele carrega no fim do turno, após uma pergunta por sessão, e a versão anterior fica se a nova falhar. Não há sandbox.

O que deixa o app modelável é a arquitetura, não a linguagem: mods são JavaScript/TypeScript comum.

Para o Armes: copiar formato, cadeia, isolamento de falha, estado com etiqueta de formato e o ciclo da IA; adaptar a árvore para componentes HTML do app, com o iframe isolado existente para HTML livre; não copiar a API de 64 eventos, as camadas corporativas, o marketplace nem a falta de sandbox. A API deles tem 81 dias e 110 correções: começar pequeno.

## achados
- afirmacao: [1 formato] Um mod é um plugin cuja lógica fica num módulo de hooks: .claude-plugin/plugin.json (nome, versão, descrição), hooks/hooks.json com `modules` (um caminho só) e o módulo que exporta `register(on, options)`. Aceita .js/.mjs/.cjs/.jsx/.ts/.mts/.cts/.tsx, sempre módulo ES, sem etapa de build. | evidencia: https://code.claude.com/docs/en/plugins/mods/reference.md | tipo: lido | confianca: alta
- afirmacao: [1 formato] Mods são JavaScript/TypeScript comum, sem linguagem própria. A palavra Rattle tem 0 ocorrências no CHANGELOG do Claude Code, em cinco páginas de mods (interface, events, api, troubleshoot, admin) e no material local de autoria (busca sem diferenciar maiúsculas). | evidencia: grep em https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md, nas páginas https://code.claude.com/docs/en/plugins/mods/{interface,events,api,troubleshoot,admin}.md e em <skill plugin-authoring do Claude Code> | tipo: medido | confianca: alta
- afirmacao: [1 formato] O contrato de tipos do mod é types/index.d.ts, que declara os valores de estado (PluginState) e componentes próprios (PluginComponents). O motor grava os tipos da versão em uso dentro da pasta do mod a cada carga: API, ferramentas embutidas, ferramentas MCP conectadas e tsconfig. | evidencia: <skill plugin-authoring do Claude Code> e texto da skill embutida plugin-authoring 2.1.354 (recebido ao carregar a skill; não existe como arquivo na pasta) | tipo: lido | confianca: alta
- afirmacao: [1 formato] A lista de eventos e chamadas de um mod é extraída do código sem executá-lo e é exata, porque um módulo que escreve `on` ou `$` de forma não literal não carrega. Hosts de rede e nomes registrados não são garantidos por essa leitura. | evidencia: <skill plugin-authoring do Claude Code> | tipo: lido | confianca: alta
- afirmacao: [2 execução] Os mods instalados dividem um único worker thread, cada um em ambiente próprio. O mod que trava o worker é descarregado; depois de 3 quedas sem culpado identificado, todos os mods não embutidos são desligados na sessão. | evidencia: https://code.claude.com/docs/en/plugins/mods/troubleshoot.md (seções sobre queda do hooks worker) | tipo: lido | confianca: alta
- afirmacao: [2 execução] O módulo não tem DOM, Node, require nem import() dinâmico. Tem APIs web puras (URL, TextEncoder, AbortController, crypto.subtle). Arquivo, processo, rede, relógio, modelo e tela passam por `$`; `e` e `$` chegam congelados. | evidencia: <skill plugin-authoring do Claude Code> | tipo: lido | confianca: alta
- afirmacao: [2 execução] Todo hook é ($, e, next). Devolver next(e) observa, next({...e, x}) reescreve, devolver sem chamar next responde no lugar. Um hook que lança erro, estoura o tempo ou devolve formato errado é pulado e a cadeia segue; para falhar fechado é preciso registrar `.catch`. | evidencia: <skill plugin-authoring do Claude Code> | tipo: lido | confianca: alta
- afirmacao: [2 execução] Ordem entre mods: os da organização primeiro, depois os do usuário (um mod roda antes de suas dependências), depois os anexados no fim e os embutidos. Dentro do módulo vale a ordem dos registros. | evidencia: https://code.claude.com/docs/en/plugins/mods/events.md#the-order-mods-run-in | tipo: lido | confianca: alta
- afirmacao: [2 execução] Limites: 40 s de tempo próprio por evento (10 s antes da 2.1.339), sem contar espera em next ou `$`; 50 ms para edição do prompt e teclas; 15 s para `.catch`; 30 s de espera em `$` no desenho; árvore com até 32 níveis, 20.000 elementos e 100.000 caracteres; redesenho limitado e agrupado. | evidencia: https://code.claude.com/docs/en/plugins/mods/reference.md#limits | tipo: lido | confianca: alta
- afirmacao: [2 execução] Desde a 2.1.339 o código dos mods roda sem JIT, então cálculo pesado ficou mais lento (daí o limite de 40 s). | evidencia: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md (2.1.339) e <skill plugin-authoring do Claude Code> | tipo: lido | confianca: alta
- afirmacao: [3 telas] Há 30 pontos de desenho nomeados: mensagens, linhas e resultados de ferramenta, spinner, fim de turno, linha de status, menu de contexto, painel, faixa acima do prompt, célula ao lado, fundo e outros. | evidencia: <skill plugin-authoring do Claude Code> | tipo: medido | confianca: alta
- afirmacao: [3 telas] O vocabulário é fechado e varia por app. Dez elementos em todos: Box, Text, Button, Input, Select, Link, Code, Markdown, Progress, Image. O terminal soma Client e Raster; o Desktop soma Svg, Client e Shader; o VS Code soma Svg; o celular soma Svg e Shader. | evidencia: <skill plugin-authoring do Claude Code> | tipo: lido | confianca: alta
- afirmacao: [3 telas] Numa peça nativa, next(e) devolve uma referência opaca ao desenho do app. O mod pode mudar props, embrulhar com elementos em volta ou substituir, mas não recebe o conteúdo interno do desenho. | evidencia: https://code.claude.com/docs/en/plugins/mods/interface.md (Change what Claude Code already draws) | tipo: lido | confianca: alta
- afirmacao: [3 telas] O prompt de permissão e suas respostas são desenhados só pelo app, porque a resposta autoriza uma ação; o mod só explica acima. A pergunta da IA à pessoa também não pode ser substituída. | evidencia: <skill plugin-authoring do Claude Code> | tipo: lido | confianca: alta
- afirmacao: [3 telas] A saída para animação e ponteiro é Client: um segundo arquivo do mod, que roda na thread de desenho, não recebe `$`, conversa por mensagens de dados e falha sozinho. Os tipos o fazem desenhar com a tabela de elementos do terminal, medida em células, mesmo no Desktop. | evidencia: <skill plugin-authoring do Claude Code> | tipo: lido | confianca: media
- afirmacao: [3 telas] Painel aberto pelo mod sem pedido da pessoa espera sem ser desenhado se a janela for estreita (menos de 144 colunas, 110 se ela já o pediu antes). Pedir foco é só um pedido: vale apenas com o prompt vazio e no comando do teclado. | evidencia: <skill plugin-authoring do Claude Code> | tipo: lido | confianca: alta
- afirmacao: [3 telas] Para não piscar, o app espera o mod por uma folga curta (100 ms; 16 ms para o texto do prompt) antes de mostrar a peça original. | evidencia: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md (2.1.333, correção de flashes; a leitura do mecanismo é minha) | tipo: lido | confianca: media
- afirmacao: [4 eventos] A versão 2.1.354 declara 64 eventos próprios, mais 35 dos hooks de configuração (classic.*), mais os eventos de cada operação de `$`. O arquivo de tipos local tem 32.590 linhas e 1,3 MB. | evidencia: <skill plugin-authoring do Claude Code> | tipo: medido | confianca: alta
- afirmacao: [4 eventos] Prompt de sistema muda por seção (prompt.section), por lista de seções (prompt.compose) ou por blocos de contexto. No meio da conversa a mudança não vale, salvo se o mod pedir para quebrar o cache, o que deixa aquele turno mais lento e mais caro. A lista de ferramentas segue a mesma regra. | evidencia: https://code.claude.com/docs/en/plugins/mods/reference.md (seções sobre mudar prompt de sistema e lista de ferramentas) | tipo: lido | confianca: alta
- afirmacao: [4 eventos] Um mod registra ferramenta para o modelo com $.tool.register e ela aparece como mcp__<mod>__<nome>. Confirmei nesta sessão: a skill de autoria, que é um mod embutido, expõe mcp__plugin-authoring__scan_secrets. | evidencia: https://code.claude.com/docs/en/plugins/mods/api.md e lista de ferramentas desta sessão | tipo: medido | confianca: alta
- afirmacao: [4 eventos] Tema é dado, não CSS: o mod manda o tema inteiro (cores, fundo, som, estilo de mensagens), só um vale por vez, contraste ruim é recusado ou corrigido, preferência de acessibilidade vence e a pessoa pode remover as cores. Som fica desligado até ela ligar. | evidencia: <skill plugin-authoring do Claude Code> | tipo: lido | confianca: alta
- afirmacao: [5 estado] Três lugares: variável do módulo (some na recarga), $.state (dura a sessão, reativo: ler no desenho assina, gravar redesenha, desenho não grava) e $.store (JSON por mod, entre sessões, 4 MiB). | evidencia: https://code.claude.com/docs/en/plugins/mods/interface.md (Keep state) | tipo: lido | confianca: alta
- afirmacao: [5 estado] Quando o código novo muda a ideia do dado, o autor troca a etiqueta `shape`: o valor gravado com a etiqueta antiga passa a ser lido como ausente e vale o inicial. O motor não migra nada. O exemplo oficial traz um teste só para isso. | evidencia: <skill plugin-authoring do Claude Code> e <skill plugin-authoring do Claude Code> | tipo: lido | confianca: alta
- afirmacao: [6 ciclo da IA] A IA grava em ~/.claude/dev-mods/<sessão>/<mod>/. O primeiro arquivo dispara uma pergunta por sessão, que nenhuma regra nem hook responde; nos modos auto e bypass liga sem perguntar. O mod carrega no fim do turno, ou antes se uma ferramenta ou comando dele for rodar. | evidencia: texto da skill embutida plugin-authoring 2.1.354 e <skill plugin-authoring do Claude Code> | tipo: lido | confianca: alta
- afirmacao: [6 ciclo da IA] São dois casos de falha. Mudança que não carrega: a página diz que a IA não vê a linha e a pessoa precisa colar. Hook que falha rodando: a skill da 2.1.354 diz que volta para a IA como aviso no turno seguinte. Não testei nenhum dos dois. | evidencia: https://code.claude.com/docs/en/plugins/mods/troubleshoot.md (This mod's change didn't load) e texto da skill embutida plugin-authoring 2.1.354 | tipo: lido | confianca: media
- afirmacao: [6 ciclo da IA] `claude plugin validate` lê o código sem executar e lista eventos, chamadas, estado e guardas sem `.catch`; não é barreira de segurança. `claude plugin test` roda sem sessão nem login, com respostas simuladas, e monta a árvore em cada app; não confere a pintura final. | evidencia: <skill plugin-authoring do Claude Code> e https://code.claude.com/docs/en/plugins/mods/test.md | tipo: lido | confianca: alta
- afirmacao: [6 ciclo da IA] O pacote que ensina a IA é: skill curta com tabela do pedido para a forma, referência longa (490 linhas), guia de visual (188), tipos da versão exata e 9 arquivos de exemplo que somam 352 linhas, dois deles testes. | evidencia: wc -l em <skill plugin-authoring do Claude Code> | tipo: medido | confianca: alta
- afirmacao: [7 confiança] Não há sandbox. O mod lê e grava arquivos, inicia processos, usa rede, lê segredos, vê e muda a sessão, aprova ferramentas e gasta o uso da pessoa. Processo iniciado por mod fica fora até do sandbox do Bash. | evidencia: https://code.claude.com/docs/en/plugins/mods/overview.md (What a mod can reach) | tipo: lido | confianca: alta
- afirmacao: [7 confiança] Desde a 2.1.321, ferramenta chamada pelo próprio mod não pede permissão, mesmo com regra de perguntar; regras de negar e política da organização continuam valendo. | evidencia: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md (2.1.321) | tipo: lido | confianca: alta
- afirmacao: [7 confiança] Quem administra pode permitir só mods gerenciados, desligar todos os hooks, impor ordem e vetar carga lendo a lista do que o mod usa. A guarda embutida só carrega com configurações gerenciadas ou plano de equipe. A pessoa desliga um mod no /plugin, todos na sessão com --safe-mode, ou todos com disableAllHooks. | evidencia: https://code.claude.com/docs/en/plugins/mods/admin.md | tipo: lido | confianca: alta
- afirmacao: [8 distribuição] Publica-se um repositório ou pasta com .claude-plugin/marketplace.json; a pessoa instala por mod@marketplace, em escopo de usuário, projeto ou local, ou recebe pasta/.zip. Com atualização automática, os arquivos que ela revisou podem mudar depois. | evidencia: https://code.claude.com/docs/en/plugins/security.md | tipo: lido | confianca: alta
- afirmacao: [maturidade] Mods vêm ligados por padrão desde a v2.1.287, publicada em 01/10/2026: 81 dias. Nesse período o CHANGELOG tem 249 linhas que citam mods, em 38 versões: 110 correções, 84 adições, 30 mudanças, 24 melhorias e 1 remoção. | evidencia: contagem em https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md e datas em https://github.com/anthropics/claude-code/releases | tipo: medido | confianca: alta
- afirmacao: [tamanho] Os três mods de exemplo têm 122, 249 e 528 linhas, um arquivo cada, sem dependências. Juntos usam só 7 eventos (session.start, turn.start, turn.complete, tool.call, command.run, ui.render, ui.close) e 13 métodos de `$`. | evidencia: https://github.com/anthropics/claude-code-playground/tree/main/claude-code/mods | tipo: medido | confianca: alta
- afirmacao: [tamanho] Mods embutidos vão de 4,5 KB a 595 KB só na pasta hooks (diff: 344 KB em 646 arquivos; easel, de gráficos: 595 KB em 1.815 arquivos). Painel com qualidade de produto é um projeto em si. | evidencia: árvore de https://github.com/anthropics/claude-code/tree/main/mods | tipo: medido | confianca: alta
- afirmacao: [processo da IA] Nos exemplos feitos com IA, a ideia inicial errou o que a tela suporta (Svg no terminal, emoji sem fonte), a abertura automática do painel virou uma dica discreta, e uma revisão independente achou dois defeitos reais no mod que segura comandos perigosos. | evidencia: https://github.com/anthropics/claude-code-playground/blob/main/claude-code/mods/blast-radius/README.md, .../token-weather/README.md e .../replay-theater/README.md | tipo: lido | confianca: alta
- afirmacao: [padrão] No easel, o modelo pede gráfico chamando uma ferramenta com dados e nomes de colunas; o mod desenha. Se o pedido é ambíguo, a ferramenta recusa e lista as opções. O modelo não escreve código para ter o gráfico. | evidencia: https://github.com/anthropics/claude-code/blob/main/mods/easel/README.md | tipo: lido | confianca: alta
- afirmacao: [padrão] Partes do próprio Claude Code são mods embutidos e dá para desligá-las: /diff, gráficos, AGENTS.md, palavras do spinner e a guarda de segurança (esta com regras próprias). | evidencia: https://github.com/anthropics/claude-code/blob/main/mods/README.md e https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md (2.1.333) | tipo: lido | confianca: alta
- afirmacao: [Armes] A página principal expõe a qualquer script dela o endereço e o token do núcleo, além de reiniciar o núcleo e apagar a chave. Código de mod rodando nessa página teria os mesmos poderes do app. | evidencia: desktop/src/preload.cjs:37-40 | tipo: lido | confianca: alta
- afirmacao: [Armes] A CSP da janela já ajuda: script só do próprio app e quadro só do protocolo de artefatos. Um protocolo novo para mods exige mexer nessa linha. | evidencia: desktop/src/main.cjs:242 | tipo: lido | confianca: alta
- afirmacao: [Armes] O artefato já roda em iframe com origem opaca, sem rede e sem token. A única mensagem que sai é a altura; não há canal de dados nem de ação de volta para o app. | evidencia: docs/ARTEFATOS.md:63-70 | tipo: lido | confianca: alta
- afirmacao: [Armes] Três peças do ciclo já existem: histórico de até 30 versões com restaurar (artefatos), captura de tela em janela escondida (ferramenta capturar_tela) e arquivo do usuário vencendo o embutido (especialistas). | evidencia: docs/ARTEFATOS.md:55,87; src/projects/imagens.ts:179; src/conversa/especialistas.ts:10 | tipo: lido | confianca: alta
- afirmacao: O que torna o Claude Code modelável é a arquitetura (pontos de encaixe nomeados, uma API única, recarga, falha isolada, saída de emergência). Trocar a linguagem do Armes não traria nada disso; JavaScript sem build já serve ao formato. | evidencia: conclusão a partir de https://code.claude.com/docs/en/plugins/mods/create.md e dos achados acima | tipo: inferido | confianca: alta
- afirmacao: A menor fatia útil para o Armes não precisa de worker nem de cadeia de eventos: arquivos de dados (tema, prompts, skills, especialistas) mais painel declarativo ou HTML no iframe existente com porta de mão dupla. | evidencia: conclusão a partir do padrão do easel e de docs/ARTEFATOS.md:63-70 | tipo: inferido | confianca: media

## implicacoes
- A troca de linguagem sai da conta para esta meta. Mods são JS/TS comum carregado sem build, e a tela do Armes já é JS sem build.
- "A IA modificar o código" vira "a IA escrever uma extensão ao lado". O código do app instalado nunca é editado; mudança profunda se faz abrindo o repositório como projeto normal.
- O escopo vira uma escada: nível 0 dados (tema, prompts, skills, especialistas); nível 1 painel (declarativo com componentes nativos, ou HTML livre no iframe); nível 2 comportamento (módulo com eventos); nível 3 código-fonte, fora do app.
- O nível 0 entrega boa parte do pedido (prompts e skills) sem executar código de ninguém. Deve vir primeiro.
- O nível 1 pode nascer do sistema de artefatos: falta fixar a peça num ponto da tela e abrir uma porta de mão dupla (dados entram, ações saem).
- Editar painel nativo ganha dois caminhos: cada painel declara propriedades ajustáveis (muda por dado), e pelo menos um painel nativo é reescrito como mod embutido que a IA copia para a pasta do usuário e altera, com a cópia do usuário vencendo.
- A primeira leva de eventos cabe em 8 e a de `$` em cerca de 12. Os três exemplos públicos usaram 7 e 13.
- O isolamento do código (nível 2) é a peça mais incerta. Pede uma prova curta antes de estimar: laço infinito não congela a janela, sem token, sem rede, encerramento rápido.
- O ciclo da IA pode ser melhor que o original: uma ferramenta de testar mod no mesmo turno, devolvendo erros e captura de tela, em vez de esperar o fim do turno.
- Permissões: o manifesto declara, a ponte entrega só o que foi declarado, e toda ação passa por src/agent/permissions.ts. Mod pode apertar uma decisão, nunca afrouxar.
- Desde a primeira versão: desfazer (versões), desligar um, desligar todos, modo seguro e desligamento automático após quedas seguidas.
- Mudança de prompt ou de lista de ferramentas vale na próxima conversa, por causa do cache.
- Animação e visual ficam com o app: a IA descreve a peça e o app aplica tokens.css e as molas de motion.js. Isso mantém o desenho atual mesmo em painéis feitos por modelos diferentes.
- Chamada de modelo feita por mod entra no teto de custo desde o início.

## riscos
- Persistência de instrução maliciosa: conteúdo da web leva a IA a gravar um mod que continua rodando depois. Mitigar com pergunta por mod que só a pessoa responde, lista do que ele toca e isolamento real.
- Código de mod na janela principal alcançaria o token do núcleo e a ponte do preload. Proibir sempre, inclusive HTML cru inserido na página.
- Isolamento não provado: não sei se um laço infinito no iframe atual congela a janela. Se congelar, muda o desenho do nível 1 e do nível 2.
- Crescimento da API: a deles chegou a 64 eventos e 249 linhas de CHANGELOG em 81 dias. Cada ponto exposto vira compromisso de compatibilidade, contra o pedido de simplificar.
- Falha silenciosa: hook que falha é pulado e parece que o mod não faz nada. O erro precisa aparecer para a IA e para a pessoa.
- Lentidão: evento em caminho quente atrasa a tela. Avaliar o filtro no app antes de chamar o mod, não expor evento por pedaço de texto nem por tecla, e custo zero quando não há mod.
- Laço de custo: um mod que envia prompt a cada fim de turno passou dos limites de turnos e gasto no Claude Code até a 2.1.299.
- Estado antigo incompatível depois de uma edição da IA quebra o painel. Etiqueta de formato obrigatória e teste para isso.
- Qualidade desigual: modelos de vários fornecedores escreverão mods. Formato declarativo e validação com mensagem clara ajudam os mais fracos.
- Fadiga de aprovação: pergunta demais vira clique automático. Perguntar de novo só quando a lista de permissões crescer.
- Conflito entre mods no mesmo ponto (dois temas, duas faixas). Definir desde já: um tema por vez, faixas empilhadas, ordem visível.
- Mod que quebra a tela de configurações impede desligá-lo. O gerenciador de mods e o modo seguro não podem ser alteráveis por mod.

## perguntas_abertas
- Mods valem para o app todo ou por projeto? Padrão sugerido: do usuário (app todo), com opção de prender a um projeto depois.
- Mod criado na conversa fica para sempre? Padrão sugerido: nasce como experimento e a pessoa clica em manter.
- Quais pontos entram na primeira leva? Sugestão: painel lateral, faixa acima do prompt, cartão na conversa e linha de ferramenta.
- Mod pode registrar ferramenta para o modelo já na primeira fase? Sugestão: não; segunda fase.
- Mod pode usar rede e processo? Sugestão: fora da primeira leva; depois, por host declarado.
- Qual mecanismo isola o código no Electron 45 (Worker dentro de iframe com origem opaca, janela escondida, processo utilitário)? Não pesquisei; precisa de prova.
- Um laço infinito no iframe de artefato de hoje congela a janela? Não testei.
- Como o Desktop do Claude Code pinta a árvore por dentro e como o ambiente do worker é isolado: não achei documentado.
- Falha de carga chega à IA na 2.1.354? A página diz que não; o texto da skill fala só em hook que falha e na resposta da pergunta de ativação. Não testei.
- Nomes da API em português ou em inglês? Muda a taxa de acerto dos modelos; vale medir antes de fixar.

## detalhes
# Mods do Claude Code como referência para o Armes

## 0. Leitura e limites

- **Li inteiras:** as 10 páginas de mods, mais plugins/security, plugins/overview e features-overview; o texto da skill embutida `plugin-authoring` 2.1.354, reference.md, look.md e os 9 exemplos; os READMEs dos mods embutidos, do easel e dos três exemplos públicos; as 249 linhas do CHANGELOG que citam mods.
- **Li em parte:** o arquivo de tipos (cerca de 5 mil das 32.590 linhas).
- **Não li:** make-colors.js e o código dos mods embutidos. Não escrevi nem rodei nenhum mod.
- **Do Armes, li:** docs/ARTEFATOS.md, desktop/src/artefatos.cjs, desktop/src/preload.cjs, quase todo desktop/src/captura.cjs, o começo de src/agent/permissions.ts e de src/conversa/especialistas.ts, e a CSP em desktop/src/main.cjs. O resto do código é de outra frente.
- **Efeito colateral:** ao carregar a skill para ler o texto dela, o Claude Code criou a pasta vazia `~/.claude/dev-mods/5b92f011-e090-4d82-9a10-f4c030cd854b/`, fora do repositório. Não gravei nada nela. O repositório não foi alterado.
- A pasta local da skill é temporária. Há cópia pública dos tipos, com outra numeração de linhas: https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts

## 1. Formato

```
<mod>/
  .claude-plugin/plugin.json   nome, versão, descrição (+ userConfig, dependencies, types)
  hooks/hooks.json             { "modules": ["./register.tsx"] }
  hooks/register.tsx           export const register = (on, options) => { ... }
  types/index.d.ts             só se usa $.state ou oferece componente
  hooks/*.test.tsx             opcional
```

- O app compila TS e JSX ao carregar. Único pacote importável: `claude-code` (tipos e ajudantes de estado) e seus subcaminhos de teste e shader.
- Até 1 MiB por arquivo e 8 MiB no módulo todo.
- `userConfig` do manifesto vira tela de opções e chega como `options`.
- O mesmo plugin pode levar skills, comandos e agentes em .md. Mod é a parte com código.

## 2. Execução

- Um worker para todos os mods instalados e um ambiente por mod. A tela roda em outra thread, então um mod lento atrasa a resposta dele, não o desenho base.
- Reescrever é passar uma cópia de `e` a `next`. Responder é não chamar `next`. Agir depois é `await next(e)` e mexer no resultado.
- Falhou antes de `next`: o hook é pulado. Falhou depois: vale o que `next` devolveu. Guarda de segurança precisa de `.catch` que negue.
- `next.signal` avisa que a pessoa interrompeu. Depois de Parar, o mod não inicia trabalho novo até a próxima entrada dela.

## 3. Telas

| Tipo | Pontos | O que o mod faz |
|---|---|---|
| Vazios até o mod preencher | Pane, AbovePrompt, BesidePrompt, Backdrop, Underlay, Placed | desenha a peça inteira |
| Peças nativas | mensagens, ToolUse/ToolResult/ToolGroup, Spinner, TurnDuration, StatusLine, AgentRow, CodeBlock, Welcome e outras | muda props, embrulha ou substitui |
| Protegidas | permissão (Ask), pergunta da IA (AskUserQuestion) | só acrescenta explicação acima |
| Fora da árvore | toast, linha de status, log, notificação do sistema | chamada de `$` |

- **Por que a árvore é fechada:** a mesma descrição vira célula de terminal, HTML no Desktop, VS Code e celular. Cor é nome de tema, botão principal é uma variante, Markdown sai igual ao da resposta. O visual fica uniforme sem esforço do autor.
- **Segurança:** a árvore é dado puro que cruza do worker para o app. Dá para validar, limitar e atribuir autoria, e não existe lugar para script ou CSS.
- **Preço:** animação livre fica presa a Client, Svg e Shader. Desenho comum é limitado em redesenhos por segundo.
- **No Armes:** há uma tela só, em HTML. O motivo das quatro superfícies não se aplica; segurança, visual único e validação continuam valendo.

## 4. Eventos

| Grupo | Exemplos | Serve para |
|---|---|---|
| Ferramenta | tool.call, tool.check, tool.run, tool.offer, tool.describe | negar, alterar, repetir, responder, segurar com pergunta |
| Prompt | prompt.submit, prompt.section, prompt.compose, prompt.context, prompt.autocomplete | mudar texto enviado e prompt de sistema |
| Turno e sessão | turn.start, turn.step, turn.complete, session.start, session.end, session.compact | reagir ao andamento |
| Tela | ui.render, ui.press, ui.input, ui.select, ui.message, ui.fault, ui.key | desenhar e responder a cliques |
| Agentes e comandos | agent.spawn, command.run, skill.prompt | alterar subagente, criar comando sem turno do modelo |
| Outros | config.set, plugin.register, vcs.*, telemetry.* e classic.* | política, integração |

Tema e som entram por `$.theme.set`: o tema inteiro, um por vez, o último vence. Som é dado e só toca se a pessoa ligar.

## 5. Estado e recarga

| Onde | Dura | Observação |
|---|---|---|
| variável do módulo | até a recarga | os três exemplos públicos usam só isso |
| `$.state` | a sessão | reativo; pode acompanhar a conversa em retomada e volta |
| `$.store` | entre sessões | JSON por mod, com gravação condicionada à versão |

A recarga roda `register` num ambiente novo, para os temporizadores antigos e dispara `session.start` de novo. O dado antigo fica. A etiqueta `shape` é como o código novo recusa dado que não entende.

## 6. Ciclo da IA

1. A pessoa pede. A skill traz uma tabela do pedido para a forma: painel, faixa, comando, guarda, tema.
2. A IA consulta os tipos da versão em uso e parte de um exemplo completo.
3. Grava os arquivos na pasta de mods da sessão.
4. O app pergunta uma vez por sessão se liga os mods escritos ali.
5. Roda validação, checagem de tipos e testes pelo terminal.
6. O mod carrega no fim do turno. Falha de hook volta como aviso no turno seguinte; falha de carga, segundo a página pública, a pessoa precisa colar.
7. Pede para a pessoa olhar, porque o teste não confere a pintura.
8. Para manter, copia para fora da pasta da sessão ou publica.

## 7. Confiança e falha

- O mod age como a pessoa, sem sandbox. A proteção é escolher de quem instalar, ler a lista de eventos e chamadas e, em empresa, a guarda e a política.
- Falha de desenho: volta a peça do app. Queda do worker: descarrega o culpado. Três quedas sem culpado: desliga todos.

## 8. Distribuição

Repositório com marketplace.json, instalação por comando, versão no manifesto, cópia local por versão, atualização automática opcional, ou envio de pasta/.zip. Há varredura de segredos antes de publicar.

## 9. O que um mod não muda

- HTML, CSS e código do app.
- O prompt de permissão, a pergunta da IA e as confirmações do próprio app.
- Botões de outros mods, regras de negar da organização, preferência de movimento reduzido.
- Prompt e ferramentas de uma conversa em andamento, sem pagar a quebra do cache.
- Qualquer coisa sem ponto de encaixe: aí só muda o app em si.

## 10. Copiar, adaptar, não copiar

Os motivos são conclusão minha a partir das fontes.

**Copiar**

| Item | Motivo |
|---|---|
| Pasta, manifesto e um módulo sem build | o Armes já carrega JS direto; a IA grava 2 ou 3 arquivos pequenos |
| Uma forma só de hook: observar, reescrever, responder | cobre painel, ferramenta, prompt e comando com pouca API para aprender |
| Falha isolada, com a peça original de volta | até a 2.1.289 um erro de desenho encerrava a sessão deles |
| Versão boa continua se a nova falhar | a IA erra algumas vezes antes de acertar |
| Referência opaca à peça original | permite embrulhar sem copiar o HTML interno |
| Propriedades declaradas por painel nativo | "muda um detalhe do painel" vira troca de dado |
| Ler no desenho assina, gravar redesenha, desenho não grava | evita laço e tira da IA a tarefa de redesenhar |
| Etiqueta de formato no estado | dado antigo com código novo é a quebra mais provável na segunda edição |
| Skill curta, tipos da versão e exemplos testados | é o que faz a IA acertar; 352 linhas de exemplo bastaram para eles |
| Lista do que o mod toca antes de ligar, resposta só da pessoa | decisão informada numa tela |
| Painel não abre sozinho nem toma o foco | o replay-theater trocou a abertura automática por uma dica |
| Áreas intocáveis: permissão, perguntas, Parar, gerenciador de mods, chaves | são os controles que protegem a pessoa do próprio mod |
| Modo seguro, desligar um ou todos, desligar após 3 quedas | saída quando a tela quebra |
| Autoria visível na peça | a pessoa sabe quem desenhou e como tirar |

**Adaptar**

| Deles | No Armes | Motivo |
|---|---|---|
| Árvore para quatro apps | 10 a 14 componentes HTML nativos, descritos em dados e pintados com tokens.css e motion.js; `key` dá identidade para animar | uma tela só permite mais riqueza, e o app garante visual e molas |
| Client em células | HTML livre no iframe dos artefatos, com porta de dados e ações, sem `$` | o isolamento existe e CSS/SVG/canvas animam na taxa da tela |
| Um worker para todos | um ambiente por mod, que dá para encerrar | mod travado não derruba os outros; serão poucos mods |
| Lista garantida por análise estática | manifesto com permissões e ponte que só entrega o declarado | a análise exata proíbe jeitos comuns de escrever JS; cobrar na execução é mais simples e vale como barreira |
| Uma pergunta por sessão, automática em alguns modos | uma por mod, e de novo só se as permissões crescerem | aqui o mod fica e pode ter vindo de conteúdo da web |
| Mod preso à sessão | experimentar e depois manter | o dono quer o app mudando de vez |
| Carrega no fim do turno | ferramenta de teste no mesmo turno, com erros e captura | a IA corrige sem depender da pessoa; `capturar_tela` já existe |
| Sem histórico | versões e desfazer | os artefatos já guardam 30 versões |
| Ferramenta de mod sem pergunta | tudo por src/agent/permissions.ts, só apertando | evita que o mod vire atalho das permissões |
| Tema em dados próprios | troca de variáveis de tokens.css, tema inteiro, contraste conferido, botão de remover | mantém o desenho e evita tela ilegível |
| Prompt por código | arquivos .md por nome, o do usuário vence, vale na próxima conversa | já é assim com especialistas; não executa código |
| Recursos do app como mods | um painel nativo reescrito como mod embutido, copiável pelo usuário | prova a API e responde a "edite este painel" |
| Kit de teste completo | teste mínimo automático (seção 11) | cobre o essencial sem outro produto |

**Não copiar**

| Item | Motivo |
|---|---|
| Falta de sandbox | a IA escreve o mod, às vezes depois de ler a web, e ele persiste |
| API do tamanho da deles | os exemplos usam 7 eventos; o resto é compatibilidade para manter |
| Camadas de organização, guarda e políticas | app de uma pessoa |
| Marketplace e atualização automática | no máximo exportar e importar .zip; código revisado não deve mudar sozinho |
| Dependências, espaços de nomes e componentes entre mods | complexidade sem pedido |
| Raster, colunas e linhas, Underlay, anel de foco | existem por causa do terminal |
| Shader, fundo animado e som na primeira leva | custo de desempenho e revisão sem ganho no pedido |
| Eventos por tecla ou por pedaço de texto | caminho quente; risco direto à velocidade |
| IA editando o app instalado | perde atualização, assinatura e volta atrás |

## 11. Esboço mínimo para o Armes (proposta)

```
<dados>/mods/<nome>/
  mod.json    { nome, versao, descricao, api: 1, pode: [...], pontos: [...] }
  painel.json nível 1: árvore + dados e ações de uma lista fixa
  peca.html   nível 1 livre: roda no iframe
  mod.js      nível 2: export function registrar(em, opcoes)
```

- **Eventos da primeira leva (8):** sessao.inicio, turno.inicio, turno.fim, prompt.enviar, ferramenta.chamar, comando.rodar, tela.desenhar, tela.acao.
- **`$` da primeira leva:** tela (abrir, fechar, avisar), estado (ler, mudar), guarda (ler, gravar), comando.registrar, sessao.uso, arquivos.ler dentro do projeto, relogio.cada. Rede, processo e modelo depois.
- **Componentes:** linha, coluna, cartão, texto, etiqueta, botão, campo, escolha, barra, lista, tabela, código, markdown, gráfico, peça livre.
- **Regra do nível 1 declarativo:** sem lógica. Só liga dados nomeados e ações prontas (rodar comando, enviar prompt, abrir arquivo). Precisou de conta ou filtro, vai para HTML no iframe ou para o nível 2; senão nasce uma minilinguagem.
- **Desenho:** se o mod demora mais de 100 ms, aparece o original e a troca vem depois. A IA escolhe entre animações nomeadas; não define duração.
- **Teste mínimo:** carrega; desenha com dados de teste; árvore válida; nenhum erro; estado com etiqueta antiga cai no inicial; captura para conferir.
- **Prova de isolamento antes de estimar o nível 2:** laço infinito não congela a janela e é encerrado; não lê token nem localStorage; rede barrada; erro no desenho devolve a peça original e chega à IA; desligar remove temporizadores e telas.

## 12. Erros que eles já corrigiram e valem como lista de checagem

| Versão | Problema |
|---|---|
| 2.1.288, 2.1.304 | clique caía em outro botão ou se perdia no redesenho: exigir chave por item |
| 2.1.289 | erro ao desenhar encerrava a sessão |
| 2.1.290 | redesenho sem fim quando a altura mudava a cada desenho |
| 2.1.292 | prompt, comando ou subagente de início repetido após reinício do worker |
| 2.1.295, 2.1.299 | recarga perdia gravação feita logo após outra ou logo após uma falha |
| 2.1.299 | mod que envia prompt a cada fim de turno passava dos limites de turnos e gasto |
| 2.1.304 | recarga com falha apagava ferramentas da versão que ficou: a troca precisa ser atômica |
| 2.1.323 | mod conseguia reescrever as confirmações do próprio app |
| 2.1.325 | custo de modelo chamado por mod não entrava na conta |
| 2.1.328 | recarga acontecia no meio do turno |
| 2.1.333 | hook cujo filtro não casava deixava tudo mais lento; peças piscavam |
| 2.1.337 | texto digitado se perdia quando o mod redesenhava durante a ação |
| 2.1.347 | avisos de rotina poluíam a conversa: mostrar só falhas |

## 13. Peças para estimar (tamanho relativo, inferência)

| Peça | Tamanho | Apoio existente |
|---|---|---|
| Dados do usuário vencendo (prompts, skills, tema) | pequeno a médio | especialistas.ts já faz para agentes |
| Registro de mods: pasta, versões, ligar, desfazer, modo seguro | médio | registro de artefatos |
| Porta de mão dupla do iframe e peça fixada na tela | médio | artefatos.cjs e artefato-embed.js |
| Pintor da árvore com 10 a 14 componentes e molas | médio a grande | tokens.css, motion.js |
| 3 a 5 pontos de encaixe nas telas | médio | mexe em app.js (997 linhas) e chat-view.js (1.126) |
| Isolamento do código e ponte `$` | médio a grande, risco alto | nada pronto; fazer a prova antes |
| Cadeia de eventos no núcleo com permissões | médio | loop.ts (432 linhas), permissions.ts (856) |
| Skill de criar mod, tipos, exemplos e ferramenta de teste | médio | decide a qualidade do que a IA entrega |

Referência de tamanho para um mod feito por IA: 122 a 528 linhas nos exemplos públicos.
