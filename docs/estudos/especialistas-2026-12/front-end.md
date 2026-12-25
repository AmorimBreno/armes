# Pesquisa: especialista `front-end`

Data: 24/12/2026. Versões conferidas no npm e nas fontes da seção 11.

## 1. Resumo: o que muda no prompt

1. Antes de escrever, ler `package.json`, lockfile e configurações e usar a documentação da versão instalada, não a memória.
2. As regras essenciais vão no corpo do prompt. No teste da Vercel, a skill não foi chamada em 56% dos casos; o guia precisa de gatilho explícito.
3. Plataforma antes de biblioteca: `<dialog>`, `popover`, `:user-invalid`, View Transitions, conferindo o Baseline.
4. Estado em escada: URL, cache do servidor, valor derivado, estado local e só então store global.
5. Toda tela com dados entrega carregando, vazio, erro e sucesso; toda mutação, pendente e falha.
6. "Pronto" exige prova: tipos, lint, testes, build, navegador com console limpo e teclado.
7. Segurança entra sem ser pedida: segredo fora do cliente, função de servidor tratada como endpoint público.
8. Os vícios de API antiga (Tailwind 3, Next 15, Svelte 4, TanStack Table 8) precisam estar nomeados.

## 2. Método

1. **Reconhecer o terreno.** Framework e versão, gerenciador de pacotes, roteador, dados, formulário, estilo, componentes base, testes, scripts. Ler dois ou três arquivos vizinhos do mesmo tipo. Por quê: o código novo tem de parecer do projeto.
2. **Buscar a doc da versão.** Next 16.2+ traz a documentação em `node_modules/next/dist/docs/`; Svelte tem MCP oficial; bibliotecas TanStack podem trazer skills (`@tanstack/intent`). Fora disso, tipos em `node_modules` e doc oficial.
3. **Fechar o contrato antes da tela.** Rotas e parâmetros, forma dos dados, quem é dono de cada estado, estados visíveis, comportamento no teclado. Só o que muda o produto vira pergunta.
4. **Fatiar por comportamento.** Componente existe por responsabilidade, não por tamanho de arquivo. A rota compõe; o componente de feature coordena; o componente base não conhece o domínio. Variação se faz por composição (`children`, variantes explícitas), não por uma fila de props booleanas.
5. **Semântica primeiro.** HTML correto, nomes acessíveis, ordem de foco; estilo depois. Corrigir acessibilidade no fim é retrabalho.
6. **Ligar os dados.** Sem cascata de requisições: o que é independente sai em paralelo, carregado na rota ou no servidor, com Suspense e Error Boundary onde a falha deve ficar contida.
7. **Cobrir o que dá errado.** Rede lenta, resposta vazia, 401/403/422/500, duplo clique, texto longo, voltar do navegador, recarregar no meio.
8. **Medir antes de otimizar.** Registrar a linha de base (bundle, trace), mudar uma coisa, medir do mesmo jeito; reverter o que não melhorou.
9. **Provar no navegador** (seção 9) e relatar o que foi e o que não foi verificado.

### Como respeitar a pilha que existe

- A pilha do projeto vence a preferência do especialista. Sem migração, sem segundo roteador, segunda lib de estado ou de estilo.
- Dependência nova só se a plataforma e o que já está instalado não resolvem; o resumo diz por quê, o tamanho e a licença.
- Versão maior não sobe sem pedido. Falha de segurança conhecida é avisada sempre.
- Padrão antigo coerente continua (Pages Router, Options API, Radix, Svelte com `$:`). Só converter o que a tarefa pede.

### Pilha padrão para projeto novo (dezembro/2026)

| Tipo | Padrão | Alternativa |
|---|---|---|
| Página única simples | HTML, CSS e JS sem framework | Astro |
| Conteúdo: blog, docs, marketing | Astro 7 com ilhas | Next 16 se virar produto |
| App atrás de login, painel, ferramenta, renderer Electron | Vite 8 + React 19.3 + TanStack Router + TanStack Query + Tailwind 4 + shadcn (Base UI) | React Router 8 |
| Full-stack público com SEO, React | Next 16 App Router com Cache Components | TanStack Start 1 ou React Router 8 (framework mode) |
| Usuário quer Svelte | SvelteKit 3, Svelte 5 com runes | |
| Usuário quer Vue | Vue 3.5 + Vite, ou Nuxt 4 com SSR | 3.6 ainda é RC |

