Preciso de uma função `parse_duration(texto)` em `durations.py` que converta strings como `"1h30m"`, `"2d 4h"`, `"45s"` ou `"90m"` para o total de segundos (int).

Regras:
- unidades aceitas: `d` (dia = 86400 s), `h`, `m`, `s`
- espaços entre os componentes são permitidos, e maiúsculas também (`"1H 30M"`)
- cada unidade só pode aparecer uma vez (`"1h1h"` é erro)
- as unidades precisam aparecer da maior para a menor (`"30m1h"` é erro)
- string vazia, só espaços, número sem unidade (`"10"`), unidade desconhecida (`"3w"`) ou valores negativos/decimais (`"-1h"`, `"1.5h"`) levantam `ValueError`

Já existe um `format_duration` no mesmo arquivo, não mexa no comportamento dele.
