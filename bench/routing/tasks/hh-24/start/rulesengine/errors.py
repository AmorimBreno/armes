class RuleError(Exception):
    pass


class RuleSyntaxError(RuleError):
    pass


class RuleEvalError(RuleError):
    pass
