def format_duration(segundos: int) -> str:
    """Formata segundos como 'XhYmZs', omitindo componentes zerados."""
    if segundos < 0:
        raise ValueError("negativo")
    h, resto = divmod(segundos, 3600)
    m, s = divmod(resto, 60)
    partes = []
    if h:
        partes.append(f"{h}h")
    if m:
        partes.append(f"{m}m")
    if s or not partes:
        partes.append(f"{s}s")
    return "".join(partes)


import re as _re

_UNIDADES = [("d", 86400), ("h", 3600), ("m", 60), ("s", 1)]
_TOKEN = _re.compile(r"(\d+)([a-z]+)")


def parse_duration(texto: str) -> int:
    t = texto.strip().lower()
    if not t:
        raise ValueError("vazio")
    pos = 0
    total = 0
    ultimo = -1
    vistas = set()
    ordem = {u: i for i, (u, _) in enumerate(_UNIDADES)}
    fator = dict(_UNIDADES)
    while pos < len(t):
        if t[pos] == " ":
            pos += 1
            continue
        m = _TOKEN.match(t, pos)
        if not m:
            raise ValueError(f"inválido: {texto!r}")
        n, u = int(m.group(1)), m.group(2)
        if u not in fator:
            raise ValueError(f"unidade desconhecida: {u}")
        if u in vistas:
            raise ValueError("unidade repetida")
        if ordem[u] < ultimo:
            raise ValueError("ordem inválida")
        vistas.add(u)
        ultimo = ordem[u]
        total += n * fator[u]
        pos = m.end()
    return total
