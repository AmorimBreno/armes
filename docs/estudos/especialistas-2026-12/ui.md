# Pesquisa: especialista `ui` (telas e componentes com acabamento)

Conferido em 24/12/2026 (npm, GitHub e páginas oficiais). Nenhuma biblioteca, MCP ou skill foi instalada ou testada.
`[Claude]` marca o que só vale para modelos da Anthropic.

## 1. Resumo: o que muda nos prompts

- O que o projeto já usa vence. Projeto novo: shadcn/ui sobre **Base UI** (padrão desde 07/2026).
- Vaul está sem manutenção. A gaveta do shadcn é a do Base UI nas bases `base` e `aria`; na base `radix`, `add drawer` **ainda instala Vaul**. Toast em projeto Base é o do Base UI; Sonner fica para Radix e React Aria.
- O AI Elements da Vercel (`ai-elements`) foi substituído pelo do shadcn: não indicar em código novo.
- O modelo escreve API velha (`useReactTable`, `asChild` no Base, `@base-ui-components/react`, `framer-motion`, ícones de marca do Lucide). Mandar ler a documentação da versão instalada.
- Régua com números e estados obrigatórios, provada na tela: três larguras, dois temas, teclado e dado de pior caso.
- "Não pareça feito por IA" não funciona. Nomear os padrões proibidos.
- Bibliotecas de efeito ficam fora de tela de produto. `rareui.in` é hoje um domínio estacionado.

## 2. Método

1. **Ler o projeto antes.** `package.json`, `components.json` (`npx shadcn@latest info --json`; o campo `base` diz `base`, `radix`, `aria` ou `ui-sdk`, e a API muda com ele), tokens, ícones, componentes vizinhos. Porque: duplicar primitivo ou misturar Base e Radix quebra foco, camadas e consistência.
2. **Dizer a tarefa da tela** em uma frase: quem usa, o que decide ou faz, com que frequência. Frequência define densidade e movimento.
3. **Listar dados e estados** antes do JSX: ideal, vazio (primeiro uso e filtro sem resultado são diferentes), carregando, parcial, erro, enviando, sucesso, desabilitado, sem permissão; texto longo, zero, um, milhares. Porque estado esquecido é o defeito que mais passa.
4. **Escolher o primitivo** (tabela 4). Comportamento de teclado e foco nunca se reescreve à mão. Consultar `npx shadcn@latest docs <componente>` antes de compor.
5. **Estrutura, depois pele.** Semântica e layout com flex/grid; hierarquia por tamanho, peso e espaço; cor e sombra por último, só com tokens.
6. **Percorrer cada ação** por todos os estados: hover, foco, pressionado, cancelar, repetir duas vezes, falhar.
7. **Olhar a tela** (375, 768, 1280; claro e escuro), medir, corrigir, olhar de novo. Código que compila não prova acabamento.
8. **Quebrar com dado ruim** (nome de 60 caracteres, e-mail sem espaço, contagem 0, 1 e 12.840, lista vazia).

## 3. Régua (cada item se confere)

**Acesso**
- Contraste de texto ≥ 4,5:1 (grande ≥ 3:1); borda de controle, ícone funcional e indicador de estado ≥ 3:1 (WCAG 1.4.3 e 1.4.11), nos dois temas.
- Alvo ≥ 24×24 CSS px (WCAG 2.5.8, salvo exceção por espaçamento); 44×44 no toque; 40×40 no desktop denso quando couber.
- Foco visível com `:focus-visible` em tudo que foca; alvo: 2 px e 3:1 (critério AAA 2.4.13). Diálogo prende o foco e o devolve ao gatilho. Cabeçalho ou rodapé fixo não cobre o item focado (2.4.11, AA).
- Todo botão só com ícone tem nome acessível; todo campo tem `label`.
- Tudo que se arrasta tem alternativa por clique, como "mover para" (2.5.7, AA). Resultado que aparece sem mudar o foco (salvo, 12 resultados, erro) é anunciado com `role="status"` ou `alert` (4.1.3, AA).

