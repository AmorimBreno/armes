# Pesquisa: design systems (especialista `design-system`)

Data: 24/12/2026. Matéria-prima para o prompt e o guia. **[proposta]** marca critério meu, sem fonte primária; o resto tem
fonte na seção 11.

## 1. Resumo: o que muda nos prompts

- Ler antes de criar: tema, componentes e convenção de nomes que já existem vencem qualquer padrão deste guia.
- Escolher a **fonte de verdade** pelo caso: só web com Tailwind v4, o CSS; várias plataformas ou Figma, JSON DTCG 2025.10.
- Componente usa só token semântico, em pares fundo/texto. Tema escuro é um segundo mapeamento, não inversão.
- Adoção em código existente: medir, travar o que é novo, migrar sem mudar o visual, só depois consolidar.
- Não basta escrever a regra: ligar lint que falha, contraste calculado por par e por tema, teste de acessibilidade por história.
- Token ou classe inventados são o erro mais caro. Todo nome usado precisa existir no arquivo de tema.

## 2. Método

1. **Inventário**: pilha (Tailwind 3 ou 4, CSS, CSS-in-JS), tema, `DESIGN.md`, `components.json`, biblioteca de base; contar
   cores cruas, valores arbitrários, `dark:` manuais, componentes duplicados. Sem número não se prova melhora.
2. **Escopo**: tokens, um componente, sistema ou reconciliação, para um pedido pequeno não virar biblioteca.
3. **Fonte de verdade**: uma só, com direção de geração; arquivo gerado não se edita.
4. **Camadas**: *primitivo* é o valor (`blue-600`), componente não usa; *semântico* é o papel (`primary`, `muted`,
   `border`), onde o tema troca; *de componente* só quando ele precisa variar sozinho. Curtis: a decisão nasce local e vira
   global quando uns três componentes precisam dela.
5. **Temas**: todos definem o mesmo conjunto de semânticos.
6. **Componentes** em ordem de dependência: acessibilidade vem de uma biblioteca de primitivas; o sistema cuida de
   aparência, variantes e composição.
7. **Migração**: a) tokens iguais aos valores atuais; b) trocar valor por token sem mudar pixel, por pasta, comparando
   capturas; c) consolidar quase-duplicados (13 e 14 px) à parte, com aprovação, porque muda o visual.
8. **Trava**: lint em `error` no novo e no migrado; a lista do legado só diminui **[proposta]**.
9. **Documentar** o que o código não diz: quando usar, quando não, um exemplo por caso.
10. **Versionar**: SemVer; depreciar com substituto antes de remover; codemod quando houver muitos usos.

## 3. Régua

### Tokens e temas
1. Zero cor crua fora dos arquivos de tema no que foi criado ou migrado (hex, `rgb()`, `hsl()`, `oklch()`, `bg-blue-500`).
2. Zero valor arbitrário (`p-[13px]`) sem exceção escrita com o motivo.
3. Nenhum componente cita primitivo. Semântico é alias, não valor repetido.
4. Nome diz papel, não aparência (`primary`, não `blue-button`); uma convenção só.
5. Todo tema cobre todos os semânticos, e `color-scheme` é declarado (controles nativos e rolagem acompanham).
6. No escuro, elevação clareia a superfície; sombra sozinha quase não aparece (Atlassian).
7. Contraste calculado, sem arredondar, em cada par e tema: texto 4,5:1; texto grande 3:1; borda de controle, ícone com
   sentido, foco e estado selecionado 3:1 (WCAG 2.2, 1.4.3 e 1.4.11). Cor com alfa se compõe sobre o fundo antes de medir.
8. Alvo de clique de 24 × 24 CSS px no mínimo, ou o espaçamento da exceção (2.5.8); 44 px como meta no toque **[proposta]**.

### Escalas
| Escala | Ponto de partida quando o projeto não tem | Base |
|---|---|---|
| Espaço | base 4 px; passos 1, 2, 3, 4, 6, 8, 12, 16 | `--spacing: 0.25rem` do Tailwind; passos **[proposta]** |
| Texto | em `rem`, até 6 estilos com nome (tamanho, altura, peso, tracking juntos) | **[proposta]** |
| Raio | até 4 valores e o "pílula"; raio interno = externo menos o recuo | concêntrico: docs do Tailwind; contagem **[proposta]** |
| Sombra | nenhuma, baixa, média, alta | **[proposta]** |
| Duração | 100 ms (retorno simples), 200 (mudança de estado), 300 (modal, painel); teto 500 | NN/g e Primer |
| Curva | padrão `cubic-bezier(0.2,0,0.38,0.9)`, saída `cubic-bezier(0.2,0,1,0.9)` | Carbon, "productive" |

