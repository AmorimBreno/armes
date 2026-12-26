---
name: guia-front-prova
description: "Como forçar erro, vazio e rede lenta, escrever teste que pega defeito, medir velocidade e conferir a segurança no navegador. Carregue antes de escrever teste, de mexer por velocidade ou de conferir a tela."
---
# Provar o front-end

Cobre API falsa, teste do que você mudou, velocidade e segurança do que vai ao navegador. Não cobre receita de código, que é do
`guia-front`; plano de testes do projeto, do `guia-testes`; nem busca de falha explorável, do `guia-seguranca`.

## Que prova para que afirmação

| Você quer dizer | Prova que vale | Prova que engana |
|---|---|---|
| os tipos batem | verificação de tipos do projeto | o build do Vite, que não confere tipos |
| a tela trata erro e vazio | captura com a API falsa em `erro` e `vazio` | ler o `if` no código |
| não duplica | dois envios seguidos e a contagem na API | botão desabilitado na captura |
| o filtro sobrevive | captura depois dos passos `voltar` e `recarregar` | o endereço mudou na barra |
| ficou mais rápido | a mesma medida, antes e depois, no build | nota do Lighthouse no servidor de desenvolvimento |
| funciona pelo teclado | `passos` com `tecla`, foto do foco | `tabIndex` no código |
| o teste protege | ele falha quando você estraga a linha | ele passa |

## Forçar cada resultado

Troque o servidor, não o componente. Uma API falsa de um arquivo serve a qualquer pilha, sem instalar nada. Os arquivos de
`.scratch/` se gravam pelo `bash`, porque `write_file` só alcança as suas áreas. Salve em `.scratch/api.mjs` e rode com
`segundo_plano`:
```js
import { createServer } from "node:http"
import { setTimeout as espera } from "node:timers/promises"
const itens = [{ id: "1", nome: "Maria Aparecida dos Santos Albuquerque de Oliveira e Vasconcelos", total: 128400 }]
let modo = "ok", atraso = "", vistos = []
createServer(async (req, res) => {
  const url = new URL(req.url, "http://x")
  const cors = { "access-control-allow-origin": req.headers.origin ?? "*", "access-control-allow-credentials": "true",
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE", "access-control-allow-headers": "content-type,authorization,idempotency-key" }
  if (req.method === "OPTIONS") return res.writeHead(204, cors).end()
  const manda = (s, corpo) => res.writeHead(s, { ...cors, "content-type": "application/json" }).end(JSON.stringify(corpo))
  if (url.pathname === "/modo") {
    modo = url.searchParams.get("m") ?? modo; atraso = url.searchParams.get("atraso") ?? ""
    manda(200, { modo, atraso, vistos }); vistos = []; return
  }
  vistos.push(`${req.method} ${req.url} ${req.headers["idempotency-key"] ?? ""}`)
  if (modo === "lento" || (atraso && req.url.includes(atraso))) await espera(3000)
  if (modo === "erro") return manda(500, { erro: "falha simulada" })
  if (modo === "campo" && req.method !== "GET") return manda(422, { campos: { nome: "Já existe um com esse nome" } })
  const lista = atraso ? itens.map((i) => ({ ...i, nome: `${url.search} ${i.nome}` })) : itens
  manda(200, req.method !== "GET" ? itens[0] : modo === "vazio" ? [] : lista)
}).listen(4010, "127.0.0.1")
```
`curl -s "localhost:4010/modo?m=erro"` troca o modo e devolve o que chegou desde a última troca: é assim que se conta envio repetido.

- Aponte o app para ela pela variável que o projeto já usa para o endereço da API.
- Vite com `proxy`: não mexa no `vite.config`. Crie `.scratch/vite.mjs` e rode `npx vite --config .scratch/vite.mjs`:
```js
import { loadConfigFromFile, mergeConfig } from "vite"
export default async (env) => {
  const { config } = await loadConfigFromFile(env)
  return mergeConfig(config, { server: { port: 5190, strictPort: true, proxy: { "/api": "http://127.0.0.1:4010" } } })
}
```
- Ponha a forma real do dado, copiada de um tipo ou de uma resposta do projeto. API falsa com forma inventada prova outra coisa.
- Pare os dois processos no fim e diga na entrega que a prova foi com servidor falso.

