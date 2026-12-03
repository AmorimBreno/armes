# semver mini

API: `satisfies(version, range)`, `maxSatisfying(versions, range)` em `src/semver.mjs`.

## Versões
`MAJOR.MINOR.PATCH[-prerelease][+build]`, com `v` opcional na frente. Build metadata é ignorada na comparação.
Precedência de prerelease (semver 2.0): sem prerelease > com prerelease; identificadores numéricos comparam como número,
alfanuméricos em ordem ASCII, numérico < alfanumérico, e conjunto menor (prefixo) < conjunto maior.
Se duas versões são iguais na comparação (ex.: só diferem na build), `maxSatisfying` devolve a que aparece primeiro no array.

## Ranges
- `||` separa conjuntos alternativos; dentro de um conjunto, comparadores separados por espaço são AND. String vazia = `*`.
- Operadores: `=`, `>`, `>=`, `<`, `<=`, `^`, `~` (também `~>`). Espaço entre operador e versão é permitido (`>= 1.2.3`).
- Partes faltando ou `x`/`X`/`*` são curingas: `1`, `1.x`, `1.2`, `1.2.*`, `*`.
- `~1.2.3` := `>=1.2.3 <1.3.0-0`; `~1.2` := `>=1.2.0 <1.3.0-0`; `~1` := `>=1.0.0 <2.0.0-0`; `~0.2.3` := `>=0.2.3 <0.3.0-0`.
- `^1.2.3` := `>=1.2.3 <2.0.0-0`; `^0.2.3` := `>=0.2.3 <0.3.0-0`; `^0.0.3` := `>=0.0.3 <0.0.4-0`;
  `^1.2.x` := `>=1.2.0 <2.0.0-0`; `^0.0.x` := `>=0.0.0 <0.1.0-0`; `^0.x` := `>=0.0.0 <1.0.0-0`.
  Com prerelease (`^1.2.3-beta.2`) o limite inferior inclui a prerelease: `>=1.2.3-beta.2 <2.0.0-0`.
- `1.2.x` := `>=1.2.0 <1.3.0-0`; `1.x` := `>=1.0.0 <2.0.0-0`; `*` := qualquer versão (sem prerelease).
- Com operador e versão parcial: `>1.2` := `>=1.3.0`; `>1` := `>=2.0.0`; `>=1.2` := `>=1.2.0`; `<1.2` := `<1.2.0-0`; `<=1.2` := `<1.3.0-0`; `<=1` := `<2.0.0-0`.
- Hífen: `A - B` := `>=A <=B`; A parcial é preenchido com zeros (`1.2 - ...` := `>=1.2.0`); B parcial vira limite exclusivo
  (`... - 2.3` := `<2.4.0-0`, `... - 2` := `<3.0.0-0`).
- Prerelease: uma versão com prerelease só satisfaz um conjunto se ALGUM comparador desse conjunto (já desaçucarado) tiver prerelease
  e a mesma tupla major.minor.patch da versão. Ex.: `1.2.3-beta.2` satisfaz `>=1.2.3-beta.1` mas não `>=1.0.0`.
  (Os limites `<X.Y.Z-0` gerados por `^`/`~`/x-ranges contam como comparadores com prerelease na tupla X.Y.Z.)
