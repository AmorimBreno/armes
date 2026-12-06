export class TemplateError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TemplateError';
  }
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ESC[c]);

// Analisa o template em uma árvore. Delimitadores podem mudar no meio (troca `{{=..=}}`).
function parse(src) {
  let open = '{{';
  let close = '}}';
  const root = { children: [] };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  const pushText = (v) => {
    if (v) top().children.push({ t: 'text', v });
  };
  let pos = 0;
  let textStart = 0;

  for (;;) {
    const i = src.indexOf(open, pos);
    if (i === -1) break;
    const p = i + open.length;
    let type;
    let body;
    let tagEnd;
    if (src[p] === '{') {
      const closeTok = '}' + close;
      const e = src.indexOf(closeTok, p + 1);
      if (e === -1) throw new TemplateError('tag sem fechamento');
      type = '&';
      body = src.slice(p + 1, e);
      tagEnd = e + closeTok.length;
    } else {
      const e = src.indexOf(close, p);
      if (e === -1) throw new TemplateError('tag sem fechamento');
      const content = src.slice(p, e);
      tagEnd = e + close.length;
      if (content.length > 0 && '#^/!>=&'.includes(content[0])) {
        type = content[0];
        body = content.slice(1);
      } else {
        type = '';
        body = content;
      }
    }

    const standaloneable = type !== '' && '#^/!>='.includes(type);
    const lineStart = i === 0 ? 0 : src.lastIndexOf('\n', i - 1) + 1;
    let standalone = false;
    let indent = '';
    let consumedTo = tagEnd;
    if (standaloneable) {
      const before = src.slice(lineStart, i);
      const nl = src.indexOf('\n', tagEnd);
      const after = src.slice(tagEnd, nl === -1 ? src.length : nl);
      if (/^[ \t]*$/.test(before) && /^[ \t]*\r?$/.test(after)) {
        standalone = true;
        indent = before;
        consumedTo = nl === -1 ? src.length : nl + 1;
      }
    }
    pushText(src.slice(textStart, Math.max(textStart, standalone ? lineStart : i)));

    const name = body.trim();
    switch (type) {
      case '!':
        break;
      case '=': {
        const inner = body.endsWith('=') ? body.slice(0, -1).trim() : null;
        const parts = inner === null ? [] : inner.split(/\s+/);
        if (parts.length !== 2 || parts.some((x) => x === '' || x.includes('='))) {
          throw new TemplateError('troca de delimitadores inválida');
        }
        [open, close] = parts;
        break;
      }
      case '>':
        if (name === '') throw new TemplateError('parcial sem nome');
        top().children.push({ t: 'partial', name, indent: standalone ? indent : '' });
        break;
      case '#':
      case '^': {
        if (name === '') throw new TemplateError('seção sem nome');
        const node = { t: 'section', name, inv: type === '^', children: [] };
        top().children.push(node);
        stack.push(node);
        break;
      }
      case '/': {
        if (name === '') throw new TemplateError('fechamento sem nome');
        if (stack.length === 1) throw new TemplateError(`fechamento sem abertura: ${name}`);
        if (top().name !== name) {
          throw new TemplateError(`fechamento "${name}" não corresponde à seção "${top().name}"`);
        }
        stack.pop();
        break;
      }
      default:
        if (name === '') throw new TemplateError('tag sem nome');
        top().children.push({ t: 'var', name, esc: type === '' });
    }

    textStart = consumedTo;
    pos = consumedTo;
  }

  if (stack.length > 1) throw new TemplateError(`seção não fechada: ${top().name}`);
  pushText(src.slice(textStart));
  return root.children;
}

// Busca nome no contexto (pilha do topo para a base).
function lookup(name, ctxStack) {
  if (name === '.') return ctxStack[ctxStack.length - 1];
  const parts = name.split('.');
  let ctx;
  for (let k = ctxStack.length - 1; k >= 0; k--) {
    const c = ctxStack[k];
    if (c !== null && (typeof c === 'object' || typeof c === 'function') && parts[0] in c) {
      ctx = c;
      break;
    }
  }
  if (ctx === undefined) return undefined;
  let container = ctx;
  let value = ctx[parts[0]];
  for (let j = 1; j < parts.length; j++) {
    if (value === null || value === undefined) return undefined;
    if (!(parts[j] in Object(value))) return undefined;
    container = value;
    value = value[parts[j]];
  }
  if (typeof value === 'function') value = value.call(container);
  return value;
}

function renderNodes(nodes, ctxStack, partials, out) {
  for (const node of nodes) {
    switch (node.t) {
      case 'text':
        out.push(node.v);
        break;
      case 'var': {
        const v = lookup(node.name, ctxStack);
        const s = v === null || v === undefined ? '' : String(v);
        out.push(node.esc ? escapeHtml(s) : s);
        break;
      }
      case 'section': {
        const v = lookup(node.name, ctxStack);
        const empty = !v || (Array.isArray(v) && v.length === 0);
        if (node.inv) {
          if (empty) renderNodes(node.children, ctxStack, partials, out);
        } else if (Array.isArray(v)) {
          for (const item of v) {
            ctxStack.push(item);
            renderNodes(node.children, ctxStack, partials, out);
            ctxStack.pop();
          }
        } else if (v === true) {
          renderNodes(node.children, ctxStack, partials, out);
        } else if (v) {
          ctxStack.push(v);
          renderNodes(node.children, ctxStack, partials, out);
          ctxStack.pop();
        }
        break;
      }
      case 'partial': {
        if (!partials || !Object.hasOwn(partials, node.name)) break;
        const raw = partials[node.name];
        if (raw === null || raw === undefined) break;
        let src = String(raw);
        if (node.indent) {
          src = src
            .split('\n')
            .map((l) => (l.length ? node.indent + l : l))
            .join('\n');
        }
        renderNodes(parse(src), ctxStack, partials, out);
        break;
      }
    }
  }
}

export function render(template, view = {}, partials = {}) {
  const out = [];
  renderNodes(parse(String(template)), [view], partials, out);
  return out.join('');
}
