---
name: guia-api
description: Estilo de API, contrato, status, formato de erro, lista com cursor, edição parcial, criação que não repete e como provar. Carregue antes de criar ou mudar uma rota, ou de escolher REST, tRPC ou GraphQL.
---
# API

Cobre o desenho e a escrita das rotas do projeto. Não cobre webhook, cobrança, fila e serviço de fora, que são do
`guia-api-integracao`; login, upload e as falhas que alguém explora, que são do `guia-seguranca`; tabela e índice, que
são do `guia-banco`.

## Qual caminho
Projeto que já tem um estilo não troca: o formato de erro e o nome do cabeçalho de repetição são os dele, mesmo quando
a receita daqui usa outro. Para começar um:

| Quem chama | Estilo | Contrato mora em | Cuidado |
|---|---|---|---|
| só as telas deste app, com Next, SvelteKit ou parecido | rotas do próprio framework | tipos e esquemas do projeto | função de servidor é endereço aberto: ela confere sessão e dono |
| só clientes TypeScript no mesmo repositório | tRPC | o próprio código | app de celular publicado fica na versão velha: vale a regra de compatibilidade |
| outro time, outra linguagem, cliente pago | REST com OpenAPI 3.1 | gerado do esquema, ou arquivo escrito antes | gere tipos e cliente a partir dele, não à mão |
| vários clientes que pedem formas bem diferentes | GraphQL | esquema | teto de profundidade e custo, permissão por campo, carregamento em lote |

OpenAPI 3.2 existe, mas as ferramentas de gerar tipos ainda não a leem. Escreva 3.1.

### Que status devolver
| Situação | Status | Observação |
|---|---|---|
| criou | 201 | com o recurso criado e `Location`, se houver endereço |
| aceitou e vai fazer depois | 202 | com o endereço onde se vê o andamento |
| deu certo, sem nada a dizer | 204 | sem corpo |
| JSON quebrado | 400 | |
| não disse quem é, ou a sessão venceu | 401 | |
| é conhecido e não pode, e saber que existe não é problema | 403 | administrador, plano sem o recurso |
| o que o endereço pede não existe, ou é de outra conta | 404 | a mesma resposta nos dois casos |
| choca com o que está gravado | 409 | e-mail já usado, versão antiga, envio ainda em andamento |
| corpo grande demais; tipo errado | 413; 415 | |
| formato certo, valor inaceitável | 422 | com a lista de campos; inclui id no corpo que não existe ou é alheio |
| passou do limite | 429 | com `Retry-After` em segundos |
| erro seu | 500 | mensagem genérica e um código para achar no log |
| um serviço de que você depende falhou | 502 ou 503 | não use 500: a pessoa pode tentar de novo |

Se o projeto usa 400 para validação, continue com 400. Coerência vale mais que a tabela.

### O que quebra quem já usa
| Não quebra | Quebra |
|---|---|
| campo novo na resposta | tirar, renomear ou mudar o tipo de um campo |
| campo opcional novo na entrada | tornar obrigatório, apertar limite ou formato |
| rota nova | mudar endereço, método, status ou `type` do erro |
| valor novo num enum da **entrada** | valor novo num enum da **resposta**: o app antigo não sabe mostrar |
| ordem opcional nova | trocar a ordem ou o tamanho padrão da lista |

Quebra? Mantenha o velho e o novo ao mesmo tempo, passe quem usa para o novo e só então tire. Versão no endereço (`/v2`)
só quando há clientes que você não controla.

### Formas que evitam retrabalho
- Dinheiro: inteiro em centavos, com o nome dizendo (`totalCentavos`) e a moeda ao lado se houver mais de uma.
- Instante: texto ISO em UTC, `2027-03-01T14:00:00Z`. Dia sem hora (nascimento, vencimento): `2027-03-01`, como texto do
  começo ao fim. `new Date("2027-01-01")` no Brasil mostra 31/12/2026.
- Id: texto, mesmo quando é número no banco. JavaScript perde a conta acima de 2^53.
- Vazio: lista vazia é `[]`; campo sem valor é `null`. Não misture com campo ausente.
- Lista: `{ "itens": [], "proximo": null }`, não a lista solta, porque não há onde acrescentar nada depois.

## Receitas

