# textkit

Tratamento de texto em Markdown simplificado -> HTML. `python -m unittest` roda os testes.

## `process(text, options=None) -> {"html": str, "meta": dict}`

Passos, nesta ordem fixa: `normalize`, `protect_code`, `redact`, `headings`, `emphasis`, `links`, `autolink`, `abbrev`, `typography`, `paragraphs`, `restore_code`, `stats`, `truncate`.

Opções (todas opcionais):

- `only`: lista; se presente, só esses passos rodam.
- `disable`: lista de passos que não rodam (vale depois de `only`).
- `redact_mask`: caractere de máscara (padrão `*`).
- `abbrev`: dict sigla -> expansão (padrão: `TCC`, `API`).
- `max_chars`: inteiro; se o HTML final for maior, é cortado (ver passo `truncate`).

Desligar `protect_code` faz os trechos com crase serem tratados como texto comum pelos passos seguintes. Desligar `restore_code` deixa os marcadores internos no resultado (comportamento atual, não corrigir).

`meta` sempre tem as chaves: `steps` (nomes dos passos que realmente rodaram, em ordem), `emails` (únicos, minúsculos, na ordem em que aparecem, coletados antes da máscara), `urls` (todas as URLs vistas pelos passos `links` e depois `autolink`, em ordem de passo), `headings` (`{level, text, id}`), `words`, `reading_minutes`.

## CLI

`python -m app.cli arquivo.md [--max-chars N]` imprime o HTML e depois o `meta` em JSON.
