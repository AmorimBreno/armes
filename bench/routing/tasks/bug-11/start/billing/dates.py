import calendar
from datetime import date


def add_months(d, n):
    month = d.month + n
    year = d.year + month // 12
    month = month % 12
    day = min(d.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)
