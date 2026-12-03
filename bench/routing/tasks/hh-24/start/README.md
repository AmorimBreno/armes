# rulesengine

```python
from rulesengine import Engine, evaluate, RuleError, RuleSyntaxError, RuleEvalError

evaluate("user.age >= 18 and not user.banned", {"user": {"age": 20}})   # True
engine = Engine([{"name": "vip", "priority": 10, "when": "total > 100", "set": {"discount": 10}}])
engine.run({"total": 120})  # {"fields": {"discount": 10}, "fired": ["vip"], "errors": []}
```

## Linguagem de expressões

Literais: números (`3`, `-2`, `1.5`), strings com aspas simples ou duplas (escapes `\\n`, `\\t`, e `\\` + qualquer outro caractere = esse caractere), `true`, `false`, `null`, listas `[a, b, ...]`.
Caminhos: `user.age`, `items.0.sku` (segmentos separados por `.`; segmento numérico indexa listas). Um caminho que não existe (chave ausente, índice fora, tentar descer em algo que não é dict/lista) vale `null` — nunca é erro. As palavras `and or not in true false null` são reservadas **somente como palavras inteiras**: `income`, `order_total`, `android`, `notes`, `orange` são nomes comuns. Palavras reservadas diferenciam maiúsculas (`True` é um nome).
Funções: `len(x)` (lista, string ou dict; outro tipo → erro de avaliação), `lower(s)`, `upper(s)` (só string, senão erro de avaliação), `int(s)` (string numérica → int, senão erro de avaliação), `has(x)` (`x` não é `null`). Função desconhecida ou aridade errada → erro de avaliação.

### Operadores e precedência (do que mais prende para o que menos prende)
1. parênteses
2. comparações: `== != < <= > >= in` e `not in` (NÃO encadeiam: `a < b < c` é erro de sintaxe)
3. `not` (prefixo; `not not x` vale)
4. `and`
5. `or`

`and` e `or` associam à esquerda. Logo `not a == b` é `not (a == b)` e `a or b and c` é `a or (b and c)`.

### Semântica
- `and` / `or` avaliam da esquerda para a direita **com curto-circuito**: o operando da direita só é avaliado se for necessário. O resultado é sempre `bool` (verdade como no Python).
- `==` / `!=`: igualdade do Python. `< <= > >=`: só comparam número com número ou string com string; qualquer outra combinação (inclusive `null`) dá `false`, sem erro.
- `a in b`: se `b` é lista, `a` é um dos elementos; se `b` é string e `a` string, substring; senão `false`. `a not in b` é `not (a in b)`.
- Erro de sintaxe → `RuleSyntaxError`; erro em tempo de avaliação → `RuleEvalError`; ambas herdam de `RuleError`.

## Motor

`Engine(rules)`: cada regra é `{"name": str, "when": str (opcional), "priority": int (opcional, padrão 0), "set": dict (opcional), "stop": bool (opcional)}`. Nomes obrigatórios e únicos, `priority` int (não bool), expressões de `when` são compiladas no construtor: qualquer problema → `RuleError` (ou `RuleSyntaxError`).

`run(data)` devolve `{"fields": {...}, "fired": [nomes], "errors": [{"rule": nome, "error": texto}]}`:
1. As regras são avaliadas por `priority` decrescente; empate → ordem em que foram declaradas.
2. O contexto de uma condição é `data` sobreposto pelos `fields` já definidos por regras anteriores (um campo definido por uma regra esconde o campo de mesmo nome em `data`).
3. Sem `when`, a regra sempre dispara. Se avaliar a condição levanta `RuleEvalError`, a regra NÃO dispara, o erro é registrado em `errors` e o motor segue para a próxima.
4. Quando dispara, a regra entra em `fired` e seus `set` são aplicados **apenas aos campos ainda não definidos** (o primeiro a definir vence). Se `stop` é verdadeiro, as regras seguintes não são avaliadas.
5. Os valores em `fields` são cópias: alterar o resultado de `run` não afeta as regras nem execuções futuras; `data` nunca é modificado.
