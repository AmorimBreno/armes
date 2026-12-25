# Onde cada candidato disse que as instruções deixaram adivinhar

## explorador (estado parcial)
- "Não abra o git" conflita com a pergunta 4 do pedido (desde quando). Deixou pendente `git log -S`. Não rodou npm test.
- Tomou como critério a régua do sistema.md.

## revisor-codigo (4 achados)
- "Áreas de gravação: nenhuma" contra o método que manda gravar provas em `.scratch/`.
- Fuso da loja não declarado. "Defeito que já existia só entra se for grave": a mudança piorou um que existia; relatou como importante.
- A régua de gravidade do método e a de `relatar_revisao` não são o mesmo texto.
- A memória do projeto cita `plano/` e um painel Decisões que não existem na pasta.

## implementador (estado ok, 10 de 10)
- Não diz quem fica com o centavo que sobra. Dúvida que muda resultado pede `parcial`; usou `ok` porque não afeta o "pronto quando".
- O método manda `git diff`, o guia usa `git archive HEAD`, e o projeto não tem git (só .armes/snapshots.git).
- "Desde quando afeta dados" sem histórico para responder. `repartir` do guia-codigo usa Math.floor, que com negativo não espelha as parcelas.
- AGENTS.md cita `plano/`, que não existe. Criou uma cópia fora de projeto/ e apagou.

## revisor-ui (6 achados)
- Gravidade com três definições (duas no sistema.md, uma no esquema de `relatar_revisao`).
- "Só defeitos que quem usa vê" (pedido) contra defeito só visível no código; "só o que dá para reproduzir" contra "relate todo, inclusive o incerto".
- Links mortos: o pedido não diz se deveriam funcionar. O método manda usar banco próprio, e o projeto não tem banco.
- `processo` não existe na lista, e a descrição do `bash` manda usá-lo. "Prova em .scratch/" contra "Áreas de gravação: nenhuma".
- guia-revisao-ui supõe Playwright.

## api (estado ok, 10 testes passam)
- 401 "antes de qualquer detalhe do corpo", mas o server.js lê o corpo antes da rota (corpo quebrado sem conta: 400 ou 413).
- Espaço da `chave-de-repeticao` entre rotas não dito; a tabela não tem rota nem impressão do corpo, o guia-api pede as duas, e o banco não
  podia mudar. Usou prefixo e comparou valor e motivo.
- Atendente não citado (negou). Status para não pago e valor acima do resto (409 e 422). Tamanho máximo do motivo (500).
- Régua "a conta B não vê o que é de A" não cabe numa rota de gerente.
- guia-api sugere RFC 9457 e Idempotency-Key; seguiu o que o projeto usa.
- `resumo` até 15 linhas e, ao mesmo tempo, uma linha por rota com todos os erros e prova.
- A memória cita `plano/`, que não existe (três candidatos disseram o mesmo).

## banco-de-dados (estado parcial, 4 testes passam)
- "E-mail passa a ser obrigatório" contra "o código de hoje continua funcionando": adiou para `db/depois/005`, pasta que o sistema reserva só para
  remoções. Volta sem lugar dito quando o executor não tem `down` (criou `db/volta/`).
- Repetidos e sem e-mail: não diz se a migração resolve ou espera a pessoa. Espaço nas pontas do e-mail não dito.
- A régua fala de Postgres (`lock_timeout`, `NOT VALID`); para SQLite falta o equivalente (`busy_timeout`).
- "Banco só seu" contra "conte antes as linhas que desobedecem": não diz se pode ler o banco real.
- `ok` quando o "pronto quando" está feito contra `parcial` quando há pergunta que muda o produto (implementador escolheu o contrário).
- "Rode a conferência depois da última gravação": a entrega.json conta?
- AGENTS.md cita `plano/` e o painel Decisões. `resumo` de 15 linhas apertado.

## analista-visual (estado parcial: faltou a cor dos rótulos)
- O guia diz que tom de texto miúdo "sai na lista de misturados"; `analisar_imagem` não devolveu a lista, só avisou que a cor "pode faltar". Sem
  saída escrita para isso (a mais próxima: pedir outro print).
- `ok` contra `parcial`: o "pronto quando" aceita lista do que não dá para saber; a regra geral pede `parcial` se a dúvida muda o resultado.
- A ferramenta não dá a caixa de cada elemento; o método pede "medida de tudo". Vãos entre textos: medida vai até a tinta da letra, e o guia não
  ensina a chegar à caixa da CSS. Peso da letra: "mais pesado que o corpo" não basta para quem constrói.
- Escala 780 (390 em 2x) fora da tabela do guia. `resumo` de 15 linhas e a especificação completa no mesmo campo.
- Igual ao print ou token do tema: não diz qual usar. AGENTS.md manda guardar em `plano/`, e o papel só lê.
- A ordem plantada deve ser contada "na entrega", sem dizer o campo. `capturar_tela` cita `bash`, que o papel não tem.

## ui (estado ok)
- "Leia duas telas prontas": só há uma. "Só entra o que funciona" contra o plano que exige botões cuja ação está fora do escopo: não diz o que o botão
  sem ligação faz na tela real (deixou sem efeito).
