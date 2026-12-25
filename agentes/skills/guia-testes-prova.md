---
name: guia-testes-prova
description: Saber se o teste percebe o erro, achar a causa de teste que falha às vezes, avaliar e acelerar uma suíte. Carregue antes de afirmar que um teste protege, de mexer em teste instável ou de julgar os testes de um projeto.
---
# Provar que os testes protegem

Cobre a força do teste, o teste que falha às vezes, a suíte lenta e a avaliação de uma suíte que já existe. Não cobre como
escrever cada tipo de teste, que é do `guia-testes`.

## Que prova para que afirmação

| Você quer dizer | Prova que vale | Prova que engana |
|---|---|---|
| este teste protege a regra | ele falha com a linha estragada | ele passa; a linha está coberta |
| o defeito não volta | o teste falha na versão antiga e passa na nova | o teste nasceu junto com o conserto e nunca falhou |
| a suíte é forte aqui | quase toda linha estragada é percebida | 95% de cobertura |
| o teste é estável | dez vezes seguidas, sozinho e fora de ordem | passou agora |
| nada mais quebrou | a suíte inteira, com o total igual ou maior | só o arquivo novo |
| funciona de verdade com o serviço de fora | uma chamada na conta de teste dele | dublê respondendo 200 |

Cobertura serve para uma coisa: achar o ramo que nenhum teste visitou. Há suíte com tudo coberto que quase não percebe erro.

## Estragar a linha de propósito

Copie o projeto como está, com arquivos novos, e estrague só a cópia. A pasta de verdade não muda em momento nenhum.
```bash
mkdir -p .scratch/copia && git ls-files -coz --exclude-standard | tar --null -cf - -T - | tar -xf - -C .scratch/copia
# pasta sem git: o de cima deixa a cópia vazia, com saída 0. Use este:
mkdir -p .scratch/copia && tar --exclude=.git --exclude=.armes --exclude=.scratch --exclude=node_modules --exclude='.env*' -cf - . | tar -xf - -C .scratch/copia
```
Uma linha só: `cd .scratch/copia && sed -i '18s/<=/</' src/frete.ts && npm test -- frete`. Várias linhas: grave pelo `bash` este
arquivo em `.scratch/estraga.mjs`. Ele troca uma coisa por vez, roda os testes e diz quais trocas passaram sem ninguém ver.
```js
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const [arquivo, faixa, comando] = process.argv.slice(2);
process.chdir(".scratch/copia"); // sem a cópia, para aqui: nunca mexe na pasta de verdade
const trocas = [[/<=/, "<"], [/>=/, ">"], [/(?<![<=>])<(?![<=/])/, "<="], [/(?<![=<>])>(?![>=])/, ">="], [/===/, "!=="],
  [/&&/, "||"], [/\|\|/, "&&"], [/ \+ /, " - "], [/ - /, " + "], [/\bawait /, ""], [/\btrue\b/, "false"],
  [/\breturn [^;]+;/, "return undefined;"], [/\bif \(/, "if (false && "]];
const roda = () => spawnSync(comando, { shell: true, encoding: "utf8", timeout: 120_000 });
if (roda().status !== 0) throw new Error("os testes já falham sem estragar nada");
const original = readFileSync(arquivo, "utf8"), linhas = original.split("\n"), [de, ate] = faixa.split("-").map(Number);
try {
  for (let i = de - 1; i < (ate || de); i++) for (const [acha, poe] of trocas) {
    if (!acha.test(linhas[i])) continue;
    const nova = linhas[i].replace(acha, poe);
    writeFileSync(arquivo, linhas.with(i, nova).join("\n"));
    console.log(roda().status === 0 ? "PASSOU " : "pegou  ", `${i + 1}: ${nova.trim()}`);
  }
} finally { writeFileSync(arquivo, original); }
```
`node .scratch/estraga.mjs src/frete.ts 10-40 "npm test -- frete"`, da raiz do projeto.

Leia cada `PASSOU`:
- **Falta caso.** O mais comum é o limite: `<=` virou `<` e ninguém testou o valor exato. Escreva o teste.
- **O código sobra.** A condição nunca faz diferença. Diga em `pendente` que dá para tirar.
- **Dá no mesmo.** A troca não muda nenhum resultado possível. Explique em uma frase e siga.
- `pegou` por erro de sintaxe ou por estourar o tempo não conta como proteção: abra a saída de uma delas.

**Com o Stryker**, se o projeto já o tem ou a pessoa aceita instalar: `npx stryker run --mutate "src/frete.ts:10-40"`.

| Executor do projeto | Pacotes | Cuidado |
|---|---|---|
| Vitest | `@stryker-mutator/core`, `@stryker-mutator/vitest-runner` | com o Vitest 5, runner 10.1.0 ou mais novo; não cobre o modo navegador |
| `node:test` | `@stryker-mutator/core`, `@stryker-mutator/tap-runner` | `"nodeArgs": ["--import", "tsx"]` para TypeScript; cada arquivo conta como um teste; troca em valor lido na carga do módulo passa sem ser vista |

Não use `--inPlace`: ele mexe nos arquivos de verdade. Só nas linhas em risco: o projeto inteiro leva horas. Nota não é meta: o
que vale é cada troca que passou ter teste ou explicação.

## Teste que falha às vezes

A falha às vezes é do produto, e quem usa também a vê. Por isso repetir até passar esconde defeito.

