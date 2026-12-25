---
name: guia-ui
description: "Que peça de interface usar e de onde tirar: primitivos, shadcn, tabelas, gráficos, avisos, galerias de efeito, com licença e armadilhas. Carregue antes de instalar componente ou biblioteca de tela."
---
# Escolher peças de interface

Cobre a escolha da peça, a base dos primitivos, os pacotes, as galerias e a instalação. Não cobre receita de acabamento e
conferência, que são do `guia-ui-acabamento`, nem dados e formulário, do `guia-front`, nem token novo, do
`guia-design-system`.

Ordem da escolha, do mais barato ao mais caro. Pare no primeiro que resolve:
1. Componente que o projeto já tem.
2. Elemento do navegador: `<dialog>`, `popover`, `<details>`, `<input type="date">`.
3. Componente do kit que o projeto usa.
4. Biblioteca da tabela de pacotes.
5. Item de galeria, copiado e lido linha por linha.

## Que peça para que tarefa

| A pessoa precisa | Peça | Não use |
|---|---|---|
| escolher 1 entre 2 a 5 | `RadioGroup` ou `ToggleGroup`, tudo à vista | `Select`, que esconde as opções |
| escolher 1 entre 6 a 15 | `Select` | botões em fila |
| escolher entre muitos, ou digitando | `Combobox` | `Command`, que é para executar ação |
| ligar algo que vale na hora | `Switch` | `Checkbox` com botão Salvar embaixo |
| confirmar algo sem volta | `AlertDialog` com o verbo no botão ("Excluir fatura") | "Tem certeza?" com Sim e Não |
| apagar algo que dá para trazer de volta | apagar na hora e aviso com "Desfazer" | diálogo de confirmação |
| editar um item sem perder a lista | `Sheet` lateral; no celular, tela inteira ou `Drawer` | `Dialog` com formulário longo e rolagem |
| ver opções de uma linha | `DropdownMenu`, com a ação mais usada fora dele | todos os botões em toda linha |
| ajuda curta sobre um ícone | `Tooltip` | dica com link, botão ou texto essencial: use `Popover` |
| saber que deu certo | mudança visível no lugar; aviso só se o lugar sumiu da tela | aviso para cada clique |
| saber que falhou | texto junto do campo ou `Alert` na área | aviso que some sozinho |
| fazer algo de qualquer tela, pelo teclado | `Command` com ⌘K | como único caminho até a ação |

## Base UI, Radix ou outra

Ache a base sem rede: abra `components/ui/button.tsx` ou `dialog.tsx`. A importação diz `@base-ui/react`, `radix-ui` (ou
`@radix-ui/react-*`) ou `react-aria-components`. A API muda com ela, e é aqui que mais se erra.

| Peça | Base UI (padrão do shadcn desde 07/2026) | Radix |
|---|---|---|
| gatilho com o seu botão | `<DialogTrigger render={<Button />}>Abrir</DialogTrigger>` | `<DialogTrigger asChild><Button>Abrir</Button></DialogTrigger>` |
| `Select` | `items` na raiz; o texto inicial é um item com `value: null` | `<SelectValue placeholder="Escolha" />` |
| `ToggleGroup` | valor é sempre lista; `multiple` libera mais de um | `type="single"` e valor texto |
| `render` que troca o botão por outro elemento | `nativeButton={false}` | não existe |
| botão ocupado que mantém o foco | `disabled` com `focusableWhenDisabled` | `aria-disabled`, e o clique barrado no código |
| botão que envia formulário | `type="submit"` escrito | `type="submit"` escrito |
| aviso | `toast.add({ title })`, de `@/components/ui/toast` | `toast("...")`, de `sonner` |

- Projeto novo em React: Base UI. Datas em vários calendários, muitos idiomas ou exigência formal de acessibilidade: React Aria.
- Projeto em Radix segue em Radix, que continua mantido. Misturar as duas na mesma tela quebra a ordem das camadas e a volta
  do foco. Trocar de base é um trabalho próprio, que a pessoa pede.
