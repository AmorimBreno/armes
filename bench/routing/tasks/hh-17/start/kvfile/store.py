import os
import tempfile

from .errors import CorruptFile, FormatError
from .reader import parse
from .writer import serialize


class Store:
    def __init__(self, path, data=None):
        self.path = os.fspath(path)
        self._data = dict(data or {})

    @classmethod
    def load(cls, path):
        path = os.fspath(path)
        with open(path, "rb") as f:
            raw = f.read()
        try:
            return cls(path, parse(raw))
        except FormatError as e:
            raise CorruptFile(path, str(e)) from None

    def get(self, key, default=None):
        return self._data.get(key, default)

    def set(self, key, value):
        if not isinstance(key, str) or not isinstance(value, str):
            raise TypeError("keys and values must be str")
        self._data[key] = value

    def delete(self, key):
        self._data.pop(key, None)

    def items(self):
        return list(self._data.items())

    def save(self):
        d = os.path.dirname(os.path.abspath(self.path))
        fd, tmp = tempfile.mkstemp(dir=d, prefix=".kv-")
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(serialize(self._data))
            os.replace(tmp, self.path)
        except BaseException:
            if os.path.exists(tmp):
                os.unlink(tmp)
            raise
