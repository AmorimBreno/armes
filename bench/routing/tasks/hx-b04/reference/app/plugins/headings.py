import re

from app.util import slug
from app import registry


def run(ctx):
    seen = {}

    def _heading(m):
        level, body = len(m.group(1)), m.group(2).strip()
        base = slug(body) or "section"
        seen[base] = seen.get(base, 0) + 1
        hid = base if seen[base] == 1 else "%s-%d" % (base, seen[base])
        ctx.meta["headings"].append({"level": level, "text": body, "id": hid})
        return '<h%d id="%s">%s</h%d>' % (level, hid, body, level)

    ctx.text = re.sub(r"^(#{1,3})[ \t]+(.+?)[ \t]*#*[ \t]*$", _heading, ctx.text, flags=re.M)


registry.register("headings", run, order=400)
