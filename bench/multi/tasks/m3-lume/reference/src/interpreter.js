// Camada 3: avalia a AST.
import { parse } from './parser.js';
import { RuntimeError, LumeError } from './errors.js';
import { createBuiltins } from './builtins.js';
import { LumeFunction, Builtin, isMap, isCallable, truthy, equals, typeName, formatValue } from './values.js';

class Env {
  constructor(parent = null) { this.vars = new Map(); this.parent = parent; }
  declare(name, value, line) {
    if (this.vars.has(name)) throw new RuntimeError(`variável já declarada: ${name}`, line);
    this.vars.set(name, value);
  }
  find(name) {
    for (let e = this; e; e = e.parent) if (e.vars.has(name)) return e;
    return null;
  }
}

class ReturnSignal { constructor(value) { this.value = value; } }
const BREAK = Symbol('break'), CONTINUE = Symbol('continue');

const isInt = v => typeof v === 'number' && Number.isInteger(v);

export function evaluate(ast, { print, maxSteps = 1_000_000, maxDepth = 200 } = {}) {
  const output = [];
  const root = new Env();
  for (const [k, v] of createBuiltins()) root.vars.set(k, v);
  const globals = new Env(root);
  let steps = 0, depth = 0;

  const err = (msg, node) => new RuntimeError(msg, node ? node.line : 0);
  const ctx = {
    print: line => { output.push(line); if (print) print(line); },
    call: null,
  };

  function callFunction(f, args, node) {
    if (f instanceof Builtin) {
      try {
        const r = f.fn(args, ctx);
        return r === undefined ? null : r;
      } catch (e) {
        if (e instanceof RuntimeError && !e.line) e.line = node.line;
        throw e;
      }
    }
    if (!(f instanceof LumeFunction)) throw err(`não é função: ${typeName(f)}`, node);
    if (args.length > f.params.length) throw err(`argumentos demais para ${f.name ?? 'função anônima'}`, node);
    if (depth + 1 > maxDepth) throw err('pilha excedida', node);
    const env = new Env(f.env);
    f.params.forEach((p, i) => env.vars.set(p, i < args.length ? args[i] : null));
    depth++;
    try {
      for (const s of f.body.body) exec(s, env);
      return null;
    } catch (e) {
      if (e instanceof ReturnSignal) return e.value;
      throw e;
    } finally { depth--; }
  }
  ctx.call = (f, args) => callFunction(f, args, ctx.currentNode);

  function execBlock(block, env) { for (const s of block.body) exec(s, env); }

  const tick = s => { if (++steps > maxSteps) throw err('limite de passos excedido', s); };

  function exec(s, env) {
    tick(s);
    switch (s.type) {
      case 'Let': env.declare(s.name, s.init ? evalExpr(s.init, env) : null, s.line); return null;
      case 'FnDecl': env.declare(s.name, new LumeFunction(s.name, s.params, s.body, env), s.line); return null;
      case 'ExprStmt': return evalExpr(s.expr, env);
      case 'Block': execBlock(s, new Env(env)); return null;
      case 'If':
        if (truthy(evalExpr(s.test, env))) execBlock(s.then, new Env(env));
        else if (s.else) exec(s.else, env);
        return null;
      case 'While':
        while (truthy(evalExpr(s.test, env))) {
          tick(s);
          try { execBlock(s.body, new Env(env)); } catch (e) {
            if (e === BREAK) break;
            if (e === CONTINUE) continue;
            throw e;
          }
        }
        return null;
      case 'For': {
        const it = evalExpr(s.iter, env);
        let items;
        if (Array.isArray(it)) items = [...it];
        else if (typeof it === 'string') items = [...it];
        else if (isMap(it)) items = [...it.keys()];
        else throw err(`não é iterável: ${typeName(it)}`, s);
        for (const item of items) {
          tick(s);
          const iterEnv = new Env(env);
          iterEnv.vars.set(s.name, item);
          try { execBlock(s.body, new Env(iterEnv)); } catch (e) {
            if (e === BREAK) break;
            if (e === CONTINUE) continue;
            throw e;
          }
        }
        return null;
      }
      case 'Return': throw new ReturnSignal(s.value ? evalExpr(s.value, env) : null);
      case 'Break': throw BREAK;
      case 'Continue': throw CONTINUE;
      default: throw err(`comando desconhecido: ${s.type}`, s);
    }
  }

  function arith(op, a, b, node) {
    const bothNum = typeof a === 'number' && typeof b === 'number';
    switch (op) {
      case '+':
        if (bothNum) return a + b;
        if (typeof a === 'string' || typeof b === 'string') return formatValue(a) + formatValue(b);
        if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
        throw err('operandos inválidos para +', node);
      case '*':
        if (bothNum) return a * b;
        if ((typeof a === 'string' || Array.isArray(a)) && isInt(b)) {
          if (b < 0) throw err('repetição negativa', node);
          if (typeof a === 'string') return a.repeat(b);
          const out = [];
          for (let i = 0; i < b; i++) out.push(...a);
          return out;
        }
        throw err('operandos inválidos para *', node);
      case '-': case '/': case '%': case '**':
        if (!bothNum) throw err(`operandos inválidos para ${op}`, node);
        if (op === '-') return a - b;
        if (op === '**') return a ** b;
        if (b === 0) throw err('divisão por zero', node);
        if (op === '/') return a / b;
        return a - b * Math.floor(a / b);
      case '<': case '<=': case '>': case '>=': {
        const ok = bothNum || (typeof a === 'string' && typeof b === 'string');
        if (!ok) throw err('comparação inválida', node);
        return op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : a >= b;
      }
      case '==': return equals(a, b);
      case '!=': return !equals(a, b);
      case '..': {
        if (!isInt(a) || !isInt(b)) throw err('intervalo exige inteiros', node);
        const out = [];
        for (let i = a; i < b; i++) out.push(i);
        return out;
      }
    }
    throw err(`operador desconhecido: ${op}`, node);
  }

  function readIndex(obj, idx, node) {
    if (Array.isArray(obj) || typeof obj === 'string') {
      if (!isInt(idx)) throw err('índice inválido', node);
      const arr = typeof obj === 'string' ? [...obj] : obj;
      const i = idx < 0 ? arr.length + idx : idx;
      return i >= 0 && i < arr.length ? arr[i] : null;
    }
    if (isMap(obj)) {
      if (typeof idx !== 'string') throw err('chave de mapa deve ser string', node);
      return obj.has(idx) ? obj.get(idx) : null;
    }
    throw err(`não indexável: ${typeName(obj)}`, node);
  }

  function writeIndex(obj, idx, value, node) {
    if (Array.isArray(obj)) {
      if (!isInt(idx)) throw err('índice inválido', node);
      const i = idx < 0 ? obj.length + idx : idx;
      if (i < 0 || i >= obj.length) throw err('índice fora do intervalo', node);
      obj[i] = value;
      return;
    }
    if (isMap(obj)) {
      if (typeof idx !== 'string') throw err('chave de mapa deve ser string', node);
      obj.set(idx, value);
      return;
    }
    if (typeof obj === 'string') throw err('strings são imutáveis', node);
    throw err(`não indexável: ${typeName(obj)}`, node);
  }

  function evalExpr(e, env) {
    switch (e.type) {
      case 'Num': case 'Str': case 'Bool': return e.value;
      case 'Nil': return null;
      case 'Ident': {
        const where = env.find(e.name);
        if (!where) throw err(`variável não declarada: ${e.name}`, e);
        return where.vars.get(e.name);
      }
      case 'List': return e.items.map(x => evalExpr(x, env));
      case 'Map': {
        const m = new Map();
        for (const { key, value } of e.entries) {
          const k = evalExpr(key, env);
          if (typeof k !== 'string') throw err('chave de mapa deve ser string', key);
          m.set(k, evalExpr(value, env));
        }
        return m;
      }
      case 'Lambda': return new LumeFunction(null, e.params, e.body, env);
      case 'Unary': {
        const v = evalExpr(e.arg, env);
        if (e.op === 'not') return !truthy(v);
        if (typeof v !== 'number') throw err('operando inválido para -', e);
        return -v;
      }
      case 'Binary': return arith(e.op, evalExpr(e.left, env), evalExpr(e.right, env), e);
      case 'Logical': {
        const l = evalExpr(e.left, env);
        if (e.op === 'and') return truthy(l) ? evalExpr(e.right, env) : l;
        if (e.op === 'or') return truthy(l) ? l : evalExpr(e.right, env);
        return l !== null ? l : evalExpr(e.right, env);
      }
      case 'Cond': return truthy(evalExpr(e.test, env)) ? evalExpr(e.then, env) : evalExpr(e.else, env);
      case 'Call': {
        const f = evalExpr(e.callee, env);
        const args = e.args.map(a => evalExpr(a, env));
        if (!isCallable(f)) throw err(`não é função: ${typeName(f)}`, e);
        const saved = ctx.currentNode;
        ctx.currentNode = e;
        try { return callFunction(f, args, e); } finally { ctx.currentNode = saved; }
      }
      case 'Index': return readIndex(evalExpr(e.object, env), evalExpr(e.index, env), e);
      case 'Member': {
        const obj = evalExpr(e.object, env);
        if (!isMap(obj)) throw err(`acesso a membro em ${typeName(obj)}`, e);
        return obj.has(e.name) ? obj.get(e.name) : null;
      }
      case 'Assign': return assign(e, env);
    }
    throw err(`expressão desconhecida: ${e.type}`, e);
  }

  function assign(e, env) {
    const t = e.target;
    const combine = (old, v) => (e.op === '=' ? v : arith(e.op.slice(0, -1), old, v, e));
    if (t.type === 'Ident') {
      const where = env.find(t.name);
      if (!where) throw err(`variável não declarada: ${t.name}`, t);
      const v = combine(e.op === '=' ? null : where.vars.get(t.name), evalExpr(e.value, env));
      where.vars.set(t.name, v);
      return v;
    }
    if (t.type === 'Index') {
      const obj = evalExpr(t.object, env), idx = evalExpr(t.index, env);
      const old = e.op === '=' ? null : readIndex(obj, idx, e);
      const v = combine(old, evalExpr(e.value, env));
      writeIndex(obj, idx, v, e);
      return v;
    }
    const obj = evalExpr(t.object, env);
    if (!isMap(obj)) throw err(`acesso a membro em ${typeName(obj)}`, e);
    const old = e.op === '=' ? null : obj.has(t.name) ? obj.get(t.name) : null;
    const v = combine(old, evalExpr(e.value, env));
    obj.set(t.name, v);
    return v;
  }

  let value = null;
  try {
    for (const s of ast.body) value = s.type === 'ExprStmt' ? exec(s, globals) : (exec(s, globals), null);
  } catch (e) {
    if (e instanceof LumeError) { e.output = output; throw e; }
    if (e instanceof RangeError) throw Object.assign(new RuntimeError('pilha excedida', 0), { output });
    throw e;
  }
  return { output, value };
}

export function run(source, options = {}) {
  return evaluate(parse(source), options);
}
