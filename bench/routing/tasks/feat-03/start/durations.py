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
