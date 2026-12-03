import re

from app.util import DEFAULT_ABBREV, outside_tags
from app import registry


def run(ctx):
    abbrev = ctx.opts.get("abbrev", DEFAULT_ABBREV)
    text = ctx.text
    for key, expansion in abbrev.items():
        done = [False]

        def _exp(seg, key=key, expansion=expansion, done=done):
            if done[0]:
                return seg
            new, n = re.subn(r"\b%s\b" % re.escape(key), "%s (%s)" % (key, expansion), seg, count=1)
            if n:
                done[0] = True
            return new

        text = outside_tags(text, _exp)
    ctx.text = text


registry.register("abbrev", run, order=800)