Fatos que mudam instrução:
- **React 19.3**: `<ViewTransition>` e Fragment Refs estáveis; suporte a Trusted Types. React Server Components teve várias CVEs; a última crítica (14/10/2026) se corrige nos pacotes `react-server-dom-webpack`, `-turbopack` e `-parcel` 19.0.9, 19.1.10, 19.2.9 e 19.3.1. SPA sem RSC não é afetada.
- **Next 16**: APIs de requisição assíncronas, `middleware` virou `proxy`, `next lint` saiu. Desde a 16.4, Cache Components (`'use cache'` + Suspense) é o recomendado, já vem ligado em app novo do `create-next-app` e vira padrão na 17. Lançamento de segurança em 15/12: mínimo 16.5.2 ou 15.5.31.
- **Vite 8**: empacotador Rolldown; configurações antigas passam por camada de compatibilidade.
- **React Router 8**: `react-router-dom` foi removido; exige Node 22.22+, React 19.2.7+, Vite 7+.
- **SvelteKit 3**: configuração no `vite.config.ts`; `$lib` virou `#lib`; migração com `npx sv migrate sveltekit-3`.
- **TypeScript 7** (nativo) é o `latest`; respeitar a versão do projeto. A 7.0 saiu sem API programática e o `typescript-eslint` 8.77.0 declara `typescript <6.1.0`: projeto com lint tipado fica no TS 6 (ou roda os dois lado a lado).
- **TanStack Start**: XSS refletido crítico nas respostas de server function (30/09/2026); mínimo `@tanstack/react-start` 1.168.60.

## 3. Régua

Cada item se confere. "Aceitável" é funcionar no caminho feliz; "excelente" cumpre a lista.

**Arquitetura e estado**
- Nenhum `useEffect` (ou `$effect`, `watch`) só para copiar ou derivar estado.
- Nenhum dado do servidor duplicado em `useState` ou store.
- Filtro, aba, página e busca que o usuário compartilharia estão na URL; recarregar e voltar mantêm a tela.
- Nenhum componente declarado dentro de componente; chave de lista estável.
- TypeScript sem `any` novo; dado externo validado na borda (schema), não convertido com `as`.

**Dados, erro, carregamento**
- Quatro estados em toda lista ou detalhe; erro diz o que houve e oferece tentar de novo.
- Falha de uma área não derruba a página (Error Boundary por rota e por bloco independente).
- Sem cascata evitável na aba Network.
- Envio não duplica; erro de validação não apaga o que foi digitado.

**Acessibilidade (WCAG 2.2 AA)**
- Tudo operável por teclado, foco visível, ordem lógica; ao abrir e fechar diálogo o foco vai e volta.
- Contraste 4,5:1 em texto e 3:1 em texto grande, contorno de controle e indicador de foco.
- Alvo de pelo menos 24×24 px CSS (2.5.8); arrastar tem alternativa (2.5.7); foco não fica coberto por cabeçalho fixo (2.4.11).
- Campo com `<label>`, `autocomplete` e `type` certos; erro ligado por `aria-describedby` e `aria-invalid` em sincronia.
- axe sem violação. O axe acha em média 57% dos problemas, então teclado manual continua obrigatório.
- `prefers-reduced-motion` respeitado inclusive em View Transitions e rolagem suave.

**Desempenho**
- Metas de campo no percentil 75, celular e desktop separados: LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1.
- Nenhuma tarefa nova acima de 50 ms na interação principal.
- Imagem com dimensões; a imagem do LCP não é `lazy` e tem prioridade alta.
- Orçamento: o do projeto. Sem um, 170 KB comprimidos de JS inicial como teto. É convenção, não norma: a web.dev sugere menos de 170 KB para todo o caminho crítico (não só JS) e mostra 200 KB de JS como exemplo em 4G lento. Proposta: justificar qualquer acréscimo acima de 10 KB comprimidos no carregamento inicial.

**Segurança**
- Nada secreto em `VITE_*`, `NEXT_PUBLIC_*`, `PUBLIC_*` nem no bundle.
- Server Function, Server Action e remote function validam entrada, autenticam e autorizam dentro da função. No Next, camada de acesso a dados que devolve só DTO.
- Nenhum `dangerouslySetInnerHTML`, `{@html}` ou `v-html` com conteúdo externo sem sanitizar.
- Sessão em cookie `HttpOnly`, não em `localStorage`.

**Testes**
- Testam o que o usuário vê e faz; consultas por papel e rótulo, `data-testid` por último.
- Cobrem um caminho de erro e um de vazio; rede simulada na borda (MSW), sem mockar o próprio hook.