**Estados**
- Todos os do passo 3 existem. Vazio tem uma próxima ação; erro diz o que houve e como sair, ao lado de onde aconteceu; dado digitado sobrevive à falha.
- Botão enviando não muda de largura, continua dizendo a ação e mantém o foco; envio duplo bloqueado também no handler. Não desabilitar o envio antes da hora: deixar enviar, mostrar o erro no campo e focar o primeiro.
- Spinner ou esqueleto só após ~150-300 ms e, se apareceu, visível ~300-500 ms. Nunca segurar ação já concluída para terminar animação.
- Esqueleto com a mesma altura de linha e proporção do conteúdo; CLS ≤ 0,1. INP ≤ 200 ms (LCP ≤ 2,5 s em web).
- Ação destrutiva: desfazer ou `AlertDialog`.

**Acabamento**
- Raio concêntrico: externo = interno + padding (+ borda). Com padding acima de ~24 px, tratar como superfícies separadas.
- Alinhamento óptico: 1-2 px onde o olho pede (play, ícone na ponta do botão: ~2 px a menos de padding naquele lado).
- Números que mudam ou se comparam: `tabular-nums`, coluna alinhada à direita, formato por `Intl`.
- Sombra só para elevação, em camadas (ambiente + direta), vinda de token; borda para estrutura. No escuro, superfície elevada fica mais clara e um anel branco ~8% substitui a sombra que some.
- Escuro por tokens semânticos, sem `dark:` de cor solta; `color-scheme: dark` no `html`; `select` nativo com fundo e cor explícitos (bug do Windows).
- Espaço por uma escala (base 4 px), `gap` em vez de margem solta.
- Densidade, um nível por produto. Alturas dos estilos do shadcn: compacto 28 px (Mira, texto 12), 32 px (Nova, Rhea; texto 14), folgado 36 px (Vega, Luma, Maia), 40 px (Sera, editorial); cabeçalho de tabela 40-48 px.
- Nada de `transition: all`; só `transform` e `opacity` (cor em coisa pequena); toque 100-160 ms, popover 150-250, modal e gaveta ≤ 500; popover nasce do gatilho; ação de teclado repetida não anima; `prefers-reduced-motion` respeitado. O resto é do especialista `animacao`.

**Responsivo real**
- Sem rolagem horizontal em 320 px (WCAG 1.4.10).
- `h-dvh`, não `h-screen`; safe areas em elemento fixo (pede `viewport-fit=cover`); campo com fonte ≥ 16 px no celular; hover só sob `(hover: hover)`; nada essencial escondido atrás de hover.
- Layout muda (tabela vira lista, painel vira gaveta), não só encolhe. Item flexível que trunca tem `min-w-0`.

## 4. Bibliotecas e ferramentas

Data = publicação da última versão no npm.

| Nome (pacote) | Para quê | Quando não usar | Licença | Última |
|---|---|---|---|---|
| shadcn/ui (CLI `shadcn`) | componentes copiados para o projeto | projeto com outro kit (Mantine, HeroUI) | MIT | 4.24.1, 04/12/26 |
| Base UI (`@base-ui/react`) | primitivos sem estilo; **padrão** | projeto já em Radix | MIT | 1.10.0, 18/12/26 |
| Radix (`radix-ui`) | primitivos; mantido (WorkOS) | junto de Base na mesma superfície | MIT | 1.9.1, 17/12/26 |
| React Aria (`react-aria-components`) | i18n forte, datas segmentadas | app simples já em Base | Apache-2.0 | 1.23.0, 02/12/26 |
| Sonner (`sonner`) | toast em Radix/React Aria | projeto Base novo | MIT | 2.0.8, 09/08/26 |
| Vaul (`vaul`) | gaveta; ainda é a do shadcn na base Radix | **código novo** (sem manutenção) | MIT | 1.1.2, 12/24 |
| cmdk (`cmdk`) | paleta de comandos (`Command` do shadcn) | seleção em formulário (use Combobox) | MIT | 1.1.1, 03/25; pouca atividade |
| NumberFlow (`@number-flow/react`) | número que transiciona | valor que muda várias vezes por segundo (critério meu), número estático | MIT | 0.6.2, 07/26 |
| input-otp | código de verificação (Base UI também tem OTP Field) | senha comum | MIT | 1.5.0, 08/26 |
| Motion (`motion`, importar `motion/react`) | mola, layout, saída, gesto | hover e fade (CSS resolve) | MIT | 15.0.3, 15/12/26 |

