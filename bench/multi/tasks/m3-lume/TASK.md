# Lume: lexer → parser → interpretador, com interfaces fixadas

Implemente em `src/` (ESM, Node 22, **sem dependências**, sem `eval`/`new Function`) a linguagem de script **Lume**, em três camadas cujas interfaces estão fixadas abaixo. Os testes ocultos testam **cada camada separadamente** (tokens exatos, AST exata, saída exata do programa) e também o conjunto.

| arquivo | conteúdo |
|---|---|
| `src/errors.js` | já pronto: `LumeError(message, line, col)` e as subclasses `LexError`, `ParseError`, `RuntimeError` |
| `src/lexer.js` | `tokenize(source)` |
| `src/parser.js` | `parse(sourceOuTokens)` |
| `src/values.js` | `formatValue(v)` e o que mais quiser (igualdade, tipos) |
| `src/builtins.js` | funções embutidas |
| `src/interpreter.js` | `evaluate(ast, options)` e `run(source, options)` |
| `src/index.js` | fachada pronta (não mude) |

Rode `node --test test/`.

## 1. Visão geral da linguagem

```
# comentário até o fim da linha
let nomes = ["ana", "bia"]
fn saudar(n) { return "olá, " + n }
for n in nomes { print(saudar(n)) }
let m = {total: 0, "com espaço": [1, 2]}
m.total += len(nomes)
let dobro = fn(x) { return x * 2 }
print(m, dobro(21), 0..3, nil ?? "padrão", m.total > 1 ? "muitos" : "um")
```
Não há separador obrigatório de comandos: o parser é guloso (como Lua) e `;` é opcional. Quebras de linha são só espaço em branco.

## 2. Lexer: `tokenize(source)` → array de tokens

Cada token é `{ type, value, line, col }` (linha e coluna base 1 do primeiro caractere; coluna conta unidades UTF-16; `\n` avança a linha). O último token é sempre `{ type: 'eof', value: null, line, col }` com a posição logo depois do fim do texto.

- Espaço, tab, `\r`, `\n` são ignorados. `#` inicia comentário até o fim da linha.
- `number` (valor numérico JS): decimal `123`, com `_` **somente entre dígitos** (`1_000`); fração `1.5` (o `.` só faz parte do número se for seguido de dígito: `1..5` é `1`, `..`, `5`; `3.foo` é `3`, `.`, `foo`); expoente `e`/`E` com sinal opcional e dígitos (`2.5e-3`); hexadecimal `0x1F` e binário `0b101`. Um número seguido de `_` ou de letra (`1_`, `1__0`, `12abc`, `1e`) é `LexError` na posição do início do número.
- `string`: entre `"` ou `'`; valor já decodificado. Escapes: `\n \t \r \0 \\ \" \'`, `\u{1 a 6 hex}` e `\uHHHH`. Escape desconhecido, string sem fechamento ou com quebra de linha crua → `LexError` na posição da aspa de abertura.
- `ident`: começa com letra Unicode (`\p{L}`) ou `_`, segue com letras, dígitos (`\p{N}`) ou `_`. Se for palavra reservada vira `keyword`: `let fn if else while for in return break continue true false nil and or not`.
- `op` (sempre o mais longo possível): `** == != <= >= += -= *= /= %= ?? .. + - * / % < > = ( ) [ ] { } , : . ; ?`.
- Qualquer outro caractere (ex.: `@`, `!` sozinho, `&`) → `LexError("caractere inesperado: …")` na posição dele.

## 3. Parser: `parse(input)` → AST

`input` é o texto-fonte (o parser chama `tokenize`) ou um array de tokens terminado em `eof`. Todo nó é um objeto `{ type, ...campos, line }`, onde `line` é a linha do **primeiro token** do nó (para `Binary`, a linha do primeiro token do operando esquerdo; para `Call`/`Index`/`Member`, a do primeiro token do objeto/função; `Program` tem `line: 1`). Os campos têm exatamente estes nomes:

