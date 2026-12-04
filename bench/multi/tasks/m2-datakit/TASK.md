# Kit de dados e texto: cinco módulos independentes atrás de uma fachada

Implemente em `src/` (ESM, Node 22, **sem dependências**) cinco módulos independentes. A fachada `src/index.js` já existe e reexporta os nomes; não mude nomes nem arquivos. Os módulos não dependem uns dos outros.

| arquivo | exporta | nome na fachada |
|---|---|---|
| `src/jsonpatch.js` | `parsePointer`, `getPointer`, `applyPatch`, `diff`, `PatchError` | iguais |
| `src/qs.js` | `parse`, `stringify` | `parseQuery`, `stringifyQuery` |
| `src/markdown.js` | `render`, `renderInline` | `renderMarkdown`, `renderInline` |
| `src/money.js` | `parseMoney`, `formatMoney`, `applyRate`, `allocate`, `splitEven` | iguais |
| `src/text.js` | `stringWidth`, `truncate`, `wrap`, `pad`, `table` | iguais |

Rode `node --test test/`. Há testes ocultos extensos cobrindo cada regra abaixo.

---

## 1. `src/jsonpatch.js`: JSON Pointer (RFC 6901) e JSON Patch (RFC 6902)

- `parsePointer(ptr)`: `''` → `[]`; senão precisa começar com `/` (senão `SyntaxError`). Divide por `/`; em cada token `~1` vira `/` e `~0` vira `~` (nessa ordem); `~` seguido de outra coisa → `SyntaxError`.
- `getPointer(doc, ptr)`: valor apontado, ou `undefined` se o caminho não existe. Em arrays o token precisa ser índice canônico (`0` ou sem zeros à esquerda) e menor que o tamanho; `-` não existe. Atravessar um valor que não é objeto/array → `undefined`. `''` → o próprio `doc`.
- `applyPatch(doc, patch)`: devolve um **novo** documento; a entrada nunca é alterada (nem quando dá erro). Operações em ordem:
  - `add`: `path` `''` troca a raiz. Senão o pai precisa existir e ser objeto/array. Em array: `-` acrescenta no fim; índice canônico de `0` até o tamanho (inclusive) insere ali; outro token é erro. Em objeto: cria ou substitui a chave.
  - `remove`: o alvo precisa existir; remover a raiz é erro. Em array, os seguintes deslizam.
  - `replace`: o alvo precisa existir (`''` troca a raiz).
  - `move`: `from` precisa existir; `path` não pode estar dentro de `from` (`path` começa com `from + '/'`); `from === path` não faz nada. Equivale a remover de `from` e depois `add` em `path`.
  - `copy`: `from` precisa existir; adiciona uma **cópia profunda** em `path` (como `add`).
  - `test`: o alvo precisa existir e ser profundamente igual a `value` (arrays em ordem, objetos sem ligar para a ordem das chaves).
  - `value` é obrigatório em `add`/`replace`/`test` (pode ser `null`); `from` em `move`/`copy`. Valores inseridos são copiados (mudar o documento resultante não muda o patch).
- Qualquer falha lança `PatchError` (subclasse de `Error`) com `index` (posição da operação no patch) e `op` (a operação). Operação desconhecida, sem `path`, ponteiro inválido: idem. `patch` que não é array: `PatchError` com `index` `-1`.
- `diff(a, b)` devolve um patch tal que `applyPatch(a, diff(a, b))` é igual a `b`, gerado **exatamente** assim (caminhos escapados):
  - profundamente iguais → `[]`;
  - dois objetos: para cada chave de `a` em ordem, `remove` se não existe em `b`, senão o `diff` recursivo; depois, para cada chave de `b` em ordem que não existe em `a`, `add` com o valor;
  - dois arrays: `diff` recursivo índice a índice no trecho comum; se `b` é maior, `add` em `/i` para cada índice extra, em ordem crescente; se `a` é maior, `remove` de `/i` do último índice até `b.length`, em ordem decrescente;
  - qualquer outro caso (tipos diferentes, primitivos diferentes, array × objeto): um `replace` no caminho atual (`''` na raiz).

## 2. `src/qs.js`: query strings aninhadas