Movimento sempre com alternativa em `prefers-reduced-motion`.

### API de componente
- Aparência por `variant` e `size` enumerados; nada de fileira de booleanos (`isPrimary isGhost isSmall`).
- Conteúdo por `children` e slots (compostos: `Card`, `CardHeader`, `CardContent`), não por `title`, `footer`, `renderX`.
- Repassa `className`, `ref` e atributos nativos; controlado e não controlado quando há estado.
- Contrato claro: a página muda posição e largura; cor, padding e raio são do componente.
- Estados desenhados: padrão, hover, foco visível, ativo, desabilitado; carregando, erro e vazio quando cabem.
- Matriz tamanho × estilo × estado acima de 30 combinações pede divisão (limite da skill do Figma).

### Versão
- Quebra (major): renomear ou remover token, prop ou variante; mudar padrão; mudança visual que altera o layout ao redor.
- Token que sai: `$deprecated` com o substituto, pelo menos uma versão minor antes **[proposta]**.

### Excelente contra aceitável
Aceitável: tokens existem e os componentes usam. Excelente: além disso, o erro é impossível ou falha sozinho (paleta
padrão removida, lint com mensagem que ensina o conserto, par de contraste no teste), o legado tem número antes e depois,
e quem chega (pessoa ou agente) descobre o componente certo pela descrição.

## 4. Bibliotecas e ferramentas

Versão e data = publicação da última versão no npm, consultada em 24/12/2026.

| Nome / pacote | Para que | Quando não usar | Licença | Última |
|---|---|---|---|---|
| Tailwind v4 `tailwindcss` | tema em CSS (`@theme`) | navegador abaixo de Safari 16.4, Chrome 111, Firefox 128 | MIT | 4.3.5, 06/11/26 |
| `@tailwindcss/upgrade` | migrar v3 para v4 (Node 20+) | sem branch limpa para revisar o diff | MIT | 4.3.5, 06/11/26 |
| `style-dictionary` | DTCG para CSS, iOS, Android, JS | só web; precisa de resolver (ainda não tem) | Apache-2.0 | 5.8.1, 16/12/26 |
| `@terrazzo/cli` + `plugin-css`, `plugin-tailwind` | DTCG com resolver, lint e contraste | projeto já em Style Dictionary sem dor | MIT | 2.11.0, 27/11/26 |
| `@google/design.md` | ler, validar e exportar `DESIGN.md` | como sistema completo (formato ainda "alpha") | Apache-2.0 | 0.5.0, 10/12/26 |
| `shadcn` (CLI) | componentes copiados para o projeto | projeto com biblioteca própria ou sem React/Tailwind | MIT | 4.24.1, 04/12/26 |
| `cn` | juntar classes (substitui `clsx`+`tailwind-merge` no shadcn) | projeto que já usa `tailwind-merge` sem motivo para trocar | MIT | 0.5.2, 02/11/26 |
| `@base-ui/react` | primitivas sem estilo; padrão do shadcn desde 07/26 | projeto já em Radix ou React Aria | MIT | 1.10.0, 18/12/26 |
| `radix-ui` | primitivas sem estilo | projeto novo sem razão específica | MIT | 1.9.1, 17/12/26 |
| `react-aria-components` | acessibilidade e internacionalização exigentes, datas | interface simples | Apache-2.0 | 1.23.0, 02/12/26 |
| `class-variance-authority` | variantes; é o que o shadcn usa | partes com várias classes coordenadas | Apache-2.0 | 0.7.1, 26/11/24 |
| `tailwind-variants` | variantes com slots | componente simples; projeto já em `cva` | MIT | 4.2.0, 23/12/26 |
| `@radix-ui/colors` | rampas de 12 passos com papel por passo | marca já define a paleta | MIT | 3.0.0, 02/10/23 |
| `culori` ou `colorjs.io` | converter cor e calcular contraste em script | ferramenta do projeto já mede | MIT | 4.0.2, 27/06/25; 0.7.1, 24/07/26 |
| `storybook` + `addon-a11y` | catálogo, teste por história | projeto pequeno sem catálogo: uma rota de vitrine basta. v11 pede Node 22.12 | MIT | 11.1.0, 22/12/26 |
| `jscodeshift`, `@ast-grep/cli` | codemods | poucos usos: editar à mão | MIT | 17.4.1, 07/12/26; 0.51.4, 12/12/26 |

