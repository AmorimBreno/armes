import calendar
from datetime import date


def add_months(d, n):
    year, month0 = divmod(d.month - 1 + n, 12)
    year += d.year
    month = month0 + 1
    day = min(d.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)
