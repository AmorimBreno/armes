---
name: guia-revisao-ui
description: Da falha vista na captura à causa no CSS, scripts que medem corte, contraste, alvo e peças irmãs, como provocar cada estado e o que a captura engana. Carregue depois da primeira captura de uma tela em revisão.
---
# Revisão da tela pronta

Cobre como medir, achar a causa e derrubar o falso achado. Não cobre como construir, que é do `guia-ui-acabamento`, nem
fluxo e texto, que são do `guia-revisao-fluxo` e do `guia-revisao-ux`.

## Da captura à causa

| Na captura | Causa mais comum | O que procurar | Conserto |
|---|---|---|---|
| a página rola para o lado | filho com largura fixa, `100vw`, grade com `1fr` sem mínimo zero, endereço ou e-mail sem quebra | `w-[`, `min-w-`, `100vw`; o script diz qual peça passa da borda | `minmax(0,1fr)`, `max-width:100%`, `overflow-wrap:anywhere` |
| texto some na borda | `overflow:hidden` no pai, com texto que não quebra | `nowrap`, altura fixa na caixa | deixar quebrar, ou reticências com o texto inteiro ao alcance |
| nome longo empurra o botão | item flexível não encolhe abaixo do conteúdo | falta `min-width:0` na coluna do texto | `min-w-0` no texto, `shrink-0` no botão |
| barra fixa cobre o fim da lista | falta recuo do tamanho da barra | `fixed`, `sticky` sem espaço no conteúdo | recuo igual à altura da barra |
| menu cortado dentro do cartão | o cartão esconde o que sai dele | `overflow-hidden` num ancestral | abrir o menu fora do cartão, no fim do `body` |
| janela atrás de outra peça | camada nova criada por `transform`, `filter` ou `opacity` no pai | `z-index` alto que não resolve | tirar a peça de dentro do pai |
| botões desalinhados em cartões irmãos | texto de tamanho diferente acima deles | cartão sem coluna flexível | `flex-col` no cartão e `mt-auto` no botão |
| ícone fora do meio do texto | `svg` na linha de base | ícone solto dentro do texto | `inline-flex items-center` |
| coluna de números dança | números de largura variável, à esquerda | falta `tabular-nums` | à direita, com `tabular-nums` |
| foto esticada | largura e altura fixas | falta `object-fit` | `object-cover` ou proporção fixa |
| cor que não acompanha o tema | valor fixo no lugar do token | `#`, `text-gray-`, `bg-white` no componente | o token de mesmo papel |
| espaço quase igual ao da vizinha | margem escrita à mão | `[13px]`, `mt-[` | o degrau da escala do projeto |

Ache o arquivo pelo texto da tela, com `grep`. Texto que vem do banco não está no código: procure o rótulo ao lado dele.

## Medir

`analisar_imagem` lê o arquivo que `capturar_tela` guardou em `.scratch/capturas/`: margens, faixas e contraste da
imagem. Serve para suspeitar. Para provar, o Playwright do projeto lê o valor que o navegador usou. Salve em
`.scratch/medir.mjs` e rode `node .scratch/medir.mjs http://localhost:4310/planos`.

```js
import { chromium } from "@playwright/test";
const nav = await chromium.launch();
for (const width of [390, 1440]) {
  const p = await (await nav.newContext({ viewport: { width, height: 900 } })).newPage();
  await p.goto(process.argv[2]);
  await p.evaluate(() => document.fonts.ready);
  console.log(width, await p.evaluate(formas), await p.evaluate(contrastes));
}
await nav.close();

function formas() {
  const r = { sobra: document.documentElement.scrollWidth - innerWidth, passam: [], cortados: [], pequenos: [] };
  for (const e of document.querySelectorAll("body *")) {
    const c = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (c.width < 2 || c.height < 2 || s.visibility === "hidden") continue;
    const nome = `${e.localName} "${(e.innerText || e.getAttribute("aria-label") || "").trim().slice(0, 30)}"`;
    if (c.right > innerWidth + 1) r.passam.push(`${nome} vai até ${Math.round(c.right)}`);
    if (e.innerText && /hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1)
      r.cortados.push(`${nome} pede ${e.scrollWidth}, tem ${e.clientWidth}, ${s.textOverflow}`);
    if (e.matches("a,button,input,select,textarea,[role=button],[role=tab]") && Math.min(c.width, c.height) < 24)
      r.pequenos.push(`${nome} ${Math.round(c.width)} × ${Math.round(c.height)}`);
  }
  return r;
}
```

