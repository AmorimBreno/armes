// Camada 2: tokens → AST. Ver TASK.md, seção 3.
import { tokenize } from './lexer.js';
import { ParseError } from './errors.js';

const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=']);
const CMP_OPS = new Set(['==', '!=', '<', '<=', '>', '>=']);
const ASSIGNABLE = new Set(['Ident', 'Index', 'Member']);

function describe(t) {
  if (t.type === 'eof') return 'fim do arquivo';
  if (t.type === 'string') return 'string';
  return `'${t.value}'`;
}

class Parser {
  constructor(tokens) {
    this.toks = tokens;
    this.pos = 0;
    this.loopDepth = 0;
    this.fnDepth = 0;
  }

  peek(k = 0) {
    return this.toks[Math.min(this.pos + k, this.toks.length - 1)];
  }

  next() {
    const t = this.toks[this.pos];
    if (this.pos < this.toks.length - 1) this.pos++;
    return t;
  }

  isOp(v, t = this.peek()) { return t.type === 'op' && t.value === v; }
  isKw(v, t = this.peek()) { return t.type === 'keyword' && t.value === v; }

  eatOp(v) {
    if (this.isOp(v)) { this.next(); return true; }
    return false;
  }

  expectOp(v) {
    const t = this.peek();
    if (!this.isOp(v)) throw this.err(t, `esperado '${v}', encontrado ${describe(t)}`);
    return this.next();
  }

  err(t, msg) {
    return new ParseError(msg ?? `token inesperado: ${describe(t)}`, t.line, t.col);
  }

  parseProgram() {
    const body = [];
    while (this.peek().type !== 'eof') body.push(this.parseStatement());
    return { type: 'Program', body, line: 1 };
  }

  // ---- comandos ----

  parseStatement() {
    const t = this.peek();
    let node = null;
    if (t.type === 'keyword') {
      switch (t.value) {
        case 'let': node = this.parseLet(); break;
        case 'fn':
          if (this.peek(1).type === 'ident') node = this.parseFnDecl();
          break;
        case 'if': node = this.parseIf(); break;
        case 'while': node = this.parseWhile(); break;
        case 'for': node = this.parseFor(); break;
        case 'return': node = this.parseReturn(); break;
        case 'break':
        case 'continue':
          this.next();
          if (this.loopDepth === 0) throw this.err(t, `'${t.value}' fora de laço`);
          node = { type: t.value === 'break' ? 'Break' : 'Continue', line: t.line };
          break;
        default: break;
      }
    } else if (this.isOp('{')) {
      node = this.parseBlock();
    }
    if (!node) node = { type: 'ExprStmt', expr: this.parseExpr(), line: t.line };
    while (this.isOp(';')) this.next();
    return node;
  }

  parseLet() {
    const t = this.next();
    const nameTok = this.peek();
    if (nameTok.type !== 'ident') throw this.err(nameTok);
    this.next();
    let init = null;
    if (this.eatOp('=')) init = this.parseExpr();
    return { type: 'Let', name: nameTok.value, init, line: t.line };
  }

  parseFnDecl() {
    const t = this.next();
    const nameTok = this.next();
    const params = this.parseParams();
    const body = this.parseFnBody();
    return { type: 'FnDecl', name: nameTok.value, params, body, line: t.line };
  }

  parseParams() {
    this.expectOp('(');
    const params = [];
    while (!this.isOp(')')) {
      const p = this.peek();
      if (p.type !== 'ident') throw this.err(p);
      if (params.includes(p.value)) throw this.err(p, `parâmetro repetido: ${p.value}`);
      params.push(p.value);
      this.next();
      if (!this.eatOp(',')) break;
    }
    this.expectOp(')');
    return params;
  }

  parseFnBody() {
    const savedLoop = this.loopDepth;
    this.loopDepth = 0;
    this.fnDepth++;
    try {
      return this.parseBlock();
    } finally {
      this.fnDepth--;
      this.loopDepth = savedLoop;
    }
  }