Corrida: `curl -s "localhost:4010/modo?m=ok&atraso=status=aberto"` atrasa só o filtro A e faz a lista dizer de que pedido veio.
`passos` clica em A, em B e espera 4000 ms; a tela tem de mostrar B. Atraso igual para todos não prova nada: chegam na ordem.

## Testes

Teste do que você mudou, no executor que o projeto tem. Cada comportamento novo leva o caminho certo, um erro e um vazio. Simule a rede,
não o seu código: teste que simula `usePedidos` passa com `usePedidos` quebrado.
```tsx
// http e HttpResponse vêm de "msw/http" (até a 2, de "msw"); setupServer, de "msw/node"
const servidor = setupServer(http.get("*/api/pedidos", () => HttpResponse.json([])))
beforeAll(() => servidor.listen())
afterEach(() => servidor.resetHandlers())
afterAll(() => servidor.close())

test("API fora do ar não parece lista vazia, e dá para tentar de novo", async () => {
  servidor.use(http.get("*/api/pedidos", () => new HttpResponse(null, { status: 500 }), { once: true }))
  renderizar(<Pedidos />)                       // com um QueryClient novo, retry: false
  expect(await screen.findByRole("alert")).toHaveTextContent("Não deu para carregar")
  expect(screen.queryByText("Nenhum pedido")).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))
  expect(await screen.findByText("Nenhum pedido")).toBeVisible()
})
```
- Procure como a pessoa procura: `getByRole` com nome, depois `getByLabelText`, depois texto. `data-testid` só para o que não tem
  nenhum dos três. Se o papel não acha o botão, o defeito costuma ser do HTML.
- `QueryClient` novo por teste. Um só para todos faz um teste passar com o dado do outro.
- Espere pelo que aparece (`findBy`, `expect(locator).toBeVisible()`), nunca por tempo fixo.
- Foco, tamanho, rolagem e `showModal()` precisam de navegador: Playwright ou o Browser Mode do Vitest. O jsdom não desenha.
- Depois de passar, estrague a linha que ele protege e veja falhar. Desfaça com `edit_file`.
- Foto de árvore inteira (`toMatchSnapshot`) quebra a cada texto e ninguém lê. Confira a frase que importa.

No Playwright, sem API falsa: `page.route("**/api/pedidos*", (r) => r.fulfill({ status: 500 }))`, antes do `goto`. Rede caída:
`context.setOffline(true)`. Ele só vê pedido que sai do navegador: o que o servidor da Next busca passa por fora.

## Velocidade

1. Escreva a queixa em medida: abrir (LCP), responder ao clique (INP) ou pular (CLS). Alvos com usuários de verdade, em 75% das
   visitas: LCP até 2,5 s, INP até 200 ms, CLS até 0,1.
2. Meça o build servido (`vite preview`, `next start`), três vezes, e fique com a do meio.
3. Mude uma coisa. Meça igual. Não melhorou além da variação entre as três: desfaça.

| Sintoma | Causa comum | Conserto, nesta ordem |
|---|---|---|
| tela branca por muito tempo | JS demais antes do primeiro desenho; busca em fila | dividir por rota; subir a busca para a rota; desenhar no servidor |
| imagem principal chega tarde | carregada com `lazy`, ou escondida em CSS ou JS | no HTML, sem `lazy`, `fetchpriority="high"`, tamanho certo, AVIF ou WebP |
| texto troca de fonte e pula | fonte de fora, sem reserva parecida | hospedar junto, `font-display: swap`, `size-adjust` na reserva |
| página pula | imagem sem medida, aviso que entra em cima | `width` e `height`; espaço reservado |
| clique demora | tarefa acima de 50 ms no meio | mostrar a resposta primeiro; `startTransition`; dividir a conta ou levá-la a um Worker |
| digitar engasga | a lista toda redesenha a cada letra | estado mais perto do campo; `useDeferredValue`; virtualizar |
| tudo redesenha | valor novo a cada volta no contexto ou no seletor | dividir o contexto; escolher só o campo na store; por último, memoizar |
| pacote gordo | biblioteca inteira por uma função; ícones importados em bloco | importar o pedaço; `import()` no clique; trocar pelo navegador |

A ordem vale: tirar uma ida à rede rende mais que cem `useMemo`.

