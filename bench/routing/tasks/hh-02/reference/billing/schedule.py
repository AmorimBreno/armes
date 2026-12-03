from .calendar_utils import add_months


def period_start(anchor, interval_months, k):
    return add_months(anchor, interval_months * k)


def periods_until(anchor, interval_months, as_of):
    result = []
    k = 0
    while True:
        start = period_start(anchor, interval_months, k)
        if start > as_of:
            break
        result.append((start, period_start(anchor, interval_months, k + 1)))
        k += 1
    return result
