---
name: guia-infra-desempenho
description: Servidor lento, carga, perfil de CPU e memória, cache e tempo de início, com os scripts que medem. Carregue antes de mexer por velocidade no servidor ou de preparar o app para muita gente.
---
# Desempenho do servidor

Cobre o tempo entre o pedido chegar e a resposta sair, e quanta gente ele aguenta. Não cobre a tela no navegador, que é
do `guia-front-prova`, nem plano de consulta e índice, que são do `guia-banco-consultas`.

A regra que vale mais que as receitas: sem número de antes, não há melhoria. Meça, mude uma coisa, meça igual, desfaça o
que não ajudou.

## Qual caminho
Dê nome à queixa antes de abrir o código: qual endereço, quanto demora, para quem, quantas vezes.

| Sintoma | Meça | Suspeito comum |
|---|---|---|
| um endereço lento, mesmo sozinho | tempo de cada parte (abaixo) | consulta, muitas consultas, serviço de fora |
| rápido sozinho, lento com gente | p95 com 1, 5, 20 e 50 juntos | conexões do banco esgotadas, processador ocupado |
| todos os endereços lentos ao mesmo tempo | atraso do laço de eventos | conta pesada bloqueando o Node |
| lento só no primeiro acesso | primeiro contra o segundo | início a frio, conexão aberta na hora |
| lento longe, rápido aqui | `curl -w` de fora | distância entre servidor, banco e pessoa |
| piora com as horas, volta ao reiniciar | memória ao longo do tempo | vazamento |
| lento desde a última publicação | a versão de antes, do mesmo jeito | compare o que mudou |

p95 é o tempo que 95 de cada 100 pedidos não passam. Média esconde quem espera.

**O que cortar primeiro:** não fazer o trabalho, fazer menos, fazer depois (fila), fazer junto (`Promise.all` no que é
independente) e só então guardar em cache. Máquina maior é a última, e às vezes a mais barata: diga o preço das duas.

## Receitas

**Medir carga, sem instalar nada.** Crie pelo terminal (`cat > .scratch/medir.mjs <<'EOF'`), porque `.scratch/` fica fora
das áreas de gravação:
```js
// node .scratch/medir.mjs http://127.0.0.1:3000/pedidos 20 15   (endereço, pedidos juntos, segundos)
// rota com login: CABECALHOS='{"cookie":"sessao=..."}' antes do comando, com uma conta de teste
const [, , url, juntos = "20", segundos = "15"] = process.argv;
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw new Error("só nesta máquina");
const headers = JSON.parse(process.env.CABECALHOS ?? "{}");
const tempos = [], falhas = {}, fim = performance.now() + segundos * 1000;
await Promise.all(Array.from({ length: +juntos }, async () => {
  while (performance.now() < fim) {
    const t = performance.now();
    const s = await fetch(url, { headers }).then(async (r) => (await r.arrayBuffer(), r.status), (e) => e.cause?.code ?? e.name);
    if (s === 200) tempos.push(performance.now() - t); else falhas[s] = (falhas[s] ?? 0) + 1;
  }
}));
tempos.sort((a, b) => a - b);
const p = (q) => tempos[Math.floor(tempos.length * q)]?.toFixed(1) + " ms";
console.log({ porSegundo: Math.round(tempos.length / segundos), p50: p(0.5), p95: p(0.95), p99: p(0.99), falhas });
```
- Rode contra a versão de produção (`npm run build` e o comando de iniciar), com volume de dados parecido com o real.
- Descarte a primeira rodada e use três. Diga na entrega: máquina, juntos, segundos, linhas no banco.
- Carga em endereço de fora desta máquina derruba serviço e gera conta: só com ok, e avise a hospedagem.
- Mais de um passo por pessoa (entrar, buscar, comprar): `k6`, se já houver. Uma rota: `autocannon` faz o mesmo que o
  script.

**Achar qual parte demora.** Marque os trechos e mande no cabeçalho, que o navegador e o `curl -I` mostram:
`Server-Timing: sessao;dur=3, banco;dur=412, fora;dur=95`. Some as partes: se faltar tempo, há algo que você não marcou.

**Perfil do processador**
```bash
node --cpu-prof --cpu-prof-dir=.scratch/perfis \
  --import "data:text/javascript,setTimeout(()=>process.exit(0),20000)" dist/server.js
```
Suba em segundo plano e rode a carga nesses 20 segundos. O perfil só é gravado quando o processo sai sozinho; parado à
força, não grava. Leia com `.scratch/lerperfil.mjs`, criado do mesmo jeito:
```js
// node .scratch/lerperfil.mjs .scratch/perfis/<arquivo>.cpuprofile
import { readFileSync } from "node:fs";
const { nodes, samples, timeDeltas } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const no = new Map(nodes.map((n) => [n.id, n.callFrame])), soma = {};
samples.forEach((id, i) => {
  const f = no.get(id), nome = `${f.functionName || "(sem nome)"} ${f.url.split("/").pop()}:${f.lineNumber + 1}`;
  soma[nome] = (soma[nome] ?? 0) + timeDeltas[i] / 1000;
});
console.table(Object.entries(soma).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([funcao, ms]) => ({ funcao, ms: Math.round(ms) })));
```
Muito `(idle)` com resposta lenta quer dizer que o servidor espera alguém: banco ou rede, não código. Função do projeto
ou da biblioteca no topo é o alvo. `(garbage collector)` alto é objeto demais: resposta grande, lista inteira na
memória.

