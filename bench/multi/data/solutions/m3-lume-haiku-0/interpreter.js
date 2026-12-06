// Camada 3: avalia a AST. Ver TASK.md, seção 4.
import { parse } from './parser.js';
import { RuntimeError, LumeError } from './errors.js';
import { LumeFunction, Builtin, formatValue, lumeEq, typeOf, isTruthy } from './values.js';
import { makeBuiltins } from './builtins.js';

const BREAK = { kind: 'break' };
const CONTINUE = { kind: 'continue' };

class Env {
  constructor(parent = null) {
    this.vars = new Map();
    this.parent = parent;
  }

  find(name) {
    for (let e = this; e; e = e.parent) if (e.vars.has(name)) return e;
    return null;
  }

  define(name, value, line) {
    if (this.vars.has(name)) throw new RuntimeError(`variável já declarada: ${name}`, line);
    this.vars.set(name, value);
  }

  get(name, line) {
    const e = this.find(name);
    if (!e) throw new RuntimeError(`variável não declarada: ${name}`, line);
    return e.vars.get(name);
  }

  assign(name, value, line) {
    const e = this.find(name);
    if (!e) throw new RuntimeError(`variável não declarada: ${name}`, line);
    e.vars.set(name, value);
    return value;
  }
}

const builtinEnv = new Env(null);
for (const [name, b] of makeBuiltins()) builtinEnv.vars.set(name, b);

const isInt = v => typeof v === 'number' && Number.isInteger(v);

function binop(op, a, b, line) {
  const bad = () => new RuntimeError(`operandos inválidos para ${op}: ${typeOf(a)} e ${typeOf(b)}`, line);
  const bothNum = typeof a === 'number' && typeof b === 'number';
  switch (op) {
    case '+':
      if (bothNum) return a + b;
      if (typeof a === 'string' || typeof b === 'string') return formatValue(a) + formatValue(b);
      if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
      throw bad();
    case '-':
      if (!bothNum) throw bad();
      return a - b;
    case '*':
      if (bothNum) return a * b;
      if (typeof a === 'string' || Array.isArray(a)) {
        if (!isInt(b) || b < 0) throw new RuntimeError('repetição inválida', line);
        if (typeof a === 'string') return a.repeat(b);
        const out = [];
        for (let k = 0; k < b; k++) out.push(...a);
        return out;
      }
      throw bad();
    case '/':
      if (!bothNum) throw bad();
      if (b === 0) throw new RuntimeError('divisão por zero', line);
      return a / b;
    case '%': {
      if (!bothNum) throw bad();
      if (b === 0) throw new RuntimeError('divisão por zero', line);
      let r = a % b;
      if (r !== 0 && (r < 0) !== (b < 0)) r += b;
      return r;
    }
    case '**':
      if (!bothNum) throw bad();
      return a ** b;
    case '<':
    case '<=':
    case '>':
    case '>=': {
      const ok = bothNum || (typeof a === 'string' && typeof b === 'string');
      if (!ok) throw bad();
      if (op === '<') return a < b;
      if (op === '<=') return a <= b;
      if (op === '>') return a > b;
      return a >= b;
    }
    case '==': return lumeEq(a, b);
    case '!=': return !lumeEq(a, b);
    case '..': {
      if (!isInt(a) || !isInt(b)) throw bad();
      const out = [];
      for (let i = a; i < b; i++) out.push(i);
      return out;
    }
    default:
      throw new RuntimeError(`operador desconhecido: ${op}`, line);
  }
}

function getIndex(obj, idx, line) {
  if (Array.isArray(obj) || typeof obj === 'string') {
    if (!isInt(idx)) throw new RuntimeError('índice deve ser inteiro', line);
    const items = typeof obj === 'string' ? Array.from(obj) : obj;
    const i = idx < 0 ? items.length + idx : idx;
    if (i < 0 || i >= items.length) return null;
    return items[i];
  }
  if (obj instanceof Map) {
    if (typeof idx !== 'string') throw new RuntimeError('chave de mapa deve ser string', line);
    return obj.has(idx) ? obj.get(idx) : null;
  }
  throw new RuntimeError(`não é indexável: ${typeOf(obj)}`, line);
}

function setIndex(obj, idx, value, line) {
  if (typeof obj === 'string') throw new RuntimeError('strings são imutáveis', line);
  if (Array.isArray(obj)) {
    if (!isInt(idx)) throw new RuntimeError('índice deve ser inteiro', line);
    const i = idx < 0 ? obj.length + idx : idx;
    if (i < 0 || i >= obj.length) throw new RuntimeError('índice fora do intervalo', line);
    obj[i] = value;
    return;
  }
  if (obj instanceof Map) {
    if (typeof idx !== 'string') throw new RuntimeError('chave de mapa deve ser string', line);
    obj.set(idx, value);
    return;
  }
  throw new RuntimeError(`não é indexável: ${typeOf(obj)}`, line);
}

