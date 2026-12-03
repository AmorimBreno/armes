"""Shift picker."""


def pick_shifts(jobs, k, gap):
    # Placeholder: greedy by weight. Replace with the real selection.
    if k < 0 or gap < 0:
        raise ValueError("bad k/gap")
    chosen = []
    for i in sorted(range(len(jobs)), key=lambda i: -jobs[i][2]):
        s, e, w, g = jobs[i]
        if s >= e:
            raise ValueError("bad job")
        if w <= 0 or len(chosen) >= k:
            continue
        if all(e + gap <= jobs[c][0] or jobs[c][1] + gap <= s for c in chosen):
            chosen.append(i)
    chosen.sort(key=lambda i: jobs[i][0])
    return sum(jobs[i][2] for i in chosen), chosen