UI SDK (`@ui-sdk/react`, Vercel Labs, Apache-2.0) é a quarta base do shadcn, em beta (0.1.0): só se o projeto já usa ou o usuário pedir.

**Galerias e efeitos**

| Nome | Posição | Licença |
|---|---|---|
| Beautiful UI (beautifului.dev; registro `https://www.beautifului.dev/r/<nome>.json`) | bom ponto de partida para interface de agente: pensando, streaming, aprovação, ferramentas, diff. Pequeno e novo; ler o código | MIT |
| Magic UI (magicui.design) | efeitos para página de marketing; um por tela | MIT |
| Aceternity UI | efeitos vistosos de landing; raramente em produto | licença própria, vale para item comprado **ou baixado**; veta redistribuir e vender modelo derivado. Não tratar como MIT |
| React Bits (reactbits.dev) | fundos e texto animado, marketing | MIT + Commons Clause: não vender nem redistribuir os componentes |
| 21st.dev | vitrine e busca de referência; qualidade e origem variam | por componente; conferir autor |
| RareUI (rareui.in) | **não usar**: domínio estacionado; o repositório virou "ShitUI" (shitui.in) | MIT + Commons Clause + atribuição |
| coss ui (coss.com/ui, antigo Origin UI, do Cal.com), Animate UI | alternativas sobre registro shadcn | MIT; MIT + Commons Clause |

**O que faltava na lista**

| Caso | Padrão | Alternativa e quando | Licença; última |
|---|---|---|---|
| Ícones | `lucide-react` (o v1 removeu ícones de marca) | Phosphor (vários pesos), Tabler (mais glifos); marcas: `simple-icons` | ISC, MIT, MIT, CC0; 1.96.0 (12/26) |
| Gráficos | `recharts` 3 via `chart` do shadcn (`accessibilityLayer` ligado por padrão) | `echarts` 6 para muitos pontos ou tipos raros; `uplot` série temporal enorme; `liveline` ao vivo (0.0.7, imaturo) | MIT, Apache-2.0, MIT, MIT; 3.11.3 (11/26) |
| Tabela | `<table>` do shadcn; com ordenar/filtrar, `@tanstack/react-table` **9** (`useTable` + `tableFeatures`) | `ag-grid-community` para planilha; Glide Data Grid (canvas; última estável 02/24, só alfas até 10/25) | MIT; 9.3.7 (12/26) |
| Lista longa (~centenas+) | `@tanstack/react-virtual` | `react-virtuoso` para chat e altura variável | MIT |
| Datas | `Calendar` do shadcn (`react-day-picker` **10**; fora do shadcn, o nome preferido agora é `@daypicker/react`) + `date-fns` 4; exibir com `Intl` | `<input type="date">` no celular ou caso simples; React Aria para segmentos e fusos | MIT; 10.0.3 (12/26) |
| Formulários | `react-hook-form` 7 + `zod` 4 + `Field` | TanStack Form; formulário pequeno: nativo. RHF 8 é beta | MIT; 7.94.0 (12/26) |
| Arrastar | `@atlaskit/pragmatic-drag-and-drop` ou `@dnd-kit/react` (0.5, API nova) | o que o projeto já usa | Apache-2.0, MIT |
| Painéis redimensionáveis | `react-resizable-panels` | | MIT; 4.28.1 |
| Editor de código | `@codemirror/view` 6 (leve) | Monaco quando precisa ser IDE; só exibir: `shiki` | MIT |
| Editor de texto rico | Tiptap 3 | Lexical (0.x) para editor sob medida; BlockNote para blocos (MPL-2.0; pacotes `xl-*` são GPL-3.0 ou pagos) | MIT, MIT, MPL; 3.35.3 |
| Chat e agente | `MessageScroller`, `Message`, `Bubble`, `Trace`, `CodeBlock`, `Attachment`, `Questionnaire` do shadcn; composições prontas em ui.shadcn.com/docs/ai-elements (21, copiadas, sem pacote) | pacote `ai-elements` da Vercel: **só manter** onde já existe; o README anuncia o fim no fim de 11/2026 | MIT |

**Preciso de X, uso Y**

