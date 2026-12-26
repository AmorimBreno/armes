---
name: guia-revisao-fluxo
description: Como subir o app sem tocar no dado da pessoa, tabela de interrupções com o esperado de cada uma, scripts de rede lenta, erro e duas abas, e os falsos achados da captura. Carregue antes de percorrer as telas de um app.
---
# Revisão de fluxo

Cobre percorrer, interromper e provar no dado. Não cobre se a pessoa entende a tela, que é do `guia-revisao-ux`, nem
aparência, que é do `guia-revisao-ui`.

## Subir sem tocar no que é da pessoa

1. Ache no `package.json` o comando de rodar, o de migrar e o de popular. O nome das variáveis está em `.env.example`.
2. Veja no código de onde sai o endereço do banco. Se está escrito fixo, ou se o valor do `.env` é aplicado por cima,
   não migre nem popule: vale o passo 5. Se vem de variável, dê o valor no comando, que vence o `.env`, e nenhum arquivo
   muda:

```bash
mkdir -p .scratch && (pwd -W 2>/dev/null || pwd)      # mostra a pasta: cole no lugar de PASTA
DATABASE_URL="file:PASTA/.scratch/fluxo.db" npm run db:migrate      # os nomes são os do projeto
DATABASE_URL="file:PASTA/.scratch/fluxo.db" npm run db:seed
```

   O app recusa `export` e caminho montado com `$(...)`: o endereço vai escrito, na frente de cada comando.

3. As outras chaves do `.env` continuam valendo: e-mail, cobrança e mensagem sairiam de verdade. Esvazie cada uma no
   comando que sobe o servidor. Se o app não sobe sem ela, não aperte o botão que a usa.

```bash
# com segundo_plano
DATABASE_URL="file:PASTA/.scratch/fluxo.db" RESEND_API_KEY= STRIPE_SECRET_KEY= npm run dev -- --port 4310
```

4. Prove que o banco é o seu antes de gravar: crie um registro e conte no arquivo novo.
5. Banco em serviço de fora, sem versão local: só olhe. Leia no código o que cada botão que grava faz, e diga isso.
6. O servidor recusou subir porque já há um na mesma pasta? Copie o projeto para `.scratch/copia` e suba de lá.

Conte o dado sem instalar nada:

```bash
node -e "const {DatabaseSync:D}=require('node:sqlite');console.log(new D('.scratch/fluxo.db').prepare('select count(*) n from pedidos').get())"
```

Precisa do Node 22.13 ou mais novo. Em Postgres, `psql "ENDERECO" -c "select count(*) from pedidos"`, no banco de
teste.

## O mapa

| Procure | Para achar |
|---|---|
| pastas de rota (`app/**/page.*`, `pages/**`), `<Route`, `createBrowserRouter` | todas as telas, inclusive as sem link |
| `href=`, `<Link`, `navigate(`, `redirect(`, `router.push` | quem leva a cada uma; tela sem entrada é achado |
| `"use server"`, `method: "POST"`, `fetch(`, `useMutation` | as ações que gravam |
| `middleware`, `proxy.ts`, `auth(`, `getSession` | o que exige login, e para onde manda quem não tem |
| `catch`, `onError`, `error.tsx`, `ErrorBoundary` | o que a tela faz na falha; ação sem nenhum é suspeita |

No caminho que mexe com dinheiro ou apaga dado, faça a tabela. A célula vazia é a que ninguém desenhou:

| Pedido está | enviar | enviar de novo | cancelar | voltar | recarregar | falha no envio |
|---|---|---|---|---|---|---|
| em rascunho | vira enviado | um só | descarta e volta à lista | pergunta ou guarda | guarda | fica rascunho, com aviso |
| enviado | não oferece | não oferece | pede confirmação | mostra a lista atualizada | mostra enviado | ? |
| cancelado | não oferece | não oferece | não oferece | lista sem ele | mostra cancelado | ? |

## Interromper

Uma por vez, a partir do estado limpo. O esperado abaixo vale quando ninguém disse outra coisa.

| Faça | Tem de acontecer | O que costuma quebrar |
|---|---|---|
| dois cliques no botão que grava, com resposta lenta | um registro | a tela trava o botão só depois da resposta; a rota aceita repetido |
| Enter duas vezes no campo | um registro | a trava está no botão, e o Enter passa por outro caminho |
| cancelar no meio | nada gravado, volta à origem | rascunho órfão; volta para a página inicial |
| voltar do navegador na etapa 3 | etapa 2, preenchida | sai do formulário inteiro |
| voltar depois de concluir | não refaz a ação | o formulário reabre pronto para enviar outra vez |
| recarregar | mesma tela, mesmo dado salvo | filtro, aba e etapa somem; pedido enviado de novo |
| abrir o endereço direto, sem login | vai ao login e depois ao destino | cai na página inicial; mostra o dado antes de mandar sair |
| id que não existe | diz que não achou, com saída | tela branca; carregando para sempre |
| apagar o último da página 2 | vai para a página 1 | lista vazia, "página 2 de 1" |
| erro 500 no envio | aviso, digitado no lugar, dá para repetir | janela fecha; "Salvo" aparece do mesmo jeito |
| sem rede | igual ao erro, e volta quando a rede volta | botão preso em "Salvando…" |
| sessão vencida no meio | login, e a pessoa volta ao que fazia | formulário perdido |
| duas abas, a velha salva por último | avisa ou junta | apaga em silêncio o que a outra gravou |
| sair no meio e voltar amanhã | continua, ou diz que recomeça | etapa pela metade que impede criar outra |
| ação longa | mostra andamento, e dá para sair | parece travado; a pessoa recarrega e refaz |

