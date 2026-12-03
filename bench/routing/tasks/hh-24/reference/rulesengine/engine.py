import copy

from .errors import RuleError, RuleEvalError
from .evaluator import ev
from .parser import parse


def evaluate(expr, data):
    return ev(parse(expr), data)


class Engine:
    def __init__(self, rules):
        self._rules = []
        seen = set()
        for idx, r in enumerate(rules):
            name = r.get("name")
            if not isinstance(name, str) or not name:
                raise RuleError(f"rule #{idx}: name is required")
            if name in seen:
                raise RuleError(f"duplicate rule name {name}")
            seen.add(name)
            prio = r.get("priority", 0)
            if not isinstance(prio, int) or isinstance(prio, bool):
                raise RuleError(f"{name}: priority must be int")
            when = r.get("when")
            ast = parse(when) if when is not None else None
            self._rules.append({"name": name, "priority": prio, "ast": ast, "set": r.get("set", {}), "stop": bool(r.get("stop", False))})
        self._order = sorted(self._rules, key=lambda r: -r["priority"])

    def run(self, data):
        fields = {}
        fired = []
        errors = []
        for rule in self._order:
            ctx = {**data, **fields}
            if rule["ast"] is not None:
                try:
                    ok = bool(ev(rule["ast"], ctx))
                except RuleEvalError as e:
                    errors.append({"rule": rule["name"], "error": str(e)})
                    continue
                if not ok:
                    continue
            fired.append(rule["name"])
            for k, v in rule["set"].items():
                if k not in fields:
                    fields[k] = copy.deepcopy(v)
            if rule["stop"]:
                break
        return {"fields": fields, "fired": fired, "errors": errors}
