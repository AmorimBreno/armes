class EventBus:
    def __init__(self):
        self.log = []
        self._subs = []

    def subscribe(self, fn):
        self._subs.append(fn)

    def emit(self, name, payload):
        evt = {"name": name, "payload": payload}
        self.log.append(evt)
        for fn in list(self._subs):
            fn(evt)