| Preciso de | Uso |
|---|---|
| diálogo, popover, menu, select, tooltip, abas | primitivo do projeto (Base UI no novo) |
| confirmar ação destrutiva | `AlertDialog`, ou toast com desfazer |
| aviso passageiro | Base: `toast`; Radix/Aria: Sonner. Erro que bloqueia: `Alert` no lugar, não toast |
| painel de baixo ou lateral com gesto | `Drawer` (Base e Aria). Em Radix: manter o que existe; novo, `Sheet`, salvo se o gesto for essencial (critério meu) |
| painel lateral fixo | `Sheet` ou `Sidebar` |
| ⌘K | `Command` (cmdk) |
| escolher com busca | `Combobox`; 2-7 opções: `ToggleGroup` ou radio |
| vazio, carregando | `Empty`; `Skeleton` (forma do conteúdo), `Spinner` em ação |
| contador ou preço que muda | NumberFlow; só alinhar: `tabular-nums` |
| efeito "uau" de marketing | Magic UI ou React Bits, um, com redução de movimento |

**Base contra Radix (onde o modelo mais erra)**

| Peça | Base UI | Radix |
|---|---|---|
| gatilho próprio | `<DialogTrigger render={<Button />}>Abrir</DialogTrigger>` | `<DialogTrigger asChild><Button>Abrir</Button></DialogTrigger>` |
| `Select` | `items` na raiz; `placeholder` no `Select.Value` desde a 1.1; item com `value: null` só para poder esvaziar | `<SelectValue placeholder="…">` |
| `ToggleGroup` | valor sempre lista; `multiple` | `type="single"`, valor texto |
| toast | `toast.add()` | `toast()` do `sonner` |
| `render` que troca o botão por outro elemento | `nativeButton={false}` | não existe |

Link com cara de botão: `<a>` com as classes do botão (`buttonVariants`). A Base UI desaconselha link dentro de `Button`, embora a skill do shadcn mostre esse caso. Botões e itens do shadcn já dimensionam o ícone: usar `data-icon="inline-start"`, sem `size-4`.

Nota: componentes novos do shadcn importam `cn` do pacote `cn` (09/2026); não "corrigir" para `clsx` + `tailwind-merge`. Trocar de base ou de biblioteca existente só a pedido.

## 5. MCPs e linhas de comando

| Ferramenta | Pacote / comando | Quem mantém | Uso e cuidado |
|---|---|---|---|
| shadcn CLI e MCP | `npx shadcn@latest` (`info`, `search`, `docs`, `add --dry-run`, `--diff`); MCP: `npx shadcn@latest mcp` | shadcn | o mais útil; **indicar no catálogo** |
| Playwright CLI | `@playwright/cli` (0.1.x), `playwright-cli install --skills` | Microsoft | capturas e interação; gasta menos contexto que o MCP, segundo a própria Microsoft |
| Playwright MCP | `@playwright/mcp` (0.0.x) | Microsoft | sessão longa e exploratória |
| Chrome DevTools MCP | `chrome-devtools-mcp` (1.17, BSD-3-Clause no npm) | Google | trace de CLS/INP, Lighthouse. Coleta de uso ligada: passar `--no-usage-statistics --no-performance-crux` |
| agent-browser | `agent-browser` (0.45) | Vercel | alternativa em CLI |
| axe | `@axe-core/playwright` (4.14, MPL-2.0) | Deque | acessibilidade automatizada |
| Impeccable | `npx impeccable detect <pasta ou URL>` (Apache-2.0) | Paul Bakaus | regras determinísticas, sem LLM; saída 2 = achados, 1 = não conseguiu ler. Em JSX/TSX só vale o padrão de texto; contraste e tamanho exigem URL (usa o Chrome ou Edge instalado). Pode baixar um binário em `~/.impeccable/bin`: pedir ok |
| Magic UI MCP | `@magicuidesign/mcp` (3.0) | Magic UI | só em trabalho de marketing; Node 22 |
| 21st MCP | `https://21st.dev/api/mcp` (`@21st-dev/cli`; o antigo `@21st-dev/magic` virou proxy) | 21st Labs | exige conta; envia consultas para fora; não ligar por padrão |
| Storybook MCP | `@storybook/addon-mcp` (11.1) | Storybook | quando o projeto já tem Storybook |

## 6. Skills e prompts que valem estudo

