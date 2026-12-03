import copy
import threading

TTL_SECONDS = 86400


def valid_key(key):
    return isinstance(key, str) and 1 <= len(key) <= 255 and all("!" <= c <= "~" for c in key)


class IdempotencyGuard:
    def __init__(self, clock):
        self.clock = clock
        self._lock = threading.Lock()
        self._records = {}

    def begin(self, scope, fingerprint):
        """Retorna ("run", None) | ("replay", (status, body, headers)) | ("reuse", None) | ("busy", None)."""
        with self._lock:
            rec = self._records.get(scope)
            if rec is not None and rec["state"] == "done" and self.clock.now() - rec["completed_at"] >= TTL_SECONDS:
                rec = None
                del self._records[scope]
            if rec is None:
                self._records[scope] = {"state": "inflight", "fp": fingerprint}
                return "run", None
            if rec["fp"] != fingerprint:
                return "reuse", None
            if rec["state"] == "inflight":
                return "busy", None
            return "replay", copy.deepcopy(rec["response"])

    def complete(self, scope, status, body, headers):
        with self._lock:
            rec = self._records[scope]
            rec["state"] = "done"
            rec["completed_at"] = self.clock.now()
            rec["response"] = copy.deepcopy((status, body, headers))

    def release(self, scope):
        with self._lock:
            self._records.pop(scope, None)
