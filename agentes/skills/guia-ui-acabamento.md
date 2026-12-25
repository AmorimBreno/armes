---
name: guia-ui-acabamento
description: "Estados, receitas de acabamento, celular, tema escuro, padrões que parecem gerados e como conferir a tela em captura. Carregue antes de dar acabamento a uma tela e antes de capturar."
---
# Acabamento de interface

Cobre o que se faz com a estrutura pronta: estados, detalhe, celular, escuro e conferência. Não cobre escolha de peça, que é
do `guia-ui`, nem coreografia, do `guia-animacao-codigo`. Os trechos usam Tailwind 4 e tokens com os nomes do shadcn; em
outro projeto, use a mesma ideia com os nomes dele.

## Página de estados

`capturar_tela` só abre endereço. Para ver erro, vazio e nome comprido sem forçar o servidor, monte uma página que mostra o
componente uma vez em cada estado, com dados escritos ali.

- Se o projeto tem Storybook ou uma vitrine, escreva a história lá.
- Vite: `src/estados/index.html` com `<script type="module" src="./estados.tsx">`. Abre em `/src/estados/index.html` no
  servidor de desenvolvimento e não entra no build.
- Next: `app/estados/page.tsx`, com `notFound()` na primeira linha quando `process.env.NODE_ENV === "production"`.
- No fim, a página que não entra na publicação fica, e o endereço dela vai na entrega: quem confere abre os mesmos estados.
  A que entra, apague, e rode os tipos depois.

| Estado | O que a tela mostra | Erro comum |
|---|---|---|
| vazio de primeiro uso | o que vai aparecer ali e o botão que cria o primeiro | cabeçalho de tabela sem linhas |
| busca ou filtro sem resultado | o que foi procurado e "Limpar filtros" | o mesmo texto do primeiro uso |
| carregando | esqueleto na forma do conteúdo, só depois de uns 200 ms | giratório no meio da tela, ou piscada |
| atualizando com dado na tela | o dado antigo continua, com sinal discreto | voltar para o esqueleto |
| erro da área | o que falhou e "Tentar de novo"; o resto da tela funciona | tela inteira trocada por erro |
| erro de campo | texto junto do campo, com o conserto; foco no primeiro | só borda vermelha, ou aviso que some |
| enviando | mesma largura, mesmo lugar, clique sem efeito | botão que encolhe |
| sem permissão | por que não pode e quem libera | botão que some sem explicação, ou que falha |
| texto longo e número grande | corta ou quebra onde foi decidido, e o valor inteiro se alcança | coluna que empurra o botão para fora |

## Receitas

**Botão que envia** (Base UI). Os dois rótulos na mesma célula seguram a largura, e o foco não se perde.
```tsx
<Button type="submit" disabled={enviando} focusableWhenDisabled aria-labelledby={id}>
  <span id={id} className="grid *:[grid-area:1/1]">
    <span className={cn(enviando && "invisible")}>Salvar alterações</span>
    <span className={cn("flex items-center justify-center gap-2", !enviando && "invisible")}>
      <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />Salvando…
    </span>
  </span>
</Button>
```
`id` vem de `useId()`. Em Radix ou botão comum, use `aria-disabled={enviando}` no lugar das duas primeiras props e saia do
`onSubmit` quando já houver envio. Dê ao estado ocupado uma aparência própria: ele não é "proibido", é "espere".

**Linha com nome comprido.** Quem corta é o texto, e quem deixa cortar é a coluna com `min-w-0`.
```tsx
<li className="flex items-center gap-3 py-2">
  <div className="min-w-0 flex-1">
    <p className="truncate font-medium">{nome}</p>
    <p className="truncate text-sm text-muted-foreground">{email}</p>
  </div>
  <span className="shrink-0 text-right tabular-nums">{brl.format(valor)}</span>
</li>
```
`brl` é `new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })`, criado fora do componente. O nome inteiro
aparece na tela do item, não só em `title`, que não existe no toque.

