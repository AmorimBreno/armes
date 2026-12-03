# kvfile

Armazenamento chave/valor em arquivo de texto. Chaves e valores são `str` quaisquer (Unicode completo, inclusive vazias).

## Formato (v1)

O arquivo é UTF-8 e tem uma linha de cabeçalho seguida do corpo:

```
#kv1 records=<N> bytes=<M>\n
<chave>\t<valor>\n      (N linhas)
```

- `N` é a quantidade de linhas de registro; `M` é o **tamanho do corpo em bytes UTF-8** (tudo depois do `\n` do cabeçalho).
- Chave e valor são escritos com escape: `\` vira `\\`, LF vira `\n`, CR vira `\r`, TAB vira `\t`. Nenhum outro caractere é alterado (nem normalizado, nem aparado): espaços, NBSP, U+2028, U+0085 etc. aparecem literais.
- O terminador de linha é `\n`. Se uma linha terminar em `\r\n` (arquivo que passou por ferramenta do Windows) o `\r` final é descartado ao ler (ele já conta em `M`). Linhas totalmente vazias (zero caracteres) no corpo são ignoradas.
- Chave repetida: vale o último valor, na posição da primeira ocorrência.
- Escape inválido (`\` seguido de outro caractere, ou `\` no fim), cabeçalho ausente/malformado, `records`/`bytes` que não batem, UTF-8 inválido ou linha sem TAB levantam `FormatError`.

## API

- `kvfile.serialize(records) -> bytes`
- `kvfile.parse(data: bytes) -> dict[str, str]`
- `kvfile.Store(path)`: `.get/.set/.delete/.items()`, `.save()`, `Store.load(path)` (levanta `CorruptFile`, subclasse de `FormatError`).
- `python -m kvfile.cli export <arquivo>` imprime JSON.
