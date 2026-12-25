---
name: guia-revisao
description: Que pergunta fazer a cada tipo de mudança, sinais de defeito no código, comandos de prova e falsos achados. Carregue antes de revisar um diff ou de conferir o trabalho de outro agente.
---
# Revisão de código

Cobre como achar e provar defeito de uso normal numa mudança. Não cobre falha que depende de má-fé, que é do
`guia-seguranca`, nem tela.

## Qual pergunta fazer
Ache no diff o que aparece na primeira coluna. Uma mudança costuma cair em três ou quatro linhas.

| O diff tem | Olhe primeiro | A pergunta |
|---|---|---|
| linha removida | condição, trava, `await`, tratamento de erro, asserção | que caso isso cobria, e quem cobre agora? |
| condição, faixa, conta | os dois lados do limite | o que sai com vazio, zero, o último e um além do último? |
| campo, parâmetro ou retorno mudado | `grep` do nome no projeto todo, inclusive testes e telas | quem ainda usa a forma antiga? |
| estado ou tipo novo | todo `switch`, mapa, filtro, relatório e texto que lista os antigos | onde ele cai no caso padrão ou some? |
| coluna ou migração | as linhas que já existem | o que o código novo faz com o registro sem esse dado? |
| duas gravações seguidas | a falha entre a primeira e a segunda | o que fica gravado, e dá para tentar de novo? |
| ler, esperar, gravar | trava, transação, índice único, `UPDATE` com condição | e se dois chegarem juntos? |
| fila, webhook, repetição | a chave que reconhece o repetido | e se o mesmo aviso chegar duas vezes, ou fora de ordem? |
| chamada a serviço | tempo limite, resposta de erro, próxima página | e se demorar, falhar ou vier só a primeira parte? |
| cache ou estado em memória | a chave e quando ele é descartado | quem vê o valor velho, ou o de outra pessoa? |
| busca ou efeito em componente | a resposta atrasada, a limpeza | a resposta da busca anterior apaga a nova? |
| data, dinheiro, texto | fuso, centavo, acento | veja os sinais abaixo |
| biblioteca nova ou atualizada | os tipos da versão instalada | essa opção existe, e faz o que o nome diz? |
| só refatoração | antes e depois, com as mesmas entradas | algum resultado mudou? |

## Sinais no código
Sinal é por onde começar, não é achado. Vira achado quando você acha o valor que passa por ali.

| Aparece | O que acontece | Confira |
|---|---|---|
| `valor \|\| padrao` | 0, texto vazio e `false` viram o padrão | se um deles é resposta válida; `??` só troca ausente |
| `catch` que registra e segue, ou devolve `[]` | banco fora do ar vira "nenhum pedido" | o que a tela mostra na falha |
| `?.` ou `!` em dado obrigatório | `undefined` anda até virar `NaN` ou campo em branco | onde o valor deveria ter sido barrado |
| `forEach(async ...)`, promessa sem `await` | a resposta sai antes de gravar, e o erro se perde ou derruba o processo | quem espera o fim |
| `Promise.all` com gravações | uma falha, e as outras já gravaram | se dá para repetir sem duplicar |
| `fetch` sem olhar `res.ok` | resposta 500 é tratada como dado | o que acontece com o corpo de erro |
| `UPDATE` ou `DELETE` sem ver quantas linhas mudou | "salvo" com zero linhas alteradas | o caso do id que não existe |
| `new Date("2026-03-01")` | é meia-noite em UTC: no Brasil, mostra 28/02 | a prova de fuso, abaixo |
| `toISOString().slice(0, 10)` para "hoje" | no Brasil, a partir das 21 h já é amanhã | relatórios e vencimentos do dia |
| `setMonth(+1)` em 31/01 | cai em março | cobrança e lembrete mensal |
| `sort()` sem função | `[10, 9, 1]` vira `[1, 10, 9]`; "Élio" vai para o fim | a lista que a pessoa vê; e `sort` altera a original |
| `parseInt("1.234,56")` | devolve 1 | valor digitado por gente |
| dinheiro em decimal, `toFixed` | `(1.005).toFixed(2)` dá "1.00" | se a soma das partes bate com o total |
| `NOT IN (SELECT ...)` | um nulo na lista interna, e não vem linha nenhuma | trocar por `NOT EXISTS` |
| `COUNT(*)` com `LEFT JOIN` | quem não tem pedido conta 1 | contar a coluna da outra tabela |
| data com hora `BETWEEN` dois dias | perde quase todo o último dia | `>=` início e `<` dia seguinte |
| `LIMIT` com `OFFSET` sem ordem única | linha repetida ou pulada entre páginas | desempate pelo id |
| `as any`, `@ts-ignore`, `# type: ignore` | o tipo avisou, e alguém calou | o que o tipo dizia |
| função nova parecida com uma que existe | as duas divergem no caso raro | rode o caso raro nas duas |
| ouvinte, timer, arquivo ou processo aberto | não fecha quando dá erro | o caminho do erro, não o normal |

## Testes da mudança
Um teste protege quando você sabe dizer que erro no código o faria falhar. Desconfie quando:
- O valor esperado repete a conta do código, ou foi copiado da saída atual. O certo vem do pedido ou de conta à mão.
- A asserção só confere presença: `toBeDefined`, `toBeTruthy`, "não lançou erro", instantâneo enorme.
- O dublê substitui a própria regra que o teste diz conferir.
- A falha esperada aceita qualquer erro. Um erro de digitação no teste também passaria.
- A mudança tirou asserção, alargou tolerância, regravou instantâneo ou acrescentou `skip` e `only`. Peça o motivo no
  achado.