Depois de cada gravação, olhe também quem depende do dado: lista, total, contador do menu, busca, página pública.

## Com o Playwright do projeto

Salve em `.scratch/fluxo.mjs`. O começo é o mesmo para todos:

```js
import { chromium } from "@playwright/test";
const nav = await chromium.launch(), ctx = await nav.newContext(), p = await ctx.newPage();
p.on("dialog", (d) => { console.log("diálogo:", d.type(), d.message()); return d.accept(); });
p.on("response", (r) => { if (r.request().method() !== "GET") console.log(r.request().method(), r.status(), r.url()); });
await p.goto("http://localhost:4310/pedidos/novo");
// ... os passos do caso ...
await nav.close();
```

| Caso | Passos |
|---|---|
| resposta lenta e dois cliques | `await p.route("**/*", async (r) => { if (r.request().method() === "POST") await new Promise((s) => setTimeout(s, 3000)); await r.continue(); });` e `await p.getByRole("button", { name: "Confirmar" }).dblclick();` |
| erro no envio | `await p.route("**/*", (r) => r.request().method() === "POST" ? r.fulfill({ status: 500, body: "{}" }) : r.continue());`, enviar, `await p.unroute("**/*");`, enviar de novo |
| sem rede | `await ctx.setOffline(true);` e depois `false` |
| voltar, recarregar | `await p.goBack()` e `await p.reload()`, ou os passos da captura |
| sessão vencida | com o formulário preenchido, `await ctx.clearCookies();` e enviar |
| outra aba | `const p2 = await ctx.newPage();`, abrir o mesmo item nas duas, salvar em `p2` e depois em `p` |
| outra conta | outro `nav.newContext()`, com login próprio |

- Entre no app uma vez e guarde: `await ctx.storageState({ path: ".scratch/login.json" })`. Depois,
  `nav.newContext({ storageState: ".scratch/login.json" })`.
- Sem o tratador de `dialog`, o Playwright recusa `confirm()` sozinho, e o botão parece morto. Teste aceitar e recusar.
- Clique pelo papel e pelo nome visível, como a pessoa. `force: true` clica até no que está coberto, e esconde o
  defeito.
- Espere a tela mudar, não um tempo fixo. Conte o registro no banco depois que a última resposta chegar.

## A captura engana

| O que se vê | O que é |
|---|---|
| "Excluir não faz nada" | `capturar_tela` responde "não" a todo `confirm()`. Leia o que vem depois dele e use o Playwright |
| erro "prompt() is not supported" | a captura não tem essa janela; no navegador comum ela abre |
| `alert()` que não apareceu | é aceito sem mostrar |
| dois passos `clicar` que não duplicaram | há cerca de um quarto de segundo entre eles, e a resposta já tinha chegado |
| link que não abre | a outra janela é recusada, e a resposta diz qual endereço seria |
| "voltou para o login" na segunda chamada | cada captura começa sem sessão: ponha o login nos `passos` |
| dois registros depois de duas capturas | cada chamada refaz os passos, e grava de novo |
| campo de arquivo que não aceita | a captura não escolhe arquivo; use `setInputFiles` do Playwright |
| peça que "não existe" | está abaixo da dobra, ou ainda carregando: `rolar` ou `esperar` com o alvo |
| lista vazia ou erro de rede, com "pedido recusado" nos erros | a captura não alcança outra porta local, como uma API separada, nem `http:` de fora: use o Playwright |
| tudo quebrado de repente | o servidor recarregou, porque alguém gravou no projeto: veja `processo` e repita |

## Consertos que resolvem de verdade

| Defeito | Conserto | O que só disfarça |
|---|---|---|
| ação em dobro | chave por envio, recusada na segunda vez, ou índice único | só desabilitar o botão |
| digitado perdido | limpar só depois do sucesso; rascunho em formulário longo | "tem certeza que quer sair?" em tudo |
| aba velha apaga a nova | mandar a versão lida e recusar se mudou | avisar que há outra aba aberta |
| login que esquece o destino | guardar o endereço pedido, só de dentro do site | mandar para a página inicial |
| "Salvo" com erro | olhar o código da resposta antes do aviso | mostrar o aviso mais tarde |
| resposta velha por cima da nova | cancelar a busca anterior | esperar mais entre as teclas |
| preso em carregando | tempo limite, com "Tentar de novo" | giratório mais bonito |

## Gravidade

| | Exemplo |
|---|---|
| `grave` | cobra duas vezes; apaga o que a outra aba salvou; o cadastro não termina em nenhum caminho |
| `importante` | voltar perde duas etapas digitadas; id que não existe dá tela branca |
| `menor` | depois de cancelar, a lista perde o filtro que estava ligado |

## Como conferir

- O registro foi contado antes e depois, no banco de teste, e não pela mensagem da tela.
- O esperado tem dono: pedido, contrato, texto da tela, outra tela do app ou a tabela acima.
- A segunda vez partiu do mesmo começo e deu o mesmo. Se variou, a proporção está escrita: 2 de 5.
- Lentidão e erro foram simulados na rede, e o achado diz isso.
- Os processos que você abriu pararam, e `git status --short` está como antes.

Conferido em 25/12/2026.