function getMember(obj, name, line) {
  if (!(obj instanceof Map)) throw new RuntimeError(`acesso a membro em ${typeOf(obj)}`, line);
  return obj.has(name) ? obj.get(name) : null;
}

function setMember(obj, name, value, line) {
  if (!(obj instanceof Map)) throw new RuntimeError(`acesso a membro em ${typeOf(obj)}`, line);
  obj.set(name, value);
}

class Interp {
  constructor(options) {
    this.printCb = options.print;
    this.output = [];
    this.maxSteps = options.maxSteps ?? 1000000;
    this.maxDepth = options.maxDepth ?? 200;
    this.steps = 0;
    this.depth = 0;
  }

  tick(line) {
    if (++this.steps > this.maxSteps) throw new RuntimeError('limite de passos excedido', line);
  }

  emit(text) {
    this.output.push(text);
    if (this.printCb) this.printCb(text);
  }

  // Executa um comando. Devolve null ou um sinal (break/continue/return).
  exec(s, env) {
    this.tick(s.line);
    switch (s.type) {
      case 'Let':
        env.define(s.name, s.init ? this.evalExpr(s.init, env) : null, s.line);
        return null;
      case 'FnDecl':
        env.define(s.name, new LumeFunction(s.name, s.params, s.body, env), s.line);
        return null;
      case 'If':
        if (isTruthy(this.evalExpr(s.test, env))) return this.execBlock(s.then, env);
        if (s.else) return s.else.type === 'If' ? this.exec(s.else, env) : this.execBlock(s.else, env);
        return null;
      case 'While':
        for (;;) {
          if (!isTruthy(this.evalExpr(s.test, env))) return null;
          this.tick(s.line);
          const sig = this.execBlock(s.body, env);
          if (sig === BREAK) return null;
          if (sig && sig !== CONTINUE) return sig;
        }
      case 'For': {
        const items = this.iterItems(this.evalExpr(s.iter, env), s.line);
        for (const item of items) {
          this.tick(s.line);
          const ienv = new Env(env);
          ienv.define(s.name, item, s.line);
          const sig = this.execBlock(s.body, ienv);
          if (sig === BREAK) return null;
          if (sig && sig !== CONTINUE) return sig;
        }
        return null;
      }
      case 'Return':
        return { kind: 'return', value: s.value ? this.evalExpr(s.value, env) : null };
      case 'Break':
        return BREAK;
      case 'Continue':
        return CONTINUE;
      case 'Block':
        return this.execBlock(s, env);
      case 'ExprStmt':
        this.evalExpr(s.expr, env);
        return null;
      default:
        throw new RuntimeError(`comando desconhecido: ${s.type}`, s.line);
    }
  }

  iterItems(v, line) {
    if (Array.isArray(v)) return v.slice();
    if (typeof v === 'string') return Array.from(v);
    if (v instanceof Map) return [...v.keys()];
    throw new RuntimeError(`não é iterável: ${typeOf(v)}`, line);
  }

  execBlock(block, env) {
    return this.execStatements(block.body, new Env(env));
  }

  execStatements(stmts, env) {
    for (const st of stmts) {
      const sig = this.exec(st, env);
      if (sig) return sig;
    }
    return null;
  }

  callValue(f, args, line) {
    if (f instanceof LumeFunction) return this.callFunction(f, args, line);
    if (f instanceof Builtin) {
      const ctx = {
        line,
        print: t => this.emit(t),
        call: (g, a) => this.callValue(g, a, line),
        fail: msg => new RuntimeError(msg, line),
      };
      return f.fn(args, ctx);
    }
    throw new RuntimeError(`não é função: ${typeOf(f)}`, line);
  }

  callFunction(fn, args, line) {
    if (args.length > fn.params.length) {
      throw new RuntimeError(`argumentos demais para ${fn.name ?? '<fn>'}`, line);
    }
    if (this.depth >= this.maxDepth) throw new RuntimeError('pilha excedida', line);
    const env = new Env(fn.closure);
    fn.params.forEach((p, i) => env.vars.set(p, i < args.length ? args[i] : null));
    this.depth++;
    try {
      const sig = this.execStatements(fn.body.body, env);
      return sig && sig.kind === 'return' ? sig.value : null;
    } catch (e) {
      if (e instanceof RangeError && /call stack/i.test(e.message)) {
        throw new RuntimeError('pilha excedida', line);
      }
      throw e;
    } finally {
      this.depth--;
    }
  }