**Tamanho.** Soma, comprimido, o JS que a primeira página pede. Salve em `.scratch/tamanho.mjs` e rode no build de antes e no de depois:
```js
import { readFileSync } from "node:fs"
import { gzipSync } from "node:zlib"
const raiz = process.argv[2] ?? "dist"
const html = readFileSync(`${raiz}/index.html`, "utf8")
const js = [...html.matchAll(/(?:src|href)="\/?([^"]+\.js)"/g)].map((m) => m[1])
let total = 0
for (const f of new Set(js)) { const kb = gzipSync(readFileSync(`${raiz}/${f}`)).length / 1024; total += kb; console.log(kb.toFixed(1), f) }
console.log("total KB", total.toFixed(1))
```
Vale para Vite na raiz do site. Orçamento é o do projeto. Sem um, 170 KB comprimidos é uma convenção para tudo o que o primeiro
desenho precisa, não só o JS: use como alerta, não como reprovação. Acréscimo grande numa mudança pequena pede explicação.

**LCP, CLS e tarefas longas**, com o Playwright do projeto, rede e processador lentos:
```js
import { chromium } from "@playwright/test"
const nav = await chromium.launch(), p = await nav.newPage({ viewport: { width: 390, height: 844 } })
const cdp = await p.context().newCDPSession(p)
await cdp.send("Network.enable")
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000 })
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })
await p.addInitScript(() => {
  window.m = { lcp: 0, cls: 0, longas: 0 }
  const ver = (type, f) => new PerformanceObserver((l) => l.getEntries().forEach(f)).observe({ type, buffered: true })
  ver("largest-contentful-paint", (e) => { m.lcp = e.startTime; m.quem = e.element?.outerHTML.slice(0, 80) })
  ver("layout-shift", (e) => { if (!e.hadRecentInput) m.cls += e.value })
  ver("longtask", (e) => { m.longas += e.duration - 50 })
})
await p.goto(process.argv[2]); await p.waitForTimeout(4000)
console.log(await p.evaluate(() => m)); await nav.close()
```
`quem` diz qual elemento é o LCP: conserte esse. INP depende de clicar: use o rastro de desempenho do servidor `chrome-devtools`, se ele
estiver na sua lista. O `lighthouse_audit` dele olha acessibilidade e boas práticas, não velocidade. Sem Playwright nem ele, entregue o
tamanho e a ordem dos pedidos, e escreva em `nao_conferido` que o tempo não foi medido.

## Segurança do que vai ao navegador

| Onde olhar | O que procurar | O que vale |
|---|---|---|
| variável `VITE_*`, `NEXT_PUBLIC_*`, `PUBLIC_*` | chave que cobra, apaga ou lê de outros | a chamada passa pelo seu servidor |
| `dangerouslySetInnerHTML`, `{@html}`, `v-html` | texto que alguém digitou, Markdown, resposta de IA | `dompurify` depois de converter, no último passo |
| `href={dado}` | `javascript:` no endereço | aceitar só `http` e `https` |
| `?voltar=` depois do login | endereço de outro site | só caminho que começa com uma `/` e não com `//` nem `/\` |
| função de servidor (`"use server"`, form action, remota) | confia no id que veio, ou só na página que a mostra | dentro dela: quem é, se pode mexer neste item, esquema na entrada |
| o que a função devolve; props para componente de cliente | a linha inteira do banco | só os campos que a tela mostra |
| `localStorage` | sessão, dado pessoal | cookie `HttpOnly`, que o script não lê |
| `postMessage`, `<iframe>` de terceiro | falta conferir `event.origin`; falta `sandbox` | os dois |
| botão escondido para quem não pode | única proteção | o servidor recusa; esconder é só conforto |

Depois do build, procure no que foi publicado o nome e o começo das chaves que o projeto usa, sem imprimir o valor:
`grep -rlE "sk_live_|sk-[A-Za-z0-9_-]{20}|service_role|BEGIN PRIVATE" dist` tem de voltar vazio. Troque `dist` por `.next/static` na Next.
O arquivo `.map` publicado mostra o código todo: decida de propósito.

## Como conferir

1. Tipos, lint, testes e build, com os comandos do projeto.
2. A tela com a API falsa: `ok`, `vazio`, `erro`, `campo` e `lento`, uma captura de cada. `capturar_tela` traz os erros do console.
3. Dois envios seguidos, e a contagem em `/modo`.
4. Teclado do começo ao fim: Tab, Enter, Espaço, Esc.
5. O que a pessoa vai dizer que mudou, com número: tamanho antes e depois, tempo antes e depois.

Conferido em 25/12/2026.
