// Erros da linguagem Lume: todos têm line e col (base 1).
export class LumeError extends Error {
  constructor(message, line = 0, col = 0) {
    super(message);
    this.name = this.constructor.name;
    this.line = line;
    this.col = col;
  }
}
export class LexError extends LumeError {}
export class ParseError extends LumeError {}
export class RuntimeError extends LumeError {}
