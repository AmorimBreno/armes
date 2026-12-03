import re
from app import registry


def run(ctx):
    codes = ctx.state.setdefault("codes", [])

    def _protect(m):
        codes.append(m.group(1))
        return "\x00%d\x00" % (len(codes) - 1)

    ctx.text = re.sub(r"`([^`\n]+)`", _protect, ctx.text)


registry.register("protect_code", run, order=200)
