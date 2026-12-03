import re
from app import registry


def run(ctx):
    max_chars = ctx.opts.get("max_chars")
    text = ctx.text
    if max_chars is None or len(text) <= max_chars:
        return
    cut = text[:max_chars]
    if " " in cut:
        cut = cut[: cut.rfind(" ")]
    stack = []
    for m in re.finditer(r"<(/?)(\w+)[^>]*>", cut):
        closing, tag = m.group(1), m.group(2)
        if tag == "br":
            continue
        if closing:
            if tag in stack:
                del stack[stack.index(tag):]
        else:
            stack.append(tag)
    cut = re.sub(r"<[^>]*$", "", cut).rstrip()
    ctx.text = cut + "\u2026" + "".join("</%s>" % t for t in reversed(stack))


registry.register("truncate", run, order=1300)