**Um formato de erro, num lugar só** (Hono 5, zod 4)
```ts
const problema = (c: Context, status: ContentfulStatusCode, slug: string, title: string, mais = {}) =>
  c.json({ type: `/erros/${slug}`, title, status, ...mais }, status, { "content-type": "application/problem+json" });

export const app = new OpenAPIHono({
  defaultHook: (r, c) => {
    if (r.success) return;
    const erros = r.error.issues.map((i) => ({ campo: i.path.join("."), mensagem: i.message }));
    return problema(c, 422, "entrada-invalida", "Confira os campos marcados", { erros });
  },
});
app.onError((e, c) => {
  if (e instanceof HTTPException) return problema(c, e.status, "pedido-recusado", e.message);
  registrar(e, c); // o detalhe fica no log, com o código do pedido
  return problema(c, 500, "interno", "Algo falhou aqui. Tente de novo em instantes.");
});
```
O formato é o da RFC 9457. O cliente decide pelo `type`, que não muda; `title` é texto e pode mudar. Erro do banco que a
pessoa resolve vira resposta própria: no Postgres, `23505` (repetido) vira 409.

**Lista com cursor.** Página por número (`offset`) só em lista curta: item novo no topo empurra os outros, e a pessoa vê
repetido ou perde um. Com cursor, o próximo pedido começa depois do último item visto.
```sql
SELECT id, total_centavos, criado_em, criado_em::text AS cursor_em
FROM pedidos
WHERE conta_id = $1 AND ($2::timestamptz IS NULL OR (criado_em, id) < ($2, $3))
ORDER BY criado_em DESC, id DESC
LIMIT $4; -- peça um a mais que o tamanho: se veio, há próxima página
```
- O `id` desempata. O índice é `(conta_id, criado_em DESC, id DESC)`.
- O cursor leva `cursor_em`, o texto do banco, nunca o `Date` do JavaScript: o banco guarda microssegundo, e o `Date` só
  milissegundo. Num teste com 500 linhas gravadas em lote, o cursor feito com `Date` mostrou 80 e disse que acabou.
- Vai em base64url, e quem chama não o interpreta. Cursor quebrado é 400.
- Tamanho padrão 20 e teto 100, se o projeto não tiver os dele. Pedido acima do teto recebe o teto ou 422, nunca tudo.
- Total de itens custa uma varredura. Devolva só se a tela mostra.

**Edição parcial.** Três casos diferentes: campo ausente não muda, `null` apaga, valor troca.
```ts
const Editar = z.strictObject({ nome: z.string().min(1).max(120), apelido: z.string().max(40).nullable() })
  .partial()
  .refine((d) => Object.keys(d).length > 0, "Mande ao menos um campo");
```
Esquema de edição não tem `.default()`: com ele, `.partial()` preenche o que não veio, e editar o nome reativa a conta
que estava desligada. Se duas pessoas editam a mesma coisa, mande a versão lida e grave com `WHERE versao = $n`: nenhuma
linha mudou, 409.

**Criação que não pode repetir.** O cliente manda `Idempotency-Key`, um UUID criado quando o formulário abre e trocado
depois do sucesso. O servidor reserva a chave antes do efeito, com restrição única. Quando o efeito está todo no seu
banco, uma transação resolve:
```ts
export function umaVez(conta: string, rota: string, chave: string, corpo: unknown, fazer: (tx: Tx) => Promise<Resposta>) {
  const impressao = createHash("sha256").update(JSON.stringify(corpo)).digest("hex");
  return db.transaction(async (tx) => {
    const { rows } = await tx.query(`INSERT INTO idempotencia (conta_id, rota, chave, impressao) VALUES ($1,$2,$3,$4)
      ON CONFLICT DO NOTHING RETURNING chave`, [conta, rota, chave, impressao]);
    if (rows.length === 0) return respostaGuardada(tx, conta, rota, chave, impressao);
    const r = await fazer(tx); // se lançar erro, a reserva some junto e a pessoa pode tentar de novo
    await tx.query(`UPDATE idempotencia SET status = $4, corpo = $5 WHERE conta_id = $1 AND rota = $2 AND chave = $3`,
      [conta, rota, chave, r.status, r.corpo]);
    return r;
  });
}
```
- A tabela tem chave primária `(conta_id, rota, chave)`. A segunda chamada espera a primeira terminar e lê a resposta
  dela. A tabela do projeto não tem `rota`? Grave a chave com a rota e o id na frente. Sem `impressao`, compare o corpo
  com o que foi gravado.
- `respostaGuardada` devolve o que foi salvo; impressão diferente é 422, porque a mesma chave veio com outro pedido.
- Guarde por 24 h ou mais e apague as velhas. Com cobrança no meio, a receita é outra: `guia-api-integracao`.
- Às vezes uma regra do negócio basta: `UNIQUE (conta_id, evento_id)` numa inscrição dispensa a chave.

