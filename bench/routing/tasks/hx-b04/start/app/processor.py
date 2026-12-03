import html
import math
import re
import unicodedata

_DEFAULT_ABBREV = {"TCC": "Trabalho de Conclusão de Curso", "API": "Application Programming Interface"}
_TAG = re.compile(r"(<[^>]+>)")


def _slug(text):
    t = unicodedata.normalize("NFKD", text)
    t = "".join(c for c in t if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def _outside_tags(text, fn):
    parts = _TAG.split(text)
    for i in range(0, len(parts), 2):
        parts[i] = fn(parts[i])
    return "".join(parts)


def process(text, options=None):
    opts = dict(options or {})
    disable = set(opts.get("disable", []))
    only = opts.get("only")
    mask = opts.get("redact_mask", "*")
    abbrev = opts.get("abbrev", _DEFAULT_ABBREV)
    max_chars = opts.get("max_chars")
    meta = {"steps": [], "emails": [], "urls": [], "headings": [], "words": 0, "reading_minutes": 0}
    codes = []

    def on(name):
        if only is not None and name not in only:
            return False
        if name in disable:
            return False
        meta["steps"].append(name)
        return True

    if on("normalize"):
        text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\t", "    ")
        text = "\n".join(line.rstrip() for line in text.split("\n"))
        text = re.sub(r"\n{3,}", "\n\n", text).strip("\n")

    if on("protect_code"):
        def _protect(m):
            codes.append(m.group(1))
            return "\x00%d\x00" % (len(codes) - 1)
        text = re.sub(r"`([^`\n]+)`", _protect, text)

    if on("redact"):
        def _email(m):
            local, domain = m.group(1), m.group(2)
            addr = (local + "@" + domain).lower()
            if addr not in meta["emails"]:
                meta["emails"].append(addr)
            return local[0] + mask * (len(local) - 1) + "@" + domain
        text = re.sub(r"([\w.+-]+)@([\w-]+(?:\.[\w-]+)+)", _email, text)
        text = re.sub(r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b", mask * 3 + "." + mask * 3 + "." + mask * 3 + "-" + mask * 2, text)
        text = re.sub(r"\(?\b\d{2}\)?\s?9?\d{4}-\d{4}\b", lambda m: re.sub(r"\d", mask, m.group(0)[:-4]) + m.group(0)[-4:], text)

    if on("headings"):
        seen = {}
        def _heading(m):
            level, body = len(m.group(1)), m.group(2).strip()
            base = _slug(body) or "section"
            seen[base] = seen.get(base, 0) + 1
            hid = base if seen[base] == 1 else "%s-%d" % (base, seen[base])
            meta["headings"].append({"level": level, "text": body, "id": hid})
            return '<h%d id="%s">%s</h%d>' % (level, hid, body, level)
        text = re.sub(r"^(#{1,3})[ \t]+(.+?)[ \t]*#*[ \t]*$", _heading, text, flags=re.M)

    if on("emphasis"):
        text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
        text = re.sub(r"__(.+?)__", r"<b>\1</b>", text)
        text = re.sub(r"(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])", r"<i>\1</i>", text)
        text = re.sub(r"(?<!\w)_(?!\s)(.+?)(?<!\s)_(?!\w)", r"<i>\1</i>", text)

    if on("links"):
        def _link(m):
            meta["urls"].append(m.group(2))
            return '<a href="%s">%s</a>' % (m.group(2), m.group(1))
        text = re.sub(r"\[([^\]]+)\]\((https?://[^\s)]+)\)", _link, text)

    if on("autolink"):
        def _auto(m):
            url, tail = m.group(1), ""
            while url and url[-1] in ".,;:!?)":
                tail = url[-1] + tail
                url = url[:-1]
            meta["urls"].append(url)
            return '<a href="%s">%s</a>%s' % (url, url, tail)
        text = re.sub(r"(?<![\"'>=\w/])(https?://[^\s<>\"]+)", _auto, text)

    if on("abbrev"):
        for key, expansion in abbrev.items():
            done = [False]
            def _exp(seg, key=key, expansion=expansion, done=done):
                if done[0]:
                    return seg
                new, n = re.subn(r"\b%s\b" % re.escape(key), "%s (%s)" % (key, expansion), seg, count=1)
                if n:
                    done[0] = True
                return new
            text = _outside_tags(text, _exp)

    if on("typography"):
        def _typo(seg):
            seg = seg.replace("---", "\u2014").replace("--", "\u2013").replace("...", "\u2026")
            seg = re.sub(r'"([^"\n]+)"', "\u201c\\1\u201d", seg)
            return re.sub(r"(\w)'(\w)", "\\1\u2019\\2", seg)
        text = _outside_tags(text, _typo)

    if on("paragraphs"):
        blocks = [b for b in text.split("\n\n") if b.strip()]
        out = []
        for b in blocks:
            if b.startswith("<h") and b.endswith(">") and "\n" not in b:
                out.append(b)
            else:
                out.append("<p>" + b.replace("\n", "<br>") + "</p>")
        text = "\n".join(out)

    if on("restore_code"):
        text = re.sub(r"\x00(\d+)\x00", lambda m: "<code>" + html.escape(codes[int(m.group(1))]) + "</code>", text)

    if on("stats"):
        visible = re.sub(r"<[^>]+>", " ", text)
        words = len(re.findall(r"\w+", visible))
        meta["words"] = words
        meta["reading_minutes"] = max(1, math.ceil(words / 200)) if words else 0

    if on("truncate") and max_chars is not None and len(text) > max_chars:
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
        text = cut + "\u2026" + "".join("</%s>" % t for t in reversed(stack))

    return {"html": text, "meta": meta}
