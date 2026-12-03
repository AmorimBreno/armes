import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
const py = String.raw`
import os, sys, tempfile, unittest
sys.path.insert(0, os.getcwd())
from kvfile import parse, serialize, Store, FormatError, CorruptFile

def esc(s): return s.replace("\\", "\\\\").replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t")
def unesc(s):
    out = []; i = 0
    while i < len(s):
        c = s[i]
        if c == "\\":
            out.append({"\\": "\\", "n": "\n", "r": "\r", "t": "\t"}[s[i+1]]); i += 2
        else:
            out.append(c); i += 1
    return "".join(out)
def build(d, crlf=False):
    body = "".join(esc(k) + "\t" + esc(v) + ("\r\n" if crlf else "\n") for k, v in d.items())
    return ("#kv1 records=%d bytes=%d\n" % (len(d), len(body.encode("utf-8")))).encode() + body.encode("utf-8")
def ref_parse(b):
    head, body = b.decode("utf-8").split("\n", 1)
    d = {}
    for line in body.split("\n"):
        if line:
            k, v = line.split("\t", 1); d[unesc(k)] = unesc(v)
    return d

TRICKY = [
    "C:\\new\\table\\report.txt", "\\n", "\\\\", "abc\\", "\\t\\r", "a\u2028b", "a\u2029b", "x\x85y", "\x0b\x0c\x1c\x1d\x1e", "\u2028", "\x85",
    "  padded  ", "\u3000x\u3000", "\xa0nb\xa0", "\t", "\r\n", "line1\nline2\r\nline3", "", " ", "日本語", "😀 emoji 👨‍👩‍👧", "e\u0301", "\u00e9",
    "ß", "İ", "\ufeffbom", "\x00nul", "tab\there", "back\\slash\\n", "\\u2028", "ok\u2028\\n\u2028",
]
class T(unittest.TestCase):
    def test_roundtrip_each_value(self):
        for i, v in enumerate(TRICKY):
            for key in (f"k{i}", v, "", "  " + v):
                d = {key: v, "z": "last"}
                data = serialize(d)
                self.assertEqual(data, build(d), repr((key, v)))
                self.assertEqual(parse(data), d, repr((key, v)))
                self.assertEqual(list(parse(data)), list(d))
    def test_all_together(self):
        d = {("k%d" % i) + t: t for i, t in enumerate(TRICKY)}
        d[""] = ""
        self.assertEqual(parse(serialize(d)), d)
        self.assertEqual(parse(build(d)), d)
        self.assertEqual(ref_parse(serialize(d)), d)
    def test_external_file_accents(self):
        d = {"cidade": "São José dos Pinhais", "nome": "João", "emoji": "😀", "cjk": "日本"}
        b = build(d)
        self.assertEqual(parse(b), d)
        with tempfile.TemporaryDirectory() as t:
            p = os.path.join(t, "f.kv"); open(p, "wb").write(b)
            self.assertEqual(dict(Store.load(p).items()), d)
    def test_crlf(self):
        d = {"a": "1\u2028", "b": "x ", "c": "é"}
        self.assertEqual(parse(build(d, crlf=True)), d)
    def test_empty_and_blank_lines(self):
        self.assertEqual(serialize({}), b"#kv1 records=0 bytes=0\n")
        self.assertEqual(parse(b"#kv1 records=0 bytes=0\n"), {})
        body = b"a\t1\n\nb\t2\n"
        self.assertEqual(parse(b"#kv1 records=2 bytes=%d\n" % len(body) + body), {"a": "1", "b": "2"})
        self.assertEqual(parse(build({"": ""})), {"": ""})
    def test_duplicates(self):
        body = "a\t1\nb\t2\na\t3\n".encode()
        r = parse(b"#kv1 records=3 bytes=%d\n" % len(body) + body)
        self.assertEqual(r, {"a": "3", "b": "2"}); self.assertEqual(list(r), ["a", "b"])
    def test_malformed(self):
        def hdr(body, n=None, m=None):
            return ("#kv1 records=%d bytes=%d\n" % (1 if n is None else n, len(body) if m is None else m)).encode() + body
        bad = [b"", b"#kv1 records=0 bytes=0", b"#kv2 records=0 bytes=0\n", b"#kv1 records=1 bytes=x\n",
               hdr(b"a\tb\\x\n"), hdr(b"a\tb\\\n"), hdr(b"a\\\tb\n"), hdr(b"ab\n"), hdr(b"a\tb\n", n=2), hdr(b"a\tb\n", n=0),
               hdr(b"a\tb\n", m=3), hdr(b"a\tb\n", m=5), hdr("a\t\u00e9\n".encode(), m=len("a\t\u00e9\n")), hdr(b"a\t\xff\n")]
        for b in bad:
            with self.assertRaises(FormatError, msg=repr(b)):
                parse(b)
    def test_store_file(self):
        with tempfile.TemporaryDirectory() as t:
            p = os.path.join(t, "s.kv")
            s = Store(p)
            for i, v in enumerate(TRICKY): s.set(v, v[::-1] + str(i))
            s.set("", "")
            s.save()
            self.assertEqual(open(p, "rb").read(), build(dict(s.items())))
            s2 = Store.load(p)
            self.assertEqual(s2.items(), s.items())
            open(p, "ab").write(b"x")
            with self.assertRaises(CorruptFile): Store.load(p)
unittest.main(argv=["x"], verbosity=0)
`;
const t = spawnSync("python3", ["-m", "unittest", "discover", "-s", "tests", "-t", "."], { encoding: "utf8", timeout: 20000 });
if (t.status !== 0) fail("testes visíveis falham");
const r = spawnSync("python3", ["-c", py], { encoding: "utf8", timeout: 20000 });
if (r.status !== 0) fail("verificador: " + ((r.stderr || "") + (r.stdout || "")).split("\n").filter((l) => /^(FAIL|ERROR|AssertionError|\w*Error)/.test(l)).slice(0, 4).join(" | ").slice(0, 400));