**Uma conta pesada para todo mundo.** O Node atende numa linha só. Medido, com 5 pessoas num endereço que só diz "oi" e
5 num vizinho que faz conta de senha: com `scryptSync` no vizinho, o "oi" levava 234 ms; com `scrypt`, que não bloqueia,
1,2 ms.
- Procure `...Sync`, `JSON.parse` de arquivo grande, expressão regular sobre texto longo, laço sobre a tabela inteira.
- Conserto: a versão assíncrona; se a conta é sua, `worker_threads` ou a fila.
- Veja com `monitorEventLoopDelay`, de `node:perf_hooks`: p99 acima de 100 ms é sinal.

**Memória que só cresce.** Três medidas de `process.memoryUsage().heapUsed`, com carga igual entre elas. Subiu nas três?
`node --heapsnapshot-signal=SIGUSR2` fora do Windows, ou `v8.writeHeapSnapshot()` numa rota local, antes e depois. Os
culpados de sempre: `Map` usado como cache sem teto, ouvinte de evento posto a cada pedido, lista global que ninguém
esvazia.

**Conexões do banco.** Pedido que espera conexão parece consulta lenta. Registre o tempo de pegar a conexão separado do
tempo da consulta. Aumentar o teto sem fazer a conta (instâncias × teto) só muda a fila de lugar.

**Cache, por último.** Antes de escrever, responda por escrito: qual a chave (tem conta e idioma?), por quanto tempo
pode estar velho, quem apaga quando muda, o que acontece quando ele cai.

| O quê | Cabeçalho ou lugar |
|---|---|
| arquivo com código no nome (`app.3f9a.js`) | `public, max-age=31536000, immutable` |
| página HTML | `no-cache`, com `ETag`: pergunta antes de usar |
| lista pública que aguenta 1 minuto de atraso | `public, s-maxage=60, stale-while-revalidate=300` |
| qualquer coisa de uma pessoa | `private, no-store`. No servidor, a chave leva a conta |
| conta pesada, igual para todos | memória do processo, com teto e prazo (`lru-cache`); Redis só com várias instâncias |

Muitos pedidos pelo mesmo item vencido, juntos, fazem a mesma conta ao mesmo tempo: guarde a `Promise`, não o resultado.

**Resposta grande.** Só os campos da tela, lista com teto, compressão ligada (a plataforma costuma fazer: veja
`content-encoding`), imagem no tamanho em que aparece.

**Longe.** Servidor e banco na mesma região: cada consulta cruza a distância de novo. Dez consultas em sequência com 120
ms de ida e volta são 1,2 s, sem nada estar lento. Brasil com servidor em São Paulo é o ponto de partida.

## Quanto é bom
Vale a meta do projeto. Sem uma, grave a medida de hoje e trate como falha piorar mais de 10%. Como partida: leitura
comum com p95 até 300 ms no servidor, gravação até 500 ms; acima de 1 s, a tela precisa mostrar andamento; acima de 10
s, fila. São pontos de partida nossos, não norma.

Para "aguenta quantas pessoas?", faça a conta antes da carga: mil pessoas ativas, um pedido a cada 10 s, são 100 por
segundo. Meça até onde o p95 fica na meta e diga esse número com a máquina em que foi medido.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| medir com o servidor de desenvolvimento | versão de produção | ele recompila e registra tudo |
| dez linhas no banco | volume parecido com o real | o plano muda com o tamanho |
| "ficou 40% mais rápido" | os dois números, a condição e as rodadas | peça a medida de antes |
| várias mudanças de uma vez | uma por medida | não se sabe qual ajudou, nem qual piorou |
| cache na primeira lentidão | conserte a causa | o primeiro acesso segue lento |
| `await` dentro de laço | `Promise.all` com teto, ou uma chamada só com todos | tempo cresce com o número de itens |
| `Promise.all` em mil itens | lotes de 10 a 20 | esgota conexão, e o outro lado recusa |
| teste em que tudo falha depressa | confira `falhas`: erro responde rápido | `porSegundo` bom demais |

`clinic` não é mais mantido. Para gráfico de chamas pronto, `@platformatic/flame`.

## Como conferir
A mesma carga, três rodadas, antes e depois, com o p95 do endereço da queixa **e** o de um vizinho: melhorar um à custa
do outro aparece ali. Rode os testes: rápido e errado não conta. Bom relato: "`GET /pedidos`, 20 juntos, 5 mil linhas, 3
rodadas: p95 de 820 ms para 60 ms; 90% do tempo estava numa consulta sem índice; `/clientes` não mudou". O que só o
ambiente real mostra (rede, máquina, gente de verdade) vai em `nao_conferido`.

Conferido em 25/12/2026.
