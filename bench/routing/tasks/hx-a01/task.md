Preciso de um resolvedor de ranges de versão no estilo do npm em `src/semver.mjs` (sem dependências, a gente não pode instalar o pacote `semver` nesse projeto). Exporte:

- `satisfies(version, range)` -> boolean
- `maxSatisfying(versions, range)` -> a maior versão (a string original, do jeito que veio no array) que satisfaz o range, ou `null`

O README.md da pasta descreve a sintaxe que precisamos suportar: `^`, `~`, x-ranges (`1.x`, `1.2.*`, `*`), ranges com hífen (`1.2.3 - 2.3.4`), `||`, operadores `>= <= > < =`, versões parciais e a regra de prerelease do npm (uma versão `1.2.3-beta.1` só entra num range se algum comparador do mesmo conjunto tiver prerelease na mesma tupla `1.2.3`). Versões inválidas no array são ignoradas; range inválido -> `satisfies` retorna `false` e `maxSatisfying` retorna `null`.

Tem alguns testes básicos em `test/semver.test.mjs`, mas eles cobrem só o caminho feliz — o uso real vai ser bem mais pesado que isso.
