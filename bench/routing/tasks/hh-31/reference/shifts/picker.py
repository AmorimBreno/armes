"""Shift picker: max-weight chain with gap, group-alternation and size limit."""


def pick_shifts(jobs, k, gap):
    if k < 0 or gap < 0:
        raise ValueError("bad k/gap")
    for s, e, _w, _g in jobs:
        if s >= e:
            raise ValueError("bad job")
    n = len(jobs)
    if n == 0 or k == 0:
        return 0, []
    order = sorted(range(n), key=lambda i: (jobs[i][0], jobs[i][1], i))
    # succ[p]: positions (in `order`) that may directly follow order[p]
    succ = []
    for p in range(n):
        i = order[p]
        e, g = jobs[i][1], jobs[i][3]
        succ.append([q for q in range(p + 1, n)
                     if jobs[order[q]][0] >= e + gap and jobs[order[q]][3] != g])
    # f[m][p]: best total of a chain starting at order[p] with at most m jobs
    f = [[0] * n for _ in range(k + 1)]
    for m in range(1, k + 1):
        prev = f[m - 1]
        cur = f[m]
        for p in range(n - 1, -1, -1):
            tail = 0
            if m > 1:
                for q in succ[p]:
                    if prev[q] > tail:
                        tail = prev[q]
            cur[p] = jobs[order[p]][2] + tail
    best = max(0, max(f[k]))
    if best == 0:
        return 0, []
    result = []
    target, m = best, k
    cands = range(n)
    while True:
        pick = None
        for p in cands:
            if f[m][p] == target and (pick is None or order[p] < order[pick]):
                pick = p
        result.append(order[pick])
        target -= jobs[order[pick]][2]
        m -= 1
        if target == 0 or m == 0:
            break
        cands = succ[pick]
    return best, result