`sobra` maior que 0 é rolagem lateral, e quem vai mais longe em `passam` aponta a causa. Peça dentro de área que rola de
propósito também entra em `passam`, e não é achado. `ellipsis` em `cortados` é corte
decidido: só é achado se o texto inteiro não aparece em lugar nenhum. `pequenos` traz link no meio de frase, que é
exceção.

```js
function contrastes() {   // no mesmo arquivo
  const px = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const cor = (c) => { px.clearRect(0, 0, 1, 1); px.fillStyle = c; px.fillRect(0, 0, 1, 1); return [...px.getImageData(0, 0, 1, 1).data]; };
  const luz = (c) => [0.2126, 0.7152, 0.0722].reduce((t, peso, i) => { const v = c[i] / 255; return t + peso * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
  const fundo = (e) => { for (; e; e = e.parentElement) { const s = getComputedStyle(e), c = cor(s.backgroundColor); if (s.backgroundImage !== "none" || (c[3] > 0 && c[3] < 255)) return null; if (c[3]) return c; } return [255, 255, 255]; };
  const lista = new Set();
  for (const e of document.querySelectorAll("body *")) {
    const s = getComputedStyle(e), texto = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("").trim();
    if (!texto || e.getBoundingClientRect().width < 2 || s.visibility === "hidden") continue;
    const f = cor(s.color), b = fundo(e), px1 = parseFloat(s.fontSize), min = px1 >= 24 || (px1 >= 18.66 && s.fontWeight >= 700) ? 3 : 4.5;
    if (!b || f[3] < 255) { lista.add(`à mão: "${texto.slice(0, 30)}"`); continue; }
    const [x, y] = [luz(f), luz(b)].sort((m, n) => n - m), razao = (x + 0.05) / (y + 0.05);
    if (razao < min) lista.add(`${razao.toFixed(2)} (pede ${min}): "${texto.slice(0, 30)}" ${s.color} em ${px1}px`);
  }
  return [...lista];
}
```

"À mão" é texto sobre foto, degradê ou cor com transparência: meça o ponto mais desfavorável na captura. Controle
desabilitado, logotipo e enfeite não têm mínimo de contraste.

**Peças irmãs.** Troque o seletor e procure a linha diferente das outras:

```js
const irmas = (sel) => [...document.querySelectorAll(sel)].map((e) => { const s = getComputedStyle(e);
  return [e.innerText.trim().slice(0, 20), Math.round(e.getBoundingClientRect().height), s.padding, s.borderRadius,
    s.borderColor, `${s.fontSize}/${s.lineHeight}`, s.fontWeight].join(" · "); });
console.log((await p.evaluate(irmas, "main button")).join("\n"));
```

**Sem Playwright.** `capturar_tela` já prova três coisas: clicar numa peça coberta falha e diz o que está por cima; a
resposta traz a altura da página; e a foto de 390 px com corte à direita mostra a sobra. Contraste, pela cor do token e
pela conta.

## Provocar os estados

