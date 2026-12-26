# Plano dos cinco níveis

> **Implementado em 25/12/2026** (commits `d9c2c39..8ca5c64`), só em modo demo. O que vale é o código e
> [API.md](API.md); os desvios estão no topo do [PLANO-IMPLEMENTACAO-NIVEIS.md](PLANO-IMPLEMENTACAO-NIVEIS.md).
> Principais diferenças deste plano: o Chefe é o Gemini 4 Carbon em esforço alto nos cinco níveis; não há teto em dólar
> por tarefa, e sim um limite de US$ 30 por mês; as áreas têm especialistas próprios. Os valores em dólar não foram
> medidos.

Data: 24/12/2026. É um plano: nada no app mudou. Ele completa o
[PLANO-AMBIENTE-AGENTICO.md](PLANO-AMBIENTE-AGENTICO.md) (ferramentas, prompts, skills e MCP).

**Como ler os números.** Nenhum nível foi medido no Armes com modelo real. Os valores em dólar saem de
[custo.mjs](estudos/niveis-2026-12/custo.mjs), com volumes de tokens presumidos; servem para comparar os níveis,
não para prometer preço. As evidências e as fontes estão em [estudos/niveis-2026-12/](estudos/niveis-2026-12/).

**Palavras usadas aqui.** *Chefe*: o agente principal do chat. *Esforço*: quanto o modelo pensa e gasta por
resposta (baixo, médio, alto e xhigh, que é acima do alto). *Diff*: o que mudou nos arquivos. *Cache*: a parte da
conversa já lida, que sai bem mais barata na releitura. *Foto*: cópia dos arquivos antes da mudança. *Contrato*: a
lista do que precisa funcionar, com a prova de cada item. *Recibo*: o resumo no fim da tarefa.

## 1. Resumo

O nível é o quanto de cuidado a tarefa recebe. Do 1 ao 2 sobe o esforço do Chefe e entram até dois leitores. Do 3
em diante entram agentes para conferir. O código do app só é dividido no 5.

| Nível | Quem faz | Quem confere | Agentes no máximo | Tarefa média | Teto de partida |
|---|---|---|---|---|---|
| **1 Baixo** | Chefe em baixo | testes do projeto | nenhum | US$ 0,80 | US$ 3 |
| **2 Médio** (padrão) | Chefe em médio | testes | 2 leitores | US$ 1,6 | US$ 6 |
| **3 Alto** | Chefe em alto | testes, um Revisor e, se mudou tela, o Verificador | 5 chamadas | US$ 2,7 a 3,1 | US$ 12 |
| **4 Extra** | Chefe em alto e especialistas da área | contrato, revisão e uso real | 10 chamadas | US$ 3,1 a 7,7 | US$ 20 |
| **5 Máximo** | equipe completa, por etapas (Chefe em alto; xhigh no plano) | duas revisões e uso real | 24 chamadas | US$ 6 a 11,4 | US$ 40 |

Onde há duas cifras, a menor é projeto sem tela e a maior, com tela. O teto é por tarefa e é seu para mudar.

**Ultracode** é uma chave à parte, para muitos itens parecidos (seção 8).

O Chefe é **Claude Opus 5.6 em todos os níveis**; o que muda é o esforço, como no seletor do Claude Code. Com um
modelo só, trocar de nível no meio da conversa pode manter o cache, se o provedor aceitar esforço por mensagem (a
confirmar, seção 14). O Sonnet entra em agentes que executam parte delimitada; o Haiku, nos que só localizam e
resumem.

No Baixo há uma troca real a decidir. No benchmark interno de código da Anthropic (geração 5.5), Opus em baixo
acertou 74,8% a US$ 0,35 por tentativa; Sonnet em médio, 62,7% a US$ 0,16; Sonnet em alto, 77,8% a US$ 0,33. Ou
seja: o Opus baixo acerta mais que o Sonnet médio, mas pode custar o dobro, e o Sonnet alto, por preço parecido
com o do Opus baixo, acertou um pouco mais. Na conta usada aqui, Opus baixo e Sonnet médio saem quase iguais. É a
primeira coisa a medir.