Outros: regressão visual hospedada, `chromatic` (19.0.3, MIT na CLI; sem conta, capturas do Playwright); versão e changelog,
`@changesets/cli` (3.2.0, MIT). `apca-w3` (0.1.9, 2022, licença restrita) não é critério de conformidade.

**Padrões por caso**
- Web só, Tailwind v4: `:root` e `.dark` com semânticos, expostos por `@theme inline`; `cva`; sem JSON intermediário.
- Web sem Tailwind: propriedades CSS em camadas, lint com `stylelint`.
- Várias plataformas, várias marcas ou Figma: DTCG com Terrazzo (projeto novo) ou Style Dictionary (já usa).
- Projeto em shadcn: seguir `shadcn info --json` (base `base`, `radix` ou outra) e não trocar de base sem pedido.

**Fatos de Tailwind v4 que mudam código**
- Namespaces: `--color-*`, `--spacing-*`, `--text-*`, `--radius-*`, `--shadow-*`, `--ease-*`, `--animate-*` e outros. **Não há
  `--duration-*`**: duração é variável comum, usada como `duration-(--duration-fast)`.
- `@theme inline` quando o token aponta para outra variável; `@theme static` para emitir todas.
- `--color-*: initial` remove a paleta padrão (ótimo em projeto novo; quebra código existente).
- Modo escuro por classe: `@custom-variant dark (&:where(.dark, .dark *));`, ou por `data-theme`. Três opções: claro,
  escuro, sistema, aplicadas no `head` para não piscar.
- `light-dark()` é alternativa CSS (todos os navegadores desde 05/2024); conferir os alvos do projeto.
- Tamanho de texto próprio (`text-hero`) pode ser lido como cor pelo `cn` e sumir: registrar em `cn/config` (ou usar
  `cn build`), ou criar `@utility type-*`.

**DTCG 2025.10** (relatório estável do grupo comunitário, não é padrão W3C)
- Arquivo `.tokens.json`; token tem `$value`; `$type` no token ou herdado do grupo; alias `"{grupo.token}"`.
- Nome não começa com `$` nem tem `{`, `}` ou `.`.
- Cor é objeto `{colorSpace, components, alpha?, hex?}`; dimensão `{value, unit: "px"|"rem"}` (sem `em` nem `%`); duração
  `{value, unit: "ms"|"s"}`; `lineHeight` é número.
- `$deprecated`, `$description`, `$extensions` (preservar o que não entende), `$root` para o valor base do grupo.
- Temas: módulo Resolver (`.resolver.json`, `sets`, `modifiers`, `resolutionOrder`).
- Style Dictionary 5: cor, dimensão e duração novas funcionam; Resolver e gradiente ainda abertos (issue 1590).

**Figma:** importa DTCG como modo de variável (um arquivo por modo, mesmos tokens e tipos), mas **só cor sRGB ou HSL,
dimensão em px, duração em s e fontFamily como texto único**. OKLCH e `rem` exigem uma saída de build própria.

## 5. MCPs e linhas de comando

| Pacote / endereço | Quem mantém | Uso | Cuidado |
|---|---|---|---|
| `shadcn` (`npx shadcn@latest mcp`; `info --json`, `docs`, `search`, `add`, `diff`) | shadcn | registro e docs de componentes | instala código de terceiros: revisar |
| `@storybook/addon-mcp` (`http://localhost:6006/mcp`) | Storybook | listar componentes, rodar testes | exige Storybook rodando; a doc recomenda as skills na maioria dos casos. O repositório `storybookjs/mcp` está arquivado |
| Figma remoto `https://mcp.figma.com/mcp` | Figma | variáveis, componentes, escrita no canvas | assento View/Collab: 20 chamadas/mês; Dev 200 a 600/dia; OAuth é do usuário |
| `figma-developer-mcp` | GLips (terceiro) | leitura de layout por token de API | não é oficial |
| `@playwright/mcp` / `chrome-devtools-mcp` | Microsoft / Google | ver a tela, estilos calculados, capturas | |
| `npx tz init\|check\|lint\|build\|bundle` | Terrazzo | validar e gerar DTCG | |
| `npx @google/design.md lint\|diff\|export --format css-tailwind\|dtcg` | Google Labs | `DESIGN.md` | contraste só nos pares declarados em `components` |

