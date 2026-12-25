---
name: guia-design-system-cores
description: Nomes de papel das cores, como montar paleta clara e escura em OKLCH, script que mede contraste de cada par e o que reprova no tema padrão do shadcn. Carregue antes de escrever ou mudar um valor de cor.
---
# Cores: papéis, valores e medida

Cobre nomes, valores e contraste, na tela de referência e no código. Não cobre a escolha do tom, que é do
`guia-direcao-visual`, nem as outras escalas do tema, que são do `guia-design-system`.

## Papéis

São os nomes do shadcn, com os que ele não traz. Se o projeto já tem outros nomes, use os dele: vale a regra, não a palavra.

| Papel | Onde vai | Par que se mede | Mínimo |
|---|---|---|---|
| `background`, `foreground` | página e texto | um sobre o outro | 4,5 |
| `card`, `popover` | superfície acima da página | `card-foreground`, `popover-foreground` | 4,5 |
| `primary` | ação principal, uma por tela | `primary-foreground` sobre ele; e ele sobre `background`, se virar link | 4,5 |
| `secondary` | ação de apoio | `secondary-foreground` | 4,5 |
| `muted` | fundo de trecho calmo | `muted-foreground` sobre `muted`, `card` e `background` | 4,5 |
| `accent` | item sob o mouse ou escolhido na lista | `accent-foreground` | 4,5 |
| `destructive` | apagar, erro | como texto sobre `background` e `card`; e o texto sobre ele, se virar fundo | 4,5 |
| `success`, `warning` | estado. O shadcn não traz: crie nos dois temas | como `destructive` | 4,5 |
| `border` | linha que só separa | não se exige: o conteúdo se entende sem ela | |
| `input` | contorno de campo, caixa e chave | sobre `background` e `card` | 3 |
| `ring` | foco do teclado | sobre `background` e `card` | 3 |
| `chart-1` a `chart-5` | série de gráfico | sobre o fundo do gráfico | 3 |

- Texto grande (24 px, ou 18,66 px em negrito) pede 3. Desabilitado e logotipo não têm mínimo.
- `border` e `input` são papéis diferentes porque a linha enfeita e o contorno do campo informa.
- Papel novo só quando existe um sentido novo ("rainha", "turno"), e o nome diz o sentido, não o tom.

## Montar a clara

`oklch(L C H)`: L é claridade de 0 a 1, C é quanto de cor, H é o tom de 0 a 360. Mudar L mantém o tom, o que `hsl` não faz.

1. **Tom.** Tire da cena o H da ação e o dos neutros. Neutro com croma de 0,004 a 0,02 no tom da cena parece do produto; com 0,
   parece modelo pronto.
2. **Fundo e texto.** Fundo entre L 0,96 e 1; texto entre 0,15 e 0,28.
3. **Ação.** Peça ao script o L: `node .scratch/contraste.mjs achar "#ffffff" 0.13 250 4.5` responde `oklch(0.565 0.13 250)`, o mais
   claro que passa. Escolha um pouco mais escuro, para aguentar também sobre `muted`.
4. **Texto apagado e contorno de campo** saem do mesmo jeito: 4,5 sobre `muted`, e 3 sobre a superfície mais escura em que o campo
   aparece.
5. **Estados.** Erro perto de H 25, alerta de 70 a 85, sucesso de 145 a 155. Se a ação tem um desses tons, afaste o estado ou
   mude o papel da ação. Estado nunca vai só na cor: tem palavra ou ícone.

Quanta cor cabe depende do tom. Para passar 4,5 sobre branco:

| Tom | Croma que cabe | O que isso muda |
|---|---|---|
| vermelho 27, azul 250, roxo 300 | até 0,16 ou mais | dá texto e botão vivos |
| verde 150 | até 0,13 | verde vivo só em área grande, com texto escuro em cima |
| laranja 70, oliva 110 | até 0,10 | como texto, vira marrom; alerta vivo é fundo claro com texto escuro |
| turquesa 200 | até 0,08 | idem |

## Montar a escura

Não é a clara invertida. Remapeie papel por papel.

- **Fundo** entre L 0,14 e 0,22. Preto puro com branco puro vibra na leitura longa; texto entre 0,90 e 0,96.
- **O que está por cima fica mais claro:** página 0,19, cartão 0,24, menu 0,28. A sombra quase não aparece.
- **Ação** sobe para L 0,70 a 0,80 e perde croma. O texto em cima dela passa a ser escuro.
- **Estados** também sobem. O vermelho de L 0,52 do claro some no escuro.
- `color-scheme: dark` no elemento que recebe o tema, para rolagem e controles do navegador acompanharem.

