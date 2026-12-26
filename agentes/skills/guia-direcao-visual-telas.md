---
name: guia-direcao-visual-telas
description: Como montar as direções e as telas de referência em HTML, servir, capturar, criticar, mostrar para a pessoa escolher e registrar no plano. Carregue antes de criar arquivo em artefatos/.
---
# Telas de referência

Cobre os arquivos, a fonte e o ícone sem rede, a captura, a crítica, a pergunta à pessoa e o registro. Não cobre a escolha
do visual, que é do `guia-direcao-visual`, nem valores de cor e contraste, do `guia-design-system-cores`.

## Que arquivos

| Momento | Pasta | O que tem |
|---|---|---|
| escolher | `artefatos/direcoes/` | `index.html` (as três lado a lado), `a.html`, `b.html`, `c.html`, um CSS para cada, `conteudo.js` |
| detalhar a escolhida | `artefatos/telas/` | `tema.css`, uma página por tela, `estados.html` |
| peça só | `artefatos/<assunto>/` | uma página com a peça no lugar em que ela vai viver |

Se o projeto abre `artefatos/index.html`, ponha ali um atalho para a página do momento.

- `tema.css` e o CSS de cada direção começam com um bloco `:root` só de variáveis, com os nomes de papel do
  `guia-design-system-cores`. Quem cria os tokens copia esse bloco. Nas páginas, toda cor é `var(--...)`.
- A pessoa abre o arquivo com dois cliques, e assim o navegador recusa `type="module"` e `fetch`. Use `<script src>` comum, e
  caminhos relativos.
- HTML e CSS puros. A tela de referência é para olhar e copiar valores, não para virar código do app.
- Uma marcação para cada direção. Trocar só o CSS prende as três à mesma composição.

## O conteúdo primeiro

O mesmo `conteudo.js` alimenta as três. Escreva-o antes de desenhar, porque o dado decide a forma.

```js
window.conteudo = {
  titulo: "Apiário da Serra",
  itens: [
    { caixa: "07", rainha: 2023, visita: "há 34 dias", aviso: "Rainha não vista na última visita" },
    { caixa: "12", rainha: 2024, visita: "há 12 dias", aviso: "" },
  ],
};
const q = new URLSearchParams(location.search), raiz = document.documentElement;
if (q.has("cinza")) raiz.style.filter = "grayscale(1)";
if (q.has("longe")) raiz.style.filter = "blur(6px)";
if (q.get("estado") === "vazio") window.conteudo.itens = [];
```

- Frases, nomes e estados vêm de `plano/ux.md`. Frase que falta: escreva a mais curta que serve,
  só na tela de referência, e ponha em `pendente`. Se o pedido proíbe mexer nos textos, deixe sem ela e diga.
- Dado com cara de verdade e desigual: um nome curto e um de 60 letras, o maior número que o produto tem, um item
  atrasado, um sem foto. Três itens perfeitos escondem o problema.
- Nada de número de venda, depoimento ou cliente inventado. Dado de exemplo leva a palavra "exemplo" na página.

## Página para comparar

```html
<!doctype html>
<html lang="pt-BR">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Três direções</title>
<style>
  body { margin: 24px; font: 16px/1.5 system-ui; color: #1a1a1a; background: #fff }
  main { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)); gap: 24px }
  .janela { aspect-ratio: 16 / 10; overflow: hidden; border: 1px solid #767676 }
  iframe { width: 1440px; height: 900px; border: 0; transform-origin: 0 0 }
</style>
<h1>Qual destas parece o seu produto?</h1>
<main>
  <section><h2>A. (nome tirado do assunto)</h2><p>(o que se vê e para que serve melhor, sem termo de design)</p>
    <div class="janela"><iframe src="a.html" title="Direção A"></iframe></div>
    <p><a href="a.html">Abrir em tamanho real</a></p></section>
  <!-- B e C iguais, com o nome e a frase de cada uma -->
</main>
<script>
  const ajustar = () => document.querySelectorAll("iframe").forEach((f) => (f.style.scale = f.parentElement.clientWidth / 1440));
  addEventListener("resize", ajustar); ajustar();
</script>
```

A moldura fica neutra, com a letra do sistema: ela não pode parecer uma das direções. Se o produto é de celular, troque 1440 e
900 por 390 e 844, e a proporção por `390 / 844`.

