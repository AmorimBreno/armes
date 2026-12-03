# Inferência de tipos Hindley-Milner

Implemente em `src/infer.js` (ESM, Node 22, sem dependências) a função `infer(source)`, que recebe o código-fonte de uma expressão de uma pequena linguagem funcional, infere seu tipo principal e o devolve como **string**.

## Linguagem

```
expr  := 'let' id '=' expr 'in' expr
       | 'let' 'rec' id '=' expr 'in' expr
       | '\' id+ '->' expr                    -- lambda com um ou mais parâmetros: \x y -> e  ==  \x -> \y -> e
       | 'if' expr 'then' expr 'else' expr
       | cmp
cmp   := cons (('==' | '<') cons)?            -- não associativo
cons  := add ('::' cons)?                     -- associativo à direita
add   := mul (('+' | '-') mul)*               -- associativo à esquerda
mul   := app ('*' app)*                       -- associativo à esquerda
app   := atom atom*                           -- aplicação, associativa à esquerda
atom  := inteiro | 'true' | 'false' | id | '(' expr ')' | '(' expr ',' expr ')' | '[' (expr (',' expr)*)? ']'
```

- `let`, `lambda` e `if` se estendem o máximo possível para a direita.
- Identificadores: `[a-z_][A-Za-z0-9_']*`, exceto as palavras reservadas (`let rec in if then else true false`). Inteiros são sequências de dígitos (sem sinal; use `0 - 1`). Espaços e quebras de linha são ignorados; comentários `-- até o fim da linha` também.
- Só existem pares (2-tuplas); `(a, b, c)` é erro de sintaxe. `[a, b, c]` é lista literal; `[]` é lista vazia.
- Nomes pré-definidos (polimórficos): `fst : (a, b) -> a`, `snd : (a, b) -> b`, `head : [a] -> a`, `tail : [a] -> [a]`, `isNil : [a] -> Bool`, `not : Bool -> Bool`. Eles podem ser sombreados por `let` ou lambda.
- Operadores: `+ - *` : `Int -> Int -> Int`; `<` : `Int -> Int -> Bool`; `==` : `a -> a -> Bool` para qualquer tipo `a` (os dois lados com o mesmo tipo); `::` : `a -> [a] -> [a]`.
- `let x = e1 in e2` **generaliza** o tipo de `e1` (let-polimorfismo clássico: variáveis de tipo livres que não ocorrem livres no ambiente). `let rec f = e1 in e2`: `f` é monomórfico dentro de `e1` e generalizado em `e2`. Parâmetros de lambda são monomórficos.
- `if`: a condição é `Bool`, e os dois ramos têm o mesmo tipo.

## Saída

Tipos: `Int`, `Bool`, `[t]`, `(t1, t2)`, `t1 -> t2`. A seta associa à direita e só leva parênteses quando está à esquerda de outra seta (`(a -> b) -> c`); dentro de lista ou par não há parênteses extras. As variáveis de tipo livres do tipo final são renomeadas `a`, `b`, `c`, ... **na ordem da primeira aparição, da esquerda para a direita, no texto do tipo impresso**. Exemplos:

| entrada | saída |
|---|---|
| `\x -> x` | `a -> a` |
| `\f g x -> f (g x)` | `(a -> b) -> (c -> a) -> c -> b` |
| `let id = \x -> x in (id 1, id true)` | `(Int, Bool)` |
| `[]` | `[a]` |
| `\f -> \x -> f (f x)` | `(a -> a) -> a -> a` |

Erros: lance `SyntaxError` para erros léxicos/sintáticos; lance `TypeError` para variável não definida, erro de unificação (tipos incompatíveis) e verificação de ocorrência (tipo infinito, como em `\x -> x x`).

Rode `node --test test/` para verificar o que já funciona; os testes definitivos têm dezenas de casos adicionais.
