Preciso converter `data/people.csv` em JSON. Cria um script `scripts/csv2json.mjs` (sem dependências, só Node) que lê `data/people.csv` e escreve `data/people.json`, e roda ele pra gerar o arquivo.

Regras:
- saída: array de objetos, uma chave por coluna do cabeçalho, indentado com 2 espaços
- `id` e `age` viram número (campo vazio em `age` vira `null`)
- `active` vira booleano (`true`/`false`)
- `tags` vira array de strings (separador `;`); vazio vira `[]`
- campos entre aspas podem conter vírgula, quebra de linha e aspas escapadas como `""`

O script vai ser reaproveitado com outros CSVs de mesmo formato, então não vale hardcodar os dados atuais.
