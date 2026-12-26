---
name: guia-front
description: "Onde guardar cada estado e as receitas de busca, envio, formulário, endereço, janela e foco, com as corridas que se esquece. Carregue antes de escrever busca de dados, envio, formulário ou diálogo."
---
# Comportamento da tela

Cobre estado, leitura, envio, formulário, endereço, erro, janela e foco. Não cobre nome de API por versão, que é do
`guia-front-versoes`; teste, velocidade e segurança, do `guia-front-prova`; nem aparência, do `guia-ui`. Os trechos são React 19,
TanStack Query 5 e Zod 4. Em outra pilha, leve a ideia e os nomes dela.

## Onde mora cada valor

Pare na primeira linha que serve.

| O valor | Mora em | Sinal de que está no lugar errado |
|---|---|---|
| sai de outro que já existe | conta feita ao desenhar | efeito que só chama `set` |
| outra pessoa abriria o link e esperaria ver igual | endereço | recarregar perde o filtro |
| veio do servidor | cache da busca ou carregador da rota | resposta copiada para `useState` |
| só interessa a este pedaço | estado do componente | sobe três níveis e ninguém no meio usa |
| vários campos que mudam juntos | um estado só, `{ fase: "erro", motivo }` | três booleanos que permitem "carregando e com erro" |
| telas distantes usam, e não é do servidor | store ou contexto | store com lista que o servidor manda |
| precisa sobreviver a fechar a aba | `localStorage`, com versão e leitura que tolera lixo | sessão ou dado pessoal guardado ali |

## Quem busca e quem envia

| Projeto | Leitura | Envio |
|---|---|---|
| Next com `app/` | componente de servidor com `await`; busca no cliente só para o que muda sem navegar | Server Action; nunca para ler, porque elas vão em fila |
| roteador com carregador (TanStack, React Router) | carregador da rota; com Query, ele aquece o cache | mutação da Query ou `action` da rota |
| React sem carregador | `useQuery` | `useMutation` |
| SvelteKit | `load` da rota | form actions |
| Nuxt; Vue puro | `useFetch` ou `useAsyncData`; `@tanstack/vue-query` | função no evento, com estado de envio |
| página sem framework | `fetch` com `AbortController` | `<form>` e `fetch` no `submit` |

Duas formas de buscar o mesmo dado na mesma tela são duas verdades. Siga a que o projeto já usa.

## Receitas

**A borda.** Uma função por endereço. É ela que transforma resposta ruim em erro e dado estranho em dado conhecido.
```ts
export class ErroApi extends Error {
  constructor(readonly status: number, readonly campos: Record<string, string> = {}) { super(`HTTP ${status}`) }
}
export async function api<T extends z.ZodType>(url: string, forma: T, init?: RequestInit): Promise<z.output<T>> {
  const r = await fetch(url, init)
  const corpo = r.status === 204 ? undefined : await r.json().catch(() => undefined)
  if (!r.ok) throw new ErroApi(r.status, corpo?.campos)
  return forma.parse(corpo)
}
```
`campos` é a forma que o seu servidor usa para erro de validação: ajuste. Sem o teste de `r.ok`, um 500 vira dado.
Chamada que não volta também é falha: em leitura, junte `AbortSignal.timeout(15_000)` ao `signal` com `AbortSignal.any`. Envio
que passa do prazo pode ter sido gravado: diga isso na tela e mande a mesma chave na nova tentativa.

**Leitura com quatro resultados.**
```tsx
const q = useQuery({
  queryKey: ["pedidos", { status, pagina }],
  queryFn: ({ signal }) => api(`/api/pedidos?${new URLSearchParams({ status, pagina: String(pagina) })}`, Pedidos, { signal }),
  staleTime: 30_000,
  retry: (n, e) => n < 2 && (e instanceof TypeError || (e instanceof ErroApi && e.status >= 500)),
})
if (q.isPending) return <EsqueletoPedidos />
if (!q.data) return <Falha erro={q.error} aoTentar={() => q.refetch()} />
return <>
  {q.isError && <AvisoDadoAntigo desde={q.dataUpdatedAt} aoTentar={() => q.refetch()} />}
  {q.data.length ? <Lista itens={q.data} /> : <SemPedidos status={status} />}
</>
```
- Tudo o que muda a resposta entra na `queryKey`. É isso que impede a resposta do filtro antigo de aparecer no novo.
- A ordem importa: com dado na mão e atualização que falhou, a lista fica e o aviso aparece. Testar `isError` primeiro apaga a
  tela por uma falha de rede de um segundo.
- `staleTime` é zero por padrão: a busca se repete ao montar, ao voltar para a janela e ao reconectar. Escolha pelo dado: saldo,
  zero; lista de cidades, horas.
- O padrão repete três vezes qualquer erro. Um 404 fica segundos no esqueleto: repita só falha do servidor e de rede
  (`fetch` sem rede lança `TypeError`).