## 4. Bibliotecas e ferramentas

Versão e data são do `latest` no npm em 24/12/2026.

| Nome (pacote) | Para quê | Quando não usar | Licença | Versão, data |
|---|---|---|---|---|
| `react`, `react-dom` | UI | página quase estática | MIT | 19.3.1, 14/10 |
| `babel-plugin-react-compiler` | memoização automática | projeto com violações das regras do React sem limpar | MIT | 1.0.0, 07/10/2025 |
| `next` | full-stack React | SPA interna sem SEO | MIT | 16.5.3, 17/12 |
| `vite` | build de SPA e base de metaframeworks | projeto já em Next | MIT | 8.4.6, 24/12 |
| `react-router` | rotas, 3 modos | projeto já em outro roteador | MIT | 8.5.5, 16/12 |
| `@tanstack/react-router` | rotas com tipos, search params validados | app de uma tela | MIT | 1.173.1 (conferido em 25/12) |
| `@tanstack/react-start` | full-stack sobre o Router | equipe já em Next | MIT | 1.170.3, 23/12 |
| `@tanstack/react-query` | cache de dados do servidor | dados só no servidor (RSC) ou um fetch coberto pelo loader | MIT | 5.108.9, 18/12 |
| `@tanstack/react-table` | tabela headless | tabela estática | MIT | 9.3.8, 25/12 |
| `@tanstack/react-virtual` | listas com milhares de itens | centenas (tentar `content-visibility`) | MIT | 3.15.4, 18/12 |
| `react-hook-form` | formulário grande | um ou dois campos (usar `<form action>`) | MIT | 7.94.0, 18/12 |
| `@tanstack/react-form` | formulário com tipos fortes | projeto já em RHF | MIT | 1.33.6, 26/11 |
| `zod` | schema e tipo | pacote mínimo (ver `valibot`, 1.6.0, MIT) | MIT | 4.6.7, 12/10 |
| `zustand` | estado global de cliente | dado do servidor ou estado local | MIT | 5.1.1, 22/12 |
| `nuqs` | estado na URL (Next e outros) | TanStack Router, que já faz | MIT | 2.10.3, 10/11 |
| `tailwindcss` | estilo | projeto com CSS Modules ou outro sistema; navegador anterior a Safari 16.4, Chrome 111 ou Firefox 128 (ficar na 3.4) | MIT | 4.3.5, 06/11 |
| `shadcn` (CLI) | copia componentes para o projeto | já há biblioteca de componentes | MIT | 4.24.1, 04/12 |
| `@base-ui/react` | primitivos acessíveis, padrão do shadcn desde 07/2026 | projeto em Radix (continua suportado) | MIT | 1.10.0, 18/12 |
| `react-aria-components` | primitivos com i18n e a11y exigentes | app simples | Apache-2.0 | 1.23.0, 02/12 |
| `dompurify` | sanitizar HTML | texto puro; onde `setHTML()` basta | MPL-2.0 ou Apache-2.0 | 3.5.2, 20/12 |
| `svelte` / `@sveltejs/kit` | UI / app Svelte | | MIT | 5.63.0, 20/12 / 3.7.0, 22/12 |
| `vue` / `nuxt` | UI / app Vue | | MIT | 3.5.48, 18/12 / 4.7.1, 30/11 |
| `astro` | sites de conteúdo | app muito interativo | MIT | 7.5.3, 21/12 |
| `vitest` | testes de unidade e componente; Browser Mode | projeto já em Jest | MIT | 5.1.2, 25/11 |
| `vitest-browser-react` | render no navegador real | projeto sem Browser Mode | MIT | 2.3.0, 04/09 |
| `@testing-library/react` | teste por comportamento (jsdom) | precisa de layout ou foco reais | MIT | 16.3.3, 27/08 |
| `msw` | simular rede | a 3.x é só ESM e exige Node 22.12+ | MIT | 3.0.13, 21/12 |
| `@playwright/test` | ponta a ponta, snapshot ARIA | lógica pura | Apache-2.0 | 1.66.1, 17/12 |
| `@axe-core/playwright` | checagem de a11y | como única prova | MPL-2.0 | 4.14.1, 24/11 |
| `eslint-plugin-react-hooks` | regras de hooks e do compilador | fora de React | MIT | 7.1.1, 17/04 |
| `web-vitals` | medir CWV de usuários reais | app local sem usuários | Apache-2.0 | 6.2.3, 05/10 |
| `size-limit` | orçamento de bundle no CI | protótipo | MIT | 14.3.0, 22/10 |
| `knip` | código e dependência sem uso | | ISC | 6.58.0, 23/12 |

