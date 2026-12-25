---
name: guia-direcao-visual
description: Como sair da cena de uso para fundo, cor, letra, forma, densidade e composição, criar três direções diferentes de verdade e usar referência sem copiar. Carregue antes de escolher o visual de um produto.
---
# Direção visual

Cobre a escolha: cena, referência, conceito, direções, papel da cor, letra, composição, imagem. Não cobre montar e
registrar as telas, que é do `guia-direcao-visual-telas`, nem os valores de cor, que são do `guia-design-system-cores`.

## Qual caminho

| Situação | O que fazer | O que não fazer |
|---|---|---|
| o produto já tem cara e a pessoa quer mais uma tela | ache os valores no código e aplique; escreva o que faltava decidir | propor direção nova |
| há pedaços: um logotipo, uma cor, uma tela boa | trate o pedaço como fixo e tire o resto dele | trocar o que ela já mostrou a clientes |
| não há nada | cena, conceito e três direções | perguntar "que estilo você prefere?" |
| "quero igual ao site X" | meça X, liste as relações que servem e refaça com a cena dela | copiar cor, texto, foto ou logotipo |
| a pessoa trouxe adjetivo ("moderno", "premium") | pergunte-se o que ela veria se fosse verdade, e mostre em tela | traduzir "premium" por preto com dourado |
| recusou duas rodadas | pergunte que qualidade falta e o que nas telas a incomodou | mandar mais três ao acaso |
| quer o cabeçalho de A com as cores de B | misture a qualidade ("a densidade de A") e recomponha a tela inteira | colar o recorte: as proporções brigam |

## Para que serve cada tela

O mesmo produto tem mais de um tipo. O painel interno e a página de venda dividem cor e letra, não a composição.

| | Operar | Ler | Convencer |
|---|---|---|---|
| exemplo | agenda, estoque, editor | artigo, aula, prontuário | página de venda, convite |
| quem abre quer | terminar e fechar | seguir sem se perder | entender e decidir se vale |
| densidade | alta; a tela inteira trabalha | baixa; uma coluna de 45 a 80 letras | varia; uma ideia por altura de tela |
| letra | a do sistema, ou uma sóbria; 13 a 16 px | feita para texto longo; 17 a 20 px | tem opinião; título grande |
| cor | neutros, e uma cor na ação e no estado | quase só texto e fundo | pode ocupar a área toda |
| onde fica o caráter | no jeito de mostrar o dado principal | na página e no ritmo | na abertura |
| erro comum | herói e cartões num lugar de trabalho | três colunas de enfeite em volta | o mesmo que todo concorrente faz |

## Da cena à decisão

A cena é física. Cada fato dela fecha uma decisão e dispensa um gosto.

| Fato da cena | O que ele decide |
|---|---|
| sol, balcão, rua | fundo claro, contraste muito acima do mínimo, traço grosso; cinza fino some |
| noite, quarto, sala escura | fundo escuro sem preto puro nem branco puro; brilho baixo; pouca área clara |
| lido a mais de um metro | o dado principal com 48 px ou mais; tudo o que não é ele, fora da tela |
| em pé, com pressa, uma mão | uma pergunta por tela; ação embaixo; alvo de 48 px ou mais |
| luva, mão molhada, suja | alvo de 56 px ou mais, longe um do outro; nada de arrastar |
| o dia inteiro, sentado | linha compacta; quase nenhuma cor viva; nada que se mexa; o olho aprende posição |
| uma vez por ano | explicação à vista; espaço; nada que dependa de lembrar |
| o cliente olhando junto | nada de dado interno à vista; letra que se lê de lado; tom de recibo |
| assunto que assusta (dívida, exame, luto) | sem vermelho por hábito, sem festa; o próximo passo maior que o problema |
| quem usa tem mais de 60 anos | corpo de 18 px, rótulo em todo ícone, contraste de 7:1 no que se lê |
| compara muitas linhas | números alinhados à direita, colunas fixas, linhas quase sem borda |

Fato que você supôs entra no plano como suposto, com o que mudaria se estiver errado.

## Referência: a relação, não a pele

Uma referência boa responde "o que aqui faz isso funcionar?" com algo que se mede.

- Fraco: "Inspirado no Linear."
- Bom: "Da lista de tarefas do endereço tal: linha de 32 px com a situação numa coluna fixa à esquerda, para varrer 30
  itens sem mexer os olhos na horizontal. Não levo cor, ícone nem texto."

**Do mercado** (três). Servem para saber o que o público já entende e o que todo concorrente repete. O que os três têm em
comum é o piso, se ajuda, ou o clichê, se é só costume. Busque com `web_buscar` e abra com `analisar_site`.

**Do assunto** (três coisas fora da tela). Pergunte: que papel, placa, embalagem, ferramenta ou painel essa gente já usa?
Etiqueta de lote, partitura, bula, quadro de voos, talão, ficha de biblioteca. Cada um já resolveu tamanho, ordem e cor
para aquele trabalho. Pegue a regra de um, não a textura: a partitura dá as cinco linhas de altura fixa, não o papel
envelhecido.