- Link com cara de botão é `<a>` com as classes do botão (`buttonVariants`). Dentro de `Button`, ele vira botão para o leitor
  de tela.
- Vue: `reka-ui`. Svelte: `bits-ui`. Os dois têm versão do shadcn (`shadcn-vue`, `shadcn-svelte`), com linha de comando própria.
- Mantine, HeroUI, MUI ou outro kit pronto no projeto: use o componente dele. shadcn por cima vira dois sistemas.

## Pacotes

| Preciso de | Pacote | Não use quando | Licença |
|---|---|---|---|
| componentes prontos no meu projeto | `shadcn` (linha de comando que copia o código) | o projeto já tem outro kit | MIT |
| primitivos sem estilo | `@base-ui/react` | o projeto usa Radix (`radix-ui`) | MIT |
| aviso em projeto Radix ou React Aria | `sonner` | projeto Base UI: use o `toast` dele | MIT |
| gaveta com gesto | `Drawer` do Base UI | em Radix: use `Sheet`; `vaul` só onde já existe, porque parou | MIT |
| paleta de comandos | `cmdk` | escolher valor em formulário | MIT |
| número que muda com transição | `@number-flow/react` | número parado: `tabular-nums` basta | MIT |
| código de verificação | `OTP Field` do Base UI, ou `input-otp` | senha comum | MIT |
| ícones | `lucide-react` | o projeto usa outra família; logotipo de marca: `simple-icons` | ISC; CC0 |
| gráfico | `recharts`, pelo `chart` do shadcn | dezenas de milhares de pontos: `echarts` | MIT; Apache-2.0 |
| tabela com ordem, filtro e seleção | `@tanstack/react-table` | poucos dados fixos: `<table>` | MIT |
| lista com milhares de linhas | `@tanstack/react-virtual`; conversa e altura variável: `react-virtuoso` | até poucas centenas | MIT |
| escolher data | `Calendar` do shadcn (`react-day-picker`) | data única no celular: `<input type="date">` | MIT |
| painéis que a pessoa redimensiona | `react-resizable-panels` | duas colunas fixas: `grid` | MIT |
| arrastar para ordenar | `@dnd-kit/react` ou `@atlaskit/pragmatic-drag-and-drop` | a ordem muda uma vez na vida: botões subir e descer | MIT; Apache-2.0 |
| editar código | `@codemirror/view`; só mostrar: `shiki` | | MIT |
| texto formatado | `@tiptap/react` | negrito e link: Markdown em `<textarea>` | MIT |
| mola, saída, gesto | `motion`, importado de `motion/react` | passar o mouse e aparecer: CSS | MIT |
| variantes de componente | `class-variance-authority` | uma variante só | Apache-2.0 |

- Caso fora da tabela: a skill externa `pick-ui-library` traz uma lista curada por tarefa. Os nomes ali são de produto; o do
  pacote se confirma com `npm view <pacote> name license time.modified`. Onde ela e este guia divergem (aviso, lista longa),
  vale o que o projeto já usa e depois este guia.
- Conversa com IA: `Message`, `MessageScroller`, `Bubble`, `Trace` e `CodeBlock` do shadcn. O pacote `ai-elements`, da Vercel,
  foi substituído por eles: só mantenha.
- Tudo que se arrasta também se move por botão ou menu, porque nem todo mundo consegue arrastar.

## Galerias

Servem para começar mais rápido, não para decidir o visual. Em tela de trabalho, copie estrutura e comportamento, e troque
cor, raio e fonte pelos tokens do projeto.

