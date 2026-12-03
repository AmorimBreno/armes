class Context:
    def __init__(self, text, opts):
        self.text = text
        self.opts = opts
        self.meta = {"steps": [], "emails": [], "urls": [], "headings": [], "words": 0, "reading_minutes": 0}
        self.state = {}

    @property
    def mask(self):
        return self.opts.get("redact_mask", "*")
