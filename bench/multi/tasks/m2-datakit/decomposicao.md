# m2-datakit: divisão ideal (controle "feito à mão" para o orquestrador)

Não vai para o workspace do agente. Tipo: **módulos independentes atrás de uma fachada**; nenhuma dependência entre subtarefas e `src/index.js` já está pronto.

| subtarefa | dono do arquivo | interface (fixada no TASK.md) | seção | referência |
|---|---|---|---|---|
| S1 JSON Pointer/Patch | `src/jsonpatch.js` | `parsePointer`, `getPointer`, `applyPatch`, `diff`, `class PatchError { index, op }` | 1 | ~165 linhas |
| S2 query string | `src/qs.js` | `parse(str, {depth, arrayLimit, allowDots})`, `stringify(obj, {arrayFormat, addQueryPrefix})` | 2 | ~110 linhas |
| S3 Markdown | `src/markdown.js` | `render(md)`, `renderInline(text)` | 3 | ~170 linhas |
| S4 dinheiro | `src/money.js` | `parseMoney`, `formatMoney`, `applyRate`, `allocate`, `splitEven` | 4 | ~130 linhas |
| S5 texto | `src/text.js` | `stringWidth`, `truncate`, `wrap`, `pad`, `table` | 5 | ~110 linhas |

- **Paralelismo**: as 5 ao mesmo tempo. Junção trivial (um dono por arquivo).
- **Contexto mínimo por subagente**: cabeçalho do TASK.md + a própria seção + o trecho do teste visível do módulo.
- **Pontos de risco** (o que os testes ocultos cobram): S1 atomicidade/não mutação, `index` do erro, ordem exata do `diff` em arrays; S2 conflitos escalar × contêiner, `arrayLimit`, profundidade com chave literal, chaves perigosas; S3 formato exato de listas aninhadas (`<li>a\n<ul>…</ul>\n</li>`), ordem das passadas de ênfase, `_` dentro de palavra; S4 aritmética decimal exata (`105 × 0.1` com half-even = 10), desempate do maior resto pelo menor índice; S5 larguras de CJK/emoji/combinantes/ANSI, `hard` em `wrap`.
- **Revisor sugerido**: um por módulo contra a seção correspondente; não há integração.
