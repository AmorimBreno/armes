from .events import subscribe

outbox = []


def install():
    return subscribe("*", lambda topic, payload: outbox.append((topic, payload)))


def clear():
    outbox.clear()