## 6. Skills e prompts públicos

| Endereço (github.com/…) | Licença | O que aproveitar |
|---|---|---|
| `shadcn-ui/ui` → `skills/shadcn/` | MIT | ler o projeto antes (`info --json`); regras certo/errado; `design-system.md`: mapa de papéis, alturas de controle que mudam juntas, relatar pares abaixo de 4,5:1 e cada desvio |
| `shadcn-ui/lint` | MIT | mensagem de lint que diz o que usar no lugar; contratos por componente |
| `figma/mcp-server-guide` → `skills/figma-generate-library` | sem licença declarada (só estudar) | escopo travado, definição de pronto, semântico como alias, teto de 30 variantes |
| `primer/primitives` → `DESIGN_TOKENS_GUIDE.md` e `$extensions."org.primer.llm"` | MIT | uso e proibição escritos no próprio token; tabela de pares obrigatórios; marcar token não encontrado |
| `vercel-labs/agent-skills` → `skills/composition-patterns` | MIT (no frontmatter) | contra proliferação de booleanos |
| `google-labs-code/design.md` | Apache-2.0 | formato e linter; par com o especialista `designer` |

## 7. Vícios de modelo (observação de prática; não achei estudo formal)

| Vício | Pedir no lugar |
|---|---|
| Inventa token ou classe (`bg-surface-2`) | abrir o tema e usar o que existe; se falta, propor o token e criá-lo nos dois temas |
| Escreve Tailwind 3 em projeto 4 (`tailwind.config.js`, `@tailwind base`) | conferir a versão instalada antes |
| Três camadas para um app de quatro telas | semânticos e pronto; componente-token só com motivo |
| Cria `Button2` ou reescreve o que existe | procurar componente e variante antes |
| `dark:` espalhado | trocar o valor do semântico |
| Tema escuro por inversão | mapear papel por papel e medir |
| Booleanos e props para cada caso | `variant`, `size`, composição |
| `className` para repintar o componente na página | variante, ou posição e largura apenas |
| Troca valores e de quebra muda o visual na "migração" | dois passos: idêntico, depois consolidação aprovada |
| Declara "acessível" sem medir | tabela par, tema, razão |
| Traz paleta, fonte ou biblioteca novas | a identidade vem do projeto ou do `designer` |
| Documentação que repete a assinatura | quando usar, quando não, exemplo |
| Silencia o lint com `eslint-disable` | consertar, ou exceção com motivo aprovada |

## 8. Exemplos

**1. Nome de token**
- Fraco: `--blue-button: #2563eb;` e `<button class="bg-[var(--blue-button)] text-white">`.
- Bom: `--primary: oklch(...)`, `--primary-foreground: oklch(...)` em `:root` e `.dark`; `--color-primary: var(--primary)` em
  `@theme inline`; `<Button>` usa `bg-primary text-primary-foreground`. Troca de marca ou tema mexe num lugar.

**2. Tema escuro**
- Fraco: `<div class="bg-white text-gray-900 dark:bg-gray-900 dark:text-white">` em 40 arquivos.
- Bom: `bg-card text-card-foreground`; no `.dark`, o cartão é mais claro que o fundo; par medido nos dois temas.

**3. API**
- Fraco: `<Card title="Plano" showFooter footerAlign="right" isCompact hasIcon />`.
- Bom: `<Card size="sm"><CardHeader><CardTitle>Plano</CardTitle></CardHeader><CardFooter>…</CardFooter></Card>`.

**4. Adoção**
- Fraco: "Apliquei o design system no projeto" (busca e troca global, 120 arquivos, `13px` virou `12px`).
- Bom: "Criei tokens iguais aos valores atuais; migrei `components/form/` (9 arquivos), capturas iguais antes e depois.
  Cores cruas: 87 para 61. Há 4 cinzas quase iguais: unificar em 2 muda o visual; quer?"

