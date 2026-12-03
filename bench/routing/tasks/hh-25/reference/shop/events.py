from collections import deque


class EventBus:
    def __init__(self):
        self._subscribers = {}
        self._queue = deque()
        self._dispatching = False
        self._errors = []

    def subscribe(self, topic, fn):
        token = object()
        self._subscribers.setdefault(topic, []).append((token, fn))

        def unsubscribe():
            lst = self._subscribers.get(topic, [])
            for i, (t, _) in enumerate(lst):
                if t is token:
                    del lst[i]
                    break

        return unsubscribe

    def emit(self, topic, payload=None):
        self._queue.append((topic, payload))
        if self._dispatching:
            return
        self._dispatching = True
        try:
            while self._queue:
                t, p = self._queue.popleft()
                handlers = list(self._subscribers.get(t, []))
                if t != "*":
                    handlers += list(self._subscribers.get("*", []))
                for _, fn in handlers:
                    try:
                        fn(t, p)
                    except Exception as exc:
                        self._errors.append((t, exc))
        finally:
            self._dispatching = False

    def reset(self):
        self._subscribers.clear()
        self._queue.clear()
        self._errors.clear()

    def errors(self):
        return list(self._errors)


default_bus = EventBus()
subscribe = default_bus.subscribe
emit = default_bus.emit
reset_subscribers = default_bus.reset
handler_errors = default_bus.errors
