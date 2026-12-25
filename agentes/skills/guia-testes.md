---
name: guia-testes
description: Que nível de teste usar, o que simular e como, banco de teste, relógio, teste de tela, propriedade e corrida, e o que mudou nas bibliotecas. Carregue antes de escrever testes que simulam algo, usam banco, navegador ou muitas entradas.
---
# Escrever testes que pegam defeito

Cobre a escolha do nível e as receitas. Não cobre medir a força da suíte nem teste que falha às vezes, que são do
`guia-testes-prova`; nem o teste da refatoração, do `guia-testes-refatoracao`.

## Que nível

| O risco está em | Teste | O que fica de verdade | Tempo de cada um |
|---|---|---|---|
| conta, regra, leitura de texto, máquina de estados | função direta | tudo | milissegundos |
| rota, permissão, consulta, trava, unicidade | pedido HTTP ou serviço, com banco | código e banco | até 1 s |
| componente: o que aparece e responde ao clique | componente montado, rede simulada | componente e filhos | dezenas de ms |
| foco, rolagem, tamanho, arrastar, `dialog` | navegador | o navegador | segundos |
| entrar, pagar, salvar, publicar | caminho inteiro no navegador | tudo, menos serviço pago | segundos; de 3 a 10 no projeto todo |
| dois sistemas publicados em separado | contrato entre eles | cada lado no seu repositório | |

O defeito aparece em dois níveis? Fique no mais barato. Um caminho no navegador confere que as peças estão ligadas; os casos da
regra ficam na função.

## Escolher os casos

Para cada regra, percorra esta lista e pare no que não existe no domínio:
- **Limite:** o último que passa, o primeiro que não passa. "Até 5 kg" pede 5 e 5,01.
- **Vazio:** lista sem itens, texto só com espaço, campo ausente, `null` se ele chega de fora.
- **Um e muitos:** um item, dois, e o tamanho que muda o caminho (página 2, bloco 2).
- **Recusa:** cada motivo de recusa, com o código exato e nada gravado.
- **De novo:** a mesma operação duas vezes. **Juntos:** duas ao mesmo tempo.
- **No meio:** falha depois da primeira gravação.
- **Tempo:** virada de dia e de mês no fuso do negócio, 29/02, horário vencendo no segundo exato.
- **Gente:** acento, emoji, nome de 60 letras, "1.234,56".

Com várias condições juntas, faça a tabela verdade das que mudam o resultado e teste cada linha uma vez, com `test.each` ou um
laço.

## O que simular

| Coisa | No teste | Por quê |
|---|---|---|
| regra, serviço e repositório do projeto | de verdade | simular o que se testa só prova o simulado |
| banco | de verdade, descartável | chave, trava, tipo e ordem são dele |
| API de outra empresa | simulada na rede, com resposta real gravada | custa, cai e muda |
| relógio e sorteio | controlados | o teste de hoje falha amanhã |
| e-mail, mensagem, cobrança | um dublê que guarda o que recebeu | conferir o que sairia, sem mandar |
| arquivo | pasta temporária de verdade | permissão e nome são do sistema |

Dublê tem a forma completa do real, copiada de uma resposta de verdade ou do tipo da biblioteca, e também sabe falhar: 500,
demora, corpo torto. Se o contrato do outro lado mudar, o dublê continua passando: diga em `nao_conferido` que a integração real
não foi exercitada.

## Receitas

### Recusa que prova a recusa
```ts
// fraco: qualquer erro serve, até um nome digitado errado no próprio teste
await expect(transferir(a, b, 500)).rejects.toThrow();
// bom: o motivo certo, e nada mudou
await expect(transferir(a, b, 500)).rejects.toMatchObject({ code: "SALDO_INSUFICIENTE" });
expect([await saldo(a), await saldo(b)]).toEqual([300, 0]);
```
Em `node:test`: `await assert.rejects(() => transferir(a, b, 500), { code: "SALDO_INSUFICIENTE" })`.

### Dados que mostram o que importa
```ts
const pedido = (muda: Partial<Pedido> = {}): Pedido => ({
  id: crypto.randomUUID(), cliente: "Ana", itens: [{ preco: 5000, qtd: 1 }], cupom: null, frete: 0, ...muda,
});
test("cupom de 10% desconta dos itens, e não do frete", () => {
  // 2 x 50,00 = 100,00; menos 10% = 90,00; mais 15,00 de frete = 105,00
  const p = pedido({ itens: [{ preco: 5000, qtd: 2 }], cupom: "DEZ", frete: 1500 });
  expect(totalEmCentavos(p)).toBe(10500);
});
```
Cada teste cria o que usa. Uma massa única para todos vira um teste que quebra quando outro muda.