Um conjunto que passa em todos os pares, nos dois temas. Serve para ver as distâncias, não para usar como marca:

```css
:root {
  color-scheme: light;
  --background: oklch(0.98 0.004 230);  --foreground: oklch(0.24 0.02 250);
  --card: oklch(1 0 0);                 --card-foreground: var(--foreground);
  --muted: oklch(0.95 0.006 230);       --muted-foreground: oklch(0.48 0.02 250);
  --primary: oklch(0.48 0.13 250);      --primary-foreground: oklch(0.99 0 0);
  --border: oklch(0.88 0.01 240);       --input: oklch(0.62 0.02 250);
  --ring: oklch(0.55 0.14 250);         --destructive: oklch(0.52 0.19 27);
  --warning: oklch(0.52 0.11 70);       --success: oklch(0.5 0.12 150);
}
.dark {
  color-scheme: dark;
  --background: oklch(0.19 0.01 250);   --foreground: oklch(0.94 0.006 230);
  --card: oklch(0.24 0.012 250);        --muted: oklch(0.28 0.014 250);
  --muted-foreground: oklch(0.74 0.02 250);
  --primary: oklch(0.76 0.11 250);      --primary-foreground: oklch(0.2 0.03 250);
  --border: oklch(0.35 0.015 250);      --input: oklch(0.56 0.02 250);
  --ring: oklch(0.72 0.12 250);         --destructive: oklch(0.7 0.17 25);
  --warning: oklch(0.8 0.13 80);        --success: oklch(0.76 0.14 150);
}
```

## Medir

Grave pelo `bash` em `.scratch/contraste.mjs`. Lê hex, `oklch()` e `var()`, compõe o alfa sobre o fundo e testa cada bloco que
define `--background`.

```js
import { readFileSync } from "node:fs";
const [, , arq, ...extras] = process.argv;
const luz = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const tela = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const num = (x, i) => (x.endsWith("%") ? (parseFloat(x) / 100) * (i === 1 ? 0.4 : 1) : parseFloat(x));
function cor(t, nome) {                                   // [r, g, b, alfa, coube no sRGB?], de 0 a 1
  const s = (t[nome] ?? nome).trim(), ref = /^var\(--([\w-]+)\)$/.exec(s)?.[1], hex = /^#([0-9a-f]{3,8})$/i.exec(s)?.[1];
  if (ref) return cor(t, ref);
  if (hex) {
    const h = hex.length < 6 ? hex.replace(/./g, "$&$&") : hex;
    return [...[0, 2, 4, 6].map((i) => parseInt(h.slice(i, i + 2) || "ff", 16) / 255), true];
  }
  const n = /^oklch\(([^)]+)\)$/.exec(s)?.[1].split(/[\s/]+/).filter(Boolean).map(num);
  if (!n) throw new Error(`só leio hex, oklch() e var(): ${nome} = ${s}`);
  const [L, C, H = 0, alfa = 1] = n, a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const v = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * z, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * z,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * z];
  return [...v.map((x) => tela(Math.min(1, Math.max(0, x)))), alfa, v.every((x) => x > -0.0001 && x < 1.001)];
}
const sobre = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3]));
const brilho = (c) => 0.2126 * luz(c[0]) + 0.7152 * luz(c[1]) + 0.0722 * luz(c[2]);
const razao = (f, b) => { const [x, y] = [brilho(f), brilho(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
if (arq === "achar") {                                    // achar <fundo> <croma> <matiz> <razão>
  const [fundo, c, h, min] = extras, b = cor({}, fundo);
  const bons = Array.from({ length: 201 }, (_, i) => i / 200).filter((L) => { const f = cor({}, `oklch(${L} ${c} ${h})`); return f[4] && razao(f, b) >= +min; });
  const claro = brilho(b) > 0.18, L = claro ? bons.at(-1) : bons[0];
  console.log(L === undefined ? "nenhum: baixe o croma ou mude o fundo" : `oklch(${L} ${c} ${h}), e tudo mais ${claro ? "escuro" : "claro"} que isso`);
  process.exit(L === undefined ? 1 : 0);
}
const temas = {};
for (const [, sel, corpo] of readFileSync(arq, "utf8").replace(/\/\*[^]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const v = Object.fromEntries([...corpo.matchAll(/--([\w-]+)\s*:\s*([^;]+)/g)].map((m) => [m[1], m[2]]));
  if (v.background) temas[sel.trim().split("\n").at(-1).trim()] = v;
}
let falhas = Object.keys(temas).length ? 0 : 1;
if (falhas) console.log("nenhum bloco com --background");
for (const [sel, proprio] of Object.entries(temas)) {
  const t = { ...temas[":root"], ...proprio };
  const pares = [["foreground", "background"], ["muted-foreground", "background"], ["muted-foreground", "card"], ["destructive", "background"],
    ...Object.keys(t).filter((n) => t[`${n}-foreground`]).map((n) => [`${n}-foreground`, n]),
    ...["input", "ring"].flatMap((n) => [[n, "background", 3], [n, "card", 3]]), ...extras.map((e) => e.split(" "))];
  console.log(sel);
  for (const [f, b, min = 4.5] of pares.filter(([f, b]) => t[f] && t[b])) {
    const fundo = sobre(cor(t, b), sobre(cor(t, "background"), [1, 1, 1])), frente = cor(t, f), r = razao(sobre(frente, fundo), fundo);
    if (r < +min) falhas++;
    console.log(`  ${r < +min ? "FALHA" : "ok   "} ${(Math.floor(r * 100) / 100).toFixed(2)} de ${min}  ${f} sobre ${b}${frente[4] ? "" : "  (fora do sRGB: baixe o croma)"}`);
  }
}
process.exit(falhas ? 1 : 0);
```