  evalAssign(n, env) {
    const t = n.target;
    const compound = n.op !== '=';
    const op = n.op.slice(0, -1);
    if (t.type === 'Ident') {
      if (!compound) return env.assign(t.name, this.evalExpr(n.value, env), n.line);
      const cur = env.get(t.name, t.line);
      const v = binop(op, cur, this.evalExpr(n.value, env), n.line);
      return env.assign(t.name, v, n.line);
    }
    if (t.type === 'Index') {
      const obj = this.evalExpr(t.object, env);
      const idx = this.evalExpr(t.index, env);
      if (!compound) {
        const v = this.evalExpr(n.value, env);
        setIndex(obj, idx, v, n.line);
        return v;
      }
      const cur = getIndex(obj, idx, n.line);
      const v = binop(op, cur, this.evalExpr(n.value, env), n.line);
      setIndex(obj, idx, v, n.line);
      return v;
    }
    // Member
    const obj = this.evalExpr(t.object, env);
    if (!compound) {
      const v = this.evalExpr(n.value, env);
      setMember(obj, t.name, v, n.line);
      return v;
    }
    const cur = getMember(obj, t.name, n.line);
    const v = binop(op, cur, this.evalExpr(n.value, env), n.line);
    setMember(obj, t.name, v, n.line);
    return v;
  }

  evalExpr(n, env) {
    switch (n.type) {
      case 'Num':
      case 'Str':
      case 'Bool':
        return n.value;
      case 'Nil':
        return null;
      case 'Ident':
        return env.get(n.name, n.line);
      case 'List': {
        const arr = [];
        for (const it of n.items) arr.push(this.evalExpr(it, env));
        return arr;
      }
      case 'Map': {
        const m = new Map();
        for (const { key, value } of n.entries) {
          const k = key.type === 'Str' ? key.value : this.evalExpr(key, env);
          if (typeof k !== 'string') throw new RuntimeError('chave de mapa deve ser string', key.line);
          m.set(k, this.evalExpr(value, env));
        }
        return m;
      }
      case 'Lambda':
        return new LumeFunction(null, n.params, n.body, env);
      case 'Unary': {
        const v = this.evalExpr(n.arg, env);
        if (n.op === 'not') return !isTruthy(v);
        if (typeof v !== 'number') throw new RuntimeError(`operando inválido para -: ${typeOf(v)}`, n.line);
        return -v;
      }
      case 'Binary': {
        const l = this.evalExpr(n.left, env);
        const r = this.evalExpr(n.right, env);
        return binop(n.op, l, r, n.line);
      }
      case 'Logical': {
        const l = this.evalExpr(n.left, env);
        if (n.op === 'and') return isTruthy(l) ? this.evalExpr(n.right, env) : l;
        if (n.op === 'or') return isTruthy(l) ? l : this.evalExpr(n.right, env);
        return l !== null && l !== undefined ? l : this.evalExpr(n.right, env);
      }
      case 'Assign':
        return this.evalAssign(n, env);
      case 'Cond':
        return isTruthy(this.evalExpr(n.test, env))
          ? this.evalExpr(n.then, env)
          : this.evalExpr(n.else, env);
      case 'Call': {
        const f = this.evalExpr(n.callee, env);
        const args = [];
        for (const a of n.args) args.push(this.evalExpr(a, env));
        return this.callValue(f, args, n.line);
      }
      case 'Index': {
        const obj = this.evalExpr(n.object, env);
        const idx = this.evalExpr(n.index, env);
        return getIndex(obj, idx, n.line);
      }
      case 'Member':
        return getMember(this.evalExpr(n.object, env), n.name, n.line);
      default:
        throw new RuntimeError(`expressão desconhecida: ${n.type}`, n.line);
    }
  }
}

export function evaluate(ast, options = {}) {
  const it = new Interp(options);
  try {
    const globalEnv = new Env(builtinEnv);
    let value = null;
    for (const stmt of ast.body) {
      if (stmt.type === 'ExprStmt') {
        it.tick(stmt.line);
        value = it.evalExpr(stmt.expr, globalEnv);
      } else {
        value = null;
        it.exec(stmt, globalEnv);
      }
    }
    return { output: it.output, value };
  } catch (e) {
    if (e instanceof LumeError) e.output = it.output;
    throw e;
  }
}

export function run(source, options = {}) { return evaluate(parse(source), options); }
