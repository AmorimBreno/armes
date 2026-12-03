from app import registry


def run(ctx):
    blocks = [b for b in ctx.text.split("\n\n") if b.strip()]
    out = []
    for b in blocks:
        if b.startswith("<h") and b.endswith(">") and "\n" not in b:
            out.append(b)
        else:
            out.append("<p>" + b.replace("\n", "<br>") + "</p>")
    ctx.text = "\n".join(out)


registry.register("paragraphs", run, order=1000)
