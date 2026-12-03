# merge3

`merge3(base, ours, theirs)` faz o merge de três vias de arrays de linhas.

## Contrato

Retorna `{ chunks, conflicts }`.

- `chunks` é uma lista ordenada de pedaços; concatenando, em ordem, `lines` dos pedaços `ok` e (para conflitos) o que o chamador escolher, reconstrói o arquivo.
  - `{ type: "ok", lines: string[] }`: trecho já resolvido.
  - `{ type: "conflict", base: string[], ours: string[], theirs: string[] }`: trecho em conflito, com o conteúdo daquela região em cada versão.
- `conflicts` é o número de pedaços `conflict`.
- Pedaços `ok` vizinhos são sempre fundidos em um só, e nunca existe pedaço `ok` com `lines` vazio.

### Como as mudanças são entendidas

Cada lado (`ours`, `theirs`) é comparado com `base` por uma diferença mínima de linhas (LCS). Cada trecho contíguo que difere vira uma *mudança* sobre um intervalo de linhas de `base` `[s, e)` (pode ser vazio, `s == e`, no caso de inserção pura) e substitui esse intervalo por novas linhas (pode ser nenhuma, no caso de remoção pura).

- Mudança de um lado só, sem encostar em mudança do outro: é aplicada.
- Duas mudanças (uma de cada lado) **idênticas** (mesmo intervalo de `base` e mesmas linhas novas): é aplicada uma única vez, sem conflito.
- Duas mudanças de lados diferentes, não idênticas, estão em conflito quando os intervalos **se sobrepõem ou se tocam**: com `[s1,e1)` e `[s2,e2)`, há conflito se `s1 <= e2 && s2 <= e1`. Ou seja, intervalos vizinhos (`[2,4)` e `[4,6)`) conflitam, duas inserções no mesmo ponto diferentes conflitam, e uma inserção na borda de um intervalo substituído conflita.
- Conflitos encadeiam: se A (ours) conflita com B (theirs) e B conflita com C (ours), os três formam **um único** pedaço `conflict`, cuja região em `base` vai do menor `s` ao maior `e` do grupo. Dentro desse pedaço, `ours` é a região de `base` com todas as mudanças de ours do grupo aplicadas (idem `theirs`).
- Se, depois de aplicar, `ours` e `theirs` da região ficarem com exatamente as mesmas linhas, não é conflito: vira `ok`.
- Linhas de `base` fora de qualquer mudança passam como estão.

Observação: as linhas de uma mesma lista podem se repetir; quando a diferença mínima é ambígua, qualquer LCS válida serve.
