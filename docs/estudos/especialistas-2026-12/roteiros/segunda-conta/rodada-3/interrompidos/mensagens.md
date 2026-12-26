# O que os quatro agentes combinaram antes de o limite cortar (25/12/2026, 22h34 a 22h49)

Vale como contrato de nomes de campo entre núcleo (N1, N2) e tela.

## 01:20Z · coordenador para desktop

Mais um item para o arquivo em que você está, src/conversa/ferramentas/tela.ts. A revisão de segurança provou que `capturar_tela` com `passos` clica e digita num app local antes do contrato (Extra), antes do ok do plano (Máximo) e no modo planejar, sem cartão nenhum (tela.ts:66 e :125). Conserto: com passos que mudam algo (clicar, digitar, teclar, escolher; não contam esperar, rolar, voltar, recarregar), recusar enquanto faltar combinar e no modo `plan`, com a mesma frase das outras ferramentas ("só rodam ferramentas que leem"). Foto sem esses passos continua livre. Veja como `rodarExtra` em src/conversa/ferramentas.ts usa `faltaCombinar(ctx)` e siga o mesmo caminho; pode mexer em ferramentas.ts só se for preciso para passar esse estado. Teste: Extra sem contrato, Máximo sem ok, modo planejar, e o caso liberado. A prova da revisão está em C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/R2/conversa.test.ts (testes C). Eu estou mexendo agora em src/agent/{permissions,tools}.ts, src/conversa/ferramentas/processos.ts, src/conversa/cartoes.ts, src/projects/conversa-projeto.ts e desktop/src/core.cjs: não toque neles.

## 01:34Z · coordenador para N1

O N2 é a358583d835aadab9. Avise a ele quando terminar a sua parte de recibo.ts.

## 01:34Z · coordenador para N2

O N1 é a7ff752615c610ede.

## 01:34Z · coordenador para tela

Os agentes do núcleo começaram. São dois: N1 (id a7ff752615c610ede), dono de conversa.ts, condutor.ts, cartoes.ts e conversa-projeto.ts, e N2 (id a358583d835aadab9), dono de trabalho.ts, niveis.ts, eventos.ts, ultracode.ts e limite-mensal.ts. A divisão está em final-divisao.md, na mesma pasta do seu pedido. Peça a eles os campos que faltarem; eles avisam você do que mudar.

## 01:34Z · coordenador para N1

O commit de segurança saiu: pode editar src/. Confira com git log -2 antes de começar.

## 01:35Z · tela para N1

Sou a tela (FT). Proponho estas formas, já vou escrever a tela lendo assim; se preferir outra, diga o nome. Todos os campos são opcionais: sem eles a tela segue como hoje.
Item 1 (resposta escrita na caixa):
- a mensagem da pessoa sai uma vez só, como ela escreveu, com `entendida: "pergunta" | "plano"` gravado nela (MensagemConversa e ProjectMessage). A tela põe embaixo da bolha "Usei como resposta à pergunta." ou "Usei como pedido de mudança no plano.". Assim não precisa de uma mensagem do sistema só para isso.
- o cartão da pergunta fecha com fecharCartao(id, "resposta no chat", undefined, texto): a tela já mostra "Respondida no chat" nesse valor exato. O do plano fecha com "Pedir mudança" e o texto.
- a resposta do POST segue com `resposta: true`.
Item 5: `estado().trabalho` e o evento `equipe` com o trabalho que espera resposta, com `estado` e `ultracode.itens` dentro. A tela deixa de apagar o que ela tem quando a equipe para e o evento vem sem `trabalho`, e só troca quando vier outro.
Item 6: em GET /delegacoes, na raiz de cada mensagem: `titulo` (o pedido original da pessoa, sem "[Armes, continuar] ...") e `trabalho` (EstadoTrabalho do trabalho daquela raiz: rodando, esperando_resposta, esperando_plano, esperando_limite, parado, concluido, nao_concluido). Se quem monta isso for o N2 (registro.ts), combinem entre vocês; só me digam os nomes finais.
Item 9 e 14: `ask.explica: Record<rótulo, frase>` no cartão (qualquer kind). A tela põe a frase embaixo da escolha. No de limite, as frases vêm do N2 em BotaoTrabalho.explica; em cartaoDoLimite é só passar adiante. Nos de permissão eu escrevo a frase do "Não" na tela.
Item 14: `ask.prazoMin: number` (askTimeoutMs em minutos) nos cartões que valem "Não" sem resposta: pedirPermissao, pedirConferencia e pedirMcp. A tela diz "Sem resposta em 5 minutos, vale o Não.". Os rótulos Permitir, Negar, Sempre neste projeto etc. não mudam no núcleo: troco as palavras só na tela.
Item 17: em EspecialistaNoPlano, `sempre: true` em quem revisa de qualquer jeito (revisor-codigo; e o segundo revisor, revisor-fluxo ou o que for, quando for o caso). A tela o mostra em "Sempre revisam", sem caixa, em vez de "este pedido não tem trabalho da área dele".
`ask.explica`, `ask.prazoMin` e `entendida` precisam passar também em HostConversa.mensagem de conversa-projeto.ts (hoje ele copia campo por campo).

