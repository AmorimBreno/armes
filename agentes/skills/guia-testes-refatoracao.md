---
name: guia-testes-refatoracao
description: Provar que a sua mudança funciona e mudar código por dentro sem mudar o que ele faz. Carregue antes de renomear, mover, dividir, reescrever ou apagar código, de mudar trecho sem teste, ou quando precisar mostrar que o teste falhava antes.
---
# Mudar código que já funciona

Cobre o teste da mudança que você está fazendo e a refatoração. Não cobre plano de testes do projeto nem dublê, do
`guia-testes`; teste instável, do `guia-testes-prova`.

## Qual caminho

| Você vai | Antes | Durante | Prova |
|---|---|---|---|
| consertar defeito | teste que falha pelo motivo relatado | só a causa | falha na versão antiga, passa na nova |
| acrescentar regra | casos com valor, do pedido | um caso por vez | cada caso tem um teste; os antigos passam sem mudar |
| mudar trecho sem teste | teste do que ele faz hoje | só o que o pedido muda | só o caso do pedido mudou de resultado |
| renomear ou mover | suíte verde | ferramenta que entende o código | tipos, suíte e `grep` do nome antigo vazio |
| dividir função ou arquivo | suíte verde | um pedaço por vez, sempre verde | suíte sem nenhum teste alterado |
| reescrever uma conta | a versão antiga guardada para comparar | a nova ao lado | mesmas entradas nas duas, zero diferença |
| mudar assinatura com muitos chamadores | lista de quem chama | acrescentar, migrar, remover | tipos e `grep` da forma antiga vazio |
| mudar formato gravado | um arquivo ou linha real no formato antigo | ler os dois, gravar o novo | teste que abre o dado antigo |
| apagar código | procurar uso escondido | um pedaço por vez | a lista de onde procurou |

Um pedido que mistura refatoração e mudança de comportamento vira duas etapas, nesta ordem: primeiro arrume, com a suíte igual;
depois mude. Defeito achado no meio da arrumação fica como está, com o teste que o mostra, e vai em `pendente`: quem usa pode
depender dele.

## Receitas

### Mostrar que o teste falhava antes
O melhor é escrever o teste primeiro e rodar. Se o código já está escrito, prove numa cópia da última versão salva. Não desfaça
nada na pasta de verdade.
```bash
mkdir -p .scratch/base/test && git archive HEAD | tar -x -C .scratch/base
cp test/frete.test.ts .scratch/base/test/
cd .scratch/base && npm test -- test/frete.test.ts
```
- Falha que vale: `Missing expected exception`, `expected 0 to be 1`. Diz que o comportamento não existia.
- Falha que não vale: módulo ou função que não existe, erro de sintaxe, porta ocupada. Se a função é nova, o vermelho de verdade é
  ela devolvendo o valor errado: escreva o corpo mais bobo possível, rode, e só então a regra.
- O Vitest acha os testes de qualquer pasta. Enquanto a cópia existir, rode a suíte com `npm test -- --exclude ".scratch/**"`.
- `git archive HEAD` não traz o que nunca foi salvo no git. Se o arquivo é novo, estrague a linha na cópia em vez de usar a versão
  antiga. Pasta sem git não tem versão antiga: copie `src` para `.scratch/base/` antes da primeira edição.

### Prender o que o código faz hoje
Para trecho sem teste. O teste registra o comportamento atual, inclusive o estranho, e diz isso no nome.
```ts
// hoje: peso negativo é tratado como faixa mínima. Registrado, não aprovado.
for (const [peso, esperado] of [[-1, 1000], [0, 1000], [5, 1000], [5.01, 2000], [30, 2000]] as const) {
  test(`frete de hoje para ${peso} kg`, () => assert.equal(calcularFrete({ peso }), esperado));
}
```
1. Rode o código com os limites de cada condição e anote o que sai. É o único caso em que o esperado vem da saída.
2. Confira a cobertura de ramos só daquele arquivo: ramo que não rodou é entrada que falta. Node:
   `node --test --experimental-test-coverage`; Vitest: `npx vitest run --coverage`, se o pacote de cobertura já está no projeto.
3. Estrague uma linha de cada ramo e veja um teste falhar. Se nenhum falha, falta entrada.

