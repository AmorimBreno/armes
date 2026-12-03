import re
from app import registry


def run(ctx):
    mask = ctx.mask
    emails = ctx.meta["emails"]

    def _email(m):
        local, domain = m.group(1), m.group(2)
        addr = (local + "@" + domain).lower()
        if addr not in emails:
            emails.append(addr)
        return local[0] + mask * (len(local) - 1) + "@" + domain

    text = re.sub(r"([\w.+-]+)@([\w-]+(?:\.[\w-]+)+)", _email, ctx.text)
    text = re.sub(r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b", mask * 3 + "." + mask * 3 + "." + mask * 3 + "-" + mask * 2, text)
    ctx.text = re.sub(r"\(?\b\d{2}\)?\s?9?\d{4}-\d{4}\b", lambda m: re.sub(r"\d", mask, m.group(0)[:-4]) + m.group(0)[-4:], text)


registry.register("redact", run, order=300)
