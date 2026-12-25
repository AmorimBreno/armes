---
name: guia-revisao-ux
description: Como colher e julgar as frases de uma interface, roteiro de teclado e leitor de tela, itens da WCAG 2.2, o que engana quem compra e falsos achados. Carregue antes de revisar texto, formulário ou acessibilidade de uma tela.
---
# Revisão de compreensão, texto e acesso

Cobre se a pessoa entende a tela e consegue operá-la. Não cobre caminho que quebra ou perde dado, que é do
`guia-revisao-fluxo`, nem medida e corte, que são do `guia-revisao-ui`.

## O que perguntar a cada peça

| Na tela há | A pergunta | Defeito que mais aparece |
|---|---|---|
| título ou primeira frase | diz de que coisa se trata e o que se faz aqui? | "Bem-vindo", "Painel", nome do produto e nada mais |
| botão | lido sozinho, diz o que vai acontecer? | "Continuar" que já cobra; "Enviar" que só salva |
| dois botões | qual desfaz e qual segue? | "Cancelar" numa janela que cancela a consulta |
| ícone sem texto | quem nunca viu adivinha? E o nome no código? | três ícones parecidos na linha, sem nome nenhum |
| campo | por que pedir, para que serve, quem precisa responder? | telefone obrigatório que ninguém usa |
| opção já marcada | a favor de quem ela está marcada? | assinatura, seguro ou e-mail de propaganda ligados |
| número ou data | com unidade, período e formato daqui? | "03/04", "12.5", "Total: 1.200" sem dizer de quando |
| erro | o que houve, onde e o que fazer? | "Algo deu errado", "Campo inválido", código do servidor |
| lista vazia | nunca houve, o filtro escondeu, ou falhou? | a mesma frase para os três casos |
| confirmação | nomeia o objeto e o que se perde? | "Tem certeza?" com "Sim" e "Não" |
| depois de salvar | dá para saber que salvou, e onde está agora? | a janela fecha e a lista não mostra o item |
| resposta de uma IA | dá para saber que é IA, corrigir, parar e ver a fonte? | afirmação sem origem, com cara de fato |

## Colher as frases

A maior parte do texto ruim não aparece no caminho normal. Junte tudo em uma lista, com arquivo e linha, e leia fora da
tela. Padrões para `grep`, no modo `linhas`:

- Rótulo escondido e nome de ícone: `(placeholder|aria-label|title|alt)=`
- Avisos e confirmações: `toast|notify|alert\(|confirm\(`
- Erro do servidor que chega à tela, nas rotas e nos esquemas: `message:|erro:|error:|throw new`
- E-mails: `subject|assunto`
- Idioma da página: `lang=`. Se ficou `lang="en"`, o leitor de tela lê o português com voz de inglês.

Com a lista pronta:

- Projeto com arquivo de traduções: leia o arquivo inteiro, e procure frase solta fora dele.
- Mensagem padrão de biblioteca de validação costuma vir em inglês ("Required", "Invalid input"). Provoque cada regra
  uma vez.
- Monte o glossário do que existe: para cada coisa do produto, os nomes que ela recebe em menu, título, botão, aviso,
  erro, e-mail e endereço. Duas palavras na mesma linha são um achado, com todos os lugares.

## Julgar a frase

| Caso | Fraco | Bom |
|---|---|---|
| erro com causa conhecida | "Erro: arquivo inválido." | "Não foi possível importar. O arquivo tem 32 MB, e o limite é 20 MB. Divida o arquivo ou escolha outro." |
| erro sem causa conhecida | "Oops! Algo deu errado." | "Não foi possível salvar agora. O que você escreveu continua aqui. Tente de novo em alguns minutos." |
| vazio de primeiro uso | "Nenhum dado encontrado." | "Você ainda não tem alunos. [Cadastrar aluno]" |
| vazio por filtro | "Nenhum dado encontrado." | "Nenhuma aula em março com a professora Lia. [Limpar filtros]" |
| confirmação | "Tem certeza?" [Sim] [Não] | "Cancelar a consulta de 12/03, às 14h? O horário volta para a agenda." [Cancelar consulta] [Manter consulta] |
| regra de formato | erro depois de enviar | "Só números, sem ponto" abaixo do rótulo, ou aceitar com ponto |
| espera longa | "Aguarde..." | "Importando 1.240 contatos. Pode fechar esta tela: avisamos por e-mail." Só se o aviso existe |

- A frase promete algo ("avisamos por e-mail", "salvo automaticamente")? Ache o código que cumpre. Promessa sem código é
  achado, e dos piores, porque a pessoa age confiando nela.
