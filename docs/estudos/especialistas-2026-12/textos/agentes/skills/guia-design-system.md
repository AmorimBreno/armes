---
name: guia-design-system
description: Onde guardar os tokens, camadas, tema no Tailwind 4, escalas, contrato de cada componente base, pacotes com licença e arquivo de tokens para Figma e várias plataformas. Carregue antes de criar token, tema ou componente base.
---
# Design system

Cobre a base nova: fonte de verdade, tema, escalas e componentes. Não cobre valores e contraste de cor, que são do
`guia-design-system-cores`, nem contar, migrar, travar e versionar, do `guia-design-system-adocao`.

## Onde mora a verdade

| O projeto | Fonte de verdade | O que não fazer |
|---|---|---|
| só web, Tailwind 4 | o CSS do tema, com `@theme` | criar JSON no meio do caminho |
| só web, Tailwind 3 | variáveis no CSS, citadas em `tailwind.config` | migrar de versão de carona |
| só web, sem Tailwind | variáveis CSS num arquivo só | espalhar por componente |
| usa um kit (Mantine, MUI, Ant) | o tema do kit | camada própria por cima |
| web e aplicativo de celular, ou várias marcas | arquivo de tokens (DTCG) que gera cada saída | editar o arquivo gerado |
| o Figma manda | exportação do Figma para DTCG | copiar valor à mão e deixar os dois divergirem |

Escreva no topo do arquivo qual é a fonte e o comando que gera os outros. Duas fontes viram duas verdades na primeira pressa.

## Camadas

| Camada | Exemplo | Quem usa |
|---|---|---|
| valor | `--azul-600: oklch(...)` | só o tema |
| papel | `--primary: var(--azul-600)` | todo componente |
| do componente | `--botao-altura: 2.5rem` | um componente, e só se ele varia sozinho |

- Produto de uma marca e dois temas dispensa a primeira camada: o papel recebe o valor direto.
- Uma decisão nasce no componente. Vira papel quando o terceiro lugar precisa dela.
- O nome diz para que serve. `--primary` sobrevive à troca de marca; `--azul-botao` mente no dia seguinte.

## Tema no Tailwind 4

Compilado na 4.3. Em projeto novo, com a paleta de fábrica fora, classe como `bg-red-500` deixa de existir.

```css
@import "tailwindcss";
@custom-variant dark (&:where(.dark, .dark *));

:root { color-scheme: light; --background: oklch(0.98 0.004 230); --primary: oklch(0.48 0.13 250); --radius: 0.5rem; --duracao-rapida: 120ms; }
.dark { color-scheme: dark; --background: oklch(0.19 0.01 250); --primary: oklch(0.76 0.11 250); }

@theme { --color-*: initial; --text-corpo: 0.9375rem; --text-corpo--line-height: 1.5; --ease-sair: cubic-bezier(0.2, 0.8, 0.2, 1); }
@theme inline {
  --color-background: var(--background);
  --color-primary: var(--primary);
  --radius-lg: var(--radius);
  --radius-md: calc(var(--radius) - 2px);
}
```

- `inline` faz a classe usar `var(--primary)` direto. Sem ele, um `.dark` numa parte da página não troca a cor.
- `--color-*: initial` vem antes das suas cores, e só em projeto novo. Em projeto pronto, apaga o que as telas usam. `transparent` e
  `current` continuam; `white` e `black` saem.
- Não existe `--duration-*`. Duração é variável comum: `duration-(--duracao-rapida)`.
- `p-13` e `p-3.25` são classes válidas, porque todo múltiplo de 0,25 gera CSS. Para fechar a escala em projeto novo:
  `--spacing: initial` e só os passos escolhidos (`--spacing-3: 0.75rem`).
- Tamanho próprio (`text-corpo`) some quando a função que junta classes o toma por cor. No pacote `cn`, registre com `createCn`, de `cn/config`; no
  `tailwind-merge`, com `extendTailwindMerge`. Sem isso, use `@utility texto-corpo { ... }`.
- Tema com três opções (claro, escuro, do sistema): um script curto no `<head>` põe a classe antes da primeira pintura, senão a tela
  pisca.

## Escalas