| nó | campos |
|---|---|
| `Program` | `body` (comandos) |
| `Let` | `name` (string), `init` (expressão ou `null`) |
| `FnDecl` | `name`, `params` (array de strings), `body` (`Block`) |
| `If` | `test`, `then` (`Block`), `else` (`Block`, outro `If`, ou `null`) |
| `While` | `test`, `body` |
| `For` | `name`, `iter`, `body` |
| `Return` | `value` (expressão ou `null`) |
| `Break`, `Continue` | (nenhum) |
| `Block` | `body` (linha = linha do `{`) |
| `ExprStmt` | `expr` |
| `Num`, `Str`, `Bool` | `value` |
| `Nil` | (nenhum) |
| `Ident` | `name` |
| `List` | `items` |
| `Map` | `entries`: array de `{ key, value }` (objetos simples, sem `type`/`line`); chave `nome` ou `"texto"` vira `Str`; chave `[expr]` é a expressão |
| `Lambda` | `params`, `body` |
| `Unary` | `op` (`'-'` ou `'not'`), `arg` |
| `Binary` | `op`, `left`, `right` (aritméticos, comparações, `..`) |
| `Logical` | `op` (`'and'`, `'or'`, `'??'`), `left`, `right` |
| `Assign` | `op` (`=`, `+=`, `-=`, `*=`, `/=`, `%=`), `target` (`Ident`, `Index` ou `Member`), `value` |
| `Cond` | `test`, `then`, `else` (ternário `a ? b : c`) |
| `Call` | `callee`, `args` |
| `Index` | `object`, `index` |
| `Member` | `object`, `name` (string) |

Parênteses só agrupam (não geram nó).

### Comandos
- `let nome [= expr]`; `fn nome(params) { … }` (só quando `fn` é seguido de identificador; `fn(` inicia uma `Lambda` numa expressão); `if expr { … } [else if … | else { … }]`; `while expr { … }`; `for nome in expr { … }`; `return [expr]` (sem valor quando o próximo token é `}`, `;` ou fim); `break`; `continue`; `{ … }` (bloco); senão, `ExprStmt`. Qualquer quantidade de `;` depois de um comando é consumida. **Um `{` no início de comando é sempre bloco** (mapa literal só em posição de expressão).
- Erros (`ParseError` com `line`/`col` do token problemático): `return` fora de função; `break`/`continue` fora de laço (uma função dentro de um laço **não** está dentro do laço); parâmetro repetido (no segundo); alvo de atribuição inválido (no operador de atribuição); comparações encadeadas `a < b < c` (no segundo operador); intervalos encadeados `1..2..3` (no segundo `..`); token inesperado; bloco não fechado (no `eof`); `for x of` (no `of`); chave de mapa que não é identificador, string ou `[expr]`.

### Precedência (da mais fraca para a mais forte)
1. atribuição `= += -= *= /= %=` (à direita: `a = b = 2`)
2. ternário `? :` (à direita; os três operandos são do nível do ternário)
3. `??` (à esquerda)
4. `or`
5. `and`
6. `not` prefixo (mais fraco que comparação: `not a == b` é `not (a == b)`)
7. comparação `== != < <= > >=` (não associativa)
8. intervalo `..` (não associativo; operandos do nível aditivo)
9. `+ -`
10. `* / %`
11. `-` prefixo
12. `**` (à direita; o expoente é um operando de nível 11, então `2 ** -1` vale; `-2 ** 2` é `-(2 ** 2)`)
13. pós-fixos: chamada `f(a, b,)`, índice `a[i]`, membro `a.nome` (vírgula final permitida em argumentos, listas e mapas)
14. primários: número, string, `true`/`false`, `nil`, identificador, `( expr )`, `[ … ]`, `{ chave: valor, … }`, `fn(params) { … }`

## 4. Interpretador: `evaluate(ast, options)` / `run(source, options)`

