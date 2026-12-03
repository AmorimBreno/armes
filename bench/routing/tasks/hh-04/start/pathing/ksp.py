import heapq

from .graph import build_graph


def _dijkstra(adj, source, target):
    dist = {source: 0}
    prev = {}
    heap = [(0, source)]
    while heap:
        d, u = heapq.heappop(heap)
        if d > dist.get(u, float("inf")):
            continue
        if u == target:
            break
        for v, w in adj[u].items():
            nd = d + w
            if nd < dist.get(v, float("inf")):
                dist[v] = nd
                prev[v] = u
                heapq.heappush(heap, (nd, v))
    if target not in dist:
        return None
    path = [target]
    while path[-1] != source:
        path.append(prev[path[-1]])
    path.reverse()
    return dist[target], path


def k_shortest_paths(edges, source, target, k):
    adj, _radj = build_graph(edges)
    if k <= 0:
        return []
    if source == target:
        return [(0, [source])]
    if source not in adj or target not in adj:
        return []
    best = _dijkstra(adj, source, target)
    return [best] if best else []
