import re
from app import registry


def run(ctx):
    text = ctx.text.replace("\r\n", "\n").replace("\r", "\n").replace("\t", "    ")
    text = "\n".join(line.rstrip() for line in text.split("\n"))
    ctx.text = re.sub(r"\n{3,}", "\n\n", text).strip("\n")


registry.register("normalize", run, order=100)