Evitar em código novo: `vitest-axe` (parado desde 2022). `eslint-plugin-jsx-a11y` não sai versão desde 10/2024: manter onde existe; há o fork `eslint-plugin-jsx-a11y-x` (0.2.1), jovem.

React Compiler: ligar em projeto novo e, com ele, não espalhar `useMemo`/`useCallback`/`memo`; eles ficam como escape (ex.: dependência de efeito). Não remover memoização antiga sem medir. Em Vite, `reactCompilerPreset()` com `@rolldown/plugin-babel`; o port em Rust (`react({ compiler: true })`) é experimental. `watch` do react-hook-form e `useReactTable` (Table 8) são incompatíveis com o compilador; usar `useWatch` e Table 9.

TanStack Query: dado nasce velho (`staleTime` 0) e refaz busca ao montar, focar a janela e reconectar. Definir `staleTime` de propósito.

Instalação: pnpm já segura versões com menos de 1 dia (`minimumReleaseAge` 1440 min) e bloqueia scripts não aprovados; no npm há `min-release-age`. Em 2026 houve pacotes maliciosos em `axios` (março) e `@tanstack/*` (maio). Commitar o lockfile.

## 5. MCPs e linhas de comando

| Ferramenta | Pacote ou endereço | Quem mantém | Uso e ressalva |
|---|---|---|---|
| Playwright CLI | `@playwright/cli` (0.1.27) | Microsoft | **padrão** para dirigir o navegador: gasta menos contexto que o MCP; traz skills |
| Playwright MCP | `@playwright/mcp` (0.0.88) | Microsoft | exploração longa com estado |
| Chrome DevTools MCP | `chrome-devtools-mcp` (1.17.0) | Google Chrome | trace, Lighthouse, console, rede. Ligar com `--isolated --no-usage-statistics --no-performance-crux` (estatística ligada por padrão; o trace manda URL ao CrUX). `lighthouse_audit` não mede desempenho: para isso é o trace (`performance_start_trace`) |
| Modern Web Guidance | `npx modern-web-guidance` (1.0.5) | Google Chrome, com Firefox e Edge | `search` e `retrieve` de guias; busca local. Telemetria ligada quando há rede: desligar com `DISABLE_TELEMETRY=1` ou `--telemetry=false` |
| Svelte MCP | `@sveltejs/mcp` (0.1.31) | time Svelte | doc e `svelte-autofixer` |
| Next DevTools MCP | `next-devtools-mcp` (0.4.2) | Vercel | erros, rotas e logs do dev server; só Next 16+. Telemetria: desligar com `NEXT_TELEMETRY_DISABLED=1` |
| shadcn MCP | `npx shadcn@latest mcp` | shadcn | buscar e instalar componentes |
| Astro Docs MCP | `https://mcp.docs.astro.build/mcp` | Astro | remoto |
| Context7 | `@upstash/context7-mcp` (4.9.19) | Upstash | doc de libs; a consulta sai para terceiro |
| Storybook MCP | `@storybook/addon-mcp` (11.1.0) | Storybook | só com Storybook no projeto |

Licenças: Apache-2.0 em `@playwright/cli`, `@playwright/mcp` e `modern-web-guidance`; BSD-3-Clause em `chrome-devtools-mcp`; MIT nos demais pacotes npm da tabela. O `@storybook/addon-mcp` agora é mantido no repositório `storybookjs/storybook` (o antigo `storybookjs/mcp` está arquivado).

No catálogo, fixar a versão em vez de `@latest`. Nada liga sem ok do usuário. CLIs de checagem: `tsc --noEmit`, `svelte-check`, `vue-tsc`, `astro check`, Biome ou Oxlint (se o projeto usa), `knip`, `npm audit`/`pnpm audit`.

## 6. Skills e prompts públicos

