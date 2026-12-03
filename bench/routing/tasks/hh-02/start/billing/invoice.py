from .schedule import periods_until
from .proration import credit_cents
from .money import apply_bps


def build_invoice(sub, as_of, tax_bps):
    lines = []
    tax = 0
    canceled = sub.get("canceled_on")
    for start, end in periods_until(sub["anchor"], sub["interval_months"], as_of):
        if canceled is not None and start > canceled:
            break
        lines.append({"kind": "charge", "period_start": start, "period_end": end, "cents": sub["price_cents"]})
        tax += apply_bps(sub["price_cents"], tax_bps)
        if canceled is not None and canceled <= as_of and start <= canceled < end:
            credit = credit_cents(sub["price_cents"], start, end, canceled)
            if credit > 0:
                lines.append({"kind": "credit", "period_start": start, "period_end": end, "cents": -credit})
                tax -= apply_bps(credit, tax_bps)
    subtotal = sum(line["cents"] for line in lines)
    return {"lines": lines, "subtotal": subtotal, "tax": tax, "total": subtotal + tax}