```bash
node .scratch/contraste.mjs src/index.css                                              # os pares da tabela
node .scratch/contraste.mjs src/index.css "warning card" "success card" "chart-1 card 3"   # mais os seus: frente fundo mínimo
```

Fundo com alfa é composto sobre `--background`; se a peça mora num cartão, ponha a cor do cartão ali numa cópia do arquivo. Ele
sai com erro se algum par falha, então serve de teste. Não arredonda: 4,49 reprova. Declare os pares que as telas usam de fato,
porque o script não sabe que você pôs texto de alerta sobre `muted`.

Outras ferramentas: `culori` (MIT), se o projeto já o usa, com `wcagContrast`, que ignora o alfa; `@radix-ui/colors` (MIT) dá rampas
prontas de 12 passos (1 e 2 fundo, 3 a 5 componente, 6 a 8 borda, 9 e 10 cheio, 11 e 12 texto), boas quando a cor não é a
identidade, e que também se medem.

## O que reprova no tema padrão do shadcn

Medido no tema neutro da documentação. Quem instala e não mexe entrega isto:

| Par | Dá | Pede | Troca mínima |
|---|---|---|---|
| `input` sobre `background`, claro | 1,25 | 3 | `oklch(0.65 0 0)` |
| `input` sobre `card`, escuro | 1,57 | 3 | `oklch(1 0 0 / 34%)` |
| `ring` sobre `background`, claro | 2,59 | 3 | `oklch(0.6 0 0)` |
| `muted-foreground` sobre `muted`, claro | 4,33 | 4,5 | `oklch(0.54 0 0)` |

Confira também se o componente usa a cor cheia: um anel com `ring-ring/50` tem metade da força do token medido. Em projeto pronto,
mude `input` só com o ok da pessoa, porque todo campo fica mais marcado.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| `#6366F1` com cinza `#9CA3AF` | valores tirados da cena, e medidos | o cinza sobre branco dá 2,5 |
| `.dark` numa `div` com apelido `var(--foreground)` no `:root` | `.dark` no `<html>`, ou repetir o apelido no bloco escuro | o texto do cartão continua claro ou escuro demais só ali |
| escuro com `filter: invert` ou trocando L por 1 - L | remapear papel por papel | erro e alerta mudam de sentido, foto fica negativa |
| `opacity-50` em texto para apagar | `muted-foreground` | o contraste muda conforme o fundo |
| cor viva que a tela não alcança | baixar C até o script parar de avisar | "fora do sRGB": cada tela mostra um tom |
| dez cinzas quase iguais | um por papel | dois tokens com L a menos de 0,02 |
| texto em cima de foto ou degradê | faixa sólida atrás do texto | o pior ponto da foto é o que conta |
| APCA como prova de acessível | a razão da WCAG 2.2 | é a régua que as normas citam |

## Como conferir

- O script passa em todos os blocos de tema, rodado depois da última gravação.
- Os dois temas definem os mesmos nomes, ou o que falta no escuro serve igual nos dois.
- `analisar_imagem` numa captura confirma o par mais usado: o navegador pode estar aplicando outra regra.
- Na captura em cinza, erro e sucesso se distinguem pela palavra.

Conferido em 25/12/2026.
