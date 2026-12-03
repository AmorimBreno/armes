import { spawnSync } from "node:child_process";
const py = `
import sys, json
sys.dont_write_bytecode = True
from bookstore.isbn import normalize_isbn
from bookstore.model import Book, book_to_dict, book_from_dict
from bookstore.validate import validate_book
from bookstore.storage import Library
from bookstore.cli import run

N = normalize_isbn
assert N("0-306-40615-2") == "9780306406157"
assert N("0306406152") == "9780306406157"
assert N("978-0-306-40615-7") == "9780306406157"
assert N(" 978 0306406157 ") == "9780306406157"
assert N("080442957X") == "9780804429573"
assert N("0-8044-2957-x") == "9780804429573"
assert N("9791032305690") == "9791032305690"
for bad in ["", "123", "0306406153", "9780306406158", "97803064061570", "030640615X", "abcdefghij", "9770306406150", "0306406152 1", "X306406152", "97803064061X7"]:
    try:
        N(bad)
    except ValueError:
        continue
    raise SystemExit("deveria falhar: %r" % bad)

b = Book(id=1, title="t", author="a")
assert b.isbn is None and book_to_dict(b)["isbn"] is None
assert validate_book(b) == []
assert validate_book(Book(1, "t", "a", "9780306406157")) == []
errs = validate_book(Book(1, "t", "a", "123"))
assert len(errs) == 1 and "isbn" in errs[0].lower(), errs
assert book_from_dict({"id": 1, "title": "t", "author": "a"}).isbn is None

lib = Library()
x = lib.add("A", "B", "0-306-40615-2")
assert x.isbn == "9780306406157"
y = lib.add("C", "D")
assert y.isbn is None
for dup in ["9780306406157", "0306406152", "978-0-306-40615-7"]:
    try:
        lib.add("E", "F", dup)
    except ValueError as e:
        assert "duplicate" in str(e).lower(), e
    else:
        raise SystemExit("duplicado aceito: " + dup)
assert len(lib.books) == 2 and lib.next_id == 3
try:
    lib.add("E", "F", "123")
except ValueError:
    pass
else:
    raise SystemExit("isbn invalido aceito")
assert len(lib.books) == 2

again = Library.loads(lib.dumps())
assert again.books == lib.books and again.next_id == 3
legacy = json.dumps({"next_id": 2, "books": [{"id": 1, "title": "Velho", "author": "Autor"}]})
l = Library.loads(legacy)
assert l.books[0].isbn is None
try:
    Library.loads(json.dumps({"next_id": 2, "books": [{"id": 1, "title": "t", "author": "a", "isbn": "123"}]}))
except ValueError:
    pass
else:
    raise SystemExit("carregou isbn invalido")

out, st = run(["add", "Livro Um", "Ana", "--isbn", "0-306-40615-2"])
assert out == "added 1"
out, st = run(["add", "Livro Dois", "Beto"], st)
out, st = run(["list"], st)
assert out == "1: Livro Um - Ana [9780306406157]\\n2: Livro Dois - Beto", repr(out)
for q in ["0306406152", "978-0-306-40615-7", "9780306406157"]:
    o, _ = run(["find", "--isbn", q], st)
    assert o == "1: Livro Um (Ana)", (q, o)
o, _ = run(["find", "--isbn", "080442957X"], st)
assert o == "not found"
try:
    run(["add", "X", "Y", "--isbn", "0306406153"], st)
except ValueError:
    pass
else:
    raise SystemExit("cli aceitou isbn invalido")
try:
    run(["add", "X", "Y", "--isbn", "0306406152"], st)
except ValueError as e:
    assert "duplicate" in str(e).lower()
else:
    raise SystemExit("cli aceitou duplicado")
`;
const r = spawnSync("python3", ["-c", py], { encoding: "utf8" });
if (r.status !== 0) { console.log((r.stderr || r.stdout).trim().split("\n").slice(-2).join(" ")); process.exit(1); }
const t = spawnSync("python3", ["-B", "-m", "unittest", "discover", "-s", "tests"], { encoding: "utf8", env: { ...process.env, PYTHONPATH: process.cwd() }, timeout: 15000 });
if (t.status !== 0) { console.log("testes em tests/ falhando: " + (t.stderr || "").trim().split("\n").slice(-2).join(" ")); process.exit(1); }
