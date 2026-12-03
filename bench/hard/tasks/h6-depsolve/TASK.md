# Resolvedor de dependências com ranges semver

Implemente em `src/solver.js` (ESM, Node 22, **sem dependências**: não use o pacote `semver`) um mini gerenciador de pacotes. Exporte:

- `compareVersions(a, b)`: compara versões `X.Y.Z` (só números, sem pré-release) e devolve -1, 0 ou 1.
- `satisfies(version, range)`: booleano.
- `maxSatisfying(versions, range)`: a maior versão do array que satisfaz o range, ou `null`.
- `solve(registry, roots)`.

## Ranges (mesma semântica do npm/node-semver, sem pré-release)

- Um range é uma ou mais alternativas separadas por `||`; cada alternativa é um conjunto de comparadores separados por espaço (E lógico). O range vazio `""`, `*`, `x` e `X` aceitam qualquer versão.
- Comparadores: `1.2.3`, `=1.2.3`, `>1.2.3`, `>=1.2.3`, `<1.2.3`, `<=1.2.3`, `~1.2.3`, `^1.2.3`. O operador vem colado na versão.
- Versões parciais e curingas (`1`, `1.2`, `1.x`, `1.2.*`, `X`): `1.2` equivale a `>=1.2.0 <1.3.0`; `1` a `>=1.0.0 <2.0.0`; `>1.2` a `>=1.3.0`; `<=1.2` a `<1.3.0`; `>=1.2` a `>=1.2.0`; `<1.2` a `<1.2.0`; `<=1` a `<2.0.0`; `>1` a `>=2.0.0`. Com major curinga: `>=*` e `<=*` aceitam tudo, `>*` e `<*` não aceitam nada.
- Til: `~1.2.3` = `>=1.2.3 <1.3.0`; `~1.2` = `>=1.2.0 <1.3.0`; `~1` = `>=1.0.0 <2.0.0`.
- Circunflexo: `^1.2.3` = `>=1.2.3 <2.0.0`; `^0.2.3` = `>=0.2.3 <0.3.0`; `^0.0.3` = `>=0.0.3 <0.0.4`; `^1.2` = `>=1.2.0 <2.0.0`; `^0.2` = `>=0.2.0 <0.3.0`; `^0.0` = `>=0.0.0 <0.1.0`; `^0` = `>=0.0.0 <1.0.0`; `^1.x` = `>=1.0.0 <2.0.0`.
- Hífen (com espaços): `1.2.3 - 2.3.4` = `>=1.2.3 <=2.3.4`; limite inferior parcial é preenchido com zeros (`1.2 - 2.3.4` = `>=1.2.0 <=2.3.4`); limite superior parcial inclui toda a faixa (`1.2.3 - 2.3` = `>=1.2.3 <2.4.0`, `1.2.3 - 2` = `>=1.2.3 <3.0.0`).
- Range inválido: lance `TypeError`.

## Resolução

`registry` é `{ [pacote]: { [versão]: { [dependência]: range } } }` (uma versão sem dependências é `{}`). `roots` é `{ [pacote]: range }` (o que o projeto pede).

`solve(registry, roots)` devolve `{ [pacote]: versão }`, uma instalação em que:
1. cada pacote aparece em **uma única versão**, e essa versão existe no registro;
2. cada raiz está presente e sua versão satisfaz o range pedido;
3. toda dependência de todo pacote instalado está instalada, com versão que satisfaz o range dessa dependência;
4. só entram pacotes **alcançáveis** a partir das raízes.

Se **não existir nenhuma** instalação válida, devolve `null` (um pacote ou versão ausente do registro simplesmente não pode ser satisfeito). Quando houver várias soluções, devolva uma delas, preferindo versões mais novas (não é verificado exatamente, mas casos com solução única são conferidos). Dependências podem formar ciclos (A depende de B, B depende de A) e um pacote pode depender de si mesmo.

Desempenho: há casos com dezenas de pacotes e várias versões cada, em que uma busca ingênua com backtracking cronológico leva tempo exponencial; os testes têm limite de tempo.

Rode `node --test test/` para verificar o que já funciona.