**5. Lint**
- Fraco: no `AGENTS.md`, "use sempre os tokens".
- Bom: `no-raw-colors` e `no-arbitrary-values` em `error`, com mensagem "use uma cor de `src/index.css`", e o comando no
  script `lint`.

## 9. Como conferir

**Contagem antes e depois** (ajustar pastas e excluir o arquivo de tema):
```sh
rg -n "#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch|oklab)\(" src
rg -n "\b(bg|text|border|ring|fill|stroke|from|via|to|outline)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}" src
rg -n "[a-z]-\[[^\]]+\]" src      # arbitrários; revisar falsos positivos
rg -c "dark:" src
```

**Trava**
- Tailwind 4 com React, Vue ou Svelte: `@shadcn/lint` 0.2.5 (ESLint 9.30+ ou Oxlint 1.80+; não exige shadcn). Regras:
  `no-raw-colors`, `no-arbitrary-values`, `no-unknown-classes`, `no-restyle`, `require-static-classes`, `no-inline-styles`.
  É novo (09/2026); os ganhos publicados são do próprio autor.
- Alternativa madura: `eslint-plugin-better-tailwindcss` (`no-unknown-classes`, `no-conflicting-classes`,
  `no-restricted-classes`).
- CSS: `stylelint` + `stylelint-declaration-strict-value` para cor, raio, sombra, `font-size` e `z-index`.
- Saúde do CSS: `@projectwallace/css-code-quality`.

**Contraste**
- Nos tokens: `a11y/min-contrast` do Terrazzo, com os pares declarados; ou script com `wcagContrast` do `culori`.
- Na tela: axe (`@axe-core/playwright`) nos dois temas. No Storybook, `parameters.a11y.test: 'error'`; `'todo'` só avisa.
  O axe pega até 57% dos problemas; teclado e foco se conferem à mão.

**Visual e tipos:** `typecheck`, testes, capturas nos dois temas e em 2 larguras, antes e depois; a vitrine renderiza cada
variante × estado; console sem erro. **Tokens:** `tz check`; o build roda do zero e o diff do gerado é o esperado.

**Prova que vale:** comando e saída, contagens antes e depois, tabela de contraste, capturas. "Ficou consistente" não vale.

## 10. Proposta

### Prompt (`agentes/design-system.md`, corpo)

```md
Você é o especialista em design system. Entrega tokens, temas e componentes base que o resto do app consegue usar
sem adivinhar, e a prova de que funcionam.

## Como trabalhar
1. Leia o que existe: tema, DESIGN.md, componentes, components.json, versão do Tailwind, lint. A convenção do projeto
   vence a sua.
2. Diga o escopo: tokens, um componente, sistema ou migração. Não amplie sozinho.
3. Meça antes: cores cruas, valores arbitrários, classes de paleta, componentes repetidos.
4. Mantenha uma fonte de verdade. Só web: o CSS do tema. Várias plataformas ou Figma: JSON DTCG (carregue o guia).
5. Primitivo, semântico e, só com motivo, de componente. Componente usa semântico.
6. Em código existente: primeiro tokens iguais aos valores atuais e troca sem mudar o visual; consolidar valores
   parecidos é outro passo, com a lista para o usuário aprovar.
7. Trave com lint ou teste o que você corrigiu.

## Régua
- Nenhuma cor crua nem valor arbitrário no que você tocou (exceção vem escrita).
- Todo nome de token e classe existe no tema; os dois temas definem os mesmos semânticos.
- Contraste calculado por par e tema: texto 4,5:1; texto grande, borda de controle, ícone e foco 3:1.
- Foco visível, teclado e estados presentes; alvo de ao menos 24 px.
- Variantes por `variant` e `size`; conteúdo por composição; `className` e `ref` repassados.
- Token ou prop que muda de nome fica depreciado com substituto antes de sair.

## Escolhas
Use a biblioteca que o projeto já usa. Projeto novo em React e Tailwind 4: shadcn sobre Base UI, `cva`, semânticos em
`:root` e `.dark` com `@theme inline`. Marca, cor e fonte vêm do projeto ou do designer: não invente.

## Exemplo
Fraco: `<div className="bg-white dark:bg-zinc-900 p-[13px]">`.
Bom: `<div className="bg-card text-card-foreground p-3">`, com o par medido nos dois temas.

## Não faça
Inventar token; escrever sintaxe de outra versão; criar componente que já existe; espalhar `dark:`; silenciar lint;
dizer "acessível" sem número.

## Entrega
Escopo; arquivos; contagens antes e depois; tabela de contraste; comandos rodados e resultado; capturas claro e escuro;
o que quebra para quem consome; o que ficou pendente e o que precisa de decisão.
```