## 2. O que a pesquisa mudou no desenho

| Achado | Fonte | O que fizemos |
|---|---|---|
| Subir modelo e esforço de um agente rende mais que somar agentes | Anthropic, guia de custo (Opus 5.5: baixo 87,4%, médio 92,8%, alto 95,3%) | níveis 1 e 2 têm um autor só e quase nenhum agente |
| Dividir uma mudança de código entre agentes não tem ganho médio e costuma custar mais | Luyten e outros, 2026; CooperBench (dois agentes sem chefe, cerca de 30% menos sucesso) | divisão só no Máximo, com regra que recusa a maioria dos casos |
| Revisor ajuda mais quando o autor é mais fraco ou quando o revisor executa o produto. Opus 4.7 revisando Opus 4.7 não ganhou nada e custou 72% a mais (ali o revisor reescrevia sem executar) | [evidencias.md](estudos/niveis-2026-12/evidencias.md), seção 7 | o Revisor aponta e não edita, e sai do padrão se não achar nada próprio na medição |
| Uma revisão de cada modelo achou 56,7% dos erros plantados; duas do mesmo, 42,7% | idem (estudo de um autor) | o segundo revisor pode ser de outro fabricante, se você ligar |
| Escalar depois que um teste falha funciona; adivinhar a dificuldade não | Anthropic (tudo em baixo e refazer as falhas em alto: cerca de 97% por US$ 0,17); Armes, trocando de modelo, em simulação | o esforço sobe só depois de falha que o código enxerga |
| Esse ganho depende de teste bom: só com testes visíveis, a escalada nunca disparou | `bench/hard/RESULTADOS.md` | sem teste, o recibo avisa, e do Alto para cima há revisão |
| Exigir teste verde para encerrar piorou: 15/30 contra 21/30 | `docs/NEGATIVOS.md`, experimento 3 | o app não trava o encerramento; ele marca o que não passou |
| Esforço muito alto rende pouco: Opus 5.6 foi de 56% (médio) a 57,6% (xhigh) | Anthropic, FrontierCode | xhigh só no plano do Máximo e em correções depois de falha, do Alto em diante |
| Deixar agentes disponíveis não garante que sejam usados (0 de 300 execuções) | Luyten e outros | o que é obrigatório é chamado pelo código |

## 3. Padrões de orquestração

Os padrões do resumo sobre orquestração que você mandou:

| Padrão | Usamos? | Onde e por quê |
|---|---|---|
| Supervisor central | sim | o Chefe é o único que delega, com um andar só |
| Hierárquico (vários andares) | não | custa mais contexto e não há ganho medido num app de uma pessoa e uma pasta |
| Entre pares (swarm) | não | os estudos com escrita em enxame pioraram com mais agentes |
| Federado | não | não há organizações nem dados separados para unir |
| Pipeline | sim | fazer, testar, revisar, corrigir; no Máximo, as etapas inteiras |
| Vários em paralelo e juntar | sim, para ler e revisar | nunca dois escrevendo no mesmo lugar |
| Por especialidade | sim, do Extra em diante | quando muda o que se entrega (tela, pinos, pesquisa) ou o olhar (revisão) |
| Por domínio dos dados | só no Máximo e no ultracode | partes com arquivos próprios e teste próprio |

Os quatro princípios do mesmo resumo valem em todos os níveis: cada agente com uma tarefa; recebe só o que
precisa; tetos e aprovação impostos pelo código; e tudo registrado, com o motivo de cada chamada.

## 4. Quem é quem

