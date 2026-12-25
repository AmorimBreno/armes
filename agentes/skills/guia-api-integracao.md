---
name: guia-api-integracao
description: Cobrança, webhook recebido e enviado, serviço de fora, e-mail e fila, com o que fazer quando cai no meio. Carregue antes de ligar o projeto a outro sistema ou de pôr trabalho em segundo plano.
---
# API que fala com outros sistemas

Cobre o que atravessa a rede ou continua depois da resposta. Não cobre rota, erro e lista, que são do `guia-api`, nem as
falhas que alguém explora de propósito, que são do `guia-seguranca`.

A ideia que decide quase tudo: quando uma chamada para fora falha, há três respostas, não duas. Deu certo, deu errado e
**não sei**. Tempo esgotado é "não sei": o outro lado pode ter feito. Repetir às cegas cobra duas vezes; desistir às
cegas perde o pedido.

## Qual caminho

| Preciso | Faça | Não faça |
|---|---|---|
| ler dado de fora para mostrar agora | chame na rota, com tempo limite curto, e mostre a tela sem ele se falhar | deixar a página inteira cair |
| gravar aqui e avisar lá fora | grave aqui o dado e a tarefa, na mesma transação; um trabalhador avisa | chamar a rede com a transação aberta |
| cobrar | crie o pedido `aguardando`, cobre com chave, confirme pelo webhook | liberar pela página de "obrigado" |
| receber aviso de outro sistema | confira a assinatura, guarde, responda 2xx, trabalhe depois | trabalhar antes de responder |
| importar ou gerar algo demorado | responda 202 com um endereço de andamento, e faça na fila | segurar a conexão por minutos |
| repetir algo todo dia | agenda da fila ou da hospedagem, com trava para não rodar duas ao mesmo tempo | `setInterval` no servidor: some no reinício e duplica com duas instâncias |

### O trabalho continua depois da resposta?
| Onde roda | O que acontece com a `Promise` solta | Use |
|---|---|---|
| servidor que fica ligado | termina, se ninguém reiniciar; se cair, some sem aviso | fila, para o que não pode se perder |
| função sob demanda (Vercel, Workers) | é cortada quando a resposta sai | `waitUntil` para o que pode se perder, como estatística; fila para o resto |

## Receitas

**Chamar um serviço de fora**
```ts
export async function chamar(url: string, init: RequestInit & { repetir: boolean }): Promise<unknown> {
  const { repetir, ...resto } = init;
  for (let vez = 0; ; vez++) {
    const r = await fetch(url, { ...resto, signal: AbortSignal.timeout(10_000) }).catch((e: unknown) => e as Error);
    if (r instanceof Response && r.ok) return r.json();
    const passageiro = r instanceof Error || r.status === 429 || r.status >= 500;
    if (!repetir || !passageiro || vez === 2) throw new ServicoFora(r instanceof Error ? r.name : `status ${r.status}`);
    const pedido = r instanceof Response ? Number(r.headers.get("retry-after")) * 1000 : 0;
    await new Promise((ok) => setTimeout(ok, Math.min(pedido, 10_000) || Math.random() * 500 * 2 ** vez));
  }
}
```
- `repetir: true` só para leitura ou para envio que leva chave de idempotência. O SDK do provedor costuma já repetir:
  não some as duas repetições.
- 4xx não se repete: o pedido está errado e vai continuar errado.
- Passe o que voltou por um esquema. Campo que sumiu vira erro claro, não `undefined` três telas adiante.
- O endereço, a chave e o tempo limite vêm da configuração, para o teste apontar para um servidor falso.

**Cobrar uma vez só**
1. Grave o pedido como `aguardando`, com o total calculado no servidor e uma chave de cobrança própria, criada nesse
   momento.
2. Fora da transação, chame o provedor com essa chave. Repetir com a mesma chave devolve a mesma cobrança.
3. Estourou o tempo? O pedido continua `aguardando`. Não marque como falho: consulte o provedor pela referência do
   pedido.
4. O webhook assinado muda para `pago`, com uma troca que só anda para a frente:
   `UPDATE pedidos SET estado = 'pago' WHERE id = $1 AND estado = 'aguardando' RETURNING id`. Entregue só quando voltou
   linha.
5. Confira valor e moeda do aviso contra os do pedido.
6. Uma tarefa de hora em hora pergunta ao provedor pelos `aguardando` com mais de 15 minutos. Webhook se perde.

A chave de idempotência vence no provedor (no Stripe, a partir de 24 h). Cobrança velha se consulta, não se repete. No
Brasil, o Pix e o boleto confirmam depois: a tela precisa do estado "aguardando pagamento" desde o começo.

**Receber webhook**
1. Leia os bytes do corpo antes de qualquer `JSON.parse`: `await c.req.text()` no Hono, `await req.text()` no Next,
   `express.raw({ type: "application/json" })` no Express, só nessa rota.
2. Confira a assinatura com a função do provedor. Se ele segue o Standard Webhooks:
   `new Webhook(segredo).verify(corpo, cabecalhos)`, de `standardwebhooks`, que recusa corpo mudado e aviso com mais de
   5 minutos. Assinatura errada é 400 ou 401, e nada é gravado.