## Receitas de prova
Tudo em `.scratch/`, que fica dentro do projeto: assim a cópia usa o `node_modules` que já existe. Nenhuma receita toca
o projeto, o índice do git ou o ramo.

**Antes e depois.** `git archive HEAD` traz a última versão salva. Vale quando a mudança ainda não foi salva; se foi,
use a base do pedido.

```bash
mkdir -p .scratch/base && git archive HEAD | tar -x -C .scratch/base
node --import tsx .scratch/compara.mts   # sem tsx no projeto, use o executor de testes dele
```

```ts
// .scratch/compara.mts
import * as antes from "./base/src/frete.ts";
import * as depois from "../src/frete.ts";
type Entrada = { peso: number };
const roda = (f: (e: Entrada) => unknown, e: Entrada) => {
  try { return f(e); } catch (x) { return `erro: ${(x as Error).message}`; }
};
for (const peso of [-1, 0, 5, 5.01, 30, 31]) {
  const a = roda(antes.calcularFrete, { peso }), d = roda(depois.calcularFrete, { peso });
  if (a !== d) console.log({ peso, antes: a, depois: d });   // cada linha: o pedido queria essa diferença?
}
```

**O teste percebe o erro?** Copie o projeto como está agora, com arquivos novos, e estrague só a cópia.

```bash
mkdir -p .scratch/copia && git ls-files -coz --exclude-standard | tar --null -cf - -T - | tar -xf - -C .scratch/copia
# pasta sem git: o de cima deixa a cópia vazia, com saída 0. Use este:
mkdir -p .scratch/copia && tar --exclude=.git --exclude=.armes --exclude=.scratch --exclude=node_modules --exclude='.env*' -cf - . | tar -xf - -C .scratch/copia
cd .scratch/copia && sed -i '18s/<=/</' src/frete.ts && npm test -- frete
```

Passou com a linha estragada: o teste não a protege. Troque uma coisa por vez: `<` por `<=`, a condição pelo contrário,
o retorno por vazio, tire o `await`. Erro de sintaxe não conta como falha do teste. Com a cópia em `.scratch/`, o
Vitest acha os testes dela também: rode a suíte do projeto com `--exclude ".scratch/**"`.

**Dois ao mesmo tempo.** O banco precisa ser de teste e real, porque dublê não tem corrida. Conte o efeito, não a
resposta.

```ts
for (let i = 0; i < 20; i++) {
  const id = await criarPedido();
  await Promise.allSettled([pagar(id), pagar(id)]);
  const n = await contarCobrancas(id);
  if (n !== 1) console.log(`rodada ${i}: ${n} cobranças`);
}
```

Vinte rodadas limpas não absolvem. Diga qual trava impede; sem trava, o achado fica com `confianca: media`.

**Fuso.** Escolha o fuso dentro do script, antes da primeira data. No Git Bash do Windows, `TZ=America/Sao_Paulo node
...` não chega ao Node, e o teste roda no fuso da máquina sem avisar.

```ts
for (const fuso of ["UTC", "America/Sao_Paulo", "Asia/Tokyo"]) {
  process.env.TZ = fuso;
  console.log(fuso, formatarVencimento("2026-03-01"));   // tem de sair igual nos três
}
```

**Biblioteca.** `node -p "require('./node_modules/<pacote>/package.json').version"` diz a versão. Os tipos dizem o que
existe. Pacote que ninguém conhece: confira se está no `package.json` e no arquivo de travas.

## Parece defeito e não é

| A suspeita | O que a derruba |
|---|---|
| "pode ser nulo" | coluna obrigatória, validação na entrada, tipo sem nulo desde a origem |
| "falta validar" | a rota, o formulário ou o esquema já validam antes; abra quem chama |
| "essa opção não existe" | os tipos da versão instalada |
| "consulta dentro do laço" | o laço tem 3 itens fixos. Só é defeito com o tamanho real e a demora medida |
| "erro engolido" | o comentário ou o pedido diz que a falha ali não importa, e quem usa não perde nada |
| "código morto" | uso por nome montado, rota por arquivo, exportação pública |
| "corrida" em servidor de um processo só | nenhum `await` entre ler e gravar |
| "quebrou a compatibilidade" | ninguém fora da mudança usa: o `grep` do nome volta vazio, e o pacote não é publicado |
| "o teste falha aqui" | falta serviço, porta ou variável. Isso é ambiente: vai em `nao_conferido` |

## Gravidade
A régua é a das regras do Armes. Exemplos:

| | Exemplo |
|---|---|
| `grave` | cobrança em dobro; atualização que apaga campo não enviado; item do pedido que não foi feito; relatório que soma errado |
| `importante` | busca não acha nome com acento; importação para no primeiro arquivo ruim, e dá para tirar o arquivo e seguir |
| `menor` | contador mostra "1 itens"; registro de log com o id errado |

Escreva a condição junto: "só quando o pedido passa de 30 kg". Condição rara baixa um grau; perda de dado ou de dinheiro
não baixa.

## Como conferir
- O script importou a função do projeto, e não uma cópia colada nele.
- A saída mostra o resultado errado. Erro de importação, porta ocupada ou módulo ausente não é a prova.
- O valor esperado tem origem: frase do pedido, regra do projeto, contrato da biblioteca ou conta feita à mão.
- Depois das provas, só `.scratch/` mudou. Com git, `git status --short` mostra isso.

Conferido em 24/12/2026.
