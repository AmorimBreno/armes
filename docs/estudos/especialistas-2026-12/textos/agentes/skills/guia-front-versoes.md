---
name: guia-front-versoes
description: "O que mudou de nome em React, Next, Svelte, Tailwind, Zod, TanStack, Vitest e MSW, versões com falha de segurança e a pilha de projeto novo. Carregue antes de usar API deles ou de começar um projeto."
---
# Versões do front-end

Cobre nome antigo e novo de API, como descobrir a versão, versões que não se deve usar e com que começar. Não cobre receita, que é
do `guia-front`, nem componente de tela, do `guia-ui`.

A versão instalada manda. Se ela é a antiga, use a API antiga: a coluna "vale a partir de" diz quando trocar. Subir versão maior é um
trabalho próprio, que a pessoa pede.

## Achar a versão e a documentação dela

```bash
npm ls react next vite tailwindcss zod @tanstack/react-query --depth=0   # troque pelos do projeto
```
O que está no `package.json` é uma faixa; o que roda está no lockfile e no `node_modules`. Depois, nesta ordem:

1. Arquivo do projeto que já usa aquela API e funciona.
2. Tipos e textos dentro do pacote: `node_modules/<pacote>/dist/*.d.ts`, `README.md`, `CHANGELOG.md`. Alguns trazem a documentação
   inteira: a Next, desde a 16.2, em `next/dist/docs/`; o Base UI em `@base-ui/react/docs/`; a Table 9 em
   `@tanstack/react-table/skills/`, com o guia de sair da 8. `grep` pula `node_modules`: passe o caminho dele em `path`, ou use `bash`.
3. A página oficial daquela versão, com `web_ler`. A página sem versão no endereço mostra a mais nova.

## Versões que não se usa

| Pacote | Mínimo seguro | Quem é afetado |
|---|---|---|
| `next` | 16.5.2, ou 15.5.31 na linha 15 | todo projeto Next |
| `react-server-dom-webpack`, `-turbopack`, `-parcel` | 19.0.9, 19.1.10, 19.2.9 ou 19.3.1 | quem usa componentes de servidor fora da Next |
| `@tanstack/react-start` | 1.168.60 | quem usa funções de servidor do Start |

App React que só roda no navegador não é afetado pela falha dos pacotes `react-server-dom-*`. Abaixo do mínimo, avise em `pendente` na
primeira linha, mesmo que o pedido seja outro. Correção dentro da mesma linha é pequena: ofereça. `npm audit` acha as demais e usa rede.

## O que mudou de nome

**React**

| Hábito | Vale | A partir de |
|---|---|---|
| `forwardRef` | `ref` é uma prop comum | 19 |
| `useFormState` | `useActionState`, importado de `react`; devolve também o "em curso" | 19 |
| `<Contexto.Provider value>` | `<Contexto value>` | 19 |
| função guardada em `ref` para o efeito ler o valor atual | `useEffectEvent` | 19.2 |
| esconder com `display: none` para não perder o estado | `<Activity mode="hidden">`, que também desliga os efeitos | 19.2 |
| `typeof window !== "undefined"` ao desenhar | `use(browser())`, de `react-dom`, dentro de `Suspense` | 19.3 |

**Compilador do React.** Está ligado se `babel-plugin-react-compiler` aparece na configuração, se há `reactCompiler: true` na Next ou
`compiler: true` no plugin do Vite. Com ele, não escreva `useMemo`, `useCallback` nem `memo`; o que já existe fica. `watch` do
react-hook-form e o `useReactTable` não funcionam bem com ele: use `useWatch` e a Table 9. Ligar em projeto pronto pede lint do
`eslint-plugin-react-hooks` limpo antes.

**Next**

| Hábito | Vale | A partir de |
|---|---|---|
| `params.id`, `searchParams.q`, `cookies().get()` | `await` antes: `(await params).id` | 15, sem volta na 16 |
| `middleware.ts` com `middleware()` | `proxy.ts` com `proxy()`; quem precisa do `edge` fica no antigo | 16 |
| `next lint` | o ESLint ou o Biome direto; `next build` não roda mais lint | 16 |
| `revalidateTag("x")` | `revalidateTag("x", "max")`; para a pessoa ver o que acabou de mudar, `updateTag("x")` na ação | 16 |
| `<Image quality={90}>` | só 75 vem liberado: declare as outras em `images.qualities` | 16 |
| `images.domains` | `images.remotePatterns` | 16 |
| rota paralela sem `default.tsx` | arquivo obrigatório, ou o build falha | 16 |
| `experimental.ppr`, `dynamicIO`, `useCache` | `cacheComponents: true` | 16 |
| ler "First Load JS" no build | não existe mais: meça os arquivos | 16 |