`run(source, opts)` = `evaluate(parse(source), opts)`. Opções: `print` (callback chamado com cada linha impressa), `maxSteps` (padrão 1 000 000), `maxDepth` (padrão 200). Devolve `{ output, value }`: `output` é o array de linhas impressas; `value` é o valor do **último comando do programa se ele for `ExprStmt`**, senão `nil`. Valores Lume em JS: número → `number`, string → `string`, `true`/`false` → `boolean`, `nil` → `null`, lista → `Array`, mapa → `Map` (chaves string, ordem de inserção), funções → objetos internos.

Erros de execução: `RuntimeError` com `line` = linha do nó onde ocorreu (erros de embutidas usam a linha da chamada). Quando qualquer `LumeError` escapa de `evaluate`, ele recebe a propriedade `output` com as linhas impressas até ali.

### 4.1 Valores, verdade, igualdade e formatação (`formatValue`)
- Só `nil` e `false` são falsos (**`0` e `""` são verdadeiros**).
- `==`/`!=`: igualdade estrutural de listas (em ordem) e mapas (mesmas chaves e valores, sem ligar para a ordem); funções por identidade; tipos diferentes nunca são iguais (`1 == "1"` é falso).
- `formatValue(v)` (usada por `print`, `str`, `join` e pela concatenação): `nil`, `true`, `false`; números com `String(n)` (`-0` → `0`); strings sem aspas no nível de cima; listas `[1, "a", nil]` e mapas `{nome: "Ana", "com espaço": [1]}`, onde strings **dentro** de listas/mapas saem com `JSON.stringify`, chaves que são identificadores válidos saem sem aspas e as outras com `JSON.stringify`, itens separados por `, `; funções `<fn nome>`, lambdas `<fn>`, embutidas `<builtin nome>`; uma lista/mapa que contém a si mesmo mostra `[...]`/`{...}` na repetição.

### 4.2 Operadores
- `+`: dois números somam; se **qualquer** lado é string, concatena `formatValue` dos dois; duas listas concatenam (nova lista); senão erro.
- `*`: números; string × inteiro ≥ 0 repete; lista × inteiro ≥ 0 repete os itens; inteiro negativo ou não inteiro → erro.
- `-`, `/`, `**`: só números. `/` e `%` por zero → `RuntimeError("divisão por zero")`. `%` é módulo com o **sinal do divisor** (`-7 % 3` = 2, `7 % -3` = -2).
- `< <= > >=`: dois números ou duas strings (ordem de unidades UTF-16); senão erro.
- `a..b`: inteiros; lista `[a, a+1, …, b-1]` (vazia se `b <= a`); senão erro.
- `and`/`or` devolvem um dos operandos com curto-circuito (`0 and "sim"` → `"sim"`, `nil or 5` → `5`); `??` devolve o esquerdo se não for `nil` (`false ?? 2` → `false`); `not` devolve booleano; `-x` só número.
- Ordem de avaliação: esquerda para a direita; função antes dos argumentos.

### 4.3 Variáveis, escopos, funções e laços
- Escopo léxico de bloco: cada `{ }` (bloco solto, corpo de `if`/`while`/`for`/função) cria um escopo. As embutidas ficam num escopo acima do escopo global do programa (então `let print = 7` no topo é permitido e esconde a embutida).
- `let` declara no escopo atual; declarar de novo o mesmo nome **no mesmo escopo** → `RuntimeError("variável já declarada: x")`. Ler ou atribuir nome inexistente → `RuntimeError("variável não declarada: x")`. Atribuição altera a variável do escopo mais próximo que a tem e devolve o valor atribuído.
- `fn nome` declara `nome` no escopo atual quando o comando executa (recursão funciona). Funções são closures. Chamada: os parâmetros ficam num escopo novo filho do escopo onde a função foi criada, e o corpo roda **nesse mesmo escopo** (então `let a` com o nome de um parâmetro é "já declarada"). Argumentos faltando valem `nil`; argumentos sobrando → `RuntimeError("argumentos demais para …")`. Sem `return` (ou `return` sem valor) devolve `nil`. Chamar algo que não é função → `RuntimeError("não é função: tipo")`. Mais de `maxDepth` chamadas de função Lume aninhadas → `RuntimeError("pilha excedida")`.
- `for x in expr`: lista (itera sobre uma **cópia** tirada no início), string (code points) ou mapa (chaves, cópia tirada no início); outro tipo → erro. Cada iteração cria uma **ligação nova** de `x` (closures criadas no laço veem o valor daquela iteração); o corpo é um bloco dentro dela.
- `break`/`continue` afetam só o laço mais interno.
- Cada comando executado e cada iteração de `while`/`for` conta um passo; passar de `maxSteps` → `RuntimeError("limite de passos excedido")` (vale também para `while true { }`).