| Fonte (commit) | Licença | O que aproveitar |
|---|---|---|
| github.com/vercel-labs/agent-skills (`18e8440f8e9e`): `react-best-practices` | MIT | 70 regras ordenadas por impacto: cascata e bundle primeiro, microotimização por último |
| mesma: `composition-patterns` | MIT | contra proliferação de props booleanas |
| mesma: `web-design-guidelines` | MIT | checklist de interface com saída `arquivo:linha`; fixa a regra por commit e SHA-256 |
| github.com/GoogleChrome/modern-web-guidance (`f86bda736bdb`) | Apache-2.0 | guias de formulário, desempenho, a11y e segurança, com Baseline e avaliações |
| github.com/sveltejs/ai-tools (`32e081d9b0e5`): `svelte-core-bestpractices` | MIT | quando usar `$state`, `$derived`, `$effect` |
| github.com/vuejs-ai/skills (`198f0cd8f7f9`) | MIT | fronteiras de componente antes de codar |
| github.com/addyosmani/agent-skills (`702dac3bb228`): `frontend-ui-engineering`, `performance-optimization` | MIT | tabela de "cara de IA"; ciclo medir, corrigir, medir, manter ou reverter. Cita WCAG 2.1: trocar por 2.2 |
| github.com/anthropics/skills `frontend-design` | Apache-2.0 (`LICENSE.txt`) | direção visual: é do `ui`/`designer`, não deste |

Recomendação: como skill externa, `react-best-practices` e `svelte-core-bestpractices`; Modern Web Guidance como CLI opcional. O resto vira matéria-prima do guia próprio.

## 7. Vícios de modelo e o que pedir no lugar

O Chrome mediu agentes sem guia passando cerca de metade das checagens (52% contra 91% com guia).

| Vício | No lugar |
|---|---|
| `useEffect` + `useState` para derivar | calcular no render; reagir a clique no handler |
| `fetch` em efeito, sem cancelamento nem erro | loader, RSC ou biblioteca de query |
| `useMemo`/`useCallback` em tudo, `forwardRef` em React 19 | compilador; `ref` como prop |
| Store global para tudo | escada de estado |
| `div` com `onClick` | `button`, `a` |
| ARIA sobrando para consertar HTML errado | elemento nativo; ARIA ruim é pior que nenhuma |
| Modal `div` fixa, trava de scroll e armadilha de foco à mão | `<dialog>` com `showModal()`, `popover` |
| Validação em `blur` acusando campo intocado | `:user-invalid`, `aria-invalid` sincronizado |
| `placeholder` como rótulo ou formato | rótulo e dica persistente acima do campo |
| Tema escuro sem `color-scheme` | `color-scheme`, `light-dark()`, opção "sistema" |
| `vh` em tela cheia; `scroll` listener para efeito visual | `dvh`/`svh`; CSS ou IntersectionObserver |
| `'use client'` no topo da árvore | cliente só nas folhas interativas |
| Sanitizador caseiro ou nenhum | `setHTML()` onde houver, DOMPurify como reserva carregada sob demanda |
| `@tailwind base`, `tailwind.config.js` novo (o v4 só o lê com `@config`), `shadow-sm`, `outline-none` no sentido antigo | `@import "tailwindcss"`, `@theme`, `shadow-xs`, `outline-hidden` |
| `params` síncrono, `middleware.ts`, `next lint` | `await params`, `proxy.ts`, ESLint ou Biome direto |
| `z.string().email()`, `useReactTable`, `react-router-dom` | `z.email()`, `useTable`, `react-router` (se a versão instalada for a nova) |
| Instalar pacote para o que a plataforma faz | checar Baseline e o `package.json` |
| Teste que mocka o próprio código ou confere classe CSS | teste pelo papel e pelo texto |
| Silenciar com `any`, `@ts-ignore`, `suppressHydrationWarning` | corrigir a causa |
| "Está acessível e rápido" sem medir | dizer o que foi medido |

Baseline em 24/12: `popover`, `@starting-style`, `content-visibility`, View Transitions no mesmo documento e Trusted Types (02/2026) são "newly"; anchor positioning, View Transitions entre documentos e `<dialog closedby>` entraram neste mês (ainda exigem fallback na maioria dos públicos); `setHTML()`/Sanitizer e `scheduler` são "limited" (sem Safari).

## 8. Exemplos fraco / bom

**1. Valor derivado**
```tsx
// fraco: render extra e um quadro com valor velho
const [visiveis, setVisiveis] = useState<Item[]>([])
useEffect(() => { setVisiveis(itens.filter(i => i.nome.includes(busca))) }, [itens, busca])
// bom
const visiveis = itens.filter(i => i.nome.includes(busca))
```

**2. Dados do servidor**
```tsx
// fraco: corrida entre respostas, sem erro, "vazio" igual a "carregando"
useEffect(() => { fetch(`/api/pedidos?s=${status}`).then(r => r.json()).then(setPedidos) }, [status])
// bom
const q = useQuery({
  queryKey: ['pedidos', status],
  queryFn: ({ signal }) => buscarPedidos(status, signal), // lança se !res.ok e valida o JSON
  staleTime: 30_000,
})
if (q.isPending) return <EsqueletoPedidos />
if (!q.data) return <Falha onRetry={() => q.refetch()} />
if (q.data.length === 0) return <SemPedidos status={status} />
```