Anote em `plano/front-end.md`, seção 1: endereço ou objeto, o que se leva, o que não se leva. Nenhuma tela nasce de uma
referência só. Galerias boas para procurar: SiteInspire (sites), Fonts In Use (letra em uso real), Are.na (fora de
telas). Mobbin, Refero e Page Flows mostram produtos com seus estados e pedem conta: use se a pessoa tem. Galeria de
conceito mostra tela sem estado ruim e sem dado de verdade.

## Conceito, com a corrente inteira

Uma frase: a cena, a referência e o que recusa. Depois, uma linha por decisão. Exemplo de um app para quem cria abelhas:

> No apiário, sol das dez, luva grossa e fumaça na mão: qual caixa abrir, e o que houve nela da última vez. Vem do número
> pintado na tampa da caixa e da cor com que se marca a rainha conforme o ano. Recusa: amarelo-mel, hexágono e abelhinha.

| Decisão | De onde veio | O que foi descartado |
|---|---|---|
| fundo quase branco, texto quase preto | sol: só o contraste alto aparece | tema escuro "de tecnologia" |
| número da caixa em 96 px | a tampa se lê de longe, e é por ela que se procura | nome poético da colmeia como título |
| cor viva só no ponto da rainha, sempre com o ano escrito | a marcação real: branco, amarelo, vermelho, verde e azul, por final do ano | amarelo como cor da marca: ali ele quer dizer "ano" |
| ação em preto cheio, 64 px de altura | luva; e as cores já têm outro uso | botão colorido |
| uma caixa por vez, deslizando ou por botões | uma mão ocupada, uma caixa aberta | grade de cartões |
| letra estreita e pesada nos números, a do sistema no resto | estêncil na madeira | família única e neutra |
| histórico em linhas de caderno, sem moldura | relê-se de cima para baixo, na ordem do tempo | linha do tempo com ícones |

Três provas de que o conceito trabalha: ele proíbe alguma coisa; duas pessoas chegariam a telas parecidas lendo a frase; e
ele muda se a cena mudar. "Moderno, limpo e acolhedor" falha nas três.

## Três direções

Divergem em três destes eixos ou mais. A cor sozinha não conta como direção.

| Eixo | De um lado | Do outro |
|---|---|---|
| o que ocupa o lugar principal | um item por vez | a lista inteira, ou o mapa, ou o dia |
| fundo | claro | escuro, ou a própria cor |
| papel da cor | só na ação | na área, ou no dado |
| letra | neutra | com sotaque do assunto |
| densidade | 8 linhas por tela | 25 linhas por tela |
| forma | canto reto, filete | cheio, arredondado, sem linha |

Para o mesmo apiário. É a resposta daquela cena, não um molde: se as suas três também saíram um item enorme, um texto corrido
e uma lista, volte à pergunta que a sua cena faz. Os nomes também saem do seu assunto.

| | A. Tampa de caixa | B. Caderno de campo | C. Lista conhecida |
|---|---|---|---|
| centro da tela | uma caixa, número enorme | o dia, em anotações seguidas | todas as caixas, com busca |
| serve melhor a | quem está com a mão na caixa | quem relê e planeja em casa | quem tem 200 caixas |
| risco | ruim para comparar | lento para achar uma caixa | parece qualquer outro app |

- A **C** é o convencional bem feito. Existe para a pessoa ver quanto a diferença vale, e às vezes ela ganha com razão.
- Todas com o mesmo conteúdo, os mesmos estados e o mesmo cuidado. Senão a escolha é pelo acabamento.
- Nome que a pessoa consiga dizer em voz alta e uma frase sem termo de design. "Para achar a caixa de longe", não
  "hierarquia tipográfica expressiva".
- Recomende uma e diga por que, com a cena. Diga também o que se perde nela.

## Papel da cor

Escolha o papel antes do tom.

| Papel | Como é | Serve para | Cuidado |
|---|---|---|---|
| contida | neutros e uma cor, na ação e no estado | operar o dia inteiro; é o padrão | a cor escapa para título e enfeite, e a ação some |
| dado | as cores são categorias do assunto | escala, mapa, agenda, turno | a ação fica neutra; toda cor vem com letra ou palavra |
| área | uma cor cobre de um terço a metade da tela | marca forte, convite, abertura | texto sobre ela: meça; estado de erro precisa se distinguir |
| imersa | a tela inteira é a cor | um momento curto: check-in, resultado | cansa em uso longo |

O tom sai de algo que existe na cena: a tinta do carimbo, o uniforme, a placa. Diga de onde. Se o motivo é "passa
confiança", ainda não há motivo.

## Letra

Famílias livres (OFL), com acentos do português, no pacote `@fontsource-variable/<nome>`. São pontos de partida: escolha
pela voz e confira no texto real.