- "Não foi possível" mais o verbo. "Inválido" sozinho não diz o que mudar. Quem errou não leva a culpa.
- Tratamento por "você", voz ativa, palavra de quem usa. Frase com mais de 20 palavras, releia.
- Maiúscula só no início e em nome próprio. "Salvar Alterações" é regra do inglês.
- Erro de português é achado `menor`, todos juntos num só. Num título ou num preço, `importante`.
- Data, hora e dinheiro no formato daqui: 12/03/2026, 14h30, R$ 1.200,00.

## Formulário

1. Liste os campos e procure cada nome no código que grava e no que lê. Gravado e nunca lido: pergunte por que se pede.
2. Já foi informado antes na mesma tarefa? Deve vir preenchido ou como opção (WCAG 3.3.7, com exceção para segurança).
3. O rótulo some quando se digita? Texto de exemplo dentro do campo não substitui rótulo.
4. Envie vazio, depois com um erro só. O foco vai ao primeiro problema? A frase fica junto do campo? O digitado continua
   lá?
5. Digite como gente digita: CPF com e sem ponto, telefone com +55, espaço no fim do e-mail, nome de uma palavra,
   vírgula no preço. Recusar o que o código podia arrumar é achado.
6. Cole a senha e o código de confirmação. Bloquear a colagem atrapalha quem usa gerenciador de senha (WCAG 3.3.8).
7. O que é opcional está dito? O que é obrigatório também?

## Teclado e leitor de tela

**Com `capturar_tela`.** `{"acao":"tecla","texto":"Tab"}` anda uma peça, e a foto mostra onde está o foco. Para começar
no meio, dê o alvo: `{"acao":"tecla","alvo":"#email","texto":"Tab"}` põe o foco no campo e anda dali. `Shift+Tab`,
`Enter`, `Escape`, `Space` e setas funcionam. São 10 passos por captura.

1. Do topo ao botão principal, só com Tab: a ordem segue a leitura? O foco sempre aparece, e nada fixo o cobre?
2. Abra menu, janela e seletor com Enter ou espaço. O foco entra? Tab fica dentro da janela? Esc fecha? Volta a quem
   abriu?
3. O que só reage ao mouse: `div` com `onClick`, ação que aparece ao passar por cima, arrastar sem outro jeito.
4. Mude algo sem trocar de tela (salvar, filtrar, errar). Se nada recebe o foco, a mudança precisa de `role="status"`,
   ou de `role="alert"` para erro.

**Com o Playwright do projeto**, a tarefa inteira de uma vez. Salve em `.scratch/teclado.mjs`:

```js
import { chromium } from "@playwright/test";
const nav = await chromium.launch(), p = await (await nav.newContext()).newPage();
await p.goto(process.argv[2]);
for (let i = 1; i <= 60; i++) {
  await p.keyboard.press("Tab");
  const linha = await p.evaluate(() => {
    const e = document.activeElement, r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (e === document.body) return "";
    const nome = e.getAttribute("aria-label") || e.labels?.[0]?.innerText || e.innerText || e.title || "SEM NOME?";
    const topo = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return [e.localName, nome.trim().slice(0, 40), s.outlineStyle === "none" && s.boxShadow === "none" && "sem contorno?",
      topo && !e.contains(topo) && !topo.contains(e) && "coberto?"].filter(Boolean).join(" | ");
  });
  if (!linha) break;
  console.log(i, linha);
}
console.log(await p.locator("body").ariaSnapshot());   // papel e nome de cada peça, como o leitor de tela recebe
await nav.close();
```

O "?" pede captura: o foco pode aparecer por borda ou cor de fundo, e o nome pode vir de `aria-labelledby`. Quando a
lista volta ao primeiro, acabou. Se um trecho se repete e o resto da página nunca aparece, é armadilha.

**Varredura**, se o projeto já tem o pacote:
`new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()`, de
`@axe-core/playwright`, com a página criada por `newContext()`. Rode de novo com a janela aberta, com erro e com a lista
vazia. `incomplete` não é aprovado: confira à mão. Num teste do governo britânico, a melhor de dez ferramentas achou 37%
das barreiras.

## Itens de acesso que decidem