A pessoa também abre a página pelo chat do Armes, num arquivo só de até 2 MB: as três entram embutidas nesta, com fontes e
imagens, e o link abre cada uma por cima. O quadro só aceita página da mesma pasta, e sem `?` no endereço.

## Fonte e ícone sem rede

**Fonte.** O que carrega da internet pode faltar na captura e no computador da pessoa. Traga o arquivo para a pasta. O comando
baixa um pacote e abre pedido de permissão:

```bash
mkdir -p .scratch/fontes && npm pack @fontsource-variable/public-sans --pack-destination .scratch/fontes
tar -xzf .scratch/fontes/*public-sans*.tgz -C .scratch/fontes
ls .scratch/fontes/package/files | grep latin          # veja o nome certo do arquivo
```
Copie para `artefatos/fontes/` o arquivo `latin` do eixo `wght`, que cobre o português, e o `LICENSE` com o nome da fonte
(`LICENSE-public-sans`). Todo pacote se extrai em `package/`: copie antes de extrair o próximo. Para variar a largura
(`archivo`), o arquivo é o `latin-standard`, com `font-stretch: 62% 125%` no `@font-face`. No CSS:
```css
@font-face { font-family: "Public Sans Variable"; font-weight: 100 900; font-display: swap;
  src: url("../fontes/public-sans-latin-wght-normal.woff2") format("woff2") }
```
Use o nome terminado em `Variable`, o mesmo que o CSS do pacote declara no app. Nome que não bate com o `@font-face` cai na
reserva sem avisar: na captura, compare o `R`, o `a` e o `g` com o desenho esperado. Pessoa recusou a rede: use a letra do sistema e diga em `nao_conferido` que a escolhida não foi vista.

**Ícone.** Cole o SVG na página. `lucide-static` traz um arquivo por ícone em `icons/`: busque com `npm pack`, como a fonte.
Os nomes são os mesmos do `lucide-react`. Escreva o nome do ícone num `data-icone`, para quem constrói achar o mesmo. Desenhe à mão só o que a família não tem.

## Servir e capturar

`capturar_tela` só abre endereço. Se o projeto já serve `artefatos/`, use o comando dele. Se não, grave pelo `bash` em
`.scratch/servir.mjs`:

