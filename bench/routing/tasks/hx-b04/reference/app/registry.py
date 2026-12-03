_plugins = {}


def register(name, fn, *, order):
    if name in _plugins:
        raise ValueError("plugin já registrado: %s" % name)
    _plugins[name] = (order, fn)


def unregister(name):
    _plugins.pop(name, None)


def get(name):
    entry = _plugins.get(name)
    return entry[1] if entry else None


def ordered():
    return [(n, o) for n, (o, _) in sorted(_plugins.items(), key=lambda kv: (kv[1][0], kv[0]))]