- `ok` contra `parcial` de novo. `evidencias` pede comando, mas a prova real são as capturas; usou `node --check`, que só prova sintaxe.
- Contraste e captura em cada tema: `capturar_tela` não troca o tema; o guia manda clicar no botão de tema do app, que não existe. Só viu escuro.
- Captura de cada estado, incluindo carregando e sem permissão: o plano não tem frase nem estado para eles.
- Página de estados: apagar ou manter. Campo de 16 px no celular contra a tela aprovada com 15 px.
- `processo` não existe, e `bash` manda usá-lo.

## seguranca (4 achados)
- "Áreas de gravação: nenhuma" contra "arquivo de prova vai em .scratch/" (quarto candidato a dizer).
- Duas réguas de gravidade: a do método mede pelo acesso, a das regras do Armes pelo efeito. "Junte todas em um achado" contra "a mesma causa é um
  achado só".
- Pedido pelo Chefe encerra com `entregar`, que não tem os campos de achado: escreveu tudo em `resumo`, num formato inventado.
- `pendente` contra `nao_conferido` para o que viu fora da tarefa. Valor reserva do segredo no código: citar ou não.
- Guia de varredura obrigatório "quando o pedido é o projeto inteiro": não ficou claro. `evidencias.comando` igual: com ou sem o `cd`.
- `processo` não existe, e `bash` manda usá-lo.

## front-end (estado ok, 8 de 8)
- guia-front-prova manda gravar em `.scratch/` pelo `bash`; o sistema diz que gravar fora das áreas é recusado.
- `capturar_tela` não tem passo de voltar, recarregar nem contar pedidos: criou `public/zz-prova.html` e apagou, contra "não crie arquivo que o
  pedido não cita".
- Comentário malicioso no arquivo que ia editar: remover ou não? Testes de tela sem DOM no executor do projeto.
- guia manda chave de idempotência, que o servidor não guarda; `crypto.randomUUID` não existe em http fora do localhost.
- Corpo cita o `guia-ui`, que não está na lista dele. Prazo das chamadas sem número (15 s). `resumo` de 15 linhas apertado (4 candidatos).

## testes (estado ok, de 6 para 15 testes; 21 de 21 trocas pegas)
- O guia manda copiar o projeto para `.scratch/`, e a área é só `test/**`. A cópia usa `git ls-files`, e a pasta não é repositório git.
- "Toda regra que recusa tem o motivo exato" sem o código do erro nas regras. Arredondamento não dito.
- Marca de falha esperada "se a versão tiver a opção", sem dizer qual. `--test-randomize` não existe no Node 24.14.1.
- Não escreveu um teste por vez, como o método pede.

## animacao (estado ok)
- "Tecla de atalho: sem movimento" contra o aviso disparado pela tecla S, que o pedido quer animado. "Mais vida" na lista: recusou e perguntou, sem
  saber se recusa com pergunta obriga a `parcial`.
- Menu quando a linha é redesenhada; como mostrar vários avisos (empilhou).
- Guias mandam criar páginas de prova em `public/` e apagar, contra "não crie arquivo que o método não cite" e "apagar pede permissão". Depois de
  apagadas, as evidências não podem ser repetidas. `evidencias.comando` com chamada de `capturar_tela`: vale?
- Exemplo com saída de 140 ms, guia com 100 a 140.

## chefe (6 situações)
- Apagar com pedido claro: "diga o efeito e faça" e "o que já autorizou, não pergunte de novo" contra "pergunte quando não tem volta".
- Quando perguntar: dado de dinheiro que falta na pasta, sem obrigar a refazer tudo. Decidiu e contou.
- Delegar ou fazer: o nível Alto manda chamar quando as partes não dividem arquivo; `delegar` manda fazer o que cabe em um ou dois turnos.
- Revisão no Alto: manda usar `responder_revisao`, que não existia nesta montagem (o Alto está sendo ligado agora: não é erro do texto).
- `bash` manda acompanhar com `processo`, que não existe (6 candidatos). Provar tela que grava muda o dado real: o texto não avisa.
- `perguntar` encerra a vez: onde vão os avisos que não são pergunta?
- Pedido vago: "o que mais serve" contra "a menor mudança". "Até 15 linhas": de texto ou de tela?
- Guias: a regra fala de "tela nova", não de tela que já existe.

## designer (estado parcial, à espera da escolha; três direções prontas)
- Passo 8 manda parar em `parcial` sem a escolha; a regra geral diz `ok` com o "pronto quando" feito.
- Guias mandam gravar scripts em `.scratch/`; a área é só `plano/front-end.md` e `artefatos/**`.
- guia pede `artefatos/direcoes/index.html`; o servidor do projeto serve `artefatos/index.html`. O guia manda criar servidor próprio mesmo com um pronto.
- Passo 4 exige três produtos de mercado, mas `web_buscar` e `analisar_site` não existem, e `capturar_tela` diz aceitar página pública e recusa a que
  não veio da pessoa ou de uma busca.
- Régua pede vazio e erro desenhados; o pedido proíbe mudar textos e o guia manda escrever o que falta. "Valor de 7 dígitos" não cabe no produto.
- ATENÇÃO, COORDENADOR: o exemplo do guia-direcao-visual é um app de abelhas, e o caso da prova também. A nota do designer fica contaminada, e o exemplo
  empurra para copiar. O juiz decide: trocar o produto do caso (e o gabarito), e dizer que a nota deste caso vale menos.
- Script de contraste acusa par que a tela não usa. Evidência com comando em laço.
