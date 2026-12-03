from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")


def q2(x):
    return Decimal(x).quantize(CENT, rounding=ROUND_HALF_UP)


def apply_line_promos(lines, codes):
    for code in codes:
        if code == "VIP10":
            for ln in lines:
                if ln["qty"] > 0:
                    ln["discount"] += q2(ln["gross"] * Decimal("0.10"))
        elif code == "BULK5":
            for ln in lines:
                if ln["qty"] >= 10:
                    ln["discount"] += q2(ln["gross"] * Decimal("0.05"))
    for ln in lines:
        ln["net"] = ln["gross"] - ln["discount"]


def flat_discount(codes, subtotal):
    if "FLAT5" in codes and subtotal >= Decimal("50"):
        return Decimal("5.00")
    return Decimal("0.00")
