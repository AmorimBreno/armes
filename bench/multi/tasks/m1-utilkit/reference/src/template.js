// Motor de templates no estilo Mustache (subconjunto descrito no TASK.md).

export class TemplateError extends Error {
  constructor(message) { super(message); this.name = 'TemplateError'; }
}

const STANDALONE = new Set(['#', '^', '/', '!', '>', '=']);
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ESC[c]);

function tokenize(tpl, open, close) {
  const tokens = [];
  const pushText = s => {
    let start = 0;
    for (let i = 0; i < s.length; i++) if (s[i] === '\n') { tokens.push({ type: 'text', value: s.slice(start, i + 1) }); start = i + 1; }
    if (start < s.length) tokens.push({ type: 'text', value: s.slice(start) });
  };
  let i = 0;
  while (i < tpl.length) {
    const j = tpl.indexOf(open, i);
    if (j < 0) { pushText(tpl.slice(i)); break; }
    pushText(tpl.slice(i, j));
    let k = j + open.length;
    let kind = tpl[k];
    if (kind !== undefined && '#^/>{&!='.includes(kind)) k++; else kind = '';
    const closeTok = kind === '{' ? '}' + close : kind === '=' ? '=' + close : close;
    const end = tpl.indexOf(closeTok, k);
    if (end < 0) throw new TemplateError(`tag não fechada na posição ${j}`);
    const content = tpl.slice(k, end);
    i = end + closeTok.length;
    if (kind === '!') { tokens.push({ type: 'tag', kind }); continue; }
    if (kind === '=') {
      const parts = content.trim().split(/\s+/);
      if (parts.length !== 2 || parts.some(p => !p || p.includes('='))) throw new TemplateError(`delimitadores inválidos: ${content}`);
      [open, close] = parts;
      tokens.push({ type: 'tag', kind });
      continue;
    }
    const name = content.trim();
    if (!name) throw new TemplateError(`tag sem nome na posição ${j}`);
    tokens.push({ type: 'tag', kind: kind === '{' ? '&' : kind, name });
  }
  return tokens;
}

function stripStandalone(tokens) {
  const out = [];
  let line = [];
  const flush = () => {
    const tags = line.filter(t => t.type === 'tag');
    if (tags.length === 1 && STANDALONE.has(tags[0].kind) && line.every(t => t.type === 'tag' || /^[ \t]*(\r?\n)?$/.test(t.value))) {
      const tag = tags[0];
      if (tag.kind === '>') {
        const idx = line.indexOf(tag);
        tag.indent = line.slice(0, idx).map(t => t.value).join('');
      }
      out.push(tag);
    } else out.push(...line);
    line = [];
  };
  for (const t of tokens) {
    line.push(t);
    if (t.type === 'text' && t.value.endsWith('\n')) flush();
  }
  if (line.length) flush();
  return out;
}

function buildTree(tokens) {
  const root = { children: [] };
  const stack = [root];
  for (const t of tokens) {
    const top = stack[stack.length - 1];
    if (t.type === 'text') top.children.push(t);
    else if (t.kind === '#' || t.kind === '^') {
      const node = { type: t.kind, name: t.name, children: [] };
      top.children.push(node);
      stack.push(node);
    } else if (t.kind === '/') {
      if (stack.length === 1) throw new TemplateError(`fechamento sem abertura: ${t.name}`);
      if (top.name !== t.name) throw new TemplateError(`fechamento ${t.name} não corresponde à seção ${top.name}`);
      stack.pop();
    } else if (t.kind === '!' || t.kind === '=') continue;
    else top.children.push({ type: t.kind === '' ? 'var' : t.kind === '&' ? 'raw' : 'partial', name: t.name, indent: t.indent || '' });
  }
  if (stack.length > 1) throw new TemplateError(`seção não fechada: ${stack[stack.length - 1].name}`);
  return root.children;
}

const cache = new Map();
export function parse(template) {
  if (typeof template !== 'string') throw new TypeError('template deve ser string');
  let tree = cache.get(template);
  if (!tree) {
    tree = buildTree(stripStandalone(tokenize(template, '{{', '}}')));
    if (cache.size > 500) cache.clear();
    cache.set(template, tree);
  }
  return tree;
}

const hasProp = (obj, k) => obj !== null && obj !== undefined && (typeof obj === 'object' || typeof obj === 'function') && k in obj;

function lookup(stack, name) {
  if (name === '.') {
    const v = stack[stack.length - 1];
    return typeof v === 'function' ? v() : v;
  }
  const parts = name.split('.');
  let holder;
  for (let i = stack.length - 1; i >= 0; i--) if (hasProp(stack[i], parts[0])) { holder = stack[i]; break; }
  if (holder === undefined) return undefined;
  let value = holder[parts[0]];
  for (let i = 1; i < parts.length; i++) {
    if (value === null || value === undefined) return undefined;
    holder = value;
    value = hasProp(value, parts[i]) ? value[parts[i]] : undefined;
  }
  return typeof value === 'function' ? value.call(holder) : value;
}

const isEmpty = v => !v || (Array.isArray(v) && v.length === 0);

function renderNodes(nodes, stack, partials, depth) {
  let out = '';
  for (const n of nodes) {
    if (n.type === 'text') out += n.value;
    else if (n.type === 'var' || n.type === 'raw') {
      const v = lookup(stack, n.name);
      if (v === null || v === undefined) continue;
      out += n.type === 'var' ? escapeHtml(v) : String(v);
    } else if (n.type === '#') {
      const v = lookup(stack, n.name);
      if (isEmpty(v)) continue;
      if (Array.isArray(v)) for (const item of v) out += renderNodes(n.children, [...stack, item], partials, depth);
      else if (v === true) out += renderNodes(n.children, stack, partials, depth);
      else out += renderNodes(n.children, [...stack, v], partials, depth);
    } else if (n.type === '^') {
      if (isEmpty(lookup(stack, n.name))) out += renderNodes(n.children, stack, partials, depth);
    } else if (n.type === 'partial') {
      const src = partials && Object.prototype.hasOwnProperty.call(partials, n.name) ? partials[n.name] : undefined;
      if (typeof src !== 'string') continue;
      if (depth > 100) throw new TemplateError('recursão de parciais profunda demais');
      const indented = n.indent ? src.split('\n').map(l => (l.length ? n.indent + l : l)).join('\n') : src;
      out += renderNodes(parse(indented), stack, partials, depth + 1);
    }
  }
  return out;
}

export function render(template, view = {}, partials = {}) {
  return renderNodes(parse(template), [view], partials, 0);
}
