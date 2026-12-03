import re
from app import registry


def run(ctx):
    def _auto(m):
        url, tail = m.group(1), ""
        while url and url[-1] in ".,;:!?)":
            tail = url[-1] + tail
            url = url[:-1]
        ctx.meta["urls"].append(url)
        return '<a href="%s">%s</a>%s' % (url, url, tail)

    ctx.text = re.sub(r"(?<![\"'>=\w/])(https?://[^\s<>\"]+)", _auto, ctx.text)


registry.register("autolink", run, order=700)
