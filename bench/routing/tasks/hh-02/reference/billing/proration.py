from datetime import timedelta

from .money import round_div


def unused_days(period_start, period_end, cancel_date):
    if cancel_date < period_start or cancel_date >= period_end:
        return 0
    return (period_end - (cancel_date + timedelta(days=1))).days


def credit_cents(price_cents, period_start, period_end, cancel_date):
    total = (period_end - period_start).days
    days = unused_days(period_start, period_end, cancel_date)
    if days <= 0 or total <= 0:
        return 0
    return round_div(price_cents * days, total)
