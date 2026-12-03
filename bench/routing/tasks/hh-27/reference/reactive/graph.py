class Graph:
    """Estrutura de dependências entre células."""

    def __init__(self):
        self.deps = {}
        self.rdeps = {}
        self.level = {}
        self.index = {}

    def add(self, name, deps):
        if name in self.level:
            raise ValueError(f"célula duplicada: {name}")
        for d in deps:
            if d not in self.level:
                raise ValueError(f"dependência desconhecida: {d}")
        self.deps[name] = tuple(deps)
        self.rdeps[name] = set()
        self.level[name] = 1 + max((self.level[d] for d in deps), default=-1)
        self.index[name] = len(self.index)
        for d in deps:
            self.rdeps[d].add(name)

    def descendants(self, names):
        seen = set()
        stack = list(names)
        while stack:
            n = stack.pop()
            for m in self.rdeps[n]:
                if m not in seen:
                    seen.add(m)
                    stack.append(m)
        return seen

    def ordered(self, names):
        return sorted(names, key=lambda n: (self.level[n], self.index[n]))