| Agente | Modelo | Esforço | Grava | A partir de |
|---|---|---|---|---|
| Chefe | Opus 5.6 | baixo, médio, alto, alto, alto | sim | Baixo |
| Explorador (e Pesquisador web, quando existir) | Haiku 5.5 | médio | não, e sem terminal | Médio |
| Revisor de código | Opus 5.6 | alto | não | Alto |
| Verificador de tela | outro fabricante com visão, como hoje (ou Opus, se não quiser enviar para fora) | médio no Alto, alto depois | não | Alto |
| Designer | Opus 5.6 | alto | telas de referência | Extra |
| Hardware e Firmware | Opus 5.6 | alto | a área de cada um | Extra |
| Produto | Sonnet 5.6 | médio | plano | Extra |
| Crítico do plano | Opus 5.6 | alto | não | Máximo |
| Implementador | Sonnet 5.6 | alto | só a sua parte | Máximo |
| Implementador de reforço | Opus 5.6 | alto | só a sua parte | Máximo, na falha |
| Conferente de achados | Opus 5.6 | alto | não | Máximo, se o Chefe recusar um achado grave |
| Trabalhador de lote | Sonnet 5.6 | médio | o seu item | ultracode |

API e banco de dados seguem a proposta do plano de ambiente (viram guias carregados por quem escreve; decisão 9).
Especialistas que você criar entram do Extra em diante quando a tarefa for da área deles, ou em qualquer nível se
você chamar pelo nome.

O pedido de delegação leva objetivo, critério de pronto, arquivos permitidos, o que fica fora e o formato da
resposta. A volta é curta, com provas e uma linha do que não foi conferido.

## 5. Os cinco níveis

Os custos são para tarefa pequena / média / grande.

### Nível 1: Baixo

**Para:** ajuste pequeno e claro. Um texto, um estilo, uma função, um defeito de causa conhecida, uma dúvida.

1. O Chefe (baixo) lê, muda, testa e responde. Sem plano e sem delegar.
2. O código confere o diff (segredo, testes adulterados, sobras) e roda tipos e testes, comparando com o antes.
3. Se quebrou um teste que passava, o erro volta uma vez, com esforço alto.
4. Se continuar quebrado, encerra como **não concluído**, com o botão **Continuar no Médio**, que leva o diff, o
   erro e o que já foi tentado.

- **Tetos:** nenhuma delegação (salvo um especialista que você chamar pelo nome), 30 turnos, 10 minutos.
- **Custo:** US$ 0,15 / 0,80 / 2,5. É quase o mesmo do chat de hoje, que pela tela envia Sonnet em médio
  (US$ 0,77 na média); quem escolheu esforço baixo no menu paga cerca de US$ 0,40. Se o que importa aqui é gastar
  pouco, Sonnet em baixo ou Haiku (US$ 0,05) entram na primeira medição.

### Nível 2: Médio (padrão)

**Para:** o dia a dia. Funcionalidade normal, defeito a investigar, mudança em alguns arquivos.

1. Igual ao Baixo, com o Chefe em médio.
2. Se precisar ler muita coisa e só a conclusão interessar, chama até 2 leitores Haiku. Eles devolvem caminho,
   linha e onde procuraram sem achar. O Chefe abre o trecho antes de editar.
3. Se o diff tocar área sensível (login, permissão, dinheiro, migração, segredo, pinos, tensão), aparece o botão
   **Revisar este diff**.

- **Na falha:** até 2 correções em alto; o mesmo erro duas vezes encerra antes; oferece o Alto.
- **Tetos:** 2 delegações, 60 turnos, 20 minutos.
- **Custo:** US$ 0,29 / 1,6 / 4,8.
- **Ganho sobre o Baixo:** o mesmo agente pensando mais, com ajuda para ler.

### Nível 3: Alto

**Para:** quando um erro dá trabalho depois. Login, dinheiro, dados, migração, API usada por outros, defeito que
voltou. Ainda é uma mudança só.

1. O Chefe (alto) escreve tudo.
2. Primeiro os testes. Só depois a revisão, para não pagar revisão de código que já falhou.
3. **Todo diff que muda código é revisado** (só texto, estilo e documentação ficam fora, e o recibo diz).
4. O Revisor começa do zero: recebe o pedido, o diff completo e o resultado dos testes, sem o raciocínio do
   Chefe. Cada achado traz gravidade, arquivo, linha e como reproduzir.
5. O Chefe aceita ou recusa cada um, com motivo. Só problema de acerto ou de requisito obriga mudança. Segunda
   passada só se houve achado grave, e lê só a correção.