### Banco de teste
- Endereço passado no comando (`DATABASE_URL=... npm test`) e conferido: o preparo da suíte para se o nome do banco não termina em
  `_teste`.
- Crie o esquema pelas migrações do projeto, não por um arquivo à parte: assim a migração também é testada.
- Isole com transação desfeita no fim de cada teste. Se o código abre as próprias transações, use um esquema ou banco por processo
  de teste.
- `@electric-sql/pglite` roda Postgres dentro do Node, sem Docker. Tem uma conexão só: não prova corrida.
- Trava, isolamento e duas conexões: Postgres de verdade, com `@testcontainers/postgresql` se há Docker.
- SQLite: um arquivo em pasta temporária por processo; `:memory:` se o código usa uma conexão.

### Dois ao mesmo tempo
```ts
test("dois cliques marcam um horário só", async () => {
  for (let i = 0; i < 20; i++) {
    const vaga = await criarVaga();
    const r = await Promise.allSettled([marcar(vaga, "ana"), marcar(vaga, "bia")]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await contarMarcacoes(vaga)).toBe(1);
  }
});
```
Precisa de duas conexões reais. Passar vinte vezes não prova que há trava: ache a restrição única ou a trava no código e cite a
linha.

### Relógio
- Melhor: a função recebe `agora` com valor padrão. O teste passa a data e não simula nada.
- Vitest: `vi.useFakeTimers({ now: new Date("2026-03-31T23:59:59-03:00") })`, `await vi.advanceTimersByTimeAsync(2000)` e
  `vi.useRealTimers()` no `afterEach`. Simule só o que precisa (`toFake: ["Date"]`): relógio parado prende banco, rede e
  `user-event`.
- `node:test`: `t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: ... })` e `t.mock.timers.tick(2000)`. Volta sozinho no
  fim do teste.
- Playwright: `await page.clock.install({ time })` antes do `goto`; depois `page.clock.fastForward("30:00")`.
- `user-event` com relógio falso trava: crie com `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })`.

### API de fora
```ts
import { http, HttpResponse } from "msw/http";   // até a versão 2, de "msw"
import { setupServer } from "msw/node";
const servidor = setupServer(http.post("https://api.correio.exemplo/preco", () => HttpResponse.json({ centavos: 2350 })));
beforeAll(() => servidor.listen({ onUnhandledRequest: "error" }));   // chamada esquecida falha em vez de sair para a internet
afterEach(() => servidor.resetHandlers());
afterAll(() => servidor.close());

test("correio fora do ar mostra o frete combinado, sem inventar preço", async () => {
  servidor.use(http.post("*/preco", () => new HttpResponse(null, { status: 503 })));
  expect(await cotar({ peso: 2 })).toEqual({ situacao: "a combinar" });
});
```
Sem `msw` no projeto, um servidor de `node:http` na porta 0 faz o mesmo sem instalar nada, se o endereço da API vem de variável.
Ele também simula demora e conexão cortada.

### Tela
- Ache pelo que a pessoa percebe: papel e nome, rótulo, texto. `data-testid` só quando nada disso existe. Papel que não acha o
  botão costuma ser defeito de acessibilidade, não do teste.
- `userEvent`, não `fireEvent`: ele digita letra a letra e respeita botão desabilitado.
- No Playwright, a conferência espera sozinha: `await expect(page.getByRole("status")).toHaveText("Salvo")`. Sem `await`, não
  confere nada. `expect(await botao.isVisible()).toBe(true)` olha uma vez só, e falha às vezes.
- Entre uma vez e guarde a sessão com `storageState`. Entrar pela tela em todo teste triplica o tempo.
- Crie os dados pela API ou pelo banco; use a tela só para o que está em teste.
- Ache o elemento certo com `npx playwright cli`, que já vem no pacote desde a 1.62, ou com a captura.

### Propriedade: muitas entradas de uma vez
Serve quando há uma verdade que vale para toda entrada. As que mais rendem:

| Verdade | Exemplo |
|---|---|
| ida e volta | `ler(escrever(x))` é igual a `x` |
| a soma fecha | as parcelas somam o total, sempre |
| repetir não muda | `limpar(limpar(x))` é igual a `limpar(x)` |
| a ordem não importa | embaralhar os itens dá o mesmo total |
| igual à versão simples | a rápida responde como a lenta e óbvia |
| nunca sai da faixa | desconto entre zero e o total |

