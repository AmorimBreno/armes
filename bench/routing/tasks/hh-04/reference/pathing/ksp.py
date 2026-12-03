import heapq

from .graph import build_graph

INF = float("inf")


def _lexmin_shortest(adj, radj, spur, target, banned_nodes, banned_first):
    """Caminho simples de custo mínimo de `spur` a `target`, lexicograficamente menor entre os de custo mínimo."""
    blocked = banned_nodes | {spur}
    dist = {target: 0}
    heap = [(0, target)]
    while heap:
        d, u = heapq.heappop(heap)
        if d > dist[u]:
            continue
        for p, w in radj[u].items():
            if p in blocked:
                continue
            nd = d + w
            if nd < dist.get(p, INF):
                dist[p] = nd
                heapq.heappush(heap, (nd, p))
    first = {}
    for v, w in adj[spur].items():
        if v in blocked or v in banned_first or v not in dist:
            continue
        first[v] = w + dist[v]
    if not first:
        return None
    cost = min(first.values())

    memo = {}

    def tight(u):
        got = memo.get(u)
        if got is None:
            if u == spur:
                got = sorted(v for v, c in first.items() if c == cost)
            else:
                du = dist[u]
                got = sorted(v for v, w in adj[u].items() if v in dist and v not in blocked and du == w + dist[v])
            memo[u] = got
        return got

    def reaches(start, visited):
        if start == target:
            return True
        seen = set(visited)
        seen.add(start)
        stack = [start]
        while stack:
            u = stack.pop()
            for v in tight(u):
                if v in seen:
                    continue
                if v == target:
                    return True
                seen.add(v)
                stack.append(v)
        return False

    path = [spur]
    visited = {spur}
    u = spur
    while u != target:
        for v in tight(u):
            if v in visited:
                continue
            if reaches(v, visited):
                path.append(v)
                visited.add(v)
                u = v
                break
        else:  # não deveria acontecer
            return None
    return cost, path


def k_shortest_paths(edges, source, target, k):
    adj, radj = build_graph(edges)
    if k <= 0:
        return []
    if source == target:
        return [(0, [source])]
    if source not in adj or target not in adj:
        return []
    first = _lexmin_shortest(adj, radj, source, target, set(), set())
    if first is None:
        return []
    accepted = [(first[0], first[1])]
    candidates = []
    seen = {tuple(first[1])}
    while len(accepted) < k:
        _, prev = accepted[-1]
        root_cost = 0
        for i in range(len(prev) - 1):
            spur = prev[i]
            root = prev[: i + 1]
            banned_first = {p[i + 1] for _, p in accepted if len(p) > i + 1 and p[: i + 1] == root}
            res = _lexmin_shortest(adj, radj, spur, target, set(root[:-1]), banned_first)
            if res is not None:
                full = tuple(root[:-1]) + tuple(res[1])
                if full not in seen:
                    seen.add(full)
                    heapq.heappush(candidates, (root_cost + res[0], full))
            root_cost += adj[spur][prev[i + 1]]
        if not candidates:
            break
        c, p = heapq.heappop(candidates)
        accepted.append((c, list(p)))
    return accepted
