def round_div(num, den):
    sign = -1 if num < 0 else 1
    n = abs(num)
    return sign * ((2 * n + den) // (2 * den))


def apply_bps(amount_cents, bps):
    return round_div(amount_cents * bps, 10000)