- Troca de página sem piscar: `placeholderData: keepPreviousData`, com a lista esmaecida enquanto `isPlaceholderData`.

**Cascata.** Se B não usa o resultado de A, os dois partem juntos: `Promise.all` no carregador, ou duas `useQuery` no mesmo
componente. `useSuspenseQuery` duas vezes no mesmo componente vai em fila; use `useSuspenseQueries`. Componente filho que só monta
depois do pai carregar também é fila: suba a busca para a rota.

**Envio.** Trave por referência, não só por estado: dois cliques colados podem passar antes de o botão mudar.
```tsx
const cliente = useQueryClient()
const criar = useMutation({
  mutationFn: ({ chave, ...novo }: NovoPedido & { chave: string }) => api("/api/pedidos", Pedido, {
    method: "POST", body: JSON.stringify(novo), headers: { "content-type": "application/json", "idempotency-key": chave } }),
  onSuccess: () => cliente.invalidateQueries({ queryKey: ["pedidos"] }),
})
const enviando = useRef(false), chave = useRef(crypto.randomUUID())
async function enviar(dados: NovoPedido) {
  if (enviando.current) return false
  enviando.current = true
  try { await criar.mutateAsync({ ...dados, chave: chave.current }); chave.current = crypto.randomUUID(); return true }
  finally { enviando.current = false }
}
```
- `enviar` lança quando falha, e quem chama mostra o erro. Devolve `false` para o clique repetido: sem isso, o segundo clique
  acha que deu certo e limpa o formulário com o primeiro ainda no ar.
- A chave só muda depois do sucesso. Se a rede cair depois de o servidor gravar, a nova tentativa leva a mesma chave. Só
  protege se o servidor a guarda; se não guarda, escreva isso em `pendente`. Depois de um erro de validação (422), troque a
  chave: nada foi criado, e muitos servidores recusam a mesma chave com outro corpo.
- `crypto.randomUUID` só existe em `https` e em `localhost`. App aberto por `http` na rede local gera a chave com
  `crypto.getRandomValues`.
- Devolver a promessa de `invalidateQueries` mantém o envio em curso até a lista nova chegar.
- Limpe o formulário no sucesso, nunca no clique.

**Resposta antes do servidor.** Só quando quase nunca falha e dá para desfazer: marcar, ordenar, renomear. Pagamento, convite e
exclusão sem volta esperam. O jeito simples não toca o cache: enquanto `isPending`, mostre `variables` no lugar do valor. Se falhar, o
valor antigo volta sozinho, e você mostra o erro ali. Escreva no cache com volta manual só se o mesmo dado está em várias telas.

**Formulário pequeno**, sem biblioteca. Ao fim da ação, o React limpa os campos, mesmo quando ela devolve erro. Por isso o estado
devolve também o que foi digitado.
```tsx
const [estado, acao, enviando] = useActionState(salvar, { valores: { email: "" }, erros: {} })
<form action={acao} noValidate>
  <label htmlFor="email">E-mail</label>
  <input id="email" name="email" type="email" autoComplete="email" defaultValue={estado.valores.email}
    aria-invalid={!!estado.erros.email} aria-describedby={estado.erros.email ? "email-erro" : undefined} />
  {estado.erros.email && <p id="email-erro">{estado.erros.email}</p>}
  {estado.falha && <p role="alert">{estado.falha}</p>}
  <button aria-disabled={enviando} className="min-w-28">{enviando ? "Salvando…" : "Salvar"}</button>
</form>
```
`salvar` devolve erro esperado como estado. Se ela lançar, o limite de erro mais próximo troca o formulário por uma falha, e o que foi
digitado some. As chamadas vão em fila: o segundo clique vira um segundo envio. A trava é a chave no servidor, ou uma referência que o
`onSubmit` consulta e que o `finally` da ação solta.

**Formulário grande**, com `react-hook-form` e `zod`.
```tsx
const Forma = z.object({ nome: z.string().trim().min(1, "Diga o nome"),
  vagas: z.string().regex(/^\d+$/, "Use só números").transform(Number) })
const f = useForm({ resolver: zodResolver(Forma), defaultValues: { nome: "", vagas: "" }, mode: "onTouched" })
const aoEnviar = f.handleSubmit(async (dados) => {
  try { if (await enviar(dados)) f.reset() }
  catch (e) {
    const campos = e instanceof ErroApi ? Object.entries(e.campos).filter(([c]) => c in dados) : []
    campos.forEach(([c, message], i) => f.setError(c as "nome" | "vagas", { message }, { shouldFocus: i === 0 }))
    if (!campos.length) f.setError("root", { message: "Não deu para salvar. O que você digitou continua aqui." })
  }
})
```
- `z.coerce.number()` transforma campo vazio em 0. Trate número como texto até validar.
- O erro que o servidor devolve vai para o campo dele. O que não é de campo vai para `root`, acima do botão.
- Valide depois que a pessoa sai do campo (`onTouched`), não a cada letra do primeiro preenchimento.
- Saída com mudança não salva: avise pelo bloqueio do roteador e por `beforeunload`, só quando `isDirty`.
- Colar, preencher sozinho e gerenciador de senha funcionam: `autoComplete` certo, nada de barrar `paste`.