  parseIf() {
    const t = this.next();
    const test = this.parseExpr();
    const then = this.parseBlock();
    let els = null;
    if (this.isKw('else')) {
      this.next();
      els = this.isKw('if') ? this.parseIf() : this.parseBlock();
    }
    return { type: 'If', test, then, else: els, line: t.line };
  }

  parseLoopBody() {
    this.loopDepth++;
    try {
      return this.parseBlock();
    } finally {
      this.loopDepth--;
    }
  }

  parseWhile() {
    const t = this.next();
    const test = this.parseExpr();
    const body = this.parseLoopBody();
    return { type: 'While', test, body, line: t.line };
  }

  parseFor() {
    const t = this.next();
    const nameTok = this.peek();
    if (nameTok.type !== 'ident') throw this.err(nameTok);
    this.next();
    if (!this.isKw('in')) throw this.err(this.peek(), `esperado 'in', encontrado ${describe(this.peek())}`);
    this.next();
    const iter = this.parseExpr();
    const body = this.parseLoopBody();
    return { type: 'For', name: nameTok.value, iter, body, line: t.line };
  }

  parseReturn() {
    const t = this.next();
    if (this.fnDepth === 0) throw this.err(t, "'return' fora de função");
    let value = null;
    const nt = this.peek();
    if (!(this.isOp('}') || this.isOp(';') || nt.type === 'eof')) value = this.parseExpr();
    return { type: 'Return', value, line: t.line };
  }

  parseBlock() {
    const open = this.expectOp('{');
    const body = [];
    while (!this.isOp('}')) {
      if (this.peek().type === 'eof') throw this.err(this.peek(), 'bloco não fechado');
      body.push(this.parseStatement());
    }
    this.next();
    return { type: 'Block', body, line: open.line };
  }

  // ---- expressões ----

  parseExpr() {
    return this.parseAssign();
  }

  parseAssign() {
    const line = this.peek().line;
    const left = this.parseTernary();
    const t = this.peek();
    if (t.type === 'op' && ASSIGN_OPS.has(t.value)) {
      if (!ASSIGNABLE.has(left.type)) throw this.err(t, 'alvo de atribuição inválido');
      this.next();
      const value = this.parseAssign();
      return { type: 'Assign', op: t.value, target: left, value, line };
    }
    return left;
  }

  parseTernary() {
    const line = this.peek().line;
    const test = this.parseNullish();
    if (this.isOp('?')) {
      this.next();
      const then = this.parseTernary();
      this.expectOp(':');
      const els = this.parseTernary();
      return { type: 'Cond', test, then, else: els, line };
    }
    return test;
  }

  parseNullish() {
    const line = this.peek().line;
    let left = this.parseOr();
    while (this.isOp('??')) {
      this.next();
      const right = this.parseOr();
      left = { type: 'Logical', op: '??', left, right, line };
    }
    return left;
  }

  parseOr() {
    const line = this.peek().line;
    let left = this.parseAnd();
    while (this.isKw('or')) {
      this.next();
      const right = this.parseAnd();
      left = { type: 'Logical', op: 'or', left, right, line };
    }
    return left;
  }

  parseAnd() {
    const line = this.peek().line;
    let left = this.parseNot();
    while (this.isKw('and')) {
      this.next();
      const right = this.parseNot();
      left = { type: 'Logical', op: 'and', left, right, line };
    }
    return left;
  }

  parseNot() {
    if (this.isKw('not')) {
      const t = this.next();
      return { type: 'Unary', op: 'not', arg: this.parseNot(), line: t.line };
    }
    return this.parseComparison();
  }

  parseComparison() {
    const line = this.peek().line;
    const left = this.parseRange();
    const t = this.peek();
    if (t.type === 'op' && CMP_OPS.has(t.value)) {
      this.next();
      const right = this.parseRange();
      const t2 = this.peek();
      if (t2.type === 'op' && CMP_OPS.has(t2.value)) throw this.err(t2, 'comparação encadeada');
      return { type: 'Binary', op: t.value, left, right, line };
    }
    return left;
  }

  parseRange() {
    const line = this.peek().line;
    const left = this.parseAdd();
    if (this.isOp('..')) {
      this.next();
      const right = this.parseAdd();
      if (this.isOp('..')) throw this.err(this.peek(), 'intervalo encadeado');
      return { type: 'Binary', op: '..', left, right, line };
    }
    return left;
  }

