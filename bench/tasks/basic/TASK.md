# Tarefa BÁSICA: textkit

Crie uma pequena biblioteca JavaScript (ES modules, Node 22, **sem dependências externas**) e uma CLI.

## Arquivos que você deve criar
- `textkit.mjs`: exporta as funções nomeadas abaixo.
- `cli.mjs`: CLI que usa o `textkit.mjs`.
Já existem `package.json` (`"type": "module"`) e `test/visible.test.mjs` com alguns exemplos (rode com `node --test test/visible.test.mjs`). Existem outros testes ocultos que cobrem as regras abaixo, inclusive casos de borda. Leia as regras com atenção.

## Funções

### `slugify(str, { separator = "-", maxLength } = {})`
Minúsculas; remove acentos (normalização NFD e remoção de marcas diacríticas); toda sequência de caracteres que não sejam letras ASCII ou dígitos vira UM separador; remove separadores no início e no fim. Se `maxLength` for dado, corta em `maxLength` caracteres e depois remove um separador final, se sobrar. Entrada que não é string lança `TypeError`.
- `slugify("Olá, Mundo!")` → `"ola-mundo"`
- `slugify("a  b", { separator: "_" })` → `"a_b"`

### `wordFrequency(text, { top, stopwords = [] } = {})`
Palavras são sequências de letras Unicode, dígitos e apóstrofos (`/[\p{L}\p{N}']+/gu`), em minúsculas. Retorna array de pares `[palavra, contagem]`, ordenado por contagem decrescente e, em empate, por palavra em ordem alfabética crescente (comparação simples de strings, `<`). `stopwords` (array, comparação em minúsculas) são ignoradas. `top` limita o número de pares. Texto vazio → `[]`.

### `wrapText(text, width)`
Quebra de linha gulosa em espaços para que cada linha tenha no máximo `width` caracteres. Palavra maior que `width` é cortada em pedaços de `width` caracteres. Parágrafos (separados por uma ou mais linhas em branco, `\n\n`) são preservados e re-emitidos separados por exatamente `"\n\n"`. Espaços múltiplos dentro de um parágrafo são colapsados. `width` precisa ser inteiro ≥ 1, senão `RangeError`. Retorna uma string com `"\n"` entre linhas.

### `convertCase(str, style)`
`style` ∈ `camel`, `pascal`, `snake`, `kebab`, `constant`. As palavras são separadas por qualquer caractere não alfanumérico, por fronteira minúscula→Maiúscula (`helloWorld`), por fronteira letra↔dígito não separa (`abc123` é uma palavra), e por sequência de maiúsculas seguida de Maiúscula+minúscula (`HTTPServer` → `HTTP`, `Server`). Todas as palavras são normalizadas em minúsculas e depois montadas conforme o estilo (`constant` = MAIÚSCULAS com `_`). `style` desconhecido lança `TypeError`. String sem palavras → `""`.
- `convertCase("helloWorld_foo-bar baz", "snake")` → `"hello_world_foo_bar_baz"`
- `convertCase("HTTPServer", "kebab")` → `"http-server"`

### `parseDuration(str)` e `formatDuration(seconds)`
`parseDuration` converte textos como `"1h30m"`, `"2d 4h"`, `"90s"`, `"1.5h"` em segundos (número). Unidades: `d`=86400, `h`=3600, `m`=60, `s`=1; espaços entre partes são permitidos; as unidades podem aparecer em qualquer ordem mas cada uma no máximo uma vez; números podem ter parte decimal. Texto vazio, sem unidade, com unidade desconhecida ou repetida lança `RangeError`.
`formatDuration(seconds)` (inteiro ≥ 0) retorna a forma canônica com as unidades d, h, m, s, omitindo as zeradas, separadas por espaço: `formatDuration(5400)` → `"1h 30m"`; `formatDuration(0)` → `"0s"`. Valor negativo ou não inteiro lança `RangeError`.

## CLI (`node cli.mjs <comando> ...`)
- `slugify <texto> [--sep <s>] [--max <n>]` imprime o slug.
- `freq [--top <n>] [--stop a,b,c]` lê o texto da entrada padrão e imprime uma linha `palavra<TAB>contagem` por par.
- `wrap <largura>` lê da entrada padrão e imprime o texto quebrado.
- `case <estilo> <texto>` imprime o texto convertido.
- `duration <texto>` imprime os segundos; `duration --format <segundos>` imprime a forma canônica.
Saída termina com um `\n`. Comando desconhecido, argumento faltando ou erro das funções: mensagem em `stderr` e código de saída `2`.