**Endereço.** Valide o que vem dele como dado de fora: `?pagina=-3&status=xyz` abre a primeira página do filtro padrão, sem quebrar.
Trocar filtro volta para a página 1. Clique em filtro ou aba cria entrada no histórico; letra digitada na busca substitui a atual.
Campo de busca tem valor próprio, e o endereço recebe 300 ms depois:
```tsx
const [texto, setTexto] = useState(busca)
const espera = useRef(0)
function digitar(v: string) {
  setTexto(v)
  clearTimeout(espera.current)
  espera.current = window.setTimeout(() => irPara({ busca: v, pagina: 1 }, { replace: true }), 300)
}
```
Para o campo acompanhar o botão Voltar, remonte-o quando o endereço mudar por fora, ou compare com o último valor enviado.
`irPara` é a navegação do roteador do projeto. Se você trata Enter no `keydown`, ignore quando `e.nativeEvent.isComposing`:
em japonês e chinês, esse Enter só confirma a palavra.

**Erro contido.** Um limite de erro por rota e um por bloco que vive sozinho (gráfico, comentários). Ele pega erro ao desenhar, não o
de clique nem o de `setTimeout`: esses viram estado. "Tentar de novo" precisa zerar o limite e refazer a busca, senão volta o mesmo erro.
401 leva à entrada e guarda o endereço para voltar; 403 diz quem libera; 404 diz o que não existe e oferece a lista.

**Janela.** Use a do projeto. Sem uma, `<dialog>` com `showModal()` já prende o foco, fecha com Esc e o devolve.
```tsx
<dialog ref={ref} aria-labelledby="t" onClose={(e) => { if (e.currentTarget.returnValue === "excluir") excluir() }}>
  <h2 id="t">Excluir a fatura 1042?</h2>
  <form method="dialog"><button>Cancelar</button><button value="excluir">Excluir fatura</button></form>
</dialog>
```
Cancelar vem primeiro para receber o foco. Para abrir: `ref.current.returnValue = ""; ref.current.showModal()`. Sem zerar, Esc repete a resposta da vez anterior. Se o envio pode
falhar, não feche no clique: feche no sucesso.

**Foco e aviso.** Item apagado leva o foco para o próximo da lista, ou para o título se ela acabou. Página nova sem recarregar leva o
foco ao título (`tabIndex={-1}`) e troca o `document.title`. "12 resultados" e "Salvo" entram numa região `role="status"` que já estava
na tela vazia: a que nasce junto com o texto costuma não ser lida.

**Quando o efeito é certo.** Só para ligar o componente a algo fora do React: evento da janela, temporizador, mapa, conexão. Todo efeito
que liga também desliga, no retorno. Reagir a um clique é no próprio clique. Ler algo externo que muda (`matchMedia`, rede) é
`useSyncExternalStore`. Zerar o estado quando o item muda é `key={item.id}`. Em Svelte, conta é `$derived`; em Vue, `computed`.

## Armadilhas

| O que se escreve por hábito | O que vale | Como se descobre |
|---|---|---|
| `if (isLoading) … if (!data) vazio` | separar erro de vazio | derrube a API: aparece "Nenhum pedido"? |
| `disabled={isPending}` como única trava | referência no envio e chave no servidor | dois cliques seguidos por script |
| `items && <Lista/>` com `items.length` | `items.length > 0 &&` | um "0" solto na tela |
| `key={index}` em lista que muda | id do item | apague o primeiro: o texto digitado muda de linha |
| componente declarado dentro de outro | fora, no módulo | o campo perde o foco a cada letra |
| `new Date("2026-03-05")` e mostrar em pt-BR | montar com ano, mês e dia, ou tratar como texto | aparece 04/03 |
| `Date.now()` ou `localStorage` ao desenhar no servidor | valor que chega depois de montar, com espaço reservado | aviso de hidratação no console |
| `catch { toast("Erro") }` | erro no lugar, com o que fazer | recarregue: ninguém sabe o que falhou |
| desabilitar o botão até tudo estar válido | deixar enviar e apontar o primeiro erro | a pessoa não descobre o que falta |

## Como conferir

1. Sirva a API com `MODO=erro`, `vazio` e `lento` (receita no `guia-front-prova`) e capture cada um.
2. Atrase só o primeiro filtro (`atraso`, na mesma receita) e troque duas vezes: a tela termina no segundo.
3. Clique duas vezes em enviar: a API recebeu uma chamada, ou duas com a mesma chave.
4. Derrube a API com a lista na tela: ela continua, com o aviso.
5. Aplique filtro, abra um item, `voltar`, `recarregar`: a mesma tela.
6. Abra e feche a janela só pelo teclado: o foco volta ao botão que a abriu.

Conferido em 25/12/2026.