| Critério | Passa quando | Onde falha mais |
|---|---|---|
| 1.1.1 imagem | a que informa tem `alt` com a informação; a decorativa, `alt=""` | `alt="imagem"`, nome do arquivo |
| 1.3.1 estrutura | título é `h1` a `h6`, lista é lista, tabela tem `th` | `div` grande e em negrito |
| 1.4.1 cor | o estado se entende em preto e branco | bolinha verde ou vermelha sem palavra |
| 1.4.3 e 1.4.11 contraste, só na acessibilidade inteira | 4,5:1 no texto; 3:1 no texto grande, na borda de campo e no ícone | cinza claro em texto de ajuda |
| 2.5.8 alvo, só na acessibilidade inteira | 24 × 24 px, ou espaço livre em volta | ícones colados na linha da tabela |
| 1.4.4 e 1.4.10 | funciona a 200% e em 320 px de largura, sem rolar para os dois lados | barra fixa que ocupa a tela |
| 2.1.1 e 2.1.2 teclado | tudo se faz com ele, e se sai de tudo | editor, mapa, janela feita à mão |
| 2.2.2 movimento | o que se mexe sozinho por mais de 5 s tem como parar | carrossel, faixa que corre; `prefers-reduced-motion` ignorado |
| 2.4.3, 2.4.7, 2.4.11 foco | na ordem da leitura, visível e não coberto | foco atrás da janela ou do cabeçalho fixo |
| 2.5.3 nome | o nome no código contém o texto que se vê | botão "Comprar" com `aria-label="submit"` |
| 2.5.7 arrastar | há outro jeito, por clique | quadro de tarefas |
| 3.1.1 idioma | `lang="pt-BR"` | `lang="en"` do modelo inicial |
| 3.3.1 e 3.3.3 erro | diz qual campo e como consertar, em texto | só borda vermelha |
| 3.3.8 entrada | dá para colar e usar gerenciador | código de 6 números em caixas separadas, que recusa colagem |
| 4.1.2 papel e estado | aberto, marcado e selecionado estão no código | `aria-expanded` que nunca muda |
| 4.1.3 aviso | anunciado sem roubar o foco | "3 resultados" muda em silêncio |

Cite o número no achado e, junto, quem fica de fora. Critério sem pessoa e sem tarefa vira lista que ninguém conserta.

## O que engana

É `grave` quando a pessoa paga, assina ou expõe algo sem ter percebido.

- O preço cresce no último passo; a renovação só aparece nos termos; o teste grátis pede cartão sem dizer quando cobra.
- Opção paga, propaganda ou perfil público já marcados. Procure `defaultChecked` e `checked` nos formulários.
- Aceitar é um botão, e recusar é um texto apagado, uma segunda tela ou "Não, prefiro pagar mais caro".
- Entrar leva um minuto, e sair pede e-mail, ligação ou motivo obrigatório.
- Contador que recomeça ao recarregar; "restam 2" ou "37 pessoas vendo" que o código sorteia. Procure `Math.random` e
  `setInterval` perto dessas frases.
- Aviso de cookies: a orientação da ANPD pede recusar no primeiro nível, tão visível quanto aceitar, e os opcionais
  desligados.
- Produto que criança ou adolescente tende a usar: a Lei 15.211/2025 pede a configuração mais protetiva por padrão.
  Aponte o que viu e diga em `nao_conferido` que a parte legal precisa de quem é da área.

## Parece defeito e não é

| A suspeita | O que a derruba |
|---|---|
| "falta confirmação" | dá para desfazer, ou a ação é de rotina; confirmar tudo ensina a clicar sem ler |
| "o botão Excluir não faz nada" | `capturar_tela` responde "não" a todo `confirm()` do navegador; leia o que vem depois dele |
| "falta rótulo" | está em `aria-labelledby`, ou num texto só para leitor de tela |
| "o foco não aparece" | a foto saiu depois de clique; `:focus-visible` só aparece com o teclado |
| "termo técnico" | é a palavra do ofício: contador lê "competência", dev lê "branch" |
| "muita coisa na tela" | é ferramenta de uso diário, e quem usa compara os números |
| "deveria ter tour, dica, ajuda" | a tarefa se faz sem; diga em que passo ela para |
| "o nome é diferente" | são duas coisas mesmo: "pedido" do cliente e "nota" do contador |
| "faltam `aria-*`" | o elemento nativo já diz o papel; `aria` a mais atrapalha |
| "a lista não carrega", só na captura | nos erros vem "pedido recusado": ela não alcança API em outra porta local |

## Gravidade

| | Exemplo |
|---|---|
| `grave` | a janela de pagamento não abre nem fecha pelo teclado; o plano anual é cobrado de uma vez, e a tela diz "R$ 29 por mês" |
| `importante` | o erro do CPF não diz qual campo; "Arquivar" num lugar e "Excluir" noutro para a mesma ação |
| `menor` | "Clique aqui" num link que o texto ao lado explica; aviso com o nome antigo do produto |

## Como conferir

- A frase citada no achado é igual à da tela ou à do código, letra por letra.
- A suspeita de compreensão foi vista na captura antes da leitura do código, ou a tela se contradiz.
- O texto proposto cabe no lugar (botão de celular comporta 2 a 4 palavras) e usa o nome que o produto já usa.
- O conserto não criou outro passo. Se criou, diga quanto custa a quem usa todo dia.
- Nome no código e papel certo provam o que o leitor de tela recebe. Só ouvir com um prova que dá para entender.

Conferido em 25/12/2026.