6. Se mudou tela, o Verificador olha a tela. Enquanto não houver captura, o recibo diz **tela não conferida**.

- **Na falha:** 1ª correção em alto, 2ª em xhigh; depois pergunta. Achado grave que sobrar vira um cartão.
- **Tetos:** 5 delegações, 3 ao mesmo tempo, 60 turnos, 40 minutos.
- **Custo:** sem tela US$ 0,73 / 2,7 / 8,0; com tela 0,94 / 3,1 / 8,8.
- **Ganho sobre o Médio:** mais esforço e um olhar que não acompanhou o raciocínio. O ganho do Revisor ainda é
  hipótese.

### Nível 4: Extra

**Para:** uma funcionalidade inteira, com tela, várias regras ou mais de uma área, que você quer receber pronta e
conferida funcionando.

1. **Contrato antes de gravar:** de 3 a 10 comportamentos que dá para conferir, a prova de cada um e o que fica
   fora. Aparece para você com a equipe e o botão **Mudar**. O trabalho segue sem esperar, salvo dúvida que mude o
   produto ou estimativa acima do valor que você escolher.
2. **Especialista quando a entrega é outra:** Designer nas telas novas, Hardware antes do Firmware, Produto se
   falta decidir o que construir.
3. O código do app tem **um autor só**, o Chefe (alto).
4. **Revisão com dois focos** num Revisor (contrato e lógica; dados, segurança e ligação entre áreas). Segundo
   Revisor só em área sensível.
5. **Uso real:** com tela, o Verificador abre o app e percorre o contrato; sem tela, o código roda os comandos de
   prova. Em hardware, sai a lista do que só a placa confirma.
6. Cada item termina como **conferido por comando**, **conferido na tela** ou **não conferido**.

- **Na falha:** até 2 correções em xhigh. Especialista que falhou não recebe o mesmo pedido de novo.
- **Tetos:** 10 delegações, 4 ao mesmo tempo, 80 turnos, 1 hora; aviso em 70% do teto.
- **Custo:** sem tela US$ 0,84 / 3,1 / 8,9; com tela 1,4 / 7,7 / 16,7; hardware 1,9 / 7,7 / 16,7.
- **Ganho sobre o Alto:** o Alto confere uma mudança; o Extra confere uma entrega. Sem tela nem hardware, os dois
  custam quase o mesmo, e a diferença é o contrato. Com tela, o salto é o Designer e o uso real (US$ 4,3 dos 7,7).
  O Designer separado é aposta a medir.

### Nível 5: Máximo

**Para:** projeto novo, módulo inteiro, migração ampla, ou entrega em que errar é muito caro.

1. **Entender:** até 4 leitores, um assunto cada; Produto tira as dúvidas que mudam o que será construído.
2. **Planejar** (Chefe em xhigh): contrato, partes, arquivos de cada parte, ordem e até 3 marcos que funcionam
   sozinhos.
3. **Atacar o plano:** um Crítico do zero procura requisito faltando, partes que colidem e caminho mais simples.
4. **Sua aprovação:** um cartão lista **todos os especialistas**, cada um com a sua tarefa ou "não se aplica" e o
   motivo, mais a faixa de custo e o teto. Você marca e desmarca; o código chama quem ficou marcado. Nenhum código
   é gravado antes do ok, só os arquivos de plano.
5. **Desenhar:** telas de referência; em hardware, pinos antes do firmware.
6. **Construir** (Chefe em alto): o Chefe faz a base comum e a parte difícil. Partes de rotina vão para
   Implementadores.
7. **Juntar:** só o Chefe, uma parte por vez, com teste a cada uma.
8. **Conferir:** Revisor A (contrato, lógica, integração) e Revisor B (segurança, dados, falhas), um sem ver o
   outro, mais o uso real com os caminhos de erro. Se o Chefe recusar um achado grave, um Conferente decide.
9. **Corrigir, reler só a correção e entregar o recibo:** cada item, sua prova e o que não foi conferido.

