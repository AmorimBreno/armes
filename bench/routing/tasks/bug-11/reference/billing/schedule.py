from .dates import add_months


def build_schedule(start, count):
    return [add_months(start, i) for i in range(count)]