| Estado | Com `passos` | Com o Playwright |
|---|---|---|
| campo inválido | clicar em enviar com o formulário vazio | igual |
| texto longo, número grande | `digitar` 60 letras e 7 dígitos, e salvar no banco de teste | `r.fulfill({ json: [...] })` |
| vazio | buscar por `zzzz`; banco de teste sem linhas | `r.fulfill({ json: [] })` |
| erro | endereço de item que não existe | `r.fulfill({ status: 500, body: "{}" })` |
| carregando | sai na foto quando a resposta demora mais de 1 s | `page.route("**/api/itens*", () => {})`, que nunca responde |
| foco | `tecla` Tab | igual |
| mouse por cima | `clicar` deixa o ponteiro sobre a peça, já clicada | `locator.hover()` |
| janela ou menu aberto | clicar em quem abre | igual |
| tema escuro | `tema` na chamada, ou o botão do app | `newContext({ colorScheme: "dark" })` |

`page.route("**/api/itens*", (r) => ...)` só alcança o que o navegador pede. Página montada no servidor busca o dado
antes de chegar ali: use o banco de teste. Estado que ninguém conseguiu abrir se lê no código e vai em `nao_conferido`.

## A captura engana

| O que se vê | O que é |
|---|---|
| cabeçalho repetido ao longo da página | `pagina_inteira` rola e fotografa em partes; o que é fixo sai em todas |
| faixa repetida no fim | a última parte encosta no fim e repete um pedaço da anterior |
| seção apagada ou fora do lugar | animação de entrada no meio; capture de novo com `rolar` até ela e `esperar` 1.500 ms |
| esqueleto ou lista vazia onde havia dado | a foto sai menos de 1 s depois de a página abrir; use `esperar` com um texto que só vem com o dado |
| bloco vazio no lugar da foto | carregamento tardio, ou foto do banco que não existe na cópia de teste |
| botão com outra cor depois de um passo | ponteiro em cima ou foco do clique |
| página que acaba antes | são até 6 partes; a resposta diz a altura real |
| "pedido recusado" nos erros, com imagem ou lista faltando | a captura não alcança outra porta local, como uma API separada, nem `http:` de fora |
| `pagina_inteira` com uma tela só, e há mais conteúdo | quem rola é um painel, não a página: use o passo `rolar` |
| tema que você não pediu | sem `tema` na chamada, vale o desta máquina |
| peça que só aparece com o mouse, na foto de celular | a captura de celular muda a largura, e não simula toque |
| linha de 1 px falhada, letra serrilhada | a imagem reduzida que você recebe, não a tela |
| letra diferente da combinada | a fonte não chegou a tempo, ou não está no projeto: veja os erros da resposta |

## Parece defeito e não é

| A suspeita | O que a derruba |
|---|---|
| "cor fora do padrão" | é o token de estado (sucesso, alerta), usado igual na vizinha |
| "espaço demais" | a tela vizinha tem o mesmo |
| "alinhamento torto" por 1 px | ícone deslocado de propósito para parecer centrado |
| "desigual" entre dois cartões | um é o destaque, e o plano diz isso |
| "visual genérico" | é o que o plano pediu; só é achado se foge do combinado |
| "botão que não leva a lugar nenhum" (`href="#"`) | ninguém disse ainda o destino: uma linha em `nao_conferido` |
| "tablet quebrado" | o projeto só promete computador e celular, e em 768 nada é cortado |

## Gravidade

| | Exemplo |
|---|---|
| `grave` | o botão de pagar fica atrás da barra fixa no celular; preço cortado; mensagem de erro com contraste 1,8 |
| `importante` | rolagem lateral de 12 px; nome longo que esconde a data; texto de ajuda com contraste 3,9 |
| `menor` | um botão com 38 px ao lado de outro com 40; raio 8 num cartão e 12 no irmão |

## Como conferir

- A medida veio do navegador ou do código, com a página já parada e a fonte carregada.
- A captura do achado é do tamanho e do estado que `como_reproduzir` descreve.
- O estilo apontado é o que vence: outra regra, o tema ou uma classe depois dela pode mudar o valor.
- O conserto foi pensado nas outras telas que usam a mesma peça. Liste-as com `grep`.

Conferido em 25/12/2026.
