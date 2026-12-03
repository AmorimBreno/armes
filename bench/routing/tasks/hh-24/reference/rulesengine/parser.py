from .errors import RuleSyntaxError
from .lexer import tokenize


class _Parser:
    def __init__(self, src):
        self.toks = tokenize(src)
        self.i = 0

    def peek(self, k=0):
        j = min(self.i + k, len(self.toks) - 1)
        return self.toks[j]

    def next(self):
        t = self.toks[self.i]
        self.i += 1
        return t

    def is_kw(self, word, k=0):
        t = self.peek(k)
        return t[0] == "KW" and t[1] == word

    def expect(self, kind):
        t = self.next()
        if t[0] != kind:
            raise RuleSyntaxError(f"expected {kind}, got {t[0]}")
        return t

    def parse(self):
        node = self.parse_logic()
        if self.peek()[0] != "EOF":
            raise RuleSyntaxError(f"unexpected token {self.peek()[1]!r}")
        return node

    def parse_logic(self):
        left = self.parse_and()
        while self.is_kw("or"):
            self.next()
            left = ("or", left, self.parse_and())
        return left

    def parse_and(self):
        left = self.parse_not()
        while self.is_kw("and"):
            self.next()
            left = ("and", left, self.parse_not())
        return left

    def parse_not(self):
        if self.is_kw("not"):
            self.next()
            return ("not", self.parse_not())
        return self.parse_cmp()

    def parse_cmp(self):
        left = self.parse_primary()
        t = self.peek()
        if t[0] == "OP":
            self.next()
            left = ("cmp", t[1], left, self.parse_primary())
        elif self.is_kw("in"):
            self.next()
            left = ("cmp", "in", left, self.parse_primary())
        elif self.is_kw("not") and self.is_kw("in", 1):
            self.next()
            self.next()
            left = ("cmp", "not in", left, self.parse_primary())
        if self.peek()[0] == "OP" or self.is_kw("in") or (self.is_kw("not") and self.is_kw("in", 1)):
            raise RuleSyntaxError("comparison operators cannot be chained")
        return left

    def parse_primary(self):
        t = self.next()
        kind, val = t
        if kind in ("NUM", "STR"):
            return ("lit", val)
        if kind == "KW":
            if val in ("true", "false", "null"):
                return ("lit", {"true": True, "false": False, "null": None}[val])
            raise RuleSyntaxError(f"unexpected keyword {val!r}")
        if kind == "NAME":
            if self.peek()[0] == "LP":
                self.next()
                args = []
                if self.peek()[0] != "RP":
                    args.append(self.parse_logic())
                    while self.peek()[0] == "COMMA":
                        self.next()
                        args.append(self.parse_logic())
                self.expect("RP")
                return ("call", val, args)
            return ("path", val.split("."))
        if kind == "LP":
            node = self.parse_logic()
            self.expect("RP")
            return node
        if kind == "LB":
            items = []
            if self.peek()[0] != "RB":
                items.append(self.parse_logic())
                while self.peek()[0] == "COMMA":
                    self.next()
                    items.append(self.parse_logic())
            self.expect("RB")
            return ("list", items)
        raise RuleSyntaxError(f"unexpected token {val!r}" if val is not None else "unexpected end of expression")


def parse(src):
    if not isinstance(src, str):
        raise RuleSyntaxError("expression must be a string")
    return _Parser(src).parse()
