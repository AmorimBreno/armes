import ast, importlib.util, json, random, sys
cwd, legacy_path = sys.argv[1], sys.argv[2]
sys.path.insert(0, cwd)
spec = importlib.util.spec_from_file_location("legacy_processor", legacy_path)
legacy = importlib.util.module_from_spec(spec); spec.loader.exec_module(legacy)
from app import registry
from app.processor import process

def fail(m):
    print(m); sys.exit(1)

STEPS = ["normalize", "protect_code", "redact", "headings", "emphasis", "links", "autolink", "abbrev", "typography", "paragraphs", "restore_code", "stats", "truncate"]
if registry.ordered() != [(n, 100 * (i + 1)) for i, n in enumerate(STEPS)]:
    fail("registry.ordered() incorreto: %r" % (registry.ordered(),))
for n in STEPS:
    if not callable(registry.get(n)): fail("registry.get(%r) não é callable" % n)
try:
    _r = registry.get("nope")
    if _r is not None: fail("get de nome inexistente deve devolver None ou levantar KeyError")
except KeyError:
    pass
try:
    registry.register("stats", lambda c: None, order=1); fail("registro duplicado deveria levantar ValueError")
except ValueError:
    pass

FR = ["# Título {n}", "## Seção {n}", "### Ação & Reação", "#### nada", "Olá **mundo** e *itálico* e __negrito__ e _it_.", "Contato: Ana.Silva@Exemplo.com, bob@x.org e ANA.SILVA@exemplo.com.", "CPF 123.456.789-09 e fone (11) 91234-5678, 21 3456-7890.",
      "Veja https://exemplo.com/a--b, ou (https://x.org/p?q=1). Também http://a.b/c!", "[site](https://x.org) e [outro](http://y.com/z) https://x.org", "Use `código <b>` e `a--b` aqui; `x` `y`.",
      "O TCC usa a API da API. TCC de novo.", 'Ele disse "oi -- tudo bem..." e don\'t --- sim', "linha com tab\taqui   ", "linha1\r\nlinha2\rlinha3", "<b>já html</b> & <a href=\"https://z.com\">z</a>", "", "   ", "* * *", "a__b__c e snake_case_name", "2 * 3 * 4", "# ", "#semespaço", "[quebrado](ftp://x)", "texto final sem pontuação", "ação ÇÃO ñandú naïve", "\x000\x00", "____", "**", "`", "``vazio``", "\n\n\n\n", "# Título 1", "## Título 1"]
def gen_text(R):
    n = R.randint(0, 9)
    parts = []
    for _ in range(n):
        f = R.choice(FR).replace("{n}", str(R.randint(1, 3)))
        parts.append(f + R.choice(["\n", "\n\n", "\n\n\n", " ", "\r\n"]))
    return "".join(parts)
def gen_opts(R):
    o = {}
    if R.random() < 0.25: o["only"] = R.sample(STEPS + ["zzz"], R.randint(0, 8))
    if R.random() < 0.35: o["disable"] = R.sample(STEPS + ["zzz"], R.randint(0, 4))
    if R.random() < 0.2: o["redact_mask"] = R.choice(["#", "x", "•", "*", "**"])
    if R.random() < 0.15: o["abbrev"] = R.choice([{"CPF": "Cadastro de Pessoa Física"}, {}, {"API": "A", "TCC": "T", "Ação": "X"}])
    if R.random() < 0.35: o["max_chars"] = R.choice([None, 0, 1, 5, 17, 40, 77, 120, 400, 5000])
    return o
def run(fn, t, o):
    try:
        return ("ok", fn(t, json.loads(json.dumps(o))))
    except Exception as e:
        return ("err", type(e).__name__)
R = random.Random(20240607)
cases = [("", {}), ("   \n", {}), ("a", {"max_chars": 0})]
for _ in range(420): cases.append((gen_text(R), gen_opts(R)))
for i, (t, o) in enumerate(cases):
    a, b = run(legacy.process, t, o), run(process, t, o)
    if a != b:
        fail("caso %d divergiu\nentrada=%r\nopções=%r\nlegado=%r\nnovo=%r" % (i, t, o, a, b))
# plugins extras
def up(ctx): ctx.text = ctx.text.upper()
def mark(ctx): ctx.meta.setdefault("marks", []).append(ctx.text[:6])
r = process("# oi\n\nhttps://x.org", extra_plugins=[("up", up, 750)])
if r["meta"]["steps"].index("up") != r["meta"]["steps"].index("autolink") + 1: fail("extra plugin na posição errada: %r" % r["meta"]["steps"])
if '<A HREF="HTTPS://X.ORG">' not in r["html"]: fail("extra plugin não atuou no ponto certo: %r" % r["html"])
r = process("oi", {"only": ["paragraphs", "mark"]}, extra_plugins=[("mark", mark, 50), ("up", up, 60)])
if r["meta"]["steps"] != ["mark", "paragraphs"] or r["meta"].get("marks") != ["oi"]: fail("only com extra: %r" % r["meta"])
r = process("oi", {"disable": ["up"]}, extra_plugins=[("up", up, 60)])
if "up" in r["meta"]["steps"] or "OI" in r["html"]: fail("disable com extra")
if process("oi")["meta"]["steps"] != STEPS: fail("extra plugin vazou para chamada seguinte")
if "up" in dict(registry.ordered()): fail("extra plugin vazou para o registro global")
registry.register("global_up", up, order=1050)
try:
    if "<P>OI</P>" not in process("oi")["html"]: fail("plugin global não rodou")
finally:
    registry.unregister("global_up")
if process("oi")["meta"]["steps"] != STEPS: fail("unregister não removeu")
try: registry.unregister("global_up")  # idempotência não exigida pelo enunciado
except KeyError: pass
# estado não compartilhado entre chamadas
a = process("# A\n\n# A\n\n`x`")["html"]; b = process("# A\n\n# A\n\n`x`")["html"]
if a != b or 'id="a-2"' not in a: fail("estado vazando entre chamadas: %r %r" % (a, b))
# processor.py só orquestra
src = open(cwd + "/app/processor.py").read()
tree = ast.parse(src)
for node in ast.walk(tree):
    if isinstance(node, (ast.Import, ast.ImportFrom)):
        mods = [x.name for x in node.names] + ([node.module] if isinstance(node, ast.ImportFrom) and node.module else [])
        if any(m == "re" or m.startswith("re.") for m in mods): fail("processor.py não pode importar re")
if len([l for l in src.splitlines()]) >= 60: fail("processor.py deve ter menos de 60 linhas")
print("OK")
