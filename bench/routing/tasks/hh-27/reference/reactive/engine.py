from .graph import Graph
from .observers import Observers


class Engine:
    def __init__(self):
        self._graph = Graph()
        self._values = {}
        self._fns = {}
        self._sources = set()
        self._obs = Observers()
        self._running = False
        self._queue = []

    def source(self, name, value):
        self._graph.add(name, ())
        self._values[name] = value
        self._sources.add(name)

    def computed(self, name, fn, deps):
        self._graph.add(name, tuple(deps))
        self._fns[name] = fn
        self._values[name] = fn(*[self._values[d] for d in deps])

    def get(self, name):
        return self._values[name]

    def subscribe(self, name, cb):
        if name not in self._values:
            raise KeyError(name)
        return self._obs.subscribe(name, cb)

    def unsubscribe(self, sid):
        self._obs.unsubscribe(sid)

    def set_many(self, updates):
        self._validate(updates)
        if self._running:
            self._queue.append(dict(updates))
            return
        self._running = True
        try:
            self._batch(dict(updates))
            while self._queue:
                nxt = self._queue.pop(0)
                self._validate(nxt)
                self._batch(nxt)
        finally:
            self._running = False
            self._queue.clear()

    def _validate(self, updates):
        for name in updates:
            if name not in self._values:
                raise KeyError(name)
            if name not in self._sources:
                raise TypeError(f"{name} é derivada")

    def _batch(self, updates):
        changed = {}
        for name, v in updates.items():
            if self._values[name] != v:
                changed[name] = (self._values[name], v)
                self._values[name] = v
        if not changed:
            return
        g = self._graph
        for name in g.ordered(g.descendants(list(changed))):
            if any(d in changed for d in g.deps[name]):
                old = self._values[name]
                new = self._fns[name](*[self._values[d] for d in g.deps[name]])
                if new != old:
                    self._values[name] = new
                    changed[name] = (old, new)
        horizon = self._obs.horizon()
        for name in g.ordered(changed):
            old, new = changed[name]
            self._obs.notify(name, old, new, horizon)
