---
name: guia-ui
description: "Como compor cada tipo de tela, que peça usar e de onde tirar: primitivos, shadcn, tabela, gráfico, aviso, galeria de efeito, com licença e armadilhas. Carregue antes de montar uma tela nova ou de instalar componente ou biblioteca."
---
# Compor telas e escolher peças

Cobre a forma de cada tipo de tela, a escolha da peça, a base dos primitivos, os pacotes, as galerias e a instalação. Não cobre receita de acabamento e
conferência, que são do `guia-ui-acabamento`, nem dados e formulário, do `guia-front`, nem token novo, do
`guia-design-system`.

## Que forma para que tela

| Tela | O que se vê primeiro | Forma | Erro comum |
|---|---|---|---|
| lista de trabalho | a lista, com busca e filtro numa linha só | largura toda; situação em texto; a ação mais usada na linha | quatro cartões de número empurram a lista para fora da tela |
| detalhe de um item | nome, situação e a próxima ação | conteúdo na coluna larga; dados curtos numa lateral de 280 a 320 px | tudo em caixas de mesmo peso |
| formulário | o que vai acontecer ao enviar | uma coluna de até 560 px, em grupos com título; botão no alinhamento dos campos | duas colunas, em que se pula campo |
| configurações | o valor atual de cada opção | nome e explicação de um lado, controle do outro; ou vale na hora, ou tem Salvar, nunca os dois juntos | não se sabe se já salvou |
| painel | a resposta que a pessoa veio buscar | um número ou gráfico maior, com período e comparação; o resto menor | seis gráficos do mesmo tamanho |
| primeiro uso | o que ela ganha, em uma frase | uma ação, e um exemplo de como fica | passeio com seis balões |
| divulgação | o produto de verdade funcionando | captura real, texto que só serve a este produto | três cartões iguais com ícone |

**Hierarquia.** Use nesta ordem: posição, espaço, peso, tamanho, cor. Duas diferenças bastam para separar dois níveis. Para destacar uma
coisa, enfraqueça as vizinhas antes de aumentar ela. O dado é forte e o rótulo é fraco; rótulo some quando o dado se explica (um
e-mail não precisa de "E-mail:").

Fraco: `Cliente: Ana Prado | Fatura: 1042 | Valor: R$ 1.284,00 | Status: Vencida`, os quatro no mesmo tamanho, cada um num cartão.
Bom: quem e quanto na frente, o resto apoiando, e a situação dita em palavras que pedem ação (`brl` é um
`Intl.NumberFormat`).
```tsx
<header className="flex items-start justify-between gap-6">
  <div className="min-w-0">
    <h1 className="truncate text-xl font-semibold">{cliente}</h1>
    <p className="mt-1 text-sm text-muted-foreground">Fatura 1042, enviada em 2 de março</p>
  </div>
  <div className="shrink-0 text-right">
    <p className="text-xl font-semibold tabular-nums">{brl.format(valor)}</p>
    <p className="mt-1 text-sm text-destructive">Venceu há 3 dias</p>
  </div>
</header>
```

## Que peça para que tarefa

Ordem da escolha, do mais barato ao mais caro. Pare no primeiro que resolve:
1. Componente que o projeto já tem.
2. Elemento do navegador: `<dialog>`, `popover`, `<details>`, `<input type="date">`.
3. Componente do kit que o projeto usa.
4. Biblioteca da tabela de pacotes.
5. Item de galeria, copiado e lido linha por linha.

| A pessoa precisa | Peça | Não use |
|---|---|---|
| escolher 1 entre 2 a 5 | `RadioGroup` ou `ToggleGroup`, tudo à vista | `Select`, que esconde as opções |
| escolher 1 entre 6 a 15 | `Select` | botões em fila |
| escolher entre muitos | `Combobox`; em Radix, `Popover` com a lista do `Command` dentro | a paleta de comandos, que é para executar ação |
| buscar com texto livre e sugestões | `Autocomplete` | `Combobox`, que só aceita o que está na lista |
| ligar algo que vale na hora | `Switch` | `Checkbox` com botão Salvar embaixo |
| confirmar algo sem volta | `AlertDialog` com o verbo no botão ("Excluir fatura") | "Tem certeza?" com Sim e Não |
| apagar algo que dá para trazer de volta | apagar na hora e aviso com "Desfazer" | diálogo de confirmação |
| editar um item sem perder a lista | `Sheet` lateral; no celular, tela inteira ou `Drawer` | `Dialog` com formulário longo e rolagem |
| ver opções de uma linha | `DropdownMenu`, com a ação mais usada fora dele | todos os botões em toda linha |
| ajuda curta sobre um ícone | `Tooltip`, com o mesmo texto no `aria-label` do botão | dica com link, botão ou texto essencial: use `Popover`. No toque ela não aparece |
| saber que deu certo | mudança visível no lugar; aviso só se o lugar sumiu da tela | aviso para cada clique |
| saber que falhou | texto junto do campo ou `Alert` na área | aviso que some sozinho |
| fazer algo de qualquer tela, pelo teclado | `Command` com ⌘K | como único caminho até a ação |

