def build_graph(edges):
    adj = {}
    radj = {}
    for u, v, w in edges:
        if not isinstance(w, int) or isinstance(w, bool) or w < 0:
            raise ValueError(f"peso invalido: {w!r}")
        for n in (u, v):
            adj.setdefault(n, {})
            radj.setdefault(n, {})
        if u == v:
            continue
        if v not in adj[u] or w < adj[u][v]:
            adj[u][v] = w
            radj[v][u] = w
    return adj, radj
