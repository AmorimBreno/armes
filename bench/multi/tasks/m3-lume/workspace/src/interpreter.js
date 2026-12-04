// Camada 3: avalia a AST. Ver TASK.md, seção 4.
import { parse } from './parser.js';
import { RuntimeError } from './errors.js';

export function evaluate(ast, options = {}) { throw new Error('não implementado'); }
export function run(source, options = {}) { return evaluate(parse(source), options); }