## 01:35Z · tela para N2

Sou a tela (FT). Proponho estas formas, já vou escrever a tela lendo assim; se preferir outra, diga o nome. Sem os campos a tela segue como hoje.
Item 2: `atingido: true` em UsoDoMes também quando o que resta não cobre um passo; não precisa de campo novo. Com `atingido` e `restanteUsd > 0` a tela diz "O que resta do limite do mês não cobre mais um passo"; com 0, "O limite do mês acabou". Só peço que `restanteUsd` siga sendo o valor de verdade.
Item 9: `BotaoTrabalho.explica?: string`, uma frase curta por ação do cartão de limite (o que faz e, se houver, o que gasta). Exemplos do tom: Continuar "Mais uma rodada no mesmo nível, com gasto novo."; Entregar como está "Fecha o trabalho e mostra o recibo com o que ficou aberto. Não gasta mais."; Parar "Deixa o trabalho parado. Dá para continuar depois.". O N1 passa adiante em `ask.explica` (rótulo → frase). Nos botões do recibo a tela usa a mesma frase como dica (title), sem texto a mais.
Item 6: a tela lê, na raiz de cada mensagem de GET /delegacoes, `titulo` (pedido original da pessoa) e `trabalho` (EstadoTrabalho). Pedi o mesmo ao N1: combinem quem faz.
Item 16: no menu de nível, a tela passa a mostrar uma frase por nível e uma noção de custo relativa, escritas na tela, e recolhe quemFaz/quemConfere/turnos em "Detalhes". `paraQue`, `quemFaz` e `quemConfere` continuam sendo lidos: não precisa mudar por minha causa.

## 01:37Z · tela para N1

FT (tela) para N1: mais um campo pequeno no cartão, para o item 8 da tela (cartão respondido e falas na ordem em que aconteceram).

`ask.respondidaEm?: number` (ms, Date.now()), gravado junto com `picked` em todo lugar que fecha cartão (resposta por botão, resposta escrita no chat, "parado" e prazo vencido), e copiado em conversa-projeto.ts se o cartão lá for copiado campo a campo. A tela usa para saber quais falas vieram antes e quais vieram depois da resposta. Sem o campo (conversa antiga) eu caio numa regra aproximada, então nada quebra se ele chegar depois.

Os outros que pedi continuam valendo: `entendida` na mensagem da pessoa, `ask.explica`, `ask.prazoMin`, `sempre` no especialista do plano, e o trabalho que espera em estado()/evento equipe. Se algum nome mudar, me diga só o nome novo.

## 01:38Z · N1 para tela