Com `cacheComponents` ligado (app novo já vem assim desde a 16.4), nada é guardado sem pedir: marque com `"use cache"` e
`cacheLife`, e ponha dentro de `Suspense` o que depende de quem pede. Erro de build sobre dado fora de `Suspense` é isso. Sem a opção no
`next.config`, o projeto está no modelo antigo: não misture.

**Tailwind 4**

| No 3 | No 4 |
|---|---|
| `@tailwind base; @tailwind components; …` | `@import "tailwindcss";` |
| `tailwind.config.js` com tema | `@theme` no CSS; o arquivo antigo só vale com `@config` |
| `shadow-sm`, `rounded-sm`, `blur-sm` | `shadow-xs`, `rounded-xs`, `blur-xs`: o nome antigo existe e é um passo maior |
| `outline-none` | `outline-hidden`; agora `outline-none` tira de verdade |
| `ring` | `ring-3`: o simples passou a 1 px |
| `border` cinza | a borda usa a cor do texto: diga a cor |
| `bg-opacity-50`, `flex-shrink-0` | `bg-black/50`, `shrink-0` |
| `!flex`, `bg-[--cor]` | `flex!`, `bg-(--cor)` |
| `@apply` em `<style>` de Vue ou Svelte | precisa de `@reference` para o arquivo do tema |

O 4 pede Safari 16.4, Chrome 111 e Firefox 128. Público mais antigo fica no 3.4.

**Dados, rota e validação**

| Hábito | Vale | A partir de |
|---|---|---|
| `useQuery(chave, fn)`; `cacheTime`; `keepPreviousData: true` | um objeto só; `gcTime`; `placeholderData: keepPreviousData` | Query 5 |
| `isLoading` para "ainda não tem dado" | `isPending`; o `isLoading` virou "sem dado e buscando agora" | Query 5 |
| `onSuccess` dentro de `useQuery` | não existe: use o dado ao desenhar | Query 5 |
| `react-router-dom` | `react-router`; `RouterProvider` vem de `react-router/dom` | Router 7; na 8 o antigo sumiu |
| `z.string().email()`, `.url()`, `.uuid()` | `z.email()`, `z.url()`, `z.uuid()` | Zod 4 |
| `invalid_type_error`, `required_error` | `error` | Zod 4 |
| `erro.flatten()`, `erro.format()` | `z.flattenError(erro)`, `z.treeifyError(erro)` | Zod 4 |
| `z.object().strict()`; `z.record(valor)` | `z.strictObject()`; `z.record(chave, valor)` | Zod 4 |
| `useReactTable`, `getSortedRowModel()`, `sortingFn` | `useTable` com `features`, `createSortedRowModel()`, `sortFn` | Table 9 |

`z.url()` aceita `javascript:alert(1)`. Endereço que vira link: `z.url({ protocol: /^https?$/ })`.

Table 9: só entra o que se declara. Sem a linha da função em `features`, a coluna não ordena.
```tsx
const features = tableFeatures({
  rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns: { alphanumeric: sortFn_alphanumeric },
})
const col = createColumnHelper<typeof features, Pessoa>()
const columns = col.columns([col.accessor("nome", { header: "Nome", sortFn: "alphanumeric" })])
const table = useTable({ features, columns, data })   // features e columns fora do componente
// cabeçalho: <table.FlexRender header={h} />   célula: <table.FlexRender cell={c} />
```

**Testes**

| Hábito | Vale | A partir de |
|---|---|---|
| `rest.get(url, (req, res, ctx) => …)` | `http.get(url, () => HttpResponse.json(…))` | MSW 2 |
| `import { http } from "msw"` | `import { http, HttpResponse } from "msw/http"` | MSW 3, com Node 22 |
| `onUnhandledRequest` | `onUnhandledFrame` | MSW 3 |
| `vi.mock` dentro do teste | no alto do arquivo; dentro, `vi.doMock` | Vitest 5 |
| `vi.clearAllMocks()` em `beforeEach` | já vem ligado | Vitest 5 |
| `toHaveTextContent(/x/)` no Browser Mode | `toMatchTextContent`; o outro exige o texto exato | Vitest 5 |

