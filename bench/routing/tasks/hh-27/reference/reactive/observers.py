class Observers:
    def __init__(self):
        self._by_cell = {}
        self._next = 1
        self._cell_of = {}
        self._active = set()

    def subscribe(self, name, cb):
        sid = self._next
        self._next += 1
        self._by_cell.setdefault(name, {})[sid] = cb
        self._cell_of[sid] = name
        self._active.add(sid)
        return sid

    def unsubscribe(self, sid):
        name = self._cell_of.pop(sid, None)
        if name is not None:
            self._by_cell[name].pop(sid, None)
        self._active.discard(sid)

    def snapshot(self, name):
        return list(self._by_cell.get(name, {}).items())

    def notify(self, name, old, new, horizon):
        for sid, cb in self.snapshot(name):
            if sid > horizon or sid not in self._active:
                continue
            cb(name, old, new)

    def horizon(self):
        return self._next - 1