```js
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
const raiz = resolve(process.argv[2] ?? "artefatos"), porta = +(process.argv[3] ?? 4555);
const tipos = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".png": "image/png", ".jpg": "image/jpeg" };
createServer(async (q, r) => {
  let c = decodeURIComponent(new URL(q.url, "http://x").pathname);
  if (c.endsWith("/")) c += "index.html";
  const f = join(raiz, c), texto = /\.(html|css|js)$/.test(f) ? "; charset=utf-8" : "";
  try {
    if (!f.startsWith(raiz + sep)) throw 0;
    const corpo = await readFile(f);
    r.writeHead(200, { "content-type": (tipos[extname(f)] ?? "text/plain") + texto, "cache-control": "no-store" }).end(corpo);
  } catch { r.writeHead(404).end("não achei " + c); }
}).listen(porta, "127.0.0.1", () => console.log(`http://localhost:${porta}/`));
```

Rode `node .scratch/servir.mjs artefatos 4555` em segundo plano e pare com `processo` no fim. Capture cada direção sozinha, em
`desktop` e `celular`; a página de comparar serve para a pessoa, e nela o detalhe some.

## Criticar

Nesta ordem, com a imagem aberta. Escreva a resposta antes de mexer.

1. **O que se vê primeiro** é o que a cena procura? Abra com `?longe`: a mancha mais forte tem de ser essa coisa.
2. **A ordem sobrevive em `?cinza`?** Se dois níveis viram um, a cor fazia o trabalho do tamanho.
3. **O que saiu no automático?** Aponte três coisas que você não decidiu: um raio, uma sombra, um ícone. Decida ou tire.
4. **O que sobra?** Tire uma linha, uma caixa e um texto. Se a tela melhorou, continue tirando.
5. **O que está torto:** bordas que diferem 1 a 3 px, linha de base desencontrada, ícone fora do centro óptico.
6. **O pior dado** coube? O nome de 60 letras não empurra a ação.
7. **As três estão no mesmo nível?** A que você não gosta costuma ter menos cuidado. Iguale antes de mostrar.

Fraco: "Melhorei o respiro e a hierarquia." Bom: "Em A, o aviso de rainha disputava com o número: os dois em peso 700. O aviso foi
para 400, com um ponto antes; em `?longe`, só o número aparece."

## A pergunta à pessoa

- Fraca: "Qual você prefere, A, B ou C?"
- Boa: "Qual destas ajuda mais quem está com a mão na caixa? Recomendo a A, porque o número se lê de longe. Com ela, comparar
  caixas fica para outra tela. Dá para pedir partes: por exemplo, a A com o histórico da B."

Diga o caminho do arquivo e onde estão as imagens. Se ela escolher uma mistura, recomponha e mostre de novo: isso é outra tela.

## As três telas do detalhe

| Tela | Prova | Olhe |
|---|---|---|
| a mais usada | que o conceito serve ao trabalho | tempo até achar a ação |
| a mais cheia | que a letra e o espaço aguentam | 30 linhas, valores grandes, celular |
| em mau estado | que o tom continua no vazio e no erro | a saída está à vista? |

`estados.html` junta as peças: botão nos três pesos, campo, seleção, linha de lista, aviso, diálogo, cada um em normal, foco,
pressionado, desabilitado, erro e carregando. Desenhe o estado parado com uma classe (`.foco`), porque a captura não passa o
mouse. Tema escuro só se a cena pede ou a pessoa pediu: são o dobro de pares para medir.

## Registrar em `plano/front-end.md`

Quem lê não viu a conversa e vai copiar os valores. Decisão sem valor volta como pergunta.

| Seção do modelo | Fraco | Bom |
|---|---|---|
| Direção escolhida | "Moderno e acolhedor" | "Tampa de caixa: número de 96 px, sol, luva. Recusa amarelo-mel e cartão" |
| Cores | "Primária: preto" | "`primary` oklch(0.2 0.02 60), só na ação principal; sobre ela, `primary-foreground`, 17,3:1" |
| Tipografia | "Public Sans e Big Shoulders" | "número: Big Shoulders 700, 96/96; corpo: a do sistema 400, 18/27; OFL, arquivos em `artefatos/fontes`" |
| Espaço e forma | "Espaçamento generoso" | "4, 8, 16, 24, 48; 8 dentro do grupo, 24 entre grupos; canto reto, menos no ponto da rainha" |
| Componentes | "Botões grandes" | "ação principal: 64 de altura, largura toda no celular; uma por tela" |
| Restrições globais | "Manter consistência" | "as cores da rainha nunca marcam ação nem erro" |

- **Referências:** o que se levou e o que se recusou, com endereço e licença do que entrou (fonte, foto).
- **Decisões que a pessoa tomou** ficam nas palavras dela. As que você supôs vão em Pendências, com "a validar".
- **Telas que você não desenhou:** uma linha para cada, com a tela de que ela herda e a diferença.
- **Tarefas de implementação:** tokens primeiro, peças depois, telas por último. Cada uma aponta o HTML que a mostra.
- Projeto que já tem `DESIGN.md` na raiz: ele vale. Não grave nele; escreva em `pendente` o que devia mudar ali.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| `<script type="module">` ou `fetch("dados.json")` | script comum com `window.conteudo` | a pessoa abre o arquivo e vê uma página vazia |
| link para Google Fonts | arquivo na pasta | na captura, a letra é outra |
| `100vh` na página dentro da moldura | altura pelo conteúdo | a miniatura corta ou deixa um vazio |
| tela cheia só em 1440 | capturar em `celular` também | rolagem para o lado em 390 |
| ajustar valores na página e esquecer o tema | tudo em `var(--...)` | `grep` por `#[0-9a-f]{3,8}` e `oklch\(` acha cor fora do `:root` |

## Como conferir

1. `grep` de cor crua em `artefatos/telas`, modo `linhas`: só o bloco de variáveis, e SVG com `currentColor`.
2. O script do `guia-design-system-cores` em cada `tema.css`, depois da última gravação, sem linha `FALHA`.
3. Uma captura em `desktop` e outra em `celular` de cada tela, abertas. Erros da captura: nenhum arquivo que não achou.
4. Leia o plano com o HTML do lado: cada valor escrito é o que está no CSS, e cada frase se vê na imagem.

Conferido em 25/12/2026.