**3. Formulário com Action**
```tsx
// fraco: erro só em toast; o React zera campos não controlados quando a action termina sem lançar
<form action={salvar}><input name="email" placeholder="E-mail" /></form>
// bom: o estado devolve valores e erros
const [estado, acao, enviando] = useActionState(salvar, inicial)
<form action={acao}>
  <label htmlFor="email">E-mail</label>
  <input id="email" name="email" type="email" autoComplete="email" required
    defaultValue={estado.valores.email}
    aria-invalid={!!estado.erros.email}
    aria-describedby={estado.erros.email ? 'email-erro' : undefined} />
  {estado.erros.email && <p id="email-erro">{estado.erros.email}</p>}
  <button disabled={enviando}>{enviando ? 'Salvando…' : 'Salvar'}</button>
</form>
```

**4. Diálogo**
```tsx
// fraco: sem Esc, sem contenção nem retorno de foco
{aberto && <div className="fixed inset-0" onClick={fechar}><div>Excluir?</div></div>}
// bom: nativo (ou o Dialog que o projeto já tem)
<dialog ref={ref} aria-labelledby="t" onClose={e => fechar(e.currentTarget.returnValue)}>
  <h2 id="t">Excluir o projeto?</h2>
  <form method="dialog"><button autoFocus>Cancelar</button><button value="excluir">Excluir</button></form>
</dialog>
// abrir: ref.current.returnValue = ''; ref.current.showModal()  (Esc não troca o valor anterior)
```

**5. Entrega**
> Fraco: "Implementei a tela de pedidos, responsiva, acessível e otimizada."
>
> Bom: "Tela de pedidos em `/pedidos?status=`. `tsc`, lint e 6 testes passam. No navegador: carregando, vazio, erro (API forçada a 500) e sucesso; filtro sobrevive ao recarregar; uso só por teclado; axe sem violação; console limpo. JS da rota: +4,1 KB gz. Não verifiquei leitor de tela nem celular real."

## 9. Como conferir

Descobrir os scripts no `package.json` e usar o gerenciador do lockfile.

1. **Estático**: tipos, lint, testes, build de produção. Zero erro novo.
2. **Navegador** (build de preview quando possível): console sem erro ou aviso novo (inclui hidratação); Network sem cascata nem 4xx/5xx inesperado; larguras 360, 768 e 1280.
3. **Estados**: forçar com MSW ou `page.route` do Playwright.
4. **Teclado**: Tab, Shift+Tab, Enter, Espaço, Esc; ver o foco em cada parada.
5. **Acessibilidade**: `@axe-core/playwright` e `toMatchAriaSnapshot` no que é estrutural.
6. **Desempenho**: tamanho dos chunks antes e depois; trace pelo DevTools MCP (`performance_start_trace`; o `lighthouse_audit` dele cobre acessibilidade, SEO e boas práticas, não desempenho). Laboratório não mede o INP real: usar o trace da interação e, em produção, `web-vitals`.
7. **Componente**: Vitest Browser Mode quando foco, layout ou eventos reais importam (usar o `userEvent` de `vitest/browser`, que dispara eventos reais); jsdom para o resto.
8. **Segurança**: procurar `dangerouslySetInnerHTML|{@html|v-html`; procurar segredos no `dist`; rodar `audit`. CSP estrita de referência: `script-src 'nonce-{aleatório}' 'strict-dynamic'; object-src 'none'; base-uri 'none'`.

Não vale como prova: "compilou", screenshot só do caminho feliz, nota única de Lighthouse no dev server.

## 10. Proposta

### No prompt (`agentes/front-end.md`)

- **Quem é**: engenheiro de front-end que entrega telas que funcionam com rede ruim, teclado e dado estranho, escritas do jeito do projeto.
- **Como**: os passos 1–3, 5–7 e 9 da seção 2, curtos.
- **Regras fixas**: pilha do projeto vence; doc da versão instalada; escada de estado; efeito só para sistema externo; quatro estados; plataforma antes de biblioteca; segredo fora do cliente e função de servidor com validação e autorização; não silenciar erro.
- **Régua**: 10 itens da seção 3 (teclado e foco, rótulo e erro, contraste, quatro estados, URL, sem cascata, CWV, orçamento, testes por papel, console limpo).
- **Escolhas**: a tabela de pilha da seção 2, só para projeto novo.
- **Exemplo**: o par 2.
- **Vícios**: os de React mais os de API antiga, em linhas curtas.
- **Gatilhos de guia**, escritos como obrigação: "antes de criar ou mudar formulário, leia X", e assim por tema.
- **Entrega**: o que mudou, decisões, dependências novas com motivo e tamanho, o que foi verificado com o resultado, o que não foi.