**Regra para dividir** (todas precisam valer): 2 ou 3 partes, nenhum arquivo em comum, interface escrita, teste
próprio. Em paralelo só com cópia isolada da pasta, que ainda não existe; até lá, um Implementador por vez. Se a
regra não passar, o Chefe escreve sozinho.

- **Na falha:** a parte tem 1 correção, depois 1 tentativa do reforço em Opus, depois o Chefe assume. O conjunto
  tem 2 rodadas, em xhigh. Aí pergunta: aumentar o teto, entregar o que está pronto ou parar.
- **Tetos:** 24 delegações, 5 ao mesmo tempo, um andar de delegação, 120 turnos, 2 horas; avisos em 50% e 80%.
  O teto em dólar é aprovado junto com o plano.
- **Custo:** sem tela US$ 1,7 / 6,0 / 19; com tela 2,5 / 11,4 / 27,8; hardware 2,8 / 10,3 / 26,1.
- **Ganho sobre o Extra:** aguenta obra maior (plano criticado, marcos, divisão quando dá, reforço). É o nível com
  mais custo e menos prova: um Chefe sozinho com o mesmo dinheiro pode empatar.

## 6. Regras que valem em todos

1. O nível é um **teto, não uma cota**. Pergunta simples é respondida pelo Chefe, em qualquer nível.
2. O obrigatório nasce de um sinal que o código vê (diff, tela, área sensível, teste vermelho, plano aprovado).
3. As conferências rodam **sempre que houver mudança**, mesmo que o agente tenha parado por teto ou por pergunta.
4. O app não trava o encerramento. Ele diz **não concluído**, **não conferido** ou **não revisado**. Se um segredo
   continuar num arquivo, encerra como não concluído, com o arquivo em destaque; nunca em silêncio.
5. Um **trabalho** atravessa mensagens: foto inicial, testes de antes, gasto e contagens continuam valendo quando
   você responde uma pergunta ou sobe de nível.
6. O teto em dólar vale para tudo (Chefe, especialistas, revisões, tentativas que falharam), é reservado antes de
   cada agente começar e guarda uma parte para a conferência. Ao bater, o app não abre trabalho novo, confere o
   que há e pergunta: aumentar, entregar ou parar.
7. Um escritor por área, o Chefe incluído. Revisor não edita. Explorador sem terminal.
8. Se um modelo falhar, tenta de novo no mesmo. Reserva nunca é mais fraca no Revisor nem de outro fabricante sem
   você ligar.
9. Chamar um especialista pelo nome (com @) vale em qualquer nível, dentro do teto.
10. Portão de segredo e proteção dos testes não se desligam.

## 7. Como você escolhe

- Um botão na caixa de texto, no lugar do menu de modelo de hoje: **Médio · Opus 5.6**, com cinco paradas.
- Embaixo de cada uma: quem faz, quem confere, quantos agentes e o teto. Custo como "estimativa" até haver
  histórico medido; depois, o típico e o caro do seu uso.
- Fica salvo no projeto. Há **Só nesta mensagem**. Cada mensagem guarda o nível com que foi enviada.
- Durante a execução: etapa, agentes ativos, gasto e teto; **Parar este**, **Terminar mais simples** e **Parar**.
- O app sugere subir só com sinal concreto (teste ainda vermelho, mesmo erro repetido, área sensível). Não sobe
  sozinho.
- **Ajustar** (fechado): modelo e esforço por agente, revisão e teto. A escolha antiga de verificação
  (econômica, equilibrada, forte) vira um item daqui.
- No fim, o recibo: quem trabalhou, quanto custou, o que foi conferido e o que não foi.
- "Máximo" é o nível do Armes. O esforço `max` do modelo não é usado em nenhum nível.

## 8. Ultracode

Chave separada, desligada por padrão, vale para uma tarefa. Liga do Alto para cima (no Claude Code ela liga em
qualquer esforço; aqui é de propósito, para haver revisão).

Serve quando o trabalho é uma **lista de itens independentes**: auditar todos os módulos, aplicar a mesma migração
em dezenas de arquivos. Se não vira lista, o app recusa e segue o nível.