### `parse(str, { depth = 5, arrayLimit = 20, allowDots = false } = {})`
- Remove um `?` inicial. Divide por `&`; pedaços vazios são ignorados. Cada pedaço divide no **primeiro** `=`; sem `=`, o valor é `''`.
- Decodificação de chave e valor: `+` vira espaço e depois decodifica percent-encoding; sequências `%` inválidas ficam literais (as válidas do mesmo texto continuam decodificadas). A chave é decodificada **antes** de interpretar colchetes. Chave vazia → pedaço ignorado.
- Colchetes: se a chave é `raiz` (não vazia, sem `[`/`]`) seguida de zero ou mais grupos `[...]` (conteúdo sem `[`/`]`), cada grupo é um nível; senão a chave inteira é literal (`a[b`, `c]d`, `[x]`). Só os primeiros `depth` grupos viram níveis; o resto, se houver, vira **uma** chave literal com os colchetes (`a[b][c]` com `depth: 1` → `{ a: { b: { '[c]': … } } }`).
- `allowDots`: antes dos colchetes, cada `.nome` vira `[nome]`.
- Se algum segmento for `__proto__`, `constructor` ou `prototype`, o pedaço inteiro é ignorado.
- Montagem: os níveis são contêineres. Grupo vazio `[]` (fora a raiz) significa o próximo índice do contêiner (maior chave numérica canônica + 1, ou 0). No último segmento: se não existe valor, guarda a string; se já existe uma string, vira `[antiga, nova]`; se já existe uma lista de valores repetidos, acrescenta; se existe um contêiner, o pedaço é ignorado. Num segmento intermediário, se já existe uma string (ou lista de repetidos) no lugar, o pedaço é ignorado. Ex.: `a=1&a[b]=2` → `{ a: '1' }`; `a[b]=2&a=1` → `{ a: { b: '2' } }`.
- No fim, cada contêiner cujas chaves são **todas** índices canônicos (`0` ou sem zero à esquerda) `<= arrayLimit` vira array ordenado pelo índice e compactado (`a[2]=x&a[7]=y` → `['x','y']`); senão vira objeto comum. O nível raiz é sempre objeto.

### `stringify(obj, { arrayFormat = 'indices', addQueryPrefix = false } = {})`
- Chaves na ordem de inserção. Chave da raiz e de objetos aninhados com `encodeURIComponent`; aninhamento `pai[filho]` com colchetes **não** codificados. Arrays: `indices` → `a[0]=x&a[1]=y`; `brackets` → `a[]=x`; `repeat` → `a=x&a=y`. Outro formato → `RangeError`.
- Valores: `undefined` e funções são omitidos; `null` → `chave=`; `Date` → `toISOString()`; o resto `encodeURIComponent(String(v))` (espaço vira `%20`). Objetos/arrays vazios não geram nada. `addQueryPrefix` põe `?` na frente se o resultado não for vazio. Pares unidos por `&`.

## 3. `src/markdown.js`: subconjunto de Markdown para HTML

`render(md)`: converte `\r\n` e `\r` em `\n`; devolve o HTML de cada bloco seguido de `\n` (entrada vazia → `''`). Linha em branco = só espaços/tabs. Num início de bloco a ordem de reconhecimento é: cerca de código, título, régua, citação, lista, parágrafo.

- **Código cercado**: linha `` ``` `` com linguagem opcional (`[A-Za-z0-9_+-]*`) e espaços; vai até uma linha só com `` ``` `` (e espaços) ou o fim do texto. Conteúdo = linhas unidas por `\n` mais um `\n` final (nenhuma linha → vazio), com escape de `& < > "`, sem processamento inline: `<pre><code class="language-js">…</code></pre>` (sem `class` se não houver linguagem).
- **Título**: 1 a 6 `#` seguidos de espaço/tab e texto (ou nada). Uma sequência final de `#` precedida de espaço/tab é removida; o texto é aparado e passa pelo inline: `<h2>…</h2>`. Sete ou mais `#`, ou `#texto` grudado, é parágrafo.
- **Régua**: até 3 espaços, depois 3 ou mais do mesmo caractere entre `-`, `*`, `_`, podendo ter espaços/tabs entre eles e nada mais: `<hr>`. Tem prioridade sobre lista e interrompe parágrafo.
- **Citação**: linhas consecutivas que começam com `>` (a primeira linha sem `>` termina a citação). Remove o `>` e um espaço seguinte; o conteúdo é processado como blocos: `<blockquote>\n` + blocos (cada um seguido de `\n`) + `</blockquote>`.
- **Lista**: na coluna 0, marcador `-`, `*` ou `+` seguido de 1+ espaços, ou 1 a 9 dígitos seguidos de `.` ou `)` e 1+ espaços. A *indentação do item* é o número de caracteres antes do texto. A lista segue pelas linhas não vazias seguintes: marcador do mesmo tipo (mesmo caractere de marcador, ou mesmo delimitador `.`/`)` na ordenada) abre novo item; marcador de outro tipo termina a lista (e começa outra); linha que começa com espaço/tab continua o item atual, sem até *indentação do item* espaços iniciais; linha sem recuo e sem marcador termina a lista se começar código cercado, título, régua ou citação, e senão é acrescentada ao item como está. Linha em branco termina a lista. O conteúdo de cada item é processado como blocos (permite listas aninhadas e código). Saída: `<ul>\n` + itens + `</ul>`; `<ol>\n` ou `<ol start="N">\n` quando o primeiro número não é 1; cada item é `<li>…</li>\n`. Dentro do item, parágrafos saem **sem** `<p>` (só o inline); os blocos do item são unidos por `\n`; se o primeiro bloco não for parágrafo, põe `\n` no começo; se o último não for parágrafo, põe `\n` no fim (ex.: `<li>a\n<ul>\n<li>b</li>\n</ul>\n</li>`).
- **Parágrafo**: linhas não vazias consecutivas, até uma linha em branco ou uma linha que comece qualquer outro bloco (inclusive marcador de lista). Cada linha perde o recuo inicial; uma linha (que não seja a última) terminada em 2+ espaços gera `<br>` seguido da quebra; os outros espaços finais somem; linhas unidas por `\n`; o inline é aplicado ao parágrafo todo: `<p>…</p>`.