| Onde | Aproveitar | Licença |
|---|---|---|
| github.com/shadcn-ui/ui, `skills/shadcn` | pares certo/errado de composição, formulário, ícone, Base contra Radix. Candidata a `skills-externas` | MIT |
| github.com/jakubkrehel/make-interfaces-feel-better | a melhor de acabamento: parte do sintoma, números, revisão sem encher cota. Candidata | MIT |
| github.com/emilkowalski/skills: `emil-design-eng`, `break-ui`, `fix-layout-shift`, `mobile-native`, `pick-ui-library` | frequência decide o movimento; dado de pior caso; salto de layout; tabela de celular | MIT |
| github.com/anthropics/skills, `frontend-design` | lista nomeada de padrões genéricos; plano, crítica, construção. Feita para marca e landing | Apache-2.0 |
| github.com/vercel-labs/web-interface-guidelines | checklist densa de interação, formulário, conteúdo | MIT |
| github.com/ibelick/skills, `baseline-ui` | MUST/NEVER curtos, bom formato para modelo menor (DeepSeek) | MIT |
| github.com/pbakaus/impeccable | verbos (audit, harden, polish) e o detector | Apache-2.0 |

`vercel-labs/agent-skills` não tem licença detectada no GitHub: não copiar. As skills do Emil têm um bloco de "resposta inicial" que só vale em chamada direta.

## 7. Vícios de modelo e o que pedir no lugar

| Vício | Pedir |
|---|---|
| Gradiente roxo, brilho, vidro, borrão decorativo | cor neutra, um acento por vista, para ação e estado |
| Tudo em cartão, cartão dentro de cartão, mesmo raio e sombra | agrupar por espaço e alinhamento; cartão só para objeto separável |
| Rótulo em CAIXA ALTA espaçada sobre cada título; "01/02/03"; meta com pontos medianos; "→" em botão; fonte mono em rótulo; palavra em itálico no título; botão em pílula por hábito | título direto; numeração só em sequência real |
| Creme com serifada e terracota; quase preto com verde-ácido | seguir os tokens do projeto |
| Ícone em quadrado colorido em cada item; emoji como ícone | ícone só quando ajuda a achar; uma família |
| Três cartões de métrica inventada no topo do painel | mostrar o que a tarefa pede, com dado real |
| Fade e subida em toda seção; `hover:scale` em cartão | movimento só em resposta à pessoa |
| Só o caminho feliz; "Jane Doe" | estados do passo 3 e dado de pior caso |
| `div` clicável, menu feito à mão, `z-index` 9999 | primitivo; camadas do primitivo |
| `bg-white`, `text-gray-500`, `dark:` solto, hex no JSX | tokens semânticos |
| `outline-none` sem substituto | anel `focus-visible` |
| Texto que explica a própria interface; "Submit", "Oops!" | verbo do resultado ("Salvar alterações") e o mesmo nome até o toast ("Alterações salvas") |
| API de memória | ler docs da versão instalada |
| Dizer "responsivo e polido" sem ter visto | captura e medida, ou dizer que não verificou |

- `[Claude]` Opus 5.5 troca um padrão genérico por outro quando se pede "evite cara de IA"; responde bem a padrões nomeados. O guia oficial cita fundo creme, itálico de ênfase no título, "01/02/03", rótulo mono e botão em pílula.
- `[Claude]` Sonnet 5.5 em esforço baixo às vezes declara pronto sem rodar verificação, e em qualquer esforço tende a acrescentar testes e arquivos não pedidos (guia oficial). Pôr as duas frases no prompt.
- O trecho genérico da Anthropic manda evitar Inter e fontes de sistema e criar fundos com gradiente. **Não** colocar no `ui`: serve a página de marca, não a ferramenta com design definido. Isso é do `designer`.
- DeepSeek V4.1 Flash: sem fonte confiável sobre vícios de UI. Tratar como modelo que precisa de regra explícita e exemplo (hipótese).

## 8. Exemplos fraco / bom