1. O Chefe (em médio) monta a lista, o que é um item pronto e como conferir.
2. Piloto com 3 itens. A tela mostra custo e acerto reais, a projeção e a comparação com um Opus fazendo item por
   item. Você dá o ok.
3. O resto vai em ondas: trabalhadores Sonnet, um Revisor a cada 5 itens, item que falha refeito uma vez em Opus.
4. O Chefe junta em lotes pequenos e roda a conferência do nível.

- **Limites:** 4 ao mesmo tempo, 25 agentes por aprovação, 50 no total, teto em dólar obrigatório; para se 3 itens
  seguidos falharem pelo mesmo motivo.
- **Custo** (15 itens): itens médios US$ 14,6 contra 23,1 de um Opus sozinho; itens pequenos US$ 5,2 contra 4,4.
  Não entram na conta os itens refeitos (cerca de US$ 1,5 cada, se médios) nem a conferência final. Com item
  pequeno não economiza; pode ganhar tempo, o que não foi medido.
- A prova de que compensa é para **leitura** (auditoria). Para escrita é hipótese, e exige a cópia isolada.

## 9. Custo

**Premissas.** Preço por milhão de tokens, na ordem entrada / saída / escrita de cache / leitura de cache: Opus
4 / 20 / 5 / 0,20; Sonnet 2 / 10 / 2,50 / 0,10; Haiku 0,10 / 0,50 / 0,125 / 0,01 (só em pedidos de até 100 mil
tokens; acima, 5x). O tamanho da tarefa é o volume do Chefe em médio: pequena US$ 0,29 (a bateria do Armes mediu
US$ 0,26 em Opus 5.5 sem a tarefa mais cara e US$ 0,66 com ela), média US$ 1,54 e grande US$ 4,78. Peso do esforço
como no Opus 5.5: baixo 0,52x, alto 1,38x, xhigh 3,52x. Duas execuções da mesma tarefa podem variar 2x.

Se o esforço pesar menos, o Baixo sobe cerca de 50%, o Médio não muda e do Alto para cima cai de 10 a 15%. Se
pesar mais (no benchmark interno da Anthropic o Opus 5.5 custou 0,42x em baixo e 1,64x em alto), o Baixo fica mais
barato e do Alto para cima, mais caro.

**O que a conta deixa de fora:** o Produto, só chamado quando o pedido está aberto (mais US$ 0,20 a 1,30); o
Designer em tarefa pequena. No Máximo, os Implementadores (2) só entram na tarefa grande, e a conta usa 3 leitores.

Numa tarefa média com tela:

| Nível | Chefe | Outros agentes | Total |
|---|---|---|---|
| Baixo | 0,80 | 0 | US$ 0,80 |
| Médio | 1,54 | 0,01 | US$ 1,6 |
| Alto | 2,23 | 0,87 | US$ 3,1 |
| Extra | 2,44 | 5,3 | US$ 7,7 |
| Máximo | 3,1 | 8,3 | US$ 11,4 |

**Pior caso** com tela, com todas as correções permitidas falhando (pequena / média / grande), e o teto:

| Nível | Pior caso | Teto de partida |
|---|---|---|
| Baixo | 0,27 / 1,4 / 4,5 | US$ 3 |
| Médio | 0,54 / 2,8 / 8,8 | US$ 6 |
| Alto | 1,9 / 6,8 / 19,9 | US$ 12 |
| Extra | 2,6 / 12,0 / 28,9 | US$ 20 |
| Máximo | 4,8 / 19,8 / 47,1 | US$ 40 |

Em tarefa grande, o pior caso passa do teto em todos os níveis: aí o app para e pergunta (regra 6). Os tetos de
hoje (US$ 2 no chat e US$ 3 em especialistas, iguais para tudo) cortariam o Baixo e o Médio em tarefa grande, e do
Alto para cima as tarefas médias e grandes. Os tetos de partida são provisórios: devem ser trocados pelo gasto real
(o das tarefas 10% mais caras) assim que houver registro.

## 10. O que precisa ser construído