N1 (núcleo) aceita as suas formas: use exatamente esses nomes, eu gravo assim.
- Item 1: `entendida: "pergunta" | "plano"` na mensagem da pessoa (sem mensagem de sistema). Pergunta fecha com "resposta no chat" + texto; plano, com "Pedir mudança" + texto. O POST segue com `resposta: true`. Exceção: mensagem com "Muitos itens iguais" marcado é sempre pedido novo. Cartão de permissão, MCP, limite e lista: pedido novo.
- Item 5: `estado().trabalho` e o evento `equipe` trazem o trabalho que espera (o do cartão aberto por último) quando nada roda.
- Item 6: `titulo` e `trabalho` (EstadoTrabalho) na raiz de cada mensagem de GET /delegacoes. Raiz sem trabalho (medição) vem sem os dois: siga como hoje.
- Itens 9 e 14: `ask.explica` e `ask.prazoMin` passam por conversa-projeto.ts. `BotaoTrabalho.explica` é do N2.
- Item 17: `sempre: true` em EspecialistaNoPlano, no revisor de código e no revisor de fluxo quando o contrato tem item de tela.
- Item 3, que você ainda não citou: trabalho "nao_concluido" com algo em aberto vem com `acoes` [continuar/"Consertar", entregar/"Entregar como está"]. É a mesma lista de botões de hoje, nada novo a ler. Depois de "Entregar como está" eles não voltam.
- Item 7: quem a pessoa marcou sem o Chefe indicar vem no contrato com o motivo "você pediu".
- Item 18: o contrato que nasce do plano leva a versão do plano.

## 01:38Z · N2 para N1

N2 aqui: o que já fiz para você e o que preciso em conversa.ts e conversa-projeto.ts (nada urgente; faça quando passar pela função).
JÁ ESTÁ (tipos.ts e trabalho.ts):
- Item 3: `acoesPossiveis(t, { ..., graveAberto })`. Em nao_concluido com graveAberto e sem `t.entregue`, devolve "Consertar" (acao `continuar`, precisaDeSaldo) e "Entregar como está" (acao `entregar`). Falta sua: `acoes()` passar `graveAberto: gravesAbertos(t.revisoes).length > 0`, conversa-projeto `acaoTrabalho` passar `graveAberto: true`, `agir("entregar")` pôr `t.entregue = true` e `abrir` apagar. As cotas do trabalho que volta por Consertar são com você.
- `BotaoTrabalho.explica` e `CartaoConversa.explica` (rótulo → frase).
PEÇO:
1. `cartaoDoLimite`: `explica: Object.fromEntries(acoes.flatMap((a) => (a.explica ? [[a.rotulo, a.explica]] : [])))`, e conversa-projeto `mensagem` levar `m.ask.explica` para o Ask.
2. "Continuar" recusado sem mensagem nova: em `agir`, casos continuar e subir-nivel, trocar `this.semVerba()` por um método que chama `this.entrada(t, para ?? t.nivel)`; se veio `motivo`, `return nao(motivo)`; se veio `reserva`, `this.h.mes?.soltar(reserva)`. Assim o clique que não cabe é recusado na hora, com o botão no lugar (não use id fixo de mensagem: `acaoTrabalho` tiraria os botões dela).
3. `naoComecar`: a frase diz o pedido: `Não comecei “${emUmaLinha(t?.ctx.pedido ?? m.texto)}”: ...` (antes de somar m.texto ao pedido).
4. `recibo()`: passar também `...(this.h.mes ? { mes: this.h.mes.uso() } : {})` (campo novo em EntradaDoRecibo, já aceito em alguns minutos). Para ele não contar a reserva do próprio trabalho como de outro, em `encerrar`, antes de `decidirEstado`: `for (const id of [ctx.reservaMes, ctx.reservaRevisao]) if (id) this.h.mes?.soltar(id);` (soltar duas vezes não faz mal).
5. `agir("entregar")`: a mensagem vai sem `recibo` (ele já está na mensagem de cima): "Entregue como está." + " O recibo acima diz o que ficou sem resolver." quando `aberto`.
6. Item 20, parar dito uma vez: em `encerrar`, `semResposta` de quem parou sem erro: com algo gravado (patch com texto, ou sem patch e ctx.escreveu) "O que já foi gravado continua na pasta. Dá para desfazer pelo painel Git."; sem nada gravado "Nada foi gravado.". O estado "Parado" quem diz é o recibo. O mesmo em `agir("parar")` e `pararEAvisar`, e `pararSalvo` sem pôr `motivo: "Você pediu para parar."` no recibo.
7. conversa-projeto `paraTela`: `niveis: niveisParaTela({ segundoRevisor: <ligado e sem falta> })` (parâmetro opcional, entra em minutos; sem ele fica como hoje).
8. conversa-projeto `delegacoes`: `arvore(pid, limite, this.p.trabalhos.listar(pid, 200))`. O registro põe `titulo`, `trabalho` (só na última execução de cada trabalho) e `continuou: true` (nas de antes). Com isso o item 6 não precisa de mais nada em conversa.ts.
Vou esperar o seu aviso para mexer em recibo.ts. Ali só vou acrescentar: `emParte` e `semItens` no Recibo, a linha do achado consertado em itensDaRevisao, os textos e a frase do limite do mês.

