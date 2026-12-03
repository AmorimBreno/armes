import re
from app import registry


def run(ctx):
    def _link(m):
        ctx.meta["urls"].append(m.group(2))
        return '<a href="%s">%s</a>' % (m.group(2), m.group(1))

    ctx.text = re.sub(r"\[([^\]]+)\]\((https?://[^\s)]+)\)", _link, ctx.text)


registry.register("links", run, order=600)