3. Grave o id do evento em coluna única, junto com a tarefa que vai tratá-lo. Já existe? Responda 200 e pare.
4. Responda 2xx em poucos segundos. Se responder erro por um bug seu, o provedor repete por dias.
5. Eventos chegam fora de ordem. Não conte com "criado" antes de "pago": ao tratar, busque o estado atual no provedor ou
   use a troca que só anda para a frente.
6. Evento de tipo que você não trata: 200, sem erro.

**Enviar webhook.** Assine com `standardwebhooks`: id, horário e corpo. Mande pela fila, com limite de 15 a 30 s, e
repita por horas com intervalo crescente. Guarde cada tentativa e deixe reenviar. O endereço é escrito pelo cliente:
bloqueie o que leva à rede interna, com a receita do `guia-seguranca`.

**Fila no Postgres** (`pg-boss` 12, Node 22.12 ou mais novo)
```ts
import { PgBoss } from "pg-boss";
export const fila = new PgBoss(process.env.DATABASE_URL!);
fila.on("error", registrar); // sem isto, uma queda do banco derruba o processo
await fila.start();
await fila.createQueue("recibo-falhou");
await fila.createQueue("recibo", { retryLimit: 5, retryDelay: 30, retryBackoff: true, deadLetter: "recibo-falhou" });
await fila.work("recibo", async ([tarefa]) => enviarRecibo(tarefa.data.pedidoId));
// na rota, na transação que grava o pedido; `db` é um objeto { executeSql: (sql, valores) => ... } que devolve { rows }
await fila.send("recibo", { pedidoId }, { db: { executeSql: (sql, v) => cliente.query(sql, v) } });
```
- A tarefa leva o id, não o objeto: quando rodar, lê o dado atual.
- Toda tarefa pode rodar duas vezes. Escreva-a para que a segunda não faça nada.
- Alguém olha a fila de falhas: diga na entrega onde ela aparece.
- Já há Redis no projeto? `bullmq` serve. Não suba um Redis só para isso.

**E-mail.** Envie pela fila. Endereço de quem recebe vem do banco, não do corpo do pedido. Em desenvolvimento, grave a
mensagem em arquivo ou mande para uma caixa de teste: o teste não pode escrever para cliente de verdade. Domínio próprio
pede SPF, DKIM e DMARC no DNS; isso é da pessoa e vai em `pendente`.

**Entrar com Google e parecidos.** Use a biblioteca de login do projeto. Confira que o endereço de volta é fixo e que
contas com o mesmo e-mail só se juntam quando o provedor diz que o e-mail foi confirmado.

## Bibliotecas

| Preciso de | Pacote | Não use quando | Licença |
|---|---|---|---|
| fila com o Postgres que já existe | `pg-boss`; `graphile-worker` se o projeto usa | milhares de tarefas por segundo | MIT |
| fila com o Redis que já existe | `bullmq` | não há Redis no projeto | MIT |
| assinar e conferir webhook | `standardwebhooks` | o provedor tem SDK com a função pronta | MIT |
| servidor falso no teste | `msw`, ou um `http.createServer` de dez linhas | o provedor tem ambiente de teste e você o usa | MIT |
| mandar e-mail por SMTP | `nodemailer` | roda em Workers, que não abre SMTP do mesmo jeito | MIT-0 |

Serviço de cobrança ou de e-mail é escolha da pessoa: custa dinheiro e pede cadastro. Recomende um e leve em
`perguntas`.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| `fetch` sem tempo limite | ele espera minutos, e as conexões do servidor acabam | servidor falso que nunca responde |
| `await` do provedor dentro da transação | a linha fica presa enquanto a rede demora | procure `fetch` e SDK entre `begin` e `commit` |
| assinar `JSON.stringify(req.body)` | espaço e ordem mudam: assine os bytes que chegaram | corpo com espaço depois dos dois-pontos |
| gravar o evento e só depois tratar, sem fila | caiu no meio: o evento conta como visto e ninguém o tratou | derrube o processo entre os dois |
| `if (!segredo) return true` na conferência | sem a variável, qualquer um manda pagamento | rode o teste sem a variável: o servidor não sobe |
| confiar em `amount` do aviso sem comparar | moeda ou valor trocado libera o pedido | teste com 100 a menos |
| chave de teste e de produção na mesma variável do `.env` | o teste cobra de verdade | o servidor recusa subir em desenvolvimento com `sk_live` |

## Como conferir
Nunca com a chave de produção. Use o ambiente de teste do provedor, se a pessoa deu a chave, ou um servidor falso.
- **Falha de fora:** o falso responde 503 duas vezes e depois 200; responde 400; nunca responde. Conte as chamadas: 3, 1
  e o número previsto. A rota devolve 502 ou 503 dentro do prazo.
- **Webhook:** certo, assinatura trocada, horário velho, o mesmo duas vezes e dois juntos. Só o primeiro muda o estado.
- **Fora de ordem:** mande `pago` antes de `criado`. O pedido termina pago.
- **Queda no meio:** lance um erro logo depois da chamada ao provedor. Rode de novo: um efeito só.
- **Fila:** a tarefa que falha volta depois do intervalo e, esgotada, aparece na fila de falhas.

Conferido em 25/12/2026.