## Base UI, Radix ou outra

Ache a base sem rede: abra `components/ui/button.tsx` ou `dialog.tsx`. A importação diz `@base-ui/react`, `radix-ui` (ou
`@radix-ui/react-*`) ou `react-aria-components`. A API muda com ela, e é aqui que mais se erra.

| Peça | Base UI (padrão do shadcn desde 07/2026) | Radix |
|---|---|---|
| gatilho com o seu botão | `<DialogTrigger render={<Button />}>Abrir</DialogTrigger>` | `<DialogTrigger asChild><Button>Abrir</Button></DialogTrigger>` |
| `Select` | `items` na raiz, para o gatilho mostrar o rótulo e não o valor | opções só como filhos |
| `Select` que a pessoa pode esvaziar | primeiro item com `value: null` | item próprio, tratado no código: valor vazio é recusado |
| `ToggleGroup` | valor é sempre lista; `multiple` libera mais de um | `type="single"` e valor texto |
| `render` que troca o botão por outro elemento | `nativeButton={false}` | não existe |
| botão ocupado que mantém o foco | `disabled` com `focusableWhenDisabled` | `aria-disabled`, e o clique barrado no código |
| botão que envia formulário | `type="submit"` escrito | `type="submit"` escrito |
| aviso | `toast.add({ title })`, de `@/components/ui/toast` | `toast("...")`, de `sonner` |

- **Documentação sem rede.** O Base UI traz a dele: `node_modules/@base-ui/react/docs/react/components/<peça>.md`, um caso por
  título, e `docs/react/handbook/forms.md` para formulário. Leia o da peça antes de compor. São arquivos longos: ache o título com
  `grep` por `^##`, com esse caminho em `path`, e leia só o trecho.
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

## As quatro que mais se usa errado

**Aviso que some** (`toast` do Base UI ou `sonner`). Um só na raiz do app, em lugar que não cobre a ação principal no celular.
```tsx
toast.add({ title: "Fatura 1042 arquivada", timeout: 10_000,
  actionProps: { children: "Desfazer", onClick: () => desarquivar("1042") } })          // Base UI
toast("Fatura 1042 arquivada", { duration: 10_000,
  action: { label: "Desfazer", onClick: () => desarquivar("1042") } })                  // sonner
```
O texto diz o que mudou e em qual item. "Desfazer" precisa desfazer mesmo: ou o servidor traz de volta, ou o envio espera o aviso
acabar. Para enviar e depois dizer o resultado, atualize o mesmo aviso pelo id, em vez de empilhar três.

**Paleta de comandos** (`cmdk`, no `Command` do shadcn). O atalho não vem pronto: escute `(e.metaKey || e.ctrlKey) && e.key === "k"`
na janela, com `preventDefault()`, e mostre um botão visível que abre o mesmo menu. Dê `label` ao menu e `keywords` aos itens que a
pessoa chama por outro nome ("boleto" para "Cobranças"). Resultado que vem do servidor pede `shouldFilter={false}`, senão ele é
filtrado duas vezes e some. Acima de uns 2 mil itens, filtre fora e virtualize.

**Número que muda** (`@number-flow/react`).
```tsx
<NumberFlow value={total} locales="pt-BR" format={{ style: "currency", currency: "BRL" }} className="tabular-nums" />
```
Serve a preço que troca com o plano, contador de carrinho, total que a pessoa acabou de mexer. Números que mudam juntos vão dentro de
`NumberFlowGroup`. Ele já respeita movimento reduzido. Em tabela, relógio e valor que chega a cada segundo, use texto normal.

**Gaveta** (`Drawer` do Base UI). `swipeDirection` diz para onde se arrasta para fechar, e o padrão é `"down"`: gaveta lateral precisa de
`"right"`, e a posição vem do CSS. Sem gesto, o painel lateral é um `Dialog` posicionado (`Sheet`). Com campo dentro, abra o teclado do
celular na conferência. Formulário pela metade: arrastar não pode descartar sem avisar.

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
| RareUI (`rareui.in`) | não use: domínio estacionado; o projeto virou `shitui.in` | sempre | |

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

- `npx shadcn` sem número baixa a versão mais nova. Se o projeto fixa uma, use a dele.
- Olhe o `--dry-run` antes. Se ele vai trocar um arquivo que já existe, não rode o `add`: ele pergunta se troca e o terminal
  trava. Leia o item novo com `add <peça> --view`, grave só o que falta e junte à mão o resto, porque alguém alterou o do projeto.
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

Conferido em 25/12/2026.