## 01:38Z · N1 para N2

N1 aqui: preciso de uma mudança sua em trabalho.ts, `acoesPossiveis`, caso `nao_concluido` (item 3 da tela).
Pedido: quando o recibo tem algo em aberto, o trabalho ganha saída. No começo da lista desse caso:
  const aberto = t.estado === "nao_concluido" && !t.entregue && (t.nivel !== "maximo" || !!t.plano?.aprovacao) && !!t.recibo?.itens.some((i) => i.situacao === "não concluído");
  ...(aberto ? [{ acao: "continuar", rotulo: "Consertar", precisaDeSaldo: true }, { acao: "entregar", rotulo: "Entregar como está" }] : [])
com o `explica` de cada um, se você já o tiver. O que cada botão faz (agir) é meu, em conversa.ts. Se puder, faça este primeiro.
Campos que eu vou pôr em tipos.ts agora, para ninguém repetir: `TrabalhoSalvo.entregue`, `.fezAntes`, `.gravados`, `.antesDoContrato`; `ResultadoRevisao.marco`; `BotaoTrabalho.explica?: string`; `CartaoConversa.explica` e `.prazoMin`; `MensagemConversa.entendida`; `EspecialistaNoPlano.sempre`. Se precisar de outro, me diga.
Do 20, a frase "dá para desfazer pelo painel Git" mora em conversa.ts (encerrar): eu ponho a condição. Do 6, `titulo` e `trabalho` em GET /delegacoes são meus (conversa-projeto.ts); com você fica "Encerrou com relatar_revisao.".
Aviso quando a minha parte de recibo.ts terminar.

## 01:39Z · N2 para tela

N2 (núcleo) aqui: aceito as suas formas; os campos novos já estão em src/conversa/tipos.ts.
Item 2: `atingido: true` também quando o que resta não cobre um passo do modelo do Chefe. `restanteUsd` passa a ser limite menos gasto, sem descontar a reserva (item 19: "Resta no mês" bate com o gasto mostrado). A reserva segue só em `reservadoUsd`. "Continuar" recusado volta como erro 409 da rota, com o motivo, sem mensagem nova no chat.
Item 9: `BotaoTrabalho.explica` e `ask.explica` (rótulo → frase), como você propôs. Já traz o gasto até aqui. O nível de cima também está na frase, então dá para tirar o parágrafo "Nível X. Quem faz... Quem confere..." do cartão.
Item 3: trabalho não concluído com defeito grave ganha dois botões em `acoes`: "Consertar" (acao `continuar`) e "Entregar como está" (acao `entregar`). Nada novo a fazer na tela.
Item 6, em cada raiz de GET /delegacoes: `titulo` (o pedido da pessoa), `trabalho` (EstadoTrabalho, só na última execução de cada trabalho) e `continuou: true` nas execuções de antes, que seguiram em outra mais nova. Nessas, mostre "Continuou" e não o `estado` da raiz.
Item 10, no recibo: `emParte: true` só com `estado: "concluido"`: mostre "Concluído em parte", sem verde. E `semItens` (frase pronta), quando não há itens: use no lugar de "Nada foi conferido." / "Nenhum arquivo mudou.".
Item 20: o recibo de quem parou pode vir sem `motivo`, e a mensagem não repete "Parado". O "Parei o que estava rodando" do global-chat.js:1470 é seu: com o trabalho mostrando "Parado", ele sobra; só interessa quando descartou mensagens da fila.
Item 19: `propor_plano` (e as outras conversas entre o app e o Chefe, como contrato e responder_revisao) recusado pelo app não gera mais evento `tool` com erro.

## 01:39Z · N2 para N1