**Esqueleto que não salta.** Cada barra mora numa caixa com a altura de linha do texto: `text-base` tem 24 px, `text-sm` tem 20.
```tsx
<li aria-hidden className="flex items-center gap-3 py-2">
  <div className="min-w-0 flex-1">
    <div className="flex h-6 items-center"><div className="h-3 w-2/5 rounded bg-muted" /></div>
    <div className="flex h-5 items-center"><div className="h-2.5 w-3/5 rounded bg-muted" /></div>
  </div>
</li>
```
Ponha `aria-busy="true"` na região e um texto "Carregando faturas" com `role="status"` e `sr-only`.

**Campo com ajuda e erro.** Rótulo sempre visível, dica antes do campo, erro depois.
```tsx
<label htmlFor="email">E-mail da nota</label>
<p id="email-dica">Uma cópia de cada nota vai para este endereço.</p>
<input id="email" type="email" autoComplete="email" aria-invalid={!!erro}
  aria-describedby={erro ? "email-dica email-erro" : "email-dica"} />
{erro && <p id="email-erro">{erro}</p>}
```

**Alvo maior que o ícone.** O desenho tem 24 px e o clique tem 44: `relative size-6 after:absolute after:-inset-2.5`. Dois
alvos assim não podem se sobrepor: deixe 20 px entre eles.

**Canto dentro de canto.** Raio de fora = raio de dentro + espaço entre os dois. Fora `rounded-2xl p-2` (16 e 8), dentro
`rounded-lg` (8). Confira o valor do token, porque o projeto pode ter mudado a escala. Com mais de 24 px de espaço, a conta
deixa de importar.

**Alinhamento que o olho pede.** Ícone de tocar vai 1 a 2 px para a direita. Botão com ícone na ponta tem uns 2 px a menos de
recuo desse lado. Números em coluna, à direita, com o cabeçalho também à direita.

**Foco.** `outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring`. Dentro de lista ou tabela, use recuo negativo
para o contorno não ser cortado. No Tailwind 4, `outline-none` tira o contorno de verdade: só com outro no lugar.

## Medidas de partida

Valem quando o projeto não tem as dele. Um nível de densidade por produto.

| | Compacto, uso o dia inteiro | Normal | Folgado, uso raro ou leitura |
|---|---|---|---|
| altura de botão e campo | 28 | 32 a 36 | 40 |
| texto da interface | 12 a 13 | 14 | 16 |
| linha de tabela | 32 | 40 | 48 |
| espaço entre grupos | 12 a 16 | 24 | 32 a 48 |

- Espaço dentro do grupo menor que o espaço entre grupos, na razão de 1 para 2 ou mais. É isso que dispensa a caixa.
- Até 4 tamanhos de texto e 3 pesos na mesma tela. Texto corrido entre 45 e 80 letras por linha.
- Resposta ao toque em 100 a 160 ms; menu e dica em 160 a 200; janela e gaveta em até 300. Ação de teclado não anima.
- Movimento só com `transform` e `opacity`, e nunca `transition-all`.

## Celular

- A tela muda de forma: tabela vira lista de cartões ou linhas em duas alturas, painel lateral vira gaveta, barra de ações
  desce para perto do polegar. Encolher não é adaptar.
- Tabela que precisa das colunas rola dentro de uma caixa com `overflow-x-auto`, com a primeira coluna presa. A página não rola.
- Altura de tela cheia: `h-dvh`, não `h-screen`. Barra presa embaixo: `pb-[env(safe-area-inset-bottom)]`.
- Campo com texto de 16 px ou mais (`max-sm:text-base`), porque abaixo disso o iPhone aproxima a página.
- Nada essencial aparece só ao passar o mouse. No Tailwind 4, `hover:` já ignora o toque.
- Zoom continua permitido: nada de `maximum-scale=1`.

## Tema escuro

- Troque o valor do token, não a classe. `dark:bg-zinc-900` espalhado é sinal de token que falta.
- Superfície mais alta fica mais clara. A sombra quase some: no lugar, um anel de branco a 8%.
- `color-scheme: dark` no elemento que recebe o tema, para rolagem, data e `select` do sistema acompanharem.
- Cor de destaque que passa no claro costuma falhar no escuro, e o texto sobre ela também. Meça os dois pares.