### 10.1 Falhas do chat de hoje, valem com ou sem níveis

Conferidas no código em 24/12; as duas primeiras, rodando as ferramentas numa pasta temporária, sem modelo.

**As nove foram corrigidas em 24/12**, com teste em `test/conversa-falhas.test.ts`; a tabela descreve o código de
antes. Continuam para as etapas abaixo: comparar os testes com o estado de antes (o que já falhava aparece como
falhando) e guardar em disco o trabalho que espera resposta (hoje, fechar o app o perde, etapa B).

| # | Falha | Onde |
|---|---|---|
| 1 | `write_file` sem argumentos grava um arquivo chamado `undefined` | `src/agent/tools.ts:188` |
| 2 | teste que pede permissão e não é respondido conta como **teste falhou**; teste bloqueado pela política conta como **passou** | `tools.ts:46`, `src/core/loop/comando.ts:26`, `src/conversa/conversa.ts:665` |
| 3 | parada por turnos, por gasto ou por pergunta pula todas as conferências | `src/agent/loop.ts:266`, `conversa.ts:475` |
| 4 | sem foto inicial as conferências são puladas; o portão de segredo, na terceira vez, deixa passar sem avisar | `conversa.ts:620-633` |
| 5 | resposta cortada no limite de saída é tratada como concluída | `loop.ts:295-322` |
| 6 | na verificação Forte (o padrão é Equilibrada), revisão que falhou conta como feita; depois de 2 falhas o Revisor é desligado, com um aviso, e as mensagens seguintes saem sem revisão e sem novo aviso | `conversa.ts:642-653`, `1010` |
| 7 | no primeiro erro, mesmo passageiro, o especialista troca para o modelo reserva até o fim; a reserva do Revisor é `openai/o3` | `conversa.ts:210-232`, `agentes/revisor-codigo.md` |
| 8 | responder uma pergunta zera tetos; fila e resposta de cartão não conferem o teto do projeto | `conversa.ts:358-368`, `434`, `547` |
| 9 | restaurar a foto de uma bancada não confere se o chat novo está trabalhando | `src/projects/manager.ts:5087` |

### 10.2 Ordem de construção

Entre parênteses, a etapa F do plano de ambiente que entra junto.

| Etapa | O que entra | Libera |
|---|---|---|
| **A. Base** | falhas 1 e 5; consertos (F0); limite de leitura e prefixo fixo (F1); biblioteca de modelos e preços com os 5.6 (parte da F3); tabela de modelo e esforço por provedor; guardar as peças do fluxo antigo (cascata, divisão) antes de apagá-lo | nada visível |
| **B. Registro** | o **trabalho** salvo em disco; registro com nível, esforço, tokens e cache | a medição |
| **C. Caixa** | teto único com reserva, limite de simultâneos, tempo ativo (falha 8) | paralelo seguro |
| **D. Níveis** | conferência fora do laço com estados honestos (falhas 2, 3, 4); esforço por agente e por turno; `grep`, `glob` (parte da F2) e leitor sem terminal; textos dos prompts (resto da F3); tela: seletor, "Só nesta mensagem", botões, recibo e chamada com @ | **Baixo e Médio**, sem o botão de revisar |
| **E. Revisão** | revisão estruturada sobre o diff, reserva segura, retomada mínima (falhas 6 e 7) | **Alto** e o botão no Médio |
| **F. Entrega** | captura de tela (resto da F2), contrato, área de gravação por tarefa (falha 9) | **Extra** |
| **G. Condutor** | etapas, cartão de plano salvo, retomada por etapa | **Máximo** com um escritor e **ultracode de leitura** |
| **H. Paralelo** | cópia isolada, junção em três vias (base, sua versão e a da parte), desfazer por arquivo | divisão em paralelo e ultracode que grava, **só se a medição mandar** |

Enquanto a peça de um nível não existir, ele aparece bloqueado, com o motivo. Sem modelos Claude no provedor, o
app pede que você diga qual modelo faz cada papel; nunca troca em silêncio.