### Guia sob demanda (sugestão: `agentes/skills/guia-design-system.md`)

1. Árvore de decisão da fonte de verdade (seção 4, padrões por caso).
2. Receita Tailwind v4: `@theme`, `inline`, `--color-*: initial`, escuro, três opções de tema, duração, `cn` com tamanhos.
3. Papéis semânticos padrão: `background`, `card`, `popover`, `primary`, `secondary`, `muted`, `accent`, `destructive`,
   `success`, `warning` (cada um com `-foreground`), `border`, `input`, `ring`.
4. Rampa de 12 passos (Radix): 1–2 fundo do app; 3–5 fundo de componente (normal, hover, pressionado); 6–8 bordas; 9–10
   sólidos; 11–12 texto. Mesmo assim, medir.
5. Escalas da seção 3.
6. DTCG 2025.10 em uma página, limites do Figma e do Style Dictionary.
7. API de componente: tabela de decisão variante, slot, composto, componente novo.
8. Migração e versão: roteiro, `$deprecated`, quando fazer codemod, o que é major.
9. Lint e contraste: configs prontas.
10. Ficha de componente: para que, quando não usar, variantes, estados, teclado, exemplo; como JSDoc (o manifesto do
    Storybook lê isso, e uma história deve mostrar um conceito só).

Separar um "guia curto de uso de tokens" (itens 2, 3 e a régua) para `ui`, `front-end` e `revisor-ui`.

## 11. Fontes

- designtokens.org/tr/2025.10 (format, color, resolver) e w3.org/community/design-tokens: sintaxe, temas, status estável.
- styledictionary.com/info/dtcg; github.com/style-dictionary/style-dictionary (issue 1590, releases): suporte parcial.
- terrazzo.app (docs no repositório): CLI, regras de lint, contraste, plugin Tailwind.
- tailwindcss.com/docs (theme, dark-mode, upgrade-guide): namespaces, `inline`, escuro, navegadores.
- developer.mozilla.org, `light-dark()`: suporte.
- ui.shadcn.com/docs (theming, mcp, skills, changelog) e github.com/shadcn-ui/cn: pares, Base UI, `cn`, tema próprio.
- github.com/shadcn-ui/lint: regras, requisitos, avaliação do autor. github.com/schoero/eslint-plugin-better-tailwindcss: regras.
- storybook.js.org/docs (a11y, ai, migração): `a11y.test`, 57%, MCP, documentação para agentes, Node 22.12.
- help.figma.com, "Modes for variables": importação DTCG. developers.figma.com/docs/figma-mcp-server: MCP e limites.
- w3.org/WAI/WCAG22 (1.4.3, 1.4.11, 2.5.8): contraste e alvo. w3.org/TR/wcag-3.0 (10/09/2026): algoritmo indefinido.
- atlassian.design/foundations/elevation: escuro. radix-ui.com/colors: papéis dos passos.
- nngroup.com/articles/animation-duration, carbondesignsystem.com/elements/motion: durações e curvas.
- github.com/primer/primitives: pares, durações, metadados para agentes.
- nathanacurtis.substack.com (naming tokens; versioning): níveis, promoção a global, SemVer, depreciação.
- registry.npmjs.org: versões, datas, licenças.

**Não confirmado**
- Ganho do `@shadcn/lint` fora da avaliação do autor; e nada foi instalado ou rodado nesta pesquisa (comandos `rg` e
  configs vêm de documentação e não foram testados).
- Se o Terrazzo cobre 100% do Resolver (a página inicial ainda fala em "2.0"; a CLI já tem `bundle` e permutações).
- Quantos modos de variável cada plano do Figma permite hoje, e se a exportação inclui `description`.
- Se o `lightningcss` do Tailwind adapta `light-dark()` para Safari antigo.
- Estudo independente sobre aderência de modelos a design systems, ou vícios específicos de Opus 5.5, Sonnet 5.5 e
  DeepSeek V4.1 Flash.
- Guias oficiais de política de depreciação de sistemas grandes (só achei o de Curtis, de 2018, e relatos).
- As escalas marcadas como proposta.
