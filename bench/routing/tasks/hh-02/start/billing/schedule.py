from .calendar_utils import add_months


def period_start(anchor, interval_months, k):
    cur = anchor
    for _ in range(k):
        cur = add_months(cur, interval_months)
    return cur


def periods_until(anchor, interval_months, as_of):
    result = []
    cur = anchor
    while cur <= as_of:
        nxt = add_months(cur, interval_months)
        result.append((cur, nxt))
        cur = nxt
    return result
