def mean(xs):
    if not xs:
        raise ValueError("lista vazia")
    return sum(xs) / len(xs)


def median(xs):
    s = sorted(xs)
    return s[len(s) // 2]
