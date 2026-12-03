from .dates import add_months


def build_schedule(start, count):
    out = [start]
    for _ in range(count - 1):
        out.append(add_months(out[-1], 1))
    return out
