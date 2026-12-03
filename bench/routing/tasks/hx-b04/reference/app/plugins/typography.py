import re

from app.util import outside_tags
from app import registry


def run(ctx):
    def _typo(seg):
        seg = seg.replace("---", "\u2014").replace("--", "\u2013").replace("...", "\u2026")
        seg = re.sub(r'"([^"\n]+)"', "\u201c\\1\u201d", seg)
        return re.sub(r"(\w)'(\w)", "\\1\u2019\\2", seg)

    ctx.text = outside_tags(ctx.text, _typo)


registry.register("typography", run, order=900)
