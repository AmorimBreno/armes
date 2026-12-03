"""Busca de horários comuns. Veja o README para a especificação completa."""
from .intervals import merge, complement

DAY = 1440


def _check_int(v, name):
    if isinstance(v, bool) or not isinstance(v, int):
        raise ValueError(f"{name} deve ser inteiro")


def _validate(participants, duration, buffer):
    if not participants:
        raise ValueError("participants vazio")
    _check_int(duration, "duration")
    _check_int(buffer, "buffer")
    if duration < 1:
        raise ValueError("duration < 1")
    if buffer < 0:
        raise ValueError("buffer < 0")
    for p in participants:
        for s, e in p.get("busy") or []:
            if s >= e:
                raise ValueError("intervalo inválido")
        for r in p.get("recurring") or []:
            if r["start"] >= r["end"] or r["period"] < 1:
                raise ValueError("recorrência inválida")
        for o, c in p.get("windows") or []:
            if not (0 <= o <= DAY and 0 <= c <= DAY) or o == c:
                raise ValueError("janela inválida")


def _day_unavailable(windows):
    """Intervalos indisponíveis dentro de um dia [0, 1440)."""
    avail = []
    for o, c in windows:
        if o < c:
            avail.append((o, c))
        else:
            avail.append((o, DAY))
            avail.append((0, c))
    return complement(merge(avail), 0, DAY)


def _bad_starts(p, duration, buffer, lo, hi):
    """Inícios s (em [lo, hi)) inválidos para o participante, como intervalos [a, b)."""
    bad = []
    d, b = duration, buffer

    def block(x, y):
        bad.append((x - b - d + 1, y + b))

    for x, y in p.get("busy") or []:
        block(x, y)
    for r in p.get("recurring") or []:
        st, en, per = r["start"], r["end"], r["period"]
        until = r.get("until")
        skip = set(r.get("skip") or ())
        k = max(0, (lo - b - en) // per)
        while True:
            x = st + k * per
            if until is not None and x >= until:
                break
            if x - b >= hi + d:
                break
            if k not in skip:
                block(x, en + k * per)
            k += 1
    wins = p.get("windows") or []
    if wins:
        un = _day_unavailable(wins)
        day0 = (lo - d) // DAY - 1
        day1 = (hi + d) // DAY + 1
        for day in range(day0, day1 + 1):
            for a, c in un:
                bad.append((day * DAY + a - d + 1, day * DAY + c))
    return bad


def free_starts(participants, duration, buffer, earliest, latest):
    _validate(participants, duration, buffer)
    lo, hi = earliest, latest - duration + 1  # inícios candidatos: [lo, hi)
    if hi <= lo:
        return []
    bad = []
    for p in participants:
        bad.extend(_bad_starts(p, duration, buffer, lo, hi))
    return complement(merge(bad), lo, hi)


def find_slot(participants, duration, buffer, earliest, latest):
    runs = free_starts(participants, duration, buffer, earliest, latest)
    return runs[0][0] if runs else None


def schedule_many(participants, requests, buffer):
    if isinstance(buffer, bool) or not isinstance(buffer, int) or buffer < 0:
        raise ValueError("buffer inválido")
    state = {n: {"busy": list(p.get("busy") or []), "recurring": list(p.get("recurring") or []),
                 "windows": list(p.get("windows") or [])} for n, p in participants.items()}
    seen = set()
    for r in requests:
        if r["id"] in seen:
            raise ValueError("id repetido")
        seen.add(r["id"])
        if not r["who"] or any(n not in state for n in r["who"]):
            raise ValueError("participantes inválidos")
    out = {}
    for r in requests:
        group = [state[n] for n in dict.fromkeys(r["who"])]
        s = find_slot(group, r["duration"], buffer, r["earliest"], r["latest"])
        out[r["id"]] = s
        if s is not None:
            for g in group:
                g["busy"].append((s, s + r["duration"]))
    return out
