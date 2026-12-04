// Fachada: reexporta os cinco módulos independentes. Não altere os nomes exportados.
export { parsePointer, getPointer, applyPatch, diff, PatchError } from './jsonpatch.js';
export { parse as parseQuery, stringify as stringifyQuery } from './qs.js';
export { render as renderMarkdown, renderInline } from './markdown.js';
export { parseMoney, formatMoney, allocate, splitEven, applyRate } from './money.js';
export { stringWidth, truncate, wrap, pad, table } from './text.js';