Ponto de partida quando nem o projeto nem a direção dizem.

| Escala | Valores | Regra |
|---|---|---|
| espaço | 4, 8, 12, 16, 24, 32, 48, 64 | dentro do grupo, metade do espaço entre grupos ou menos |
| texto | até 6 estilos com nome: tamanho, altura de linha e peso juntos | em `rem`, para respeitar o ajuste de quem lê |
| altura de controle | 32, 40, 48 | botão, campo e seleção do mesmo tamanho têm a mesma altura |
| raio | 3 valores e o cheio | dentro = fora menos o recuo |
| sombra | 2: menu e janela | cartão parado usa borda ou tom |
| duração | 120, 200, 300 ms | sair é mais curto que entrar |
| camada | base, fixo, menu, janela, aviso | com nome; nada de `z-[9999]` |

## Componente: o que criar

| Falta | Faça |
|---|---|
| a mesma peça com outra aparência | variante (`variant="outline"`) |
| a mesma peça, maior ou menor | `size` |
| conteúdo diferente dentro | composição: `<CardHeader>`, `children` |
| um caso só, numa tela | classe de posição e largura na tela, sem mexer na peça |
| outro comportamento (escolher vários, em vez de um) | componente novo sobre o primitivo |
| a combinação das três coisas acima | pare: mais de 30 combinações de tamanho, estilo e estado pedem dois componentes |

Fraco: `<Card title="Plano" showFooter footerAlign="right" isCompact hasIcon />`. Cada pedido novo é outra prop, e duas podem se
contradizer.
Bom: `<Card size="sm"><CardHeader>Plano</CardHeader><CardFooter>...</CardFooter></Card>`. Quem usa monta; a peça cuida da aparência.

Botão completo, sobre Base UI, com tipos conferidos:

```tsx
import { Button as Base } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const estilos = cva(
  "inline-flex items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors " +
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground hover:bg-primary/90",
        outline: "border border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground",
        ghost: "text-foreground hover:bg-accent hover:text-accent-foreground",
        destructive: "bg-destructive/5 text-destructive hover:bg-destructive/10",
      },
      size: { sm: "h-8 px-3 text-sm", md: "h-10 px-4 text-sm", icon: "size-10" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Props = Omit<Base.Props, "className"> & { className?: string } & VariantProps<typeof estilos>;

/** Ação. Uma `primary` por tela. Para ir a outra página, use link. `size="icon"` pede `aria-label`. */
export function Button({ className, variant, size, ...props }: Props) {
  return <Base className={cn(estilos({ variant, size }), className)} {...props} />;
}
```

O comentário diz o que o tipo não diz: quando usar e quando não. É o que a próxima pessoa, ou agente, lê antes de criar outro botão.

## Os componentes base, em ordem

Comece pelos seis primeiros. Cada um depende dos anteriores.

| Peça | Variantes que bastam | O que se esquece |
|---|---|---|
| Botão | principal, contorno, discreto, perigo; 3 tamanhos | ocupado sem mudar de largura; foco; ícone com nome |
| Campo | texto, área, com ajuda e erro | rótulo ligado, `aria-invalid`, erro anunciado; altura igual à do botão |
| Seleção | poucos itens, muitos com busca | valor vazio, texto longo, celular |
| Diálogo | confirmação, formulário | foco entra e volta, Esc, rolagem interna, celular |
| Selo | neutro, sucesso, alerta, erro | palavra junto da cor; quebra de texto |
| Linha de lista ou tabela | normal, escolhida, clicável | texto comprido, número à direita, alvo no toque |
| Menu | lista de ações | teclado, item de perigo no fim |
| Aviso | na página, passageiro | anúncio, tempo, ação de desfazer |
| Cartão | com e sem ação | não usar para agrupar texto |
| Esqueleto e vazio | um de cada | altura igual à do conteúdo |

**Contrato de todos.** A tela decide posição e largura; cor, recuo e raio são da peça. Aceita `className` e atributos nativos. Tem
controlado e não controlado quando guarda valor. Texto vem de fora, inclusive o de leitor de tela.

## Pacotes