### Comparar a versão antiga com a nova
Para conta, formatação, leitura de texto: tudo o que recebe um valor e devolve outro. A suíte costuma deixar passar diferença
pequena.
```ts
// .scratch/iguais.mts, com a versão antiga em .scratch/base (receita acima)
import { inspect } from "node:util";
import * as antes from "./base/src/frete.ts";
import * as depois from "../src/frete.ts";

let semente = 7;                                              // sorteio que se repete
const sorteio = () => (semente = (semente * 48271) % 2147483647) / 2147483647;
const roda = (f: (e: { peso: number }) => unknown, e: { peso: number }) => {
  const copia = structuredClone(e);
  try { return inspect([f(copia), copia], { depth: null }); }  // o que devolve e o que fez com a entrada
  catch (x) { return `erro: ${(x as Error).message}`; }
};
const limites = [0, 5, 5.01, 30, 30.01, -1, NaN].map((peso) => ({ peso }));
const sorteados = Array.from({ length: 5000 }, () => ({ peso: Math.round(sorteio() * 4000) / 100 }));
let diferentes = 0;
for (const e of [...limites, ...sorteados]) {
  const a = roda(antes.calcularFrete, e), d = roda(depois.calcularFrete, e);
  if (a !== d && ++diferentes <= 5) console.log({ e, antes: a, depois: d });
}
console.log(`${diferentes} diferentes em ${limites.length + sorteados.length}`);
process.exitCode = diferentes ? 1 : 0;
```
Rode com `node .scratch/iguais.mts` (Node 22.18 em diante; se o código importa sem extensão, `node --import tsx`).
Confirme que a comparação enxerga: mude um número na nova, veja a diferença aparecer, volte. Entrada sorteada longe dos limites
não prova nada: os limites da regra entram à mão.

### Renomear e mover
- Nome com significado próprio (`calcularFrete`): `grep` acha tudo. Nome comum (`total`, `id`): texto troca o que não devia.
- Troca pela forma do código:
  `npx --package @ast-grep/cli ast-grep run --pattern 'calcularFrete($P, $U)' --rewrite 'calcularFrete({ peso: $P, uf: $U })' --lang ts src` mostra o que mudaria; com `--update-all`, grava. Baixa um pacote e abre
  pedido de permissão: use com mais de uns dez lugares.
- Renomear símbolo seguindo os tipos, em muitos arquivos: script em `.scratch/` com `ts-morph`. Para menos que isso, `edit_file` e
  os tipos.
- Depois, procure o nome antigo onde o compilador não olha: texto, JSON, configuração, nome de rota, documentação, dado já
  gravado.
- Mover arquivo com `git mv` mantém a história. Faça a mudança de lugar sem mudar o conteúdo na mesma etapa.

### Mudar uma forma que muita gente usa
1. **Acrescente** a forma nova ao lado da antiga; a antiga chama a nova por dentro. Tudo verde.
2. **Migre** os chamadores em grupos pequenos, com a suíte depois de cada um.
3. **Remova** a antiga quando o `grep` dela voltar vazio. Se outro projeto ou dado gravado ainda usa, pare no passo 2 e diga em
   `pendente`.

### Deixar testável sem reescrever
Passe como parâmetro, com valor padrão, o que o teste precisa controlar. Quem já chama não muda.
```ts
export function cupomVale(cupom: Cupom, agora = new Date()): boolean {
  return agora < cupom.expiraEm;
}
```
Se a regra está misturada com banco ou rede, separe em três: buscar, decidir, gravar. Teste o "decidir" com valores simples. Não
exporte função interna só para testar: teste por quem a usa.

### Apagar
`npx knip` (baixa um pacote) lista arquivo, exportação e dependência sem uso. É suspeita, não ordem: ele não vê uso por nome
montado, rota por nome de arquivo, script chamado de fora nem pacote publicado. Procure o nome também em `package.json`, CI, HTML
e configuração.

## O que muda de comportamento sem parecer

| Na arrumação | O que mudou |
|---|---|
| `a \|\| b` virou `a ?? b` | 0, `""` e `false` agora passam |
| `for` com `return` ou `break` virou `forEach` | não para mais no meio |
| `for` com `await` virou `Promise.all` | ordem, quantos ao mesmo tempo, e o que fica gravado quando um falha |
| função ganhou `async` | quem não espera segue em frente; o erro virou promessa rejeitada |
| `if (!x)` virou `if (x === undefined)` | `null` passa a entrar |
| valor padrão no parâmetro | vale para `undefined`, não para `null` |
| `{ ...a, ...b }` no lugar de campo a campo | campo `undefined` de `b` apaga o de `a` |
| alterar o objeto virou devolver cópia | quem guardava a referência antiga não vê a mudança |
| método passado como função (`x.salvar`) | perde o `this` |
| `sort()` virou `toSorted()`, ou o contrário | a lista original muda, ou deixa de mudar |
| condições trocadas de ordem | a que vinha antes barrava o caso que quebra a outra |
| mensagem ou tipo do erro | alguém compara o texto ou o código dele |
| consulta juntada num `JOIN` | linha repetida, ou some quem não tem par |
| conta com decimais em outra ordem | centavo de diferença |

Leia o seu diff com esta tabela ao lado. Cada linha que aparecer nele pede um caso na comparação.

## Como conferir
- Refatoração: a suíte passa e nenhum teste mudou (`git diff --stat -- test tests` vazio, se há git). Teste que precisou
  mudar prendia a estrutura: diga qual e por quê.
- A quantidade de testes rodados é igual ou maior que a de antes. Número menor quer dizer arquivo que deixou de ser achado.
- `git diff --color-moved=dimmed-zebra` separa o que só mudou de lugar do que mudou de verdade.
- O que você apagou não aparece em `grep`, e o build passa, não só os tipos.
- Mudança de formato: um arquivo gravado pela versão antiga abre na nova, com os mesmos valores.

Conferido em 25/12/2026.
