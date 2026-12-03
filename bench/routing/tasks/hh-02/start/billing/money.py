def round_div(num, den):
    return int(round(num / den))


def apply_bps(amount_cents, bps):
    return round_div(amount_cents * bps, 10000)