| Voz | Candidatas | Não use quando |
|---|---|---|
| ferramenta, sem sotaque | a do sistema; `public-sans`, `hanken-grotesk` | a página precisa de caráter |
| leitura longa | `literata`, `source-serif-4` | tabela e botão |
| jornal, notícia | `schibsted-grotesk` | número muito alinhado, sem antes testar |
| placa, estêncil, número enorme | `big-shoulders`, `archivo` (na largura estreita) | texto corrido |
| popular, conversa | `bricolage-grotesque`, `figtree` | documento sério |
| baixa visão | `atkinson-hyperlegible-next` | a marca pede outra voz e o público enxerga bem |
| código e medida | `jetbrains-mono`, `martian-mono` | rótulo, para parecer técnico |

- Inter, Space Grotesk, Playfair, Fraunces, DM Sans, Outfit, Plus Jakarta e Instrument saem no automático. Podem ficar, com um
  motivo que não seja o costume.
- Duas famílias no máximo, com trabalhos diferentes. Duas sem serifa parecidas parecem erro. Uma só, com pesos distantes
  (400 e 700), já separa título de texto.
- Teste antes de fechar: `ÁÉÍÓÚ ÃÕ Ç`, `Il1 O0 rn m`, `R$ 1.284.930,00`, o título mais comprido do produto e o menor
  tamanho que vai existir. Número em coluna pede `font-variant-numeric: tabular-nums`: veja se a letra tem.
- Tamanhos saltam: 14, 16, 20, 32. Passos vizinhos (14, 15, 16) não separam nada.
- Altura de linha: 1,4 a 1,6 no corpo; 1,1 a 1,25 no título. Título com acento a 1,0 encosta na linha de cima.
- Fontshare: a licença gratuita permite usar no app, e proíbe cortar o arquivo, converter e oferecer a letra a terceiros.

## Composição

A forma vem da relação entre as coisas. Cartão é uma resposta entre várias.

| O que a pessoa faz com o conteúdo | Forma |
|---|---|
| compara os mesmos dados de muitos | tabela ou linhas com colunas fixas |
| escolhe um entre poucos, por mais de um motivo | cartões, um maior se há recomendado |
| segue uma ordem | coluna com posição marcada; o passo atual cheio, os outros recolhidos |
| procura no tempo | eixo de verdade, com distância proporcional |
| procura no espaço | mapa, planta, quadro |
| responde uma pergunta | a resposta grande, e as razões abaixo |
| trabalha num objeto (texto, imagem, peça) | o objeto no centro, ferramentas na borda |
| conversa | coluna estreita, entrada fixa embaixo |

- **Assinatura**: um elemento, um só, que ninguém mais teria, e que faz trabalho. O número da tampa, a coluna cheia do
  turno atual, o eixo de maré atrás da agenda do porto. Se ela pode sair sem perda, é enfeite.
- **Ousadia num lugar.** Se o número grita, o resto fala baixo: letra do sistema, sem cor, sem moldura.
- **Espaço agrupa.** O vão dentro do grupo é metade do vão entre grupos, ou menos. Só depois disso, linha; só depois,
  caixa.
- **Forma tem regra.** Canto reto, um raio, ou cheio: escreva qual vai em quê. Tudo com o mesmo raio não é regra.

## Imagem

| Fonte | Use quando | Cuidado |
|---|---|---|
| material da pessoa | sempre que houver | peça o arquivo original |
| captura do produto | página de venda | com dado plausível, sem nome real |
| Openverse, filtro `license_type=commercial,modification` | foto de coisa específica | confira a licença na origem e guarde o crédito |
| Unsplash | ambiente, textura | não apresente como se fosse o lugar ou o produto da pessoa |
| desenho em SVG | esquema, mapa, medida | só o que explica; mascote feito em SVG quase sempre sai mal |

Sem imagem boa, a página se resolve com letra e dado. Mancha colorida e forma flutuando ocupam o lugar e não dizem nada.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| cor do assunto óbvio (verde para planta, mel para abelha) | a cor de um material menos esperado da cena | os três concorrentes usam a mesma |
| fugir do óbvio para o segundo óbvio | refazer pela referência fora da tela | dá para adivinhar por "app de X que não quer parecer app de X" |
| escuro porque é técnico | a luz da cena decide | a pessoa usa ao meio-dia |
| motivo escrito depois da tela | o motivo entra antes; o que não tem, sai | todos os motivos dizem "transmite" ou "remete" |
| textura do objeto antigo (papel, madeira, costura) | a regra do objeto: ordem, tamanho, cor com sentido | tirada a textura, não sobra nada dele |
| identidade nova para uma tela nova | a que existe | a captura da vizinha não combina |

## Como conferir

- **Troca de marca:** ponha o nome de um concorrente. O que ficou errado na tela? Nada: volte ao conceito.
- **Cinco palavras:** quem vê só a captura descreveria algo perto da cena? Quando a decisão for cara, sugira à pessoa
  mostrar a imagem a alguém que não conhece o projeto e anotar as palavras.
- **Corrente:** cubra a coluna "de onde veio". Se a decisão continuaria igual em outro produto, ela não veio da cena.
- **Eixos:** escreva os seis valores de cada direção lado a lado. Menos de três diferentes entre duas delas: refaça uma.

Conferido em 25/12/2026.