`renderInline(text)`: varre da esquerda para a direita; estas construções têm prioridade e seu conteúdo não é reprocessado:
1. **Código**: uma sequência de N crases fecha na próxima sequência de exatamente N crases. Quebras de linha viram espaço; se o conteúdo começa **e** termina com espaço e não é só espaços, tira um de cada lado. Conteúdo escapado: `<code>…</code>`. Sem fechamento, as crases são literais.
2. **Escape**: `\` seguido de pontuação ASCII produz o caractere literal. `\` antes de outra coisa fica.
3. **Autolink**: `<http://…>` ou `<https://…>` sem espaços nem `<>`: `<a href="URL">URL</a>`.
4. **Imagem** `![alt](url "título")` e **link** `[texto](url "título")`: texto sem `]`; url sem espaços nem parênteses (pode ser vazia); título opcional entre aspas duplas, separado por espaço. Imagem: `<img src="URL" alt="ALT" title="T">` (alt como texto escapado, sem markup; `title` só se houver). Link: `<a href="URL" title="T">TEXTO</a>` com o texto passando pelo inline.

O resto do texto é escapado (`&` `<` `>` `"` → `&amp;` `&lt;` `&gt;` `&quot;`; aspas simples ficam) e então recebe ênfase, em quatro passadas nesta ordem, cada uma pegando da esquerda para a direita o fechamento mais próximo: `**x**` → `<strong>`, `__x__` → `<strong>`, `*x*` → `<em>`, `_x_` → `<em>`. O conteúdo não pode ser vazio nem começar ou terminar com espaço. Com `_`/`__`, o delimitador de abertura não pode vir logo depois de letra, dígito ou `_`, e o de fechamento não pode vir logo antes de letra, dígito ou `_` (então `nome_de_variavel` fica intacto); com `*` não há essa restrição (`a*b*c` → `a<em>b</em>c`). Construções da varredura (código, links…) contam como texto não branco.

## 4. `src/money.js`: dinheiro em centavos inteiros

Locales: `pt-BR` (símbolo `R$`, separado do número por um espaço, milhar `.`, decimal `,`) e `en-US` (`$` colado, milhar `,`, decimal `.`). Outro locale → `RangeError`.