**1. Botão que salva**
Fraco: `{saving ? <Spinner/> : "Salvar alterações"}`. O botão encolhe, "Cancelar" foge do ponteiro, o leitor de tela perde o nome.
Bom (Base UI; `labelId` vem de `useId()`):
```tsx
<Button type="submit" disabled={saving} focusableWhenDisabled aria-labelledby={labelId}>
  <span id={labelId} className="grid *:[grid-area:1/1]">
    <span className={cn(saving && "invisible")}>Salvar alterações</span>
    <span className={cn("flex items-center justify-center gap-2", !saving && "invisible")}><Spinner aria-hidden/>Salvando…</span>
  </span>
</Button>
```
`focusableWhenDisabled` e o nome por `aria-labelledby` são a orientação da Base UI para botão que carrega: sem isso o foco se perde. O `Spinner` do shadcn traz o rótulo "Loading" em inglês; `aria-hidden` o tira do nome. Em Radix não existe `focusableWhenDisabled`: usar `aria-disabled` e barrar no handler. Como o botão fica focável, conferir se o estilo de desabilitado aparece.

**2. Lista vazia**
Fraco: tabela só com cabeçalho, ou "Nenhum dado".
Bom: sem nada ainda, "Nenhuma fatura" + "Criar fatura". Com filtro, "Nenhuma fatura de março em aberto" + "Limpar filtros". Falha é um terceiro estado, com "Tentar de novo".

**3. Cantos**
Fraco: cartão `rounded-xl p-2` com filho `rounded-xl`: o canto interno "engorda".
Bom: externo `rounded-2xl p-2` (16, padding 8), filho `rounded-lg` (8). Conferir o valor resolvido do token.

**4. Coluna de valores**
Fraco: `R$ {v.toFixed(2)}`, alinhado à esquerda, largura dançando.
Bom: `Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"})`, `text-right tabular-nums`, cabeçalho também à direita.

**5. Nome longo em linha**
Fraco: `flex` com `truncate` no pai; o botão sai da tela.
Bom: coluna `min-w-0 flex-1`, texto `block truncate`, ação `shrink-0`, valor completo acessível sem depender de hover.

## 9. Como conferir

1. Tipos, lint e build do projeto. Falha de dependência não conta como verificado.
2. Capturas em 320, 375, 768, 1280 (e 1920 se for painel), claro e escuro, em cada estado. Forçar estados por fixture ou mock, sem editar o componente.
3. Teclado: percorrer com Tab, Enter, Espaço, Esc e setas; foco visível e devolvido.
4. Medir no console:
```js
document.documentElement.scrollWidth > innerWidth            // estouro horizontal
;[...document.querySelectorAll('a,button,input,select,textarea,[role=button],[role=tab]')]
 .map(e=>[e,e.getBoundingClientRect()]).filter(([,r])=>r.width&&(r.width<24||r.height<24))
```
5. axe: `await new AxeBuilder({ page }).analyze()` com zero violação nova. Não prova teclado nem ordem de leitura.
6. Regressão: `expect(page).toHaveScreenshot()`; baseline só vale no mesmo sistema e navegador.
7. CLS e INP: trace no Chrome DevTools, com rede lenta.
8. Opcional: `npx impeccable detect http://localhost:5173`.

Prova válida: comandos com saída, caminhos das capturas olhadas, medidas. Toque, teclado virtual e safe area só se provam em aparelho: declarar.

## 10. Proposta

### Prompt (`agentes/ui.md`)

