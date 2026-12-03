import re
from app import registry


def run(ctx):
    text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", ctx.text)
    text = re.sub(r"__(.+?)__", r"<b>\1</b>", text)
    text = re.sub(r"(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])", r"<i>\1</i>", text)
    ctx.text = re.sub(r"(?<!\w)_(?!\s)(.+?)(?<!\s)_(?!\w)", r"<i>\1</i>", text)


registry.register("emphasis", run, order=500)
