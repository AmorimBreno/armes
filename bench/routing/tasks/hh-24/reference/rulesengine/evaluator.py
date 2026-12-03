from .errors import RuleEvalError


def _num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def _fn_len(x):
    if isinstance(x, (list, str, dict)):
        return len(x)
    raise RuleEvalError("len() needs a list, string or dict")


def _fn_str(name, f):
    def g(x):
        if not isinstance(x, str):
            raise RuleEvalError(f"{name}() needs a string")
        return f(x)
    return g


def _fn_int(x):
    if isinstance(x, str):
        try:
            return int(x.strip())
        except ValueError:
            pass
    raise RuleEvalError("int() needs a numeric string")


FUNCS = {
    "len": _fn_len,
    "lower": _fn_str("lower", str.lower),
    "upper": _fn_str("upper", str.upper),
    "int": _fn_int,
    "has": lambda x: x is not None,
}


def resolve(segs, ctx):
    cur = ctx
    for s in segs:
        if isinstance(cur, dict) and s in cur:
            cur = cur[s]
        elif isinstance(cur, list) and s.isdigit() and int(s) < len(cur):
            cur = cur[int(s)]
        else:
            return None
    return cur


def _compare(op, a, b):
    if op == "==":
        return a == b
    if op == "!=":
        return a != b
    if op in ("in", "not in"):
        if isinstance(b, list):
            r = a in b
        elif isinstance(b, str) and isinstance(a, str):
            r = a in b
        else:
            r = False
        return r if op == "in" else not r
    if (_num(a) and _num(b)) or (isinstance(a, str) and isinstance(b, str)):
        return {"<": a < b, "<=": a <= b, ">": a > b, ">=": a >= b}[op]
    return False


def ev(node, ctx):
    kind = node[0]
    if kind == "lit":
        return node[1]
    if kind == "path":
        return resolve(node[1], ctx)
    if kind == "list":
        return [ev(n, ctx) for n in node[1]]
    if kind == "call":
        f = FUNCS.get(node[1])
        args = [ev(a, ctx) for a in node[2]]
        if f is None:
            raise RuleEvalError(f"unknown function {node[1]}")
        try:
            return f(*args)
        except TypeError:
            raise RuleEvalError(f"bad arguments for {node[1]}()")
    if kind == "cmp":
        return _compare(node[1], ev(node[2], ctx), ev(node[3], ctx))
    if kind == "not":
        return not ev(node[1], ctx)
    if kind in ("and", "or"):
        left = bool(ev(node[1], ctx))
        if kind == "and":
            return left and bool(ev(node[2], ctx))
        return left or bool(ev(node[2], ctx))
    raise RuleEvalError(f"bad node {kind}")