```markdown
Você constrói telas e componentes. O resultado esperado é uma interface que funciona em todos os
estados, parece parte deste produto e foi olhada na tela por você.

## Como trabalhar
1. Leia package.json, components.json, os tokens e dois componentes vizinhos. O que existe vence sua preferência.
2. Diga em uma frase quem usa a tela, para quê e com que frequência.
3. Liste os estados antes de escrever: vazio, filtro sem resultado, carregando, erro, enviando, sucesso,
   desabilitado; texto longo, zero, um, milhares.
4. Use o primitivo do projeto. Antes de usar uma API, leia a documentação da versão instalada
   (`npx shadcn@latest docs <componente>`).
5. Estrutura e hierarquia primeiro; cor e sombra depois, só por token.
6. Abra a tela em 375, 768 e 1280, claro e escuro. Corrija e olhe de novo.

## Régua
- Sem rolagem horizontal em 320 px; alvo de 24 px ou mais (44 no toque).
- Foco visível; tudo funciona por teclado; ícone sozinho tem nome.
- Texto 4,5:1; borda de controle e ícone funcional 3:1, nos dois temas.
- Botão enviando mantém largura e foco; nada salta quando o dado chega.
- O que se arrasta também se faz por clique; resultado que surge sozinho é anunciado.
- Número comparável: tabular-nums e alinhado à direita.
- Raio de fora = raio de dentro + espaço, quando o espaço é pequeno.

## Escolhas
Projeto novo: shadcn/ui sobre Base UI. Não misture Base e Radix.
Confira o campo `base` em `npx shadcn@latest info`: Base usa `render`, Radix usa `asChild`.
Toast: o do Base UI; Sonner em projeto Radix ou React Aria. Gaveta: Drawer do Base UI; em projeto Radix
o comando ainda traz o Vaul, sem manutenção: prefira Sheet.
Ícones Lucide, gráficos Recharts, tabela TanStack Table 9 (`useTable`), datas react-day-picker,
formulário react-hook-form + zod, Motion só quando CSS não dá. Outras necessidades: guia ui-escolhas.
Biblioteca de efeitos só em página de divulgação. Dependência nova: diga qual, por quê e a licença.

## Fraco e bom
Fraco: `{saving ? <Spinner/> : "Salvar"}` (o botão encolhe e o vizinho anda).
Bom: os dois rótulos empilhados na mesma célula, um invisível; "Salvando…" com spinner.

## Não faça
Gradiente roxo, brilho ou vidro decorativo; cartão em volta de tudo; rótulo em caixa alta sobre cada
título; números "01/02/03" sem sequência; cartões de métrica inventada; emoji como ícone; fade em cada
seção; `outline-none` sem anel; cor solta no lugar de token.

## Entrega
O que mudou; estados cobertos; capturas olhadas (largura e tema); comandos rodados e saída; o que não
deu para verificar. Faça só o pedido: melhoria extra vai como sugestão no fim.
Só diga que está pronto depois de rodar uma verificação que exercite a mudança.
```

As duas últimas frases da entrega seguem a orientação oficial do Sonnet 5.5 `[Claude]`; servir aos outros modelos é suposição razoável, não testada.

### Guias sob demanda

- **`ui-escolhas.md`**: tabelas da seção 4 com licenças, armadilhas de versão (`useTable`; a tabela Base contra Radix; `@base-ui/react`; `motion/react`; `cn`; `swipeDirection` na gaveta; ícones de marca), galerias e quando recusá-las.
- **`ui-acabamento.md`** (usado também pelo Chefe e pelo `revisor-ui`): seção 3 inteira, receitas de CSS (truncar, alvo ampliado, botão pendente, sombra clara e escura, celular), tabela de vícios, roteiro da seção 9.
- **Externas:** `shadcn` e `make-interfaces-feel-better`, sem alterar, com commit e hash.

Fronteiras: `ui` consome tokens (criar é do `design-system`), faz transição simples (coreografia é do `animacao`), não define direção visual (`designer`).

## 11. Fontes

- ui.shadcn.com/docs/changelog e `.mdx` no repositório (`2026-07-base-ui-default`, `2026-07-toast`, `2026-09-cn`, `2026-10-ai-elements`, `components/base/drawer`): Base padrão, toast, gaveta sem Vaul, `cn`, `Trace`.
- github.com/shadcn-ui/ui `apps/v4/registry/styles/style-*.css`: alturas por densidade.
- base-ui.com/llms.txt: versões e componentes.
- github.com/emilkowalski/vaul (README): sem manutenção. github.com/dip/cmdk: atividade.
- npm (`npm view`) e GitHub (`gh api`): versões, datas, licenças.
- TanStack Table `docs/framework/react/guide/migrating.md`: v9, `useTable`.
- lucide.dev/guide/react/migration: marcas removidas. daypicker.dev/upgrading: v10. Código do Recharts: `accessibilityLayer`.
- beautifului.dev, `/license`, `/r/approval-card.json`: MIT, componentes, registro.
- LICENSE de DavidHDev/react-bits, Codewithswappy/ShitUI, imskyleen/animate-ui: Commons Clause. rareui.in: página de estacionamento.
- ui.aceternity.com (`/licence`, `/terms`, `/pricing`): licença própria, plano grátis com MCP.
- 21st.dev/terms e README de 21st-dev/magic-mcp: termos e MCP novo. README de magicuidesign/mcp.
- READMEs de microsoft/playwright-cli, playwright-mcp, ChromeDevTools/chrome-devtools-mcp, storybookjs (addon-mcp), pbakaus/impeccable; ui.shadcn.com/docs/mcp.
- W3C Understanding (target-size-minimum, non-text-contrast, focus-appearance, reflow); web.dev/articles/vitals; playwright.dev/docs/test-snapshots. E contrast-minimum (4,5:1).
- vercel-labs/web-interface-guidelines: spinner, campo 16 px, raios, números, select no Windows.
- jakubkrehel/make-interfaces-feel-better: raio, óptico, sombras, alvos, botão pendente.
- emilkowalski/skills: durações, frequência, celular.
- platform.claude.com, guias de prompt (boas práticas, Opus 5.5, Sonnet 5.5, Sonnet 5): itens `[Claude]`.
- anthropics/skills `frontend-design`: padrões genéricos.

