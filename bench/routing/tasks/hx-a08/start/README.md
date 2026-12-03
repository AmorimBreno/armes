# url (RFC 3986)

## resolve(base, ref) -> string
Algoritmo de §5.2.2 em modo estrito (`http:g` com base `http://a/b` resulta em `http:g`, ou seja, um ref com esquema é tratado como absoluto).
- Decomposição com a regex do Apêndice B: `^(([^:/?#]+):)?(//([^/?#]*))?([^?#]*)(\?([^#]*))?(#(.*))?`. Diferencie "indefinido" de "vazio".
- Se `ref` tem esquema: T = ref com `remove_dot_segments(path)`. Senão, se tem autoridade: idem com a autoridade da ref. Senão: caminho vazio herda o caminho (e a query da base se a ref não tem query);
  caminho começando com `/` -> remove_dot_segments; caso contrário merge (§5.2.3: base com autoridade e caminho vazio -> `"/" + ref.path`; senão base.path até a última `/` inclusive + ref.path) e remove_dot_segments.
  O fragmento é sempre o da ref.
- Recomposição (§5.3): `scheme ":"` se definido; `"//" authority` se definida; path; `"?" query` se definida; `"#" fragment` se definido.
- `resolve` NÃO normaliza mais nada (maiúsculas, `%xx`, portas) além dos dot-segments. `base` sem esquema -> `Error`.

## normalize(url) -> string  (url precisa ter esquema, senão `Error`)
1. Esquema em minúsculas; host em minúsculas (inclusive `[::1]`/IPv6).
2. Codificação por cento em userinfo, caminho, query e fragmento: dígitos hexadecimais em MAIÚSCULAS (`%2f` -> `%2F`) e `%XX` que represente um caractere não reservado
   (`A-Z a-z 0-9 - . _ ~`) é decodificado (`%7e` -> `~`, `%41` -> `A`). Caracteres reservados (`%2F`, `%3A`...) continuam codificados. `%` inválido (ex.: `%zz`, `%4`) fica como está.
3. Porta padrão removida (`http` 80, `https` 443, `ws` 80, `wss` 443, `ftp` 21); `:` com porta vazia também é removido. Outras portas ficam como estão.
4. dot-segments removidos do caminho quando há autoridade ou o caminho começa com `/`.
5. Para `http`, `https`, `ws`, `wss`, `ftp` com autoridade e caminho vazio, o caminho vira `/`.
6. Query e fragmento vazios (`?`, `#`) são preservados. Nada mais é alterado (ordem de parâmetros, etc.).
