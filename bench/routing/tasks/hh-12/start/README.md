# sched

Biblioteca (Python 3.13, só stdlib) para achar horários em que várias pessoas estão livres ao mesmo tempo.

Todo tempo é um inteiro em **minutos** (>= 0). O minuto do dia de `t` é `t % 1440`.

## Participante

Um `dict` (todas as chaves são opcionais):

```python
{
  "busy":      [(inicio, fim), ...],                      # compromissos únicos, [inicio, fim)
  "recurring": [{"start": s, "end": e, "period": p,       # compromissos recorrentes
                 "until": None | int, "skip": [k, ...]}],
  "windows":   [(abre, fecha), ...],                      # horário em que a pessoa trabalha
}
```

* `busy` e `recurring`: `inicio < fim`, senão `ValueError`. A ocorrência `k` (k = 0, 1, 2...) de um compromisso
  recorrente é `[start + k*period, end + k*period)`. Ela existe se `start + k*period < until` (ou `until` é `None`)
  e `k` não está em `skip`. `period >= 1`, senão `ValueError`. Ocorrências podem se sobrepor entre si.
* `windows`: `0 <= abre <= 1440`, `0 <= fecha <= 1440`, `abre != fecha`, senão `ValueError`. Se `abre < fecha`, a
  janela é `[abre, fecha)` em todo dia. Se `abre > fecha`, a janela atravessa a meia-noite: cobre `[abre, 1440)` de um
  dia e `[0, fecha)` do dia seguinte (ex.: `(1320, 360)` é o turno das 22h às 6h). A pessoa só está disponível nos
  minutos cobertos por alguma janela. Sem janelas (ausente ou lista vazia) a pessoa está sempre disponível.

## Reunião

Uma reunião que começa em `s` e dura `duration` ocupa `[s, s + duration)`. `duration` é inteiro >= 1.
Ela é válida para um participante se:

1. todos os minutos de `[s, s + duration)` estão disponíveis (janelas), inclusive atravessando a meia-noite quando os
   dois lados estão disponíveis;
2. com `buffer` (inteiro >= 0, minutos de folga exigidos antes e depois de cada compromisso) não há conflito com
   nenhuma ocorrência `[x, y)`: conflito significa `s < y + buffer` **e** `x - buffer < s + duration`.

É válida para o grupo se for válida para todos. `participants` é uma lista não vazia de dicts.

## API

* `free_starts(participants, duration, buffer, earliest, latest)` -> lista ordenada de tuplas `(a, b)`: as faixas
  **maximais** de inícios `s` válidos (inteiros) com `earliest <= s` e `s + duration <= latest`; a faixa é `[a, b)`.
  Faixas adjacentes devem vir unidas. Lista vazia se não houver nenhum.
* `find_slot(...)` -> o menor `s` válido, ou `None`.
* `schedule_many(participants_by_name, requests, buffer)` -> `dict id -> início | None`. `requests` é uma lista de
  `{"id", "duration", "who": [nomes], "earliest", "latest"}` processada na ordem dada: cada pedido recebe o menor
  início válido para todos os nomes em `who`, e a reunião marcada passa a ser um compromisso (`busy`) de cada um deles
  para os pedidos seguintes (o `buffer` vale também em relação a reuniões marcadas). Pedido sem horário -> `None`
  e nada é marcado. Os dicts de entrada não podem ser modificados. `id` repetido, nome desconhecido ou `who` vazio
  -> `ValueError`.

`buffer < 0`, `duration < 1` ou `participants` vazio -> `ValueError`. Se `latest - earliest < duration` o resultado é
simplesmente vazio / `None`. Os intervalos de busca podem ter milhões de minutos: a solução não pode varrer minuto a
minuto.

## Testes

`python3 -m unittest discover -s tests`