```ts
import * as fc from "fast-check";                 // a 5 não tem importação padrão
test("as parcelas somam o total", async () => {
  await fc.assert(fc.property(fc.integer({ min: 1, max: 10_000_000 }), fc.integer({ min: 1, max: 24 }), (total, n) => {
    const p = parcelar(total, n);
    expect(p.reduce((a, b) => a + b, 0)).toBe(total);
    expect(Math.max(...p) - Math.min(...p)).toBeLessThanOrEqual(1);
  }));
});
```
O `await` é obrigatório a partir da 5: sem ele o teste passa sem verificar nada. Gere a entrada já válida; `fc.pre` que descarta
quase tudo testa quase nada. A falha traz `seed` e o menor caso: transforme esse caso num teste comum, com valor escrito.

### Defeito do produto que ainda não foi consertado
O teste guarda o valor certo e fica marcado. No dia do conserto, a marca falha e manda tirá-la.
```ts
test.fails("total com dois cupons usa só o maior", () => { /* ... */ });            // Vitest
test("total com dois cupons", { expectFailure: "soma os dois" }, () => { /* ... */ }); // node:test, do Node 24.14 ou 25.5 em diante
test.fail("total com dois cupons", async ({ page }) => { /* ... */ });              // Playwright
```
Não use para falha que depende de ambiente ou de sorte: a marca quebraria à toa.

## O que mudou nas bibliotecas

Leia a versão no `package.json` antes de escrever. Se for a antiga, vale a forma antiga.

| Biblioteca | A partir de | O que muda |
|---|---|---|
| Vitest | 5 | pede Node 22.12 e Vite 6.4; `vi.mock` fora do topo do arquivo dá erro; `resolves` e `rejects` sem `await` falham |
| Vitest | 5 | `clearMocks` ligado: chamadas contadas zeram entre testes; `test.sequential` saiu; `-t` separa níveis com ` > ` |
| Vitest no navegador | 5 | `toHaveTextContent` exige o texto inteiro; pedaço é `toMatchTextContent` |
| fast-check | 5 | só ESM, Node 22.12; `assert` sempre assíncrono; `asyncProperty` é apelido de `property` |
| MSW | 3 | só ESM; `http` vem de `msw/http`, `graphql` de `msw/graphql`; com relógio falso, avance o tempo |
| Playwright | 1.62 | componente isolado usa histórias; `@playwright/experimental-ct-*` parou |
| `node:test` | varia | simular módulo e medir cobertura ainda pedem opção `--experimental-...` |

Rode `vitest run`: `vitest` sozinho pode ficar observando e não terminar. No script `test` que só diz `vitest`, use
`npm test -- --run`.

## Bibliotecas

| Preciso de | Pacote | Não use quando | Licença |
|---|---|---|---|
| executor em projeto com Vite ou tela | `vitest` | o projeto já usa outro e funciona | MIT |
| executor sem instalar nada | `node:test` | precisa de tela ou de simular módulo | do Node |
| caminho no navegador | `@playwright/test` | é conta ou regra | Apache-2.0 |
| componente pelo que a pessoa vê | `@testing-library/react`, `@testing-library/user-event` | o risco é foco, tamanho ou rolagem | MIT |
| simular API de fora | `msw` | testar a sua própria API | MIT |
| muitas entradas e corridas | `fast-check` | não há verdade geral a afirmar | MIT |
| Postgres no Node | `@electric-sql/pglite` | provar trava ou corrida | Apache-2.0 |
| banco ou fila de verdade | `testcontainers` | não há Docker | MIT |
| acessibilidade automática | `@axe-core/playwright` | como única prova: acha só parte dos problemas | MPL-2.0 |
| contrato entre equipes | `@pact-foundation/pact` | o cliente nasce do mesmo esquema | MIT |

`jest` continua mantido: fique com ele onde já está.

## Como conferir
- Os testes que você mudou, relidos: nenhum `.only`, nenhum `.skip` sem motivo, nenhuma asserção que sumiu.
- Cada nome de teste diz a regra em português, e a frase continua verdadeira se o código por dentro mudar.
- Desligue a rede do teste (`onUnhandledRequest: "error"`): nada saiu para a internet.
- A suíte roda sem `.env` da pessoa, com o que está escrito no projeto.

Conferido em 25/12/2026.