| Galeria | Para que serve | Quando não | Licença |
|---|---|---|---|
| Beautiful UI (`beautifului.dev`) | interface de agente: pensando, texto chegando, pedido de aprovação, diferenças | outro tipo de tela; é nova e pequena, leia o código | MIT |
| Magic UI (`magicui.design`) | efeito em página de divulgação: fundo, faixa que corre, borda viva | painel, formulário, configuração | MIT |
| React Bits (`reactbits.dev`) | texto e fundo animados em página de divulgação | produto que revende componentes ou modelos | MIT com Commons Clause |
| Aceternity UI (`ui.aceternity.com`) | abertura vistosa de página | na dúvida sobre a licença: ela é própria e proíbe redistribuir | própria |
| 21st.dev | procurar referência e ver soluções lado a lado | copiar sem achar o autor e a licença do item | por item |
| coss ui (`coss.com/ui`) | variações sobre Base UI, de quem faz o Cal.com | o componente do shadcn já serve | MIT |
| Animate UI (`animate-ui.com`) | primitivo com movimento pronto | produto que revende componentes | MIT com Commons Clause |
| RareUI (`rareui.in`) | não use: o domínio está estacionado | sempre | |

- Um efeito por página, com o conteúdo legível se ele falhar e parado em `prefers-reduced-motion`.
- Commons Clause: pode usar no site ou no app da pessoa, inclusive pago. Não pode se o produto dela for um kit, um modelo ou
  uma biblioteca. Mantenha o aviso de licença no arquivo.

## Instalar com o shadcn

Todo comando abaixo baixa um pacote e abre pedido de permissão. Rode da pasta que tem o `components.json`.

```bash
npx --yes shadcn info --json                  # base, estilo, ícones, pastas, versão do Tailwind
npx --yes shadcn docs dialog select           # devolve os endereços: abra com web_ler
npx --yes shadcn add dialog --dry-run         # lista arquivos e dependências, sem gravar
npx --yes shadcn add button --diff            # compara o seu com o original
npx --yes shadcn add dialog --yes             # grava o que falta
npx --yes shadcn view @magicui/marquee        # mostra o código de um item de galeria
```

- Olhe o `--dry-run` antes. Se ele vai trocar um arquivo que já existe, não use `--overwrite`: veja o `--diff` e junte à mão,
  porque o do projeto foi alterado por alguém.
- Leia o que entrou, inclusive as dependências no `package.json`. Código de galeria é código de estranho.
- Traduza os textos que vieram em inglês, também os que só o leitor de tela lê: `Close`, `Loading`, `Toggle sidebar`.
- Sem rede: escreva a peça sobre o primitivo instalado, copiando o padrão de um componente vizinho.

## Armadilhas

| O que se escreve por hábito | O que vale hoje | Como se descobre |
|---|---|---|
| `@base-ui-components/react` | `@base-ui/react` | `package.json` |
| `asChild` em projeto Base UI | `render={<Button />}` | importação de `components/ui/button.tsx` |
| `useReactTable`, `getSortedRowModel()` | na 9, `useTable` com `features`; na 8, o nome antigo | versão de `@tanstack/react-table` |
| `framer-motion` | `motion/react`; projeto com o antigo segue nele | `package.json` |
| `import { Github } from "lucide-react"` | o Lucide 1 tirou as marcas: `simple-icons` | erro de importação |
| trocar `import { cn } from "cn"` por `clsx` com `tailwind-merge` | desde 09/2026 o shadcn usa o pacote `cn` | importação dos componentes novos |
| `<Trash className="size-4 mr-2" />` dentro do botão | `<Trash data-icon="inline-start" />`: o botão já dá tamanho e espaço | `components/ui/button.tsx` |
| `z-50` e `z-[9999]` para vencer camada | deixe o primitivo abrir no portal dele | inspecione quem criou a camada |
| `Skeleton` igual em toda parte | esqueleto com as linhas e alturas do conteúdo | captura dos dois estados |

## Como conferir

- `npm ls <pacote>` mostra uma versão só. Duas versões do mesmo primitivo brigam pelo foco.
- `grep` por `radix-ui` e por `@base-ui/react`: os dois só aparecem juntos se já era assim antes.
- A verificação de tipos passa depois de cada peça instalada, antes de compor a próxima.
- Teclado, em captura com `passos`: Tab até o gatilho, Enter abre, Esc fecha. A captura depois do Esc mostra o foco no gatilho.
- Item de galeria: licença anotada no arquivo e nenhuma cor crua dele sobrando.

Conferido em 24/12/2026.