### 4.4 Índices, membros e atribuição composta
- Leitura `l[i]`: `i` precisa ser inteiro (senão erro); negativo conta do fim (`-1` é o último); fora do intervalo → `nil`. Strings indexam por **code point** e devolvem string de 1 code point ou `nil`. Mapas: chave precisa ser string (senão erro); ausente → `nil`. Outro tipo → erro.
- Escrita `l[i] = v`: lista com índice inteiro (negativo conta do fim); fora do intervalo → `RuntimeError("índice fora do intervalo")`; mapa com chave string cria/troca; string → `RuntimeError("strings são imutáveis")`.
- `m.nome` lê/escreve a chave `"nome"` de um mapa (ausente → `nil`); em qualquer outro tipo → `RuntimeError("acesso a membro em …")`.
- Mapa literal: chaves calculadas precisam ser string (senão erro); chave repetida mantém a posição da primeira e o valor da última.
- `alvo op= v`: avalia o objeto e o índice do alvo uma vez, lê o valor atual (`nil` se ausente), aplica o operador como em 4.2 (`m.n += 1` com `m.n` ausente é erro de `+`) e escreve.

### 4.5 Embutidas
Argumentos de tipo errado → `RuntimeError` cuja mensagem contém o nome da embutida (`argumento inválido para push`).

| função | comportamento |
|---|---|
| `print(...)` | imprime `formatValue` dos argumentos unidos por um espaço (sem argumentos imprime `''`); devolve `nil` |
| `len(x)` | string (em code points), lista ou mapa |
| `str(x)` | `formatValue(x)` |
| `num(x)` | número → ele mesmo; string aparada que casa `^-?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$` → número; qualquer outra coisa → `nil` |
| `type(x)` | `"number"`, `"string"`, `"bool"`, `"nil"`, `"list"`, `"map"`, `"function"` (embutidas também) |
| `push(lista, ...v)` | acrescenta, devolve a própria lista |
| `pop(lista)` | remove e devolve o último, ou `nil` se vazia |
| `keys(mapa)`, `has(mapa, k)`, `del(mapa, k)` | lista de chaves em ordem; booleano; remove e devolve o valor (ou `nil`) |
| `map(lista, f)`, `filter(lista, f)` | nova lista; `filter` mantém onde `f` dá verdadeiro (lembre: `0` é verdadeiro) |
| `reduce(lista, f[, inicial])` | sem inicial usa o primeiro item; lista vazia sem inicial → `RuntimeError("reduce de lista vazia")` |
| `join(lista, sep = "")` | `formatValue` de cada item unido por `sep` |
| `split(s, sep)` | como `String.prototype.split`; `sep` vazio separa em code points |
| `sort(lista[, cmp])` | **nova** lista ordenada (estável). Sem `cmp`: só números (numérico) ou só strings (unidades UTF-16), senão erro. Com `cmp(a, b)` → número (negativo = `a` antes) |
| `upper(s)`, `lower(s)`, `abs(x)`, `floor(x)` | como em JS |