## Padrões que parecem gerados

São hábitos, não crimes: valem se a identidade do projeto pede.

| O que aparece sozinho | No lugar |
|---|---|
| grade de cartões iguais, mesmo raio e mesma sombra | lista, coluna ou espaço; tamanho diferente para o que importa mais |
| rótulo em caixa alta espaçada sobre o título | só o título |
| "01, 02, 03" em itens sem ordem | título que diz o conteúdo |
| ícone em quadrado colorido em cada item; emoji como ícone | sem ícone, ou um que ajude a achar |
| três números grandes no topo | o número que a pessoa veio ver, com o período e a comparação |
| degradê roxo, brilho, vidro, borrão ao fundo | superfície lisa do tema |
| creme com serifa e terracota; preto com verde-ácido | a paleta do projeto |
| palavra do título em itálico ou em outra cor | peso no título inteiro |
| fonte de código em rótulo; "A · B · C"; seta em todo botão | frase normal, botão com verbo |
| faixa colorida na lateral do cartão | texto de estado, com ícone se ajudar |
| tudo sobe e aparece ao rolar; cartão que cresce no mouse | movimento só em resposta à pessoa |
| "Oops!", "Enviar", texto que explica a tela | o que houve e o conserto; o verbo do resultado, igual no botão e no aviso |

Ao tirar um, olhe o que entrou no lugar: trocar cartão por borda em tudo é o mesmo vício.

## Como conferir

1. Capture a página de estados em desktop e celular, com `pagina_inteira`. Depois a tela de verdade, com `passos` até o
   ponto que mudou. Outro tema: clique no botão de tema do app com `passos`. Sem
   botão, a captura sai no tema desta máquina: confira o outro pelos tokens e diga em `nao_conferido` que ninguém o viu.
2. Abra cada imagem e responda: o que chama mais atenção é o que mais importa? Dá para ver os grupos sem ler? O que está torto,
   cortado ou colado?
3. `analisar_imagem` na captura mostra contraste, margens e espaços em pixels. Texto miúdo pode faltar na lista de cores:
   nesse caso, calcule pelos valores dos tokens.
4. Teclado: `passos` com `tecla` Tab, algumas vezes, e a foto mostra o foco. Depois Enter e Esc.
5. O que a captura não faz (320 px, tema do sistema, alvo pequeno), o Playwright do projeto faz. Grave pelo `bash`
   (`write_file` só alcança as suas áreas) em `.scratch/medir.mjs` e rode `node .scratch/medir.mjs http://localhost:5173/`:
```js
import { chromium } from "@playwright/test";
const nav = await chromium.launch();
for (const width of [320, 768, 1440]) for (const colorScheme of ["light", "dark"]) {
  const p = await nav.newPage({ viewport: { width, height: 900 }, colorScheme });
  await p.goto(process.argv[2]);
  await p.screenshot({ path: `.scratch/${width}-${colorScheme}.png`, fullPage: true });
  console.log(width, colorScheme, await p.evaluate(() => ({
    sobra: document.documentElement.scrollWidth - innerWidth,
    pequenos: [...document.querySelectorAll("a,button,input,select,textarea,[role=button],[role=tab]")]
      .filter((e) => { const r = e.getBoundingClientRect(); return r.width && Math.min(r.width, r.height) < 24; })
      .map((e) => (e.getAttribute("aria-label") || e.textContent || e.tagName).trim().slice(0, 30)),
  })));
}
await nav.close();
```
   `sobra` tem de ser 0. Em `pequenos`, link no meio de frase é exceção; ícone com alvo ampliado por `after:` aparece se o
   desenho for menor que 24. Sem Playwright no projeto, isso vai em `nao_conferido`.
6. Falta de rótulo e contraste: `@axe-core/playwright`, se o projeto já tem. Ele acha pouco mais da metade dos problemas;
   teclado e sentido do texto continuam com você.

Conferido em 25/12/2026.
