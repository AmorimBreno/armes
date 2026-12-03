import json
import sys

from .store import Store


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 2 or argv[0] != "export":
        print("uso: python -m kvfile.cli export <arquivo>", file=sys.stderr)
        return 2
    print(json.dumps(dict(Store.load(argv[1]).items()), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
