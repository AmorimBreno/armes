import html
import re
from app import registry


def run(ctx):
    codes = ctx.state.get("codes", [])
    ctx.text = re.sub(r"\x00(\d+)\x00", lambda m: "<code>" + html.escape(codes[int(m.group(1))]) + "</code>", ctx.text)


registry.register("restore_code", run, order=1100)
