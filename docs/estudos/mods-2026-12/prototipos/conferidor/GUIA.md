# Como fazer um painel do Armes (o mod descreve, o app desenha)

Escreva **um arquivo**: `mod.js`. Ele diz o que o painel mostra. O Armes desenha com o visual dele: cor, fonte, espaço, animação, claro e escuro já vêm prontos. Não existe HTML nem CSS aqui.

```js
import { painel, coluna, linha, secao, texto, numero, lista, botao, escolha, vazio } from "/kit/armes.js";

painel("painel", ({ dados, estado, mudar, acao }) => {
  if (!dados.projetos.length) return vazio("Nenhum projeto ainda.");
  const quais = estado.quais ?? "todos";
  const itens = dados.projetos.filter((p) => quais === "todos" || p.ativo);
  return coluna([
    escolha([["todos", "Todos"], ["ativos", "Ativos"]], quais, (v) => mudar({ quais: v })),
    secao("Projetos", [numero(itens.length, { formato: "inteiro", tamanho: "grande" }), texto("em andamento agora", { fraco: true })]),
    secao("Por projeto", lista(itens, (p) => linha([texto(p.nome), botao("Abrir", () => acao("projeto.abrir", p.id))], { entre: true, chave: p.id }))),
  ]);
});
```

## O que a função recebe
- `dados`: o que o app entrega (só leitura). Muda sozinho; a função roda de novo.
- `estado` e `mudar({ ... })`: memória do painel enquanto ele está aberto. `mudar` junta os campos e redesenha. Comece com `estado.x ?? padrao`.
- `acao(nome, argumento)`: pede algo ao app.
- `guardar(chave, valor)` e `guardado(chave, padrao)`: memória que continua depois de fechar.
- `aCada(ms, funcao)`: chame durante o desenho para repetir algo; se o próximo desenho não chamar, para. `setInterval` não funciona aqui.

A função é chamada a cada mudança e devolve **a tela inteira**. Não guarde nada em variável solta: use `estado`.

## Peças
| Peça | Opções |
|---|---|
| `secao("Título", [...])` | bloco com fundo e título: agrupe cada assunto numa. `centro` centraliza tudo dentro (use para um número enorme com botões embaixo). Sem título: `secao("", [...])` |
| `coluna([...])`, `linha([...])`, `cartao([...])` | `entre` (empurra para as pontas), `quebra` (passa para a linha de baixo), `centro` (tudo no meio) |
| `lista(itens, (item) => peça)` | dê `{ chave: item.id }` à peça de cada item |
| `titulo("...")`, `texto("...")` | `texto`: `fraco`, `forte`, `cresce` (ocupa o espaço que sobra), `fim` (alinha à direita), `largura` (px) |
| `numero(12.5)` | `formato`: `"dolar"`, `"inteiro"`, `"porcento"` (de 0 a 1), `"decimal"`. Aceita também texto pronto: `numero("25:00")`. `tamanho`: `"enorme"` (o assunto do painel é ele), `"grande"` (o número principal), `"medio"` (padrão), `"texto"` (dentro de lista e tabela) |
| `etiqueta("Feito")` | `tom`: `"certo"`, `"alerta"`, `"erro"`, `"info"` |
| `barra(0.6)` | de 0 a 1 |
| `grafico([{ rotulo, valor }])` | colunas com o valor em cima (até 8 itens); `formato` igual ao de `numero` |
| `botao("Texto", funcao)` | `tom: "principal"`, `desligado`, `dica` |
| `campo(valor, (novo) => ...)` | `rotulo`, `linhas` (2 ou mais vira caixa grande) |
| `escolha([["id", "Texto"], ...], valor, (id) => ...)` | seletor de uma opção |
| `marcar("Texto", ligado, (novo) => ...)` | caixa de marcar |
| `vazio("...")`, `separador()` | aviso de tela sem dados; linha fina |

Não ponha mais de 3 coisas numa `linha` sem `quebra`. As opções vão no último argumento: `texto("oi", { fraco: true, chave: "a" })`. Peça ou opção que não está na tabela dá erro.

**O título do painel e as margens de fora são do app.** Não repita o título. `cartao` é para item de lista; `secao` é para assunto.

## Regras de desenho
1. **Uma coisa domina.** O número ou o conteúdo que responde ao pedido é o maior do painel. O resto é menor. Em lista e tabela, valores ficam no tamanho do texto, alinhados à direita.
2. O tempo anda da esquerda (mais antigo) para a direita (mais novo).
3. A opção escolhida de um seletor aparece marcada.
4. Campo tem de parecer campo: com nome ou texto de exemplo.
5. O painel tem de 360 a 720 px de largura. Sem dados, mostre uma frase útil.
6. Português, frases curtas. Um botão principal no máximo.

## Antes de terminar
Olhe a imagem clara e a escura junto com o pedido e responda para você: o que domina? Qual opção está ativa? Onde se escreve? O tempo anda para a direita? Alguma coisa está desalinhada, esticada ou sobrando? Se alguma resposta incomodar, corrija.
