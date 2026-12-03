import argparse

from etl.pipeline import run


def main(argv=None):
    ap = argparse.ArgumentParser(prog="etl")
    ap.add_argument("input")
    ap.add_argument("workdir")
    args = ap.parse_args(argv)
    s = run(args.input, args.workdir)
    print("ok=%d rejected=%d duplicates=%d" % (s["ok"], s["rejected"], s["duplicates"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