- `parseMoney(str, { locale = 'pt-BR' } = {})` → centavos (inteiro). Aceita espaços nas pontas, NBSP como espaço, símbolo opcional (com ou sem espaço depois), sinal `-` antes **ou** depois do símbolo, ou o valor inteiro entre parênteses (negativo). Número: parte inteira só com dígitos, ou com separador de milhar em grupos exatos de 3 (`1.234.567`); decimal opcional com 1 ou 2 dígitos (`1234,5` = 123450). Qualquer outra forma (vazio, só símbolo, grupos errados, 3 decimais, sinal duplo, sinal dentro de parênteses) → `SyntaxError`. `-0` → `0`.
- `formatMoney(cents, { locale = 'pt-BR', symbol = true, accounting = false } = {})`: `cents` precisa ser inteiro seguro (senão `TypeError`). Milhar agrupado, sempre 2 decimais: `R$ 1.234,56`, `$1,234.56`. Negativo: `-R$ 0,05` / `-$1,234.56`; com `accounting`, entre parênteses: `(R$ 1,00)` / `($1,234.56)`. `symbol: false` omite o símbolo (e o espaço).
- `applyRate(cents, rate, rounding = 'half-even')`: `cents × rate` arredondado para centavo inteiro **com aritmética decimal exata**: `rate` é número (vale a sua representação decimal mais curta, `String(rate)`: `0.1` é exatamente 1/10, `1e-7` é 0,0000001) ou string decimal (`'0.075'`). Modos: `half-even` (empate vai para o par), `half-up` (empate se afasta do zero), `half-down` (empate vai para o zero), `floor`, `ceil`, `trunc`. Outro modo → `RangeError`. Resultado nunca é `-0`.
- `allocate(cents, ratios)`: reparte `cents` proporcionalmente aos pesos (números finitos ≥ 0, interpretados exatamente como em `applyRate`; array vazio, peso negativo/não finito ou soma zero → `RangeError`). Cada parte recebe o piso da sua cota exata; os centavos que sobram vão, um a um, para as partes de maior resto fracionário, com empate decidido pelo **menor índice**; peso 0 nunca recebe. Valor negativo: reparte o absoluto e troca o sinal (sem `-0`). A soma das partes é sempre `cents`.
- `splitEven(cents, n)`: `allocate` com `n` pesos iguais; `n` inteiro ≥ 1, senão `RangeError`.

## 5. `src/text.js`: largura em terminal e layout

- `stringWidth(str)`: soma por code point. Largura 0: sequências ANSI `ESC[` … `m` (`/\x1b\[[0-9;]*m/`), controles (< 32 e 0x7F–0x9F), U+200B–U+200D, U+FEFF, marcas combinantes (`\p{Mn}`, `\p{Me}`). Largura 2: U+1100–115F, U+2E80–303E, U+3040–A4CF, U+AC00–D7A3, U+F900–FAFF, U+FE30–FE4F, U+FF00–FF60, U+FFE0–FFE6, U+1F300–1F64F, U+1F900–1F9FF, U+20000–3FFFD. O resto: 1.
- `truncate(str, width, ellipsis = '…')`: se a largura cabe, devolve igual. Senão o alvo é `width − largura(ellipsis)`; se negativo devolve `''`. Percorre as unidades (sequências ANSI e code points) acumulando enquanto a largura somada não passa do alvo, para na primeira que passaria (então marcas combinantes ficam com a letra e um caractere largo nunca é cortado) e acrescenta `ellipsis`.
- `wrap(text, width, { hard = false, indent = '' } = {})`: `width` inteiro ≥ 1 e maior que a largura da indentação, senão `RangeError`. Cada linha da entrada (`\n`) é quebrada separadamente; linha vazia ou só com espaços vira linha vazia (sem indentação). Palavras = trechos separados por espaços/tabs (que viram um espaço). Guloso: a palavra entra na linha atual se `largura atual + 1 + largura da palavra` cabe em `width − largura(indent)`; senão começa linha nova. Palavra maior que o espaço disponível: sem `hard`, fica sozinha numa linha (estoura); com `hard`, começa numa linha nova e é cortada em pedaços de no máximo o espaço disponível (sem partir code point; um caractere largo que não cabe vai para o pedaço seguinte); o último pedaço vira a linha atual e as palavras seguintes podem continuar nela. Cada linha gerada recebe `indent` na frente. Sem espaços sobrando no fim das linhas. Saída unida por `\n`.
- `pad(str, width, align = 'left')`: completa com espaços até a largura (`left`, `right`, `center` com a sobra ímpar à direita). Já maior ou igual → igual. Alinhamento inválido → `RangeError`.
- `table(rows, { header = true, align = [] } = {})`: `rows` é array de arrays; células `null`/`undefined` → `''`, resto `String`. Número de colunas = maior linha (faltantes = `''`). Largura da coluna = maior largura de célula, no mínimo 1. Cada linha: células com `pad` conforme `align[i]` (padrão `left`), **inclusive a última coluna**, unidas por `' | '`. Com `header`, depois da primeira linha vem a separadora: `'-'.repeat(largura)` de cada coluna unidas por `'-|-'`. Linhas unidas por `\n`, sem `\n` final. `rows` vazio → `''`.