1. **Faça falhar.** Rode só ele muitas vezes; depois a suíte fora de ordem; depois com a máquina ocupada (mais processos juntos).
2. **Guarde a primeira falha**: mensagem, ordem, semente, rastro do navegador.
3. **Ache a família** na tabela e prove a causa: com ela forçada, falha sempre; consertada, passa em todas.
4. **Conserte onde está o defeito.** Se é no produto, o teste está certo: relate.

| Como falha | Causa provável | Prove assim | Conserto |
|---|---|---|---|
| sozinho passa, na suíte falha | sobra de outro teste: banco, variável, dublê, `localStorage` | rode em pares até achar quem suja | cada teste cria e limpa o seu |
| sozinho falha, na suíte passa | depende do que outro criou | rode só ele | criar o dado nele |
| falha com a máquina ocupada | espera por tempo fixo, ou ação antes de a tela ficar pronta | ponha 500 ms na resposta da API falsa | esperar pelo que aparece |
| falha de noite ou no fim do mês | data de hoje no teste | relógio em 31/12 23:59 e 29/02 | relógio controlado |
| falha só em outra máquina ou no CI | fuso, idioma, maiúscula em nome de arquivo, porta | `process.env.TZ` em três valores | fuso fixo no código, porta 0 |
| ordem da lista muda | consulta sem `ORDER BY`, ordem de `Promise.all` | grave os itens ao contrário | ordenar no produto, se a ordem importa; senão, comparar sem ordem |
| "elemento saiu da página" | a lista redesenhou depois da busca | resposta lenta | esperar o estado final; no produto, conferir se o clique se perde |
| um registro a mais, às vezes | corrida real | vinte rodadas de dois juntos | trava ou restrição no produto |
| termina e o processo não sai | conexão, timer ou servidor aberto | `--detectAsyncLeaks` no Vitest | fechar no `afterAll` |

| Para | Vitest | `node:test` | Playwright |
|---|---|---|---|
| repetir | `npx vitest run <arquivo> --repeats=10` | laço no bash, abaixo | `npx playwright test <arquivo> --repeat-each=10` |
| fora de ordem | `npx vitest run --sequence.shuffle.files --sequence.shuffle.tests` | `node --test --test-randomize`, do Node 24.16 ou 26.1 em diante | `--shuffle`, da 1.64 em diante |
| mesma ordem de novo | `--sequence.seed <número da saída>` | a semente que ele imprime | `--shuffle <semente>` |
| não aceitar sorte | `retry: 0` na configuração | já é assim | `--retries=0`, ou `--fail-on-flaky-tests` |
| ver o que houve | `--reporter=verbose` | `--test-reporter=spec` | `--trace on`, depois `npx playwright show-trace` |

```bash
for i in $(seq 20); do node --import tsx --test test/fila.test.ts > .scratch/r$i.txt 2>&1 || echo "falhou na $i"; done
```
O número de repetições sai da frequência: se falhava uma em cada dez, vinte passagens seguidas ainda acontecem por sorte em 12%
das vezes; use cinquenta. Diga na entrega quantas rodou antes e depois.

O conserto automático do Playwright (`healer`) pode marcar o teste como pulado quando acha que o produto quebrou. Antes de
aceitar, decida de quem é o defeito.

## Avaliar uma suíte que já existe

Rode, anote o total e o tempo, e procure:

Padrões para a ferramenta `grep`, cada um como está escrito:
```text
teste desligado            \.(skip|only|todo|fixme|fails)\(
confere só presença        toBeDefined|toBeTruthy|not\.toThrow
simula o próprio projeto   (vi|jest)\.mock\(["'](\.|@/)
espera fixa                waitForTimeout|setTimeout|sleep
repetição automática       retries|retry:
```

| Sinal | O que significa |
|---|---|
| teste desligado | risco que alguém deixou para depois; leia a data no `git log` |
| confere só presença, ou corpo sem `expect` nem `assert` | passa com quase qualquer erro |
| simula o próprio projeto | o teste conhece o código por dentro e não vê a integração |
| espera fixa ou repetição automática | instabilidade escondida |
| arquivos `.snap` grandes | todo mundo regrava sem ler |

Sinal é por onde olhar, não veredito. Escolha as três regras de maior dano, estrague uma linha de cada e diga quantas a suíte
pegou: esse número explica mais que a cobertura.

Relatório que serve: risco, o que protege hoje, o que passou sem ser visto, o teste que falta. Do maior dano para o menor.

## Suíte lenta

1. Meça: `npx vitest run --reporter=verbose` mostra o tempo de cada um; no Playwright, a lista dos lentos sai no fim.
2. Ordem do ganho: tirar espera fixa; entrar uma vez só; descer do navegador para a função o que é regra; não recriar o banco a
   cada teste; rodar arquivos em paralelo com dado separado.
3. Durante o trabalho, só o afetado: `npx vitest run --changed`, `npx playwright test --only-changed`. No fim, tudo.
4. Teste repetido em dois níveis: apague o mais caro, depois de provar que o barato pega o mesmo erro. Diga na entrega qual saiu.

## Como conferir
- A pasta de verdade está igual depois das provas: `git status --short`, se há git, só mostra o que você quis mudar.
- O total de testes não caiu. Se caiu, cada um que saiu está explicado.
- Com a cópia em `.scratch/`, o Vitest acha os testes dela: rode a suíte com `--exclude ".scratch/**"`.

Conferido em 25/12/2026.
