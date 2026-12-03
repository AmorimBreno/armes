import datetime, json, os, random, re, subprocess, sys, tempfile
cwd, here = sys.argv[1], sys.argv[2]
def fail(m):
    print(m); sys.exit(1)
def dumps(o): return json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
def model(lines):
    res, rej, seen = [], [], set()
    c = {"total_lines": 0, "ok": 0, "rejected": 0, "duplicates": 0, "amount_cents_total": 0, "by_category": {}}
    for i, line in enumerate(lines):
        c["total_lines"] += 1
        reason = None
        try:
            o = json.loads(line)
            if not isinstance(o, dict): raise ValueError
        except ValueError:
            reason = "bad_json"; o = {}
        if not reason:
            for f in ("id", "category", "amount", "ts"):
                v = o.get(f)
                if not isinstance(v, str) or not v.strip():
                    reason = "missing:" + f; break
        if not reason:
            a = o["amount"].strip()
            if not re.match(r"^-?\d+(\.\d{1,2})?$", a): reason = "bad_amount"
            elif float(a) < 0: reason = "negative_amount"
        if not reason:
            try:
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", o["ts"]): raise ValueError
                datetime.date.fromisoformat(o["ts"])
            except ValueError: reason = "bad_ts"
        if reason:
            c["rejected"] += 1; rej.append(dumps({"line": i + 1, "reason": reason})); continue
        a = o["amount"].strip(); whole, _, frac = a.partition(".")
        cents = int(whole) * 100 + int((frac + "00")[:2])
        rec = {"id": o["id"].strip(), "category": o["category"].strip().lower(), "amount_cents": cents, "ts": o["ts"]}
        if rec["id"] in seen: c["duplicates"] += 1; continue
        seen.add(rec["id"]); c["ok"] += 1; c["amount_cents_total"] += cents
        c["by_category"][rec["category"]] = c["by_category"].get(rec["category"], 0) + cents
        res.append(dumps(rec))
    return {"result.jsonl": "".join(r + "\n" for r in res), "rejected.jsonl": "".join(r + "\n" for r in rej), "summary.json": json.dumps(c, sort_keys=True, indent=2) + "\n"}, c
def gen(R, n):
    lines = []
    for i in range(n):
        k = R.random()
        base = {"id": "id%d" % R.randint(0, n * 2 // 3), "category": R.choice(["Food", " toys ", "BOOKS", "çafé", "x"]), "amount": R.choice(["10", "10.5", "0.05", "1234.99", "7.250", "-3", "-0.01", "abc", "1,5", " 2.5 ", "0", "-0"]), "ts": R.choice(["2024-01-02", "2024-02-29", "2023-02-29", "2024-13-01", "24-01-01", "2024-1-1"])}
        if k < 0.07: lines.append("not json {")
        elif k < 0.10: lines.append("")
        elif k < 0.13: lines.append("[1,2]")
        elif k < 0.2:
            del base[R.choice(list(base))]; lines.append(json.dumps(base))
        elif k < 0.23: base["id"] = "  "; lines.append(json.dumps(base))
        elif k < 0.26: base["amount"] = 5; lines.append(json.dumps(base))
        else: lines.append(json.dumps(base, ensure_ascii=R.random() < 0.5))
    return lines
def drive(inp, wd, crash, log):
    return subprocess.run([sys.executable, "-I", os.path.join(here, "drive.py"), cwd, inp, wd, str(crash), log], capture_output=True, text=True, timeout=30)
def outs(wd):
    d = {}
    for n in ("result.jsonl", "rejected.jsonl", "summary.json"):
        p = os.path.join(wd, "out", n)
        d[n] = open(p, encoding="utf-8", newline="").read() if os.path.exists(p) else None
    return d
R = random.Random(8675309)
for k in range(24):
    n = R.randint(1, 70) if k > 1 else (0 if k == 0 else 1)
    lines = gen(R, n)
    text = "\n".join(lines) + ("\n" if lines and R.random() < 0.8 else "")
    if n == 0: text = ""
    with tempfile.TemporaryDirectory() as tmp:
        inp = os.path.join(tmp, "in.jsonl")
        open(inp, "w", encoding="utf-8", newline="").write(text)
        exp_lines = text.split("\n")
        if exp_lines and exp_lines[-1] == "": exp_lines.pop()
        N = len(exp_lines)
        expected, c = model(exp_lines)
        ctx = "dataset %d (N=%d)" % (k, N)
        # execução limpa
        wd = os.path.join(tmp, "clean"); log = os.path.join(tmp, "clean.log")
        r = drive(inp, wd, 0, log)
        if r.returncode != 0: fail(ctx + ": execução limpa falhou: " + r.stderr[-300:])
        got = outs(wd)
        for name in expected:
            if got[name] != expected[name]: fail("%s: execução limpa, %s diferente do esperado\nobtido=%r\nesperado=%r" % (ctx, name, (got[name] or "")[:300], expected[name][:300]))
        if json.loads(r.stdout) != c: fail(ctx + ": resumo retornado difere")
        seq = [l.split() for l in open(log).read().splitlines()]
        want = [[p, str(i)] for i in range(N) for p in ("read", "transform", "load", "post_load", "commit")] + [["finalize", str(N)], ["done", str(N)]]
        if seq != want: fail(ctx + ": pontos de injeção chamados fora do contrato (primeiros: %r)" % (seq[:7],))
        total = len(want)
        # execuções com quedas
        ks = [R.randint(1, total) for _ in range(R.randint(1, 3))]
        if k % 5 == 0: ks = [R.randint(1, total), 1]
        wd2 = os.path.join(tmp, "crash"); log2 = os.path.join(tmp, "crash.log")
        for ck in ks:
            r = drive(inp, wd2, ck, log2)
            if r.returncode not in (0, 137): fail(ctx + ": queda gerou erro inesperado: " + r.stderr[-400:])
            lastp = open(log2).read().splitlines()[-1].split()[0] if os.path.exists(log2) and r.returncode == 137 else None
            for name in ("result.jsonl", "rejected.jsonl"):
                p = os.path.join(wd2, "out", name)
                if lastp in ("load", "post_load") and os.path.exists(p) and R.random() < 0.6:
                    with open(p, "ab") as f: f.write(b'{"id":"zz","cat' if name == "result.jsonl" else b'{"line": 9')
        r = drive(inp, wd2, 0, log2)
        if r.returncode != 0: fail(ctx + ": retomada falhou (quedas em %r): %s" % (ks, r.stderr[-400:]))
        got = outs(wd2)
        for name in expected:
            if got[name] != expected[name]: fail("%s: após quedas em %r, %s diferente\nobtido=%r\nesperado=%r" % (ctx, ks, name, (got[name] or "")[-300:], expected[name][-300:]))
        if json.loads(r.stdout) != c: fail(ctx + ": resumo da retomada difere após quedas em %r" % (ks,))
        calls = [l.split() for l in open(log2).read().splitlines()]
        reads = sum(1 for p, _ in calls if p == "read")
        if reads > N + len(ks): fail("%s: %d leituras para %d linhas e %d quedas, a retomada deve reprocessar no máximo 1 registro por queda" % (ctx, reads, N, len(ks)))
        # reexecução depois de concluído
        n0 = len(calls)
        r = drive(inp, wd2, 0, log2)
        if r.returncode != 0 or json.loads(r.stdout) != c or outs(wd2) != expected: fail(ctx + ": reexecução após conclusão alterou algo")
        if any(p == "read" for p, _ in [l.split() for l in open(log2).read().splitlines()[n0:]]): fail(ctx + ": reexecução após conclusão reprocessou linhas")
print("OK")