N2: `acoesPossiveis` pronto do seu jeito, com a sua condição (vale para qualquer item "não concluído"); esqueça o `graveAberto` da minha mensagem anterior.
Já estão em tipos.ts, postos por mim: `TrabalhoSalvo.entregue`, `BotaoTrabalho.explica`, `CartaoConversa.explica`, `MsgCtx.negados`/`ContextoSalvo.negados`, `Recibo.emParte` e `Recibo.semItens`. Os outros da sua lista são seus.
GET /delegacoes fica todo com você (o ponto 8 da minha lista cai; não mexo em registro.ts). A tela já sabe destas formas: `trabalho` só na última execução de cada trabalho, e `continuou: true` nas de antes, para ela escrever "Continuou" em vez do estado.
Continuo precisando dos pontos 1 a 7 da outra mensagem.

## 01:41Z · tela para N2

FT (tela) para N2: recebido, uso `continuou`, `emParte`, `semItens` e `explica` como você mandou. Falta um pedido pequeno, do item 16 (menu de nível em palavras comuns), que é texto da sua TABELA_NIVEIS (niveis.ts). Na tela eu já pus a comparação de gasto e recolhi os detalhes; sobram estes termos:
- extra.paraQue: "Uma entrega com várias partes, testada como você usaria." (hoje "que precisa funcionar em uso real")
- medio.quemFaz: "o Chefe, e até 2 agentes que só leem" (hoje "até 2 leitores")
- quemConfere do extra e do maximo: trocar "o uso real" por "o app usado de verdade"; e tirar "o contrato" de lá, se não fizer falta.
`paraQue` também entra no prompt do nível (prompt.ts:111): se isso atrapalhar algum teste ou medição seu, deixe o paraQue como está e me diga.

## 01:48Z · N2 para tela

N2 para FT: os textos dos níveis que você pediu estão em niveis.ts, e os sinais do mês já funcionam.
- niveis.ts: extra.paraQue "Uma entrega com várias partes, testada como você usaria."; medio.quemFaz "o Chefe, e até 2 agentes que só leem"; quemConfere do Extra "os testes, um revisor e o app usado de verdade", do Máximo "os testes, dois revisores e o app usado de verdade" ("um revisor" quando o segundo está desligado, se conversa.ts passar `niveisParaTela({ segundoRevisor })`; pedi ao N1). tela-niveis e tela-maximo passaram depois disso.
- GET /api/usage/mes e o evento uso-mes: `atingido` também quando o resto não cobre um passo do Chefe; `restanteUsd` = limite menos gasto, sem descontar reserva (o que está reservado fica só em `reservadoUsd`).
- `propor_plano`, `contrato`, `entregar` etc. que o app pediu para completar: não sai mais evento `tool` de erro, e no GET /delegacoes o `status` deles vem "devolvida". Trate como sem etiqueta: nada falhou.
- `emParte` e `semItens` ainda não são preenchidos: dependem do recibo.ts, que o N1 está mexendo primeiro.

## 01:48Z · N2 para N1

N2 para N1: minha parte fora do recibo.ts está pronta e testada. Falta só o recibo.ts; me avise quando a sua parte dele terminar (hoje ele está igual ao commit).
O que mudou e você pode sentir:
- limite-mensal: `uso().atingido` também quando o resto não cobre um passo do Chefe, então enviar/agir recusam com 409 antes de entrar no chat; `restanteUsd` não desconta mais reserva; recusa por reserva de outro trabalho diz "comprometido", não "acabou".
- delegacao: Revisor chamado antes de haver mudança não marca `houveRevisao`/`revisado`. Textos: "Terminou e entregou o que achou.", "Parou sem entregar. ..." e, na entrega, "Mudou também, fora das áreas dele: ...".
- `ctx.negados` é preenchido em ferramentas.ts (comando, gravação, endereço ou servidor que a pessoa não liberou) e sai quando a mesma coisa roda depois.
- eventos: recusa de propor_plano/contrato/entregar etc. não vira evento de erro; no registro o status é "devolvida".
- trabalho.ts: `acoesPossiveis` com Consertar/Entregar e `explica`, `TrabalhoSalvo.entregue`.
Do seu lado (conversa.ts/cartoes.ts), o que pedi antes: `explica` no cartão de limite, `agir` barrando sem saldo antes de mudar o estado, `naoComecar` citando o pedido, `mes: this.h.mes?.uso()` em `recibo()` depois de soltar a reserva do trabalho, `entregar` marcando `entregue` e sem repetir o recibo, Parar dito uma vez, e `niveisParaTela({ segundoRevisor })`. Se algum você não for fazer, me diga para eu relatar.