| Preciso de | Pacote | Não use quando | Licença |
|---|---|---|---|
| comportamento, foco e teclado prontos | `@base-ui/react` | já há `radix-ui` ou `react-aria-components` | MIT |
| acessibilidade formal, datas, muitos idiomas | `react-aria-components` | app simples | Apache-2.0 |
| componentes copiados para o projeto | `shadcn` | há kit próprio, ou não é Tailwind | MIT |
| variantes | `class-variance-authority` | uma aparência só | Apache-2.0 |
| variantes de peça com várias partes | `tailwind-variants` | peça de uma parte; projeto já em `cva` | MIT |
| juntar classes | `cn` (pede Node 22); em Tailwind 3, `tailwind-merge` 2 | não há Tailwind | MIT |
| gerar saída de tokens, projeto novo | `@terrazzo/cli` | só web | MIT |
| gerar saída, projeto que já o usa | `style-dictionary` (pede Node 22) | precisa do Resolver do DTCG | Apache-2.0 |
| vitrine e teste por história | `storybook` com `@storybook/addon-a11y` | até 20 componentes: uma rota basta | MIT |

shadcn, sempre olhando antes (cada comando baixa pacote e abre pedido de permissão): `npx --yes shadcn info --json` diz a base e as
pastas; `npx --yes shadcn add dialog --dry-run` lista o que gravaria; `--diff` compara com o seu. O tema que ele traz reprova em
contraste em quatro pares, listados no `guia-design-system-cores`.

## Arquivo de tokens para várias plataformas

Formato DTCG 2025.10, em `tokens/*.tokens.json`. É relatório de grupo comunitário, estável, e não norma do W3C.

```json
{
  "cor": {
    "$type": "color",
    "azul-600": { "$value": { "colorSpace": "oklch", "components": [0.48, 0.13, 250], "hex": "#0c60a3" } },
    "primary": { "$value": "{cor.azul-600}", "$description": "Só a ação principal. Uma por tela." }
  },
  "espaco": { "$type": "dimension", "3": { "$value": { "value": 0.75, "unit": "rem" } } },
  "duracao": { "$type": "duration", "rapida": { "$value": { "value": 120, "unit": "ms" } } }
}
```

- Nome não começa com `$` e não tem ponto nem chaves. Medida é `px` ou `rem`; duração, `ms` ou `s`.
- Tema é outro arquivo com os mesmos nomes. O Resolver (`.resolver.json`) junta os dois; o Terrazzo lê, o Style Dictionary 5 ainda não.
- `$deprecated` com o nome do substituto marca o que vai sair.
- **Figma** importa um arquivo por modo e só aceita sRGB ou HSL, `px`, segundos e uma família por token. OKLCH e `rem` pedem uma
  saída própria para ele.
- `npx --no tz check` valida, com o `@terrazzo/cli` instalado; sem o `--no`, o npx baixaria outro pacote chamado `tz`. Comando que ele não conhece mostra a ajuda e sai sem erro: leia a saída.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| `tailwind.config.js` e `@tailwind base` | na 4, `@import "tailwindcss"` e `@theme` | versão de `tailwindcss` instalada |
| `bg-[var(--primary)]` | expor no tema e usar `bg-primary` | valor arbitrário na contagem |
| cor do botão mudada na tela com `className` | variante na peça | `<Button className="bg-` no `grep` |
| `asChild` em Base UI, `render` em Radix | a API da base instalada | importação do componente |
| `border` sem cor na 4 | `border-border`: o padrão passou a ser a cor do texto | borda preta na captura |
| `text-sm` e `font-medium` soltos em toda tela | estilo de texto com nome | seis combinações para o mesmo papel |
| trinta tokens "para o futuro" | só o que uma tela usa hoje | nome sem nenhum uso no `grep` |

## Como conferir

- Vitrine: cada variante em normal, foco, desabilitado, ocupado e erro, com texto curto e de 60 letras. Capture nos dois temas.
- Mude `--primary` para uma cor berrante e capture: o que não mudou usa valor solto. Volte o valor e rode as conferências de novo.
- `grep` de cada papel do tema: sem uso, sai.
- Verificação de tipos: `variant` com nome errado tem de falhar.

Conferido em 25/12/2026.