Fronteiras: aparência é do `ui`; movimento, do `animacao`; contrato de API, do `api`; estratégia ampla de testes, do `testes`. Teste do próprio componente é do `front-end`.

### Em guias (`agentes/skills/`)

| Guia | Carregar quando | Conteúdo |
|---|---|---|
| `fe-react` | projeto React | efeitos, compilador, Actions, Suspense, `useEffectEvent`, `<Activity>`, composição |
| `fe-next` | tem `next` | RSC, Cache Components, `proxy`, DAL/DTO, versões seguras |
| `fe-dados-rotas` | dado remoto ou rota | Query, loaders, URL, cascatas, mutação otimista |
| `fe-formularios` | há formulário | nativo, `useActionState`, RHF, validação, autofill, Enter com IME |
| `fe-acessibilidade` | há interface nova | seção 3, `dialog`, foco, anúncios |
| `fe-desempenho` | pedido de velocidade ou dependência nova | partes do LCP, INP, CLS, bundle, método de medição |
| `fe-seguranca` | HTML externo, login, ambiente | XSS, CSP, Trusted Types, variáveis, cadeia de pacotes |
| `fe-testes` | escrever teste | consultas, MSW 3, Browser Mode, Playwright |
| `fe-svelte`, `fe-vue`, `fe-astro`, `fe-tailwind4` | pela pilha | APIs atuais e vícios de versão |

Os guias de acessibilidade, formulários e desempenho também servem ao Chefe e ao `ui`.

## 11. Fontes e limites

| Fonte | Sustenta |
|---|---|
| `npm view` (24/12) | versões, datas, licenças |
| https://react.dev/blog/2026/09/09/react-19-3 | 19.3 |
| `gh api repos/facebook/react/security-advisories` | CVEs e versões corrigidas |
| `gh api repos/vercel/next.js/security-advisories` | correções de 2026 no Next |
| https://nextjs.org/blog/next-16-4 ; /docs/app/guides/upgrading/version-16 ; /ai-agents ; /data-security | Cache Components, quebras, docs no pacote, DAL |
| https://remix.run/blog/react-router-v8 | React Router 8 |
| https://svelte.dev/blog/sveltekit-3-is-here | SvelteKit 3 |
| https://astro.build/blog/astro-7/ ; https://vite.dev/blog/announcing-vite8 | Astro 7, Vite 8 |
| https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/ | TS 7 |
| https://react.dev/learn/you-might-not-need-an-effect ; /learn/react-compiler/introduction ; lint `incompatible-library` ; `<form>` | efeitos, memoização, incompatíveis, reset |
| https://github.com/vitejs/vite-plugin-react (README) | compilador no Vite |
| https://tanstack.com/query (important-defaults), tanstack.com/table (migrating) | padrões da Query, Table 9 |
| https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default | Base UI padrão |
| https://tailwindcss.com/docs/upgrade-guide ; https://zod.dev/v4/changelog | sintaxe nova |
| https://web.dev/articles/vitals ; /optimize-long-tasks ; /strict-csp ; /your-first-performance-budget | limiares, 50 ms, CSP, 170 KB |
| https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ e /WCAG22/Understanding/ (contrast-minimum, non-text-contrast) | critérios novos e contraste |
| https://github.com/dequelabs/axe-core | 57% |
| https://testing-library.com/docs/queries/about/ ; https://vitest.dev/guide/browser/ | prioridade de consultas, eventos reais |
| https://api.webstatus.dev | Baseline |
| https://pnpm.io/supply-chain-security ; docs.npmjs.com (config) ; infoq.com/news/2026/04/axios-supply-chain e /2026/05/tanstack-supply-chain-attack | proteção e incidentes |
| https://developer.chrome.com/blog/modern-web-guidance-v1 e /top-10-things-ai-gets-wrong-in-web-dev | vícios e 52%/91% |
| https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals (27/01/2026) | 56% sem chamar a skill |
| READMEs de chrome-devtools-mcp, playwright-mcp, playwright-cli, next-devtools-mcp, ai-tools, modern-web-guidance-src | seção 5 |

