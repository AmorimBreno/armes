from app import plugins  # noqa: F401  (registra os plugins embutidos)
from app import registry
from app.context import Context


def process(text, options=None, extra_plugins=None):
    opts = dict(options or {})
    disable = set(opts.get("disable", []))
    only = opts.get("only")
    ctx = Context(text, opts)
    entries = [(order, name, registry.get(name)) for name, order in registry.ordered()]
    for name, fn, order in extra_plugins or []:
        entries.append((order, name, fn))
    entries.sort(key=lambda e: (e[0], e[1]))
    for _, name, fn in entries:
        if only is not None and name not in only:
            continue
        if name in disable:
            continue
        ctx.meta["steps"].append(name)
        fn(ctx)
    return {"html": ctx.text, "meta": ctx.meta}