  parseAdd() {
    const line = this.peek().line;
    let left = this.parseMul();
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.next().value;
      const right = this.parseMul();
      left = { type: 'Binary', op, left, right, line };
    }
    return left;
  }

  parseMul() {
    const line = this.peek().line;
    let left = this.parseUnary();
    while (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
      const op = this.next().value;
      const right = this.parseUnary();
      left = { type: 'Binary', op, left, right, line };
    }
    return left;
  }

  parseUnary() {
    if (this.isOp('-')) {
      const t = this.next();
      return { type: 'Unary', op: '-', arg: this.parseUnary(), line: t.line };
    }
    return this.parsePow();
  }

  parsePow() {
    const line = this.peek().line;
    const left = this.parsePostfix();
    if (this.isOp('**')) {
      this.next();
      const right = this.parseUnary();
      return { type: 'Binary', op: '**', left, right, line };
    }
    return left;
  }

  parsePostfix() {
    const line = this.peek().line;
    let e = this.parsePrimary();
    for (;;) {
      if (this.isOp('(')) {
        this.next();
        const args = [];
        while (!this.isOp(')')) {
          args.push(this.parseExpr());
          if (!this.eatOp(',')) break;
        }
        this.expectOp(')');
        e = { type: 'Call', callee: e, args, line };
      } else if (this.isOp('[')) {
        this.next();
        const index = this.parseExpr();
        this.expectOp(']');
        e = { type: 'Index', object: e, index, line };
      } else if (this.isOp('.')) {
        this.next();
        const nt = this.peek();
        if (nt.type !== 'ident') throw this.err(nt);
        this.next();
        e = { type: 'Member', object: e, name: nt.value, line };
      } else {
        return e;
      }
    }
  }

  parsePrimary() {
    const t = this.peek();
    switch (t.type) {
      case 'number':
        this.next();
        return { type: 'Num', value: t.value, line: t.line };
      case 'string':
        this.next();
        return { type: 'Str', value: t.value, line: t.line };
      case 'ident':
        this.next();
        return { type: 'Ident', name: t.value, line: t.line };
      case 'keyword':
        if (t.value === 'true' || t.value === 'false') {
          this.next();
          return { type: 'Bool', value: t.value === 'true', line: t.line };
        }
        if (t.value === 'nil') {
          this.next();
          return { type: 'Nil', line: t.line };
        }
        if (t.value === 'fn' && this.isOp('(', this.peek(1))) {
          this.next();
          const params = this.parseParams();
          const body = this.parseFnBody();
          return { type: 'Lambda', params, body, line: t.line };
        }
        throw this.err(t);
      case 'op':
        if (t.value === '(') {
          this.next();
          const e = this.parseExpr();
          this.expectOp(')');
          return e;
        }
        if (t.value === '[') {
          this.next();
          const items = [];
          while (!this.isOp(']')) {
            items.push(this.parseExpr());
            if (!this.eatOp(',')) break;
          }
          this.expectOp(']');
          return { type: 'List', items, line: t.line };
        }
        if (t.value === '{') return this.parseMapLit();
        throw this.err(t);
      default:
        throw this.err(t);
    }
  }

  parseMapLit() {
    const open = this.next();
    const entries = [];
    while (!this.isOp('}')) {
      const kt = this.peek();
      let key;
      if (kt.type === 'ident' || kt.type === 'string') {
        this.next();
        key = { type: 'Str', value: kt.value, line: kt.line };
      } else if (this.isOp('[')) {
        this.next();
        key = this.parseExpr();
        this.expectOp(']');
      } else {
        throw this.err(kt, `chave de mapa inválida: ${describe(kt)}`);
      }
      this.expectOp(':');
      const value = this.parseExpr();
      entries.push({ key, value });
      if (!this.eatOp(',')) break;
    }
    this.expectOp('}');
    return { type: 'Map', entries, line: open.line };
  }
}

export function parse(input) {
  const tokens = typeof input === 'string' ? tokenize(input) : input;
  return new Parser(tokens).parseProgram();
}