**Svelte e Vue**

| Hábito | Vale | A partir de |
|---|---|---|
| `let` reativo, `$:`, `export let` | `$state`, `$derived`, `$props()` | Svelte 5 |
| `on:click`, `<slot>`, `createEventDispatcher` | `onclick`, `{@render children()}`, função por prop | Svelte 5 |
| `$app/stores` com `$page` | `$app/state` com `page` | SvelteKit 2.12; na 3 o antigo sumiu |
| `$lib`, `$app/environment`, `svelte.config.js` | `#lib` com extensão, `$app/env`, opções no `vite.config` | SvelteKit 3 |
| `invalidateAll()`, `json()` | `refreshAll()`, `Response.json()` | SvelteKit 3 |
| `const { x } = props` perdendo a reação | já reage dentro do componente; para fora dele, passe `() => x` | Vue 3.5 |
| `modelValue` com `emit` à mão | `defineModel()` | Vue 3.4 |

Projeto Svelte com `$:` ou Vue com Options API continua assim: escreva o arquivo novo no estilo dos vizinhos.

**TypeScript.** O 7 é o `latest`, mas o `typescript-eslint` ainda não o aceita. Projeto com lint que usa tipos fica no 6: instalar
`typescript` sem número quebra o lint.

## Projeto novo

Só quando a pasta está vazia ou o pedido manda escolher.

| Caso | Comece com | Não use quando |
|---|---|---|
| uma página, sem dados | HTML, CSS e um arquivo JS | já se sabe que vira produto |
| blog, documentação, divulgação | Astro | a maior parte da página é interativa |
| painel, ferramenta, app com login, janela de desktop | Vite, React, TanStack Router e Query, Tailwind 4, `shadcn` | precisa aparecer em busca |
| produto público que precisa de busca e login | Next com `app/` e `cacheComponents` | app interno: o servidor vira custo sem retorno |
| a pessoa pediu Svelte ou Vue | SvelteKit; Nuxt, ou Vue com Vite | |

- Uma opção de cada: um roteador, uma busca de dados, um jeito de estilizar.
- Lockfile entra no projeto. O pnpm já segura versão com menos de um dia e barra script de instalação; no npm, `min-release-age`
  faz a primeira parte. Em 2026 houve pacote malicioso publicado em nome conhecido, que durou horas no ar.
- Compilador do React desde o começo, com o preset estável. O escrito em Rust ainda é experimental.
```js
import babel from "@rolldown/plugin-babel"
import react, { reactCompilerPreset } from "@vitejs/plugin-react"
export default { plugins: [react(), babel({ presets: [reactCompilerPreset()] })] }
```

## Recurso do navegador no lugar de biblioteca

| Preciso de | Navegador | Ressalva |
|---|---|---|
| janela que prende o foco | `<dialog>` com `showModal()` | nenhuma hoje |
| menu ou dica que fecha ao clicar fora | atributo `popover` | menu com setas ainda pede primitivo |
| erro só depois de mexer no campo | `:user-invalid` | o texto do erro é com você |
| lista de centenas sem virtualizar | `content-visibility: auto` com `contain-intrinsic-size` | milhares: virtualize |
| transição entre dois estados | View Transitions no mesmo documento | sem ela, a troca é seca e tudo funciona |
| prender um painel ao botão | CSS anchor positioning | recente: mantenha o primitivo do projeto |
| limpar HTML de fora | `setHTML()` | Safari ainda não tem: `dompurify` |

Documentação de recurso novo do navegador, se a pessoa aceitar baixar o pacote:
`DISABLE_TELEMETRY=1 npx --yes modern-web-guidance@1.0.5 search "dialog"`. Sem isso, procure o recurso no MDN com `web_ler`.

## Como conferir

- `npm ls <pacote>` mostra a versão que você supôs, uma só.
- Os tipos passam: nome que sumiu aparece aí. Tailwind não avisa: classe que não existe some calada, e só a captura mostra.
- Procure o que ficou para trás: `grep` por `forwardRef|useFormState|react-router-dom|@tailwind |invalid_type_error` nos arquivos que
  você mudou.
- Rode o build, não só o servidor de desenvolvimento: `params` sem `await` e dado fora de `Suspense` aparecem ali.

Conferido em 25/12/2026.
