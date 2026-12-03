class Outbox:
    def __init__(self, store, clock):
        self.store = store
        self.clock = clock

    def emit(self, type_, payload):
        self.store.events.append({"id": self.store.next_id("event"), "type": type_, "payload": dict(payload), "at": self.clock.now()})
