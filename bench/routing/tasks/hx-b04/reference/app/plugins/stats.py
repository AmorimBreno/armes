import math
import re
from app import registry


def run(ctx):
    visible = re.sub(r"<[^>]+>", " ", ctx.text)
    words = len(re.findall(r"\w+", visible))
    ctx.meta["words"] = words
    ctx.meta["reading_minutes"] = max(1, math.ceil(words / 200)) if words else 0


registry.register("stats", run, order=1200)