Cuidados para a etapa H, achados na leitura do código: a cópia que existe hoje liga o `node_modules` ao seu (não
isola), a junção de `src/commander/multi.ts` não representa arquivo apagado ou renomeado, e restaurar uma foto
mexe na pasta inteira, inclusive no que você editou enquanto isso.

## 11. Como medir

A pergunta que decide cada nível: **ele ganha de um Chefe sozinho, no mesmo modelo, com mais esforço e o mesmo
gasto?** Ganhar só do nível de baixo não basta.

- 20 tarefas de falhas reais (pequenas e médias), com conferência que o agente não vê, depois com tela, defeito
  plantado e grandes. As 6 tarefas "multi" de hoje não servem: um Haiku resolve todas.
- Comparar tarefa a tarefa: passou, custo por tarefa aprovada, tempo, e achados confirmados e falsos de cada
  agente.
- Ordem: (1) Baixo e Médio contra Sonnet em baixo, médio (o de hoje) e alto, e Haiku; (2) Médio com e sem esforço
  maior na falha; (3) Alto com e sem Revisor, contra Médio com Revisor e Opus xhigh sozinho; depois Extra, Máximo
  e a divisão.
- **Verba estimada para os níveis 1 a 3:** US$ 550 com 3 repetições; uma primeira rodada com 1 repetição sai por
  cerca de US$ 180.
- Essa amostra só mostra diferenças de dezenas de pontos; 1 ou 2 pontos não aparecem. Na dúvida, fica a opção mais
  barata. Rever a cada modelo novo.

## 12. Decisões suas

> **Respondidas em 24/12/2026.** As respostas e o que elas mudam neste plano estão em [CONTINUIDADE.md](CONTINUIDADE.md).
> Onde este plano divergir delas, valem as respostas.

| # | Pergunta | Recomendo |
|---|---|---|
| 1 | Chefe em Opus 5.6 em todos os níveis? (o plano de ambiente previa Sonnet) | Sim; se a medição mostrar Sonnet 5.6 alto empatando por menos, trocar |
| 2 | No Baixo, Opus em baixo (mesmo modelo dos outros níveis) ou Sonnet em baixo (cerca de metade do custo, confere menos)? | Opus em baixo, até medir |
| 3 | No Máximo, todos os especialistas sempre, ou os pertinentes marcados e o resto à sua escolha? | Pertinentes marcados |
| 4 | Aceita um autor só no código do app até o Extra? | Sim |
| 5 | Revisor B de outro fabricante no Máximo? (seu código vai para outra empresa) | Disponível e desligado |
| 6 | Opus 5.6 exige retenção de dados de 30 dias. Serve? | Sim no uso comum; projeto com retenção zero usa Opus 5.5 |
| 7 | Os tetos de partida e o valor a partir do qual o app pede ok? | Os da seção 1; pedir ok acima de US$ 10 |
| 8 | Quanto gastar para medir? | Primeira rodada de 1 repetição (cerca de US$ 180), ou menos tarefas |
| 9 | API e banco de dados viram guias ou continuam agentes? | Guias, como no plano de ambiente; se ficarem agentes, entram no Extra |

## 13. O que muda no plano de ambiente

- A seção 4.5 (modelos e esforço) passa a ser a tabela da seção 4 daqui; o esforço deixa de ser fixo por arquivo e
  vem do nível.
- A ordem que vale passa a ser a das etapas A a H. F4 (skills e MCP) e F5 (web e Pesquisador) não são
  pré-requisito de nenhum nível e entram quando você quiser.
- Os tetos por especialista nos arquivos viram só o valor padrão: hoje cortariam o Revisor e o Designer antes da
  entrega.

## 14. O que não sabemos

- Nada foi medido com Opus 5.6 ou Sonnet 5.6 em orquestração, nem com papéis como Designer, Crítico ou
  Conferente.
- Os números de turnos, minutos, delegações e linhas são pontos de partida.
- Não confirmei com chamada real que o OpenRouter repassa o esforço por mensagem, nem os ids dos 5.6 na conta.
  Sem o esforço por mensagem, subir o esforço na correção perde o cache.