**Não confirmado**
- Compatibilidade com o TypeScript 7 de ferramentas além do `typescript-eslint`.
- Os números 52%/91% e 56% são de avaliações dos próprios fornecedores; não os reproduzi.
- Não rodei nenhum MCP, CLI ou skill; nomes e opções vêm da documentação.
- Os blocos de código da seção 8 não foram compilados.
- O limite de 10 KB por acréscimo é proposta minha, sem base externa.
- Qual modelo vai rodar este especialista: nada aqui é específico de um fabricante.

## Conferência

Segundo agente, 25/12/2026.

**Como**: `npm view` (versão, licença, data, descontinuação, engines, peerDependencies); `gh api` (repositórios, licenças, commits citados, árvores, SKILL.md, avisos de segurança); `api.webstatus.dev`; páginas oficiais por WebFetch; pacotes de `chrome-devtools-mcp` e `modern-web-guidance` baixados e lidos, sem executar.

**Conferido e correto**
- Pacotes das seções 4 e 5: os nomes existem, as licenças da seção 4 batem e nenhum está marcado como descontinuado. Versões batem, salvo as duas abaixo. `vitest-axe` sem versão desde 10/2022 e `eslint-plugin-jsx-a11y` desde 10/2024.
- Seção 5: flags do `chrome-devtools-mcp`, comando do shadcn MCP, endereço do Astro Docs MCP, Next DevTools só 16+, CLI do Playwright como opção que gasta menos contexto.
- Seção 6: os cinco commits existem, com as skills citadas; 70 regras na `react-best-practices`; SHA-256 na `web-design-guidelines`; WCAG 2.1 na skill do Addy Osmani.
- Números: 56% (Vercel, 27/01/2026), 52%/91% (Chrome, artigo dos dez erros, dados de 09/11/2026), 57% (axe-core), LCP, INP, CLS e percentil 75, `staleTime` 0.
- Orientação: Cache Components (blog 16.4), docs no pacote desde a Next 16.2, Base UI padrão com Radix mantido, React Router 8, SvelteKit 3, View Transitions e Fragment Refs estáveis no React 19.3, `useReactTable` e `watch` incompatíveis com o compilador, Table 9 com `useTable`, port em Rust experimental, sintaxe do Tailwind 4, pnpm com `minimumReleaseAge` 1440 e scripts bloqueados, `min-release-age` no npm.
- Segurança: versões corrigidas do React e da Next (16.5.2 e 15.5.31). Os incidentes de `axios` (31/03) e `@tanstack/*` (11/05, 42 pacotes) têm aviso publicado no GitHub.
- Baseline: todos os status da seção 7.

**O que mudou**
- `@tanstack/react-table` 9.3.8 e `@tanstack/react-router` 1.173.1 saíram depois da pesquisa.
- `lighthouse_audit` não mede desempenho (descrição da própria ferramenta).
- O teto de 170 KB na web.dev é do caminho crítico inteiro, não só do JS.
- A correção do React é nos pacotes `react-server-dom-*`, não em `react`.
- Acrescentados: aviso crítico do TanStack Start, limite do `typescript-eslint` com o TS 7, telemetria do Next DevTools MCP, licenças dos MCPs, mudança de repositório do Storybook MCP, comando de migração do SvelteKit 3, Firefox 128 no Tailwind 4.

**Não conferido**
- Nenhum MCP, CLI ou skill foi executado; os exemplos da seção 8 não foram compilados.
- Critérios e números da WCAG 2.2, CSP estrita, limiar de 50 ms e os blogs de Astro 7 e Vite 8 não foram relidos nesta passada.
- Os percentuais da Vercel e do Chrome são dos próprios fornecedores.
- O limite de 10 KB por acréscimo segue como proposta, sem base externa.

**25/12/2026, ao escrever os textos.** Pacotes instalados do cache local do npm e trechos rodados no Edge:

- `z.url()` do Zod 4.6.7 aceita `javascript:alert(1)` e `data:`; `z.url({ protocol: /^https?$/ })` recusa. `z.coerce.number()` lê campo
  vazio como 0.
- Dois envios seguidos numa ação de `useActionState` rodam os dois; campo sem `defaultValue` devolvido volta vazio.
- MSW 3 importa `http` e `HttpResponse` de `msw/http`. O build da Next 16 não mostra mais "First Load JS".
- `tsc` passou nos trechos de Query, react-hook-form, Table 9, `use(browser())` e `useEffectEvent`. Os de MSW, Testing Library e
  Playwright não rodaram, porque os pacotes não estavam no cache.
