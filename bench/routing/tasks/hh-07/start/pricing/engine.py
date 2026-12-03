from decimal import Decimal

from .catalog import price_for
from .promos import apply_line_promos, flat_discount, q2

KNOWN = ("VIP10", "BULK5", "FLAT5")


def _normalize_codes(promo_codes, applied):
    for code in promo_codes or []:
        if code in KNOWN and code not in applied:
            applied.append(code)
    return applied


def price_cart(items, promo_codes=None, applied=[]):
    codes = _normalize_codes(promo_codes, applied)
    lines = []
    for it in items:
        qty = int(it["qty"])
        if qty == 0:
            continue
        info = price_for(it["sku"], qty)
        unit = info["unit"]
        gross = q2(unit * qty)
        lines.append({"sku": it["sku"], "qty": qty, "unit": unit, "gross": gross, "discount": Decimal("0.00"), "net": gross})
    apply_line_promos(lines, codes)
    subtotal = sum((ln["net"] for ln in lines), Decimal("0.00"))
    flat = flat_discount(codes, subtotal)
    taxable = subtotal - flat
    tax = q2(taxable * Decimal("0.08"))
    return {
        "lines": lines,
        "subtotal": subtotal,
        "discount": sum((ln["discount"] for ln in lines), Decimal("0.00")) + flat,
        "tax": tax,
        "total": taxable + tax,
        "applied": codes,
    }
