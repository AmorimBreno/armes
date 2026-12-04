// Camada 2: tokens → AST (formato fixado no TASK.md).
import { tokenize } from './lexer.js';
import { ParseError } from './errors.js';

const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=']);
const COMPARE_OPS = new Set(['==', '!=', '<', '<=', '>', '>=']);

const node = (type, line, fields) => ({ type, ...fields, line });

export function parse(input) {
  const tokens = typeof input === 'string' ? tokenize(input) : input;
  if (!Array.isArray(tokens) || !tokens.length || tokens[tokens.length - 1].type !== 'eof') throw new TypeError('esperada fonte ou lista de tokens terminada em eof');
  let pos = 0;
  let loopDepth = 0, fnDepth = 0;

  const peek = (k = 0) => tokens[Math.min(pos + k, tokens.length - 1)];
  const is = (type, value, k = 0) => { const t = peek(k); return t.type === type && (value === undefined || t.value === value); };
  const isOp = v => is('op', v);
  const isKw = v => is('keyword', v);
  const next = () => { const t = peek(); if (t.type !== 'eof') pos++; return t; };
  const describe = t => (t.type === 'eof' ? 'fim do arquivo' : String(t.value));
  const fail = (msg, t = peek()) => { throw new ParseError(msg, t.line, t.col); };
  const expectOp = v => { if (!isOp(v)) fail(`esperado "${v}", encontrado "${describe(peek())}"`); return next(); };
  const expectIdent = () => { if (!is('ident')) fail(`esperado identificador, encontrado "${describe(peek())}"`); return next(); };

  function program() {
    const body = [];
    while (!is('eof')) body.push(statement());
    return node('Program', 1, { body });
  }

  function block() {
    const open = expectOp('{');
    const body = [];
    while (!isOp('}')) {
      if (is('eof')) fail('bloco não fechado: esperado "}"');
      body.push(statement());
    }
    next();
    return node('Block', open.line, { body });
  }

  function params() {
    expectOp('(');
    const names = [];
    while (!isOp(')')) {
      const t = expectIdent();
      if (names.includes(t.value)) fail(`parâmetro repetido: ${t.value}`, t);
      names.push(t.value);
      if (!isOp(')')) expectOp(',');
    }
    next();
    return names;
  }

  function fnBody() {
    const saved = loopDepth;
    loopDepth = 0; fnDepth++;
    const body = block();
    loopDepth = saved; fnDepth--;
    return body;
  }

  function statement() {
    const t = peek();
    let s;
    if (isKw('let')) {
      next();
      const name = expectIdent().value;
      let init = null;
      if (isOp('=')) { next(); init = expression(); }
      s = node('Let', t.line, { name, init });
    } else if (isKw('fn') && is('ident', undefined, 1)) {
      next();
      const name = next().value;
      const ps = params();
      s = node('FnDecl', t.line, { name, params: ps, body: fnBody() });
    } else if (isKw('if')) s = ifStatement();
    else if (isKw('while')) {
      next();
      const test = expression();
      loopDepth++;
      const body = block();
      loopDepth--;
      s = node('While', t.line, { test, body });
    } else if (isKw('for')) {
      next();
      const name = expectIdent().value;
      if (!isKw('in')) fail(`esperado "in", encontrado "${describe(peek())}"`);
      next();
      const iter = expression();
      loopDepth++;
      const body = block();
      loopDepth--;
      s = node('For', t.line, { name, iter, body });
    } else if (isKw('return')) {
      if (!fnDepth) fail('return fora de função');
      next();
      const value = isOp('}') || isOp(';') || is('eof') ? null : expression();
      s = node('Return', t.line, { value });
    } else if (isKw('break') || isKw('continue')) {
      if (!loopDepth) fail(`${t.value} fora de laço`);
      next();
      s = node(t.value === 'break' ? 'Break' : 'Continue', t.line, {});
    } else if (isOp('{')) s = block();
    else s = node('ExprStmt', t.line, { expr: expression() });
    while (isOp(';')) next();
    return s;
  }

  function ifStatement() {
    const t = next();
    const test = expression();
    const then = block();
    let alt = null;
    if (isKw('else')) {
      next();
      alt = isKw('if') ? ifStatement() : block();
    }
    return node('If', t.line, { test, then, else: alt });
  }

  const expression = () => assignment();

  function assignment() {
    const left = ternary();
    if (is('op') && ASSIGN_OPS.has(peek().value)) {
      const opTok = next();
      if (!['Ident', 'Index', 'Member'].includes(left.type)) fail('alvo de atribuição inválido', opTok);
      const value = assignment();
      return node('Assign', left.line, { op: opTok.value, target: left, value });
    }
    return left;
  }

  function ternary() {
    const test = coalesce();
    if (!isOp('?')) return test;
    next();
    const then = ternary();
    expectOp(':');
    const alt = ternary();
    return node('Cond', test.line, { test, then, else: alt });
  }

  function coalesce() {
    let left = orExpr();
    while (isOp('??')) { next(); left = node('Logical', left.line, { op: '??', left, right: orExpr() }); }
    return left;
  }

  function orExpr() {
    let left = andExpr();
    while (isKw('or')) { next(); left = node('Logical', left.line, { op: 'or', left, right: andExpr() }); }
    return left;
  }

  function andExpr() {
    let left = notExpr();
    while (isKw('and')) { next(); left = node('Logical', left.line, { op: 'and', left, right: notExpr() }); }
    return left;
  }

  function notExpr() {
    if (isKw('not')) { const t = next(); return node('Unary', t.line, { op: 'not', arg: notExpr() }); }
    return comparison();
  }

  function comparison() {
    const left = range();
    if (!(is('op') && COMPARE_OPS.has(peek().value))) return left;
    const op = next().value;
    const right = range();
    if (is('op') && COMPARE_OPS.has(peek().value)) fail('comparações não podem ser encadeadas');
    return node('Binary', left.line, { op, left, right });
  }

  function range() {
    const left = additive();
    if (!isOp('..')) return left;
    next();
    const right = additive();
    if (isOp('..')) fail('intervalos não podem ser encadeados');
    return node('Binary', left.line, { op: '..', left, right });
  }

  function additive() {
    let left = multiplicative();
    while (isOp('+') || isOp('-')) { const op = next().value; left = node('Binary', left.line, { op, left, right: multiplicative() }); }
    return left;
  }

  function multiplicative() {
    let left = unary();
    while (isOp('*') || isOp('/') || isOp('%')) { const op = next().value; left = node('Binary', left.line, { op, left, right: unary() }); }
    return left;
  }

  function unary() {
    if (isOp('-')) { const t = next(); return node('Unary', t.line, { op: '-', arg: unary() }); }
    return power();
  }

  function power() {
    const base = postfix();
    if (!isOp('**')) return base;
    next();
    return node('Binary', base.line, { op: '**', left: base, right: unary() });
  }

  function postfix() {
    let e = primary();
    for (;;) {
      if (isOp('(')) {
        next();
        const args = [];
        while (!isOp(')')) { args.push(expression()); if (!isOp(')')) expectOp(','); }
        next();
        e = node('Call', e.line, { callee: e, args });
      } else if (isOp('[')) {
        next();
        const index = expression();
        expectOp(']');
        e = node('Index', e.line, { object: e, index });
      } else if (isOp('.')) {
        next();
        e = node('Member', e.line, { object: e, name: expectIdent().value });
      } else return e;
    }
  }

  function primary() {
    const t = peek();
    if (t.type === 'number') { next(); return node('Num', t.line, { value: t.value }); }
    if (t.type === 'string') { next(); return node('Str', t.line, { value: t.value }); }
    if (t.type === 'ident') { next(); return node('Ident', t.line, { name: t.value }); }
    if (isKw('true') || isKw('false')) { next(); return node('Bool', t.line, { value: t.value === 'true' }); }
    if (isKw('nil')) { next(); return node('Nil', t.line, {}); }
    if (isKw('fn')) {
      next();
      const ps = params();
      return node('Lambda', t.line, { params: ps, body: fnBody() });
    }
    if (isOp('(')) { next(); const e = expression(); expectOp(')'); return e; }
    if (isOp('[')) {
      next();
      const items = [];
      while (!isOp(']')) { items.push(expression()); if (!isOp(']')) expectOp(','); }
      next();
      return node('List', t.line, { items });
    }
    if (isOp('{')) {
      next();
      const entries = [];
      while (!isOp('}')) {
        let key;
        const k = peek();
        if (k.type === 'ident') { next(); key = node('Str', k.line, { value: k.value }); }
        else if (k.type === 'string') { next(); key = node('Str', k.line, { value: k.value }); }
        else if (isOp('[')) { next(); key = expression(); expectOp(']'); }
        else fail(`chave de mapa inválida: "${describe(k)}"`);
        expectOp(':');
        entries.push({ key, value: expression() });
        if (!isOp('}')) expectOp(',');
      }
      next();
      return node('Map', t.line, { entries });
    }
    fail(`token inesperado: "${describe(t)}"`);
  }

  return program();
}
