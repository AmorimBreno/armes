import argparse
import json
import sys

from app.processor import process


def main(argv=None):
    ap = argparse.ArgumentParser(prog="textkit")
    ap.add_argument("path")
    ap.add_argument("--max-chars", type=int, default=None)
    args = ap.parse_args(argv)
    with open(args.path, encoding="utf-8") as f:
        text = f.read()
    opts = {}
    if args.max_chars is not None:
        opts["max_chars"] = args.max_chars
    res = process(text, opts)
    sys.stdout.write(res["html"] + "\n")
    sys.stdout.write(json.dumps(res["meta"], ensure_ascii=False, sort_keys=True) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
