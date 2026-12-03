class Observers:
    def __init__(self):
        self._by_cell = {}
        self._next = 1
        self._cell_of = {}

    def subscribe(self, name, cb):
        sid = self._next
        self._next += 1
        self._by_cell.setdefault(name, {})[sid] = cb
        self._cell_of[sid] = name
        return sid

    def unsubscribe(self, sid):
        name = self._cell_of.pop(sid, None)
        if name is not None:
            self._by_cell[name].pop(sid, None)

    def snapshot(self, name):
        return list(self._by_cell.get(name, {}).items())

    def notify(self, name, old, new):
        for sid, cb in self.snapshot(name):
            cb(name, old, new)