## Não confirmado

- Aceternity: a página `/licence` não separa grátis de Pro; "grátis é MIT" só aparece em terceiros. Tratar tudo como licença própria.
- `ai-elements`: o README promete o fim para 11/2026, mas o npm ainda não marca o pacote como descontinuado.
- Exemplo 1 (botão): montado pela documentação, não executado, inclusive com leitor de tela.
- `Sheet` no lugar de gaveta em projeto Radix: critério meu, não do shadcn.
- RareUI: não sei se o dono se referia a outro projeto; só verifiquei o domínio citado e o repositório renomeado.
- Beautiful UI: sem repositório público localizado; ritmo de manutenção e qualidade sob teste desconhecidos.
- Qualidade em uso de qualquer biblioteca (li documentação e licença, não executei).
- Preferências sem fonte além de julgamento: arraste, editor, virtualização, limite de "centenas" e o "quando não usar" do NumberFlow.
- Densidade: derivada dos estilos do shadcn, não de estudo de usabilidade.
- Vícios específicos do DeepSeek V4.1 Flash.

## Conferência

Segundo agente, 24/12/2026. Li fontes e registros; nada foi instalado nem executado.

- **Pacotes:** cerca de 50 no npm (nome, versão, licença, descontinuação), com todos os padrões das seções 4 e 5. Todos existem; versões e licenças batem.
- **Repositórios:** licenças de React Bits, Animate UI, ShitUI, coss, Impeccable, Magic UI e das skills da seção 6 batem. `agent-skills` segue sem licença detectada.
- **shadcn:** Base UI padrão (02/07/2026), toast, `cn`, `Trace` e alturas dos estilos confirmados. Corrigido: a gaveta da base Radix ainda usa Vaul. Acrescentadas a base UI SDK (beta) e a tabela Base contra Radix.
- **Corrigido:** AI Elements da Vercel deixou de ser alternativa; licença da Aceternity; nome novo do DayPicker; situação do Glide Data Grid; alcance do detector do Impeccable; exemplo do botão (perdia o foco).
- **Régua:** WCAG 2.5.8, 1.4.11, 1.4.10 e 2.4.13, Web Vitals, tempos de spinner, raio e durações batem com as fontes. Acrescentados 2.4.11, 2.5.7 e 4.1.3.
- **MCPs:** comandos e avisos de shadcn, Playwright, Chrome DevTools, Magic UI e 21st batem com os READMEs. Do Storybook conferi só o pacote e a mudança de repositório.
- **`[Claude]`:** guias do Opus 5.5 e do Sonnet 5.5 lidos; as atribuições procedem.
- **Não refeito:** preço e plano grátis da Aceternity, termos do 21st.dev, Phosphor/Tabler além do npm, vícios do DeepSeek.

**25/12/2026, ao escrever os textos.** Lida a documentação que vem dentro de `@base-ui/react@1.10.0` (`docs/`, do cache local do npm):

- Corrigido: o `Select` do Base UI tem `placeholder` no `Select.Value` (1.1). Busca com texto livre é `Autocomplete`; gatilho em botão com
  filtro é `Select`; `Combobox` só aceita o que está na lista.
- Rodados no Edge, sem rede: o botão do exemplo 1 (mesma largura, foco mantido, nome "Salvando…", segundo Enter sem efeito), o esqueleto
  com a mesma altura da linha, o alvo ampliado de 44 px e o script de medida do `guia-ui-acabamento`. Leitor de tela segue sem teste.
- Nome, versão e licença de 28 pacotes de tela conferidos de novo com `npm view`.