**Limite de uso.** Por conta quando há sessão, por IP quando não há. Login e recuperação têm limite próprio e menor.
Atrás de proxy, use o IP que o seu proxy informa, não o cabeçalho que o cliente escreve. Com mais de uma instância, a
contagem fica no banco ou no Redis.

## Bibliotecas

| Preciso de | Pacote | Não use quando | Licença |
|---|---|---|---|
| servidor em TS, novo | `hono`; no Node, com `@hono/node-server` | projeto CommonJS, ou Node abaixo de 22.12 | MIT |
| contrato tirado do código | `@hono/zod-openapi` (pede zod 4) | o contrato é escrito antes, à mão | MIT |
| servidor Node com plugins | `fastify` com `fastify-type-provider-zod` | roda em borda, como Workers | MIT |
| manter o que existe | `express` 5, que já leva erro de função `async` ao tratador; no 4, não leva | projeto novo | MIT |
| chamada com tipos, sem contrato | `@trpc/server` | alguém de fora vai chamar | MIT |
| tipos e cliente do contrato | `openapi-typescript` e `openapi-fetch` | contrato em 3.2 | MIT |
| login | `better-auth` | o projeto tem provedor, ou usa Prisma 8: o adaptador só declara o 5, o 6 e o 7 | MIT |
| GraphQL | `graphql-yoga` | há um cliente só | MIT |
| Python | `fastapi`; com painel pronto, `django` com `django-ninja` | | MIT; BSD-3 |

`@ts-rest/core` está arquivado: mantenha onde já existe, não comece com ele.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| rota com `body` e sem `required: true` no `@hono/zod-openapi` | pedido sem corpo pula a validação e chega ao seu código como `{}` | mande `POST` sem corpo: tem de ser recusado (4xx) |
| confiar no esquema da resposta para esconder campo | no Hono ele só documenta: o campo a mais sai. No Fastify, o esquema de resposta filtra | leia o JSON cru, não o tipo |
| `z.coerce.boolean()` em parâmetro do endereço | `"false"` vira `true`; use `z.stringbool()` | `?ativo=false` |
| `z.coerce.number()` em campo vazio | `""` vira 0; ponha `.min(1)` ou trate o vazio antes | `?preco=` |
| exemplo antigo do Hono com `require` ou Node 20 | a 5 é só ESM e pede Node 22.12 ou mais novo | `node -v` aqui e na produção |
| `npm install prisma` num projeto na 7 | instala a CLI da 8, que é outra; a 8 usa `@prisma/orm-postgres`, não `@prisma/client` | leia a versão no `package.json` |
| `return res.status(404)` esquecido num `if` do Express | o código segue e responde duas vezes | `ERR_HTTP_HEADERS_SENT` |
| consulta dentro de um `map` | uma consulta por item; busque os ids de uma vez | conte as consultas de um pedido |
| `Promise.all` em gravações que dependem | uma falha deixa as outras feitas; transação | derrube a segunda no teste |

## Como conferir
- **Pela porta:** o teste chama o endereço, não a função. No Hono,
  `app.request("/pedidos", { method: "POST", headers, body })` passa por tudo sem abrir porta.
- **Banco:** um só do teste. `@electric-sql/pglite` roda Postgres dentro do Node. Ele tem uma conexão só, então não
  prova disputa entre dois pedidos: para isso, Postgres em contêiner.
- **Permissão:** com A, crie e leia (200). Com B, leia, mude e apague o mesmo id (404) e procure-o na lista (não está).
  Sem conta, 401. O 200 de A prova que o endereço estava certo.
- **Repetição:** `Promise.all` com três envios da mesma chave; conte as linhas: uma.
- **Lista:** grave mais linhas que duas páginas, várias no mesmo instante, ande até o fim e conte: nenhuma repetida,
  nenhuma faltando.
- **Entrada:** sem corpo, JSON quebrado, campo a mais, texto enorme, id de outra conta. Nenhuma resposta 500.
- **Contrato:** `npx @redocly/cli lint openapi.json` acusa rota sem segurança declarada; não prova que o servidor faz o
  que está escrito. `oasdiff breaking antigo.yaml novo.yaml` mostra o que quebra. Os dois baixam programa: use se o
  projeto os tem ou se a API é pública.
- **Consultas por pedido:** ligue o log do ORM e chame a lista com 2 e com 20 itens. O número de consultas é o mesmo.

Conferido em 25/12/2026.
