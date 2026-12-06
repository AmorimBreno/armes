const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ASCII_PUNCT = /[!-\/:-@\[-`{-~]/;
const FENCE_OPEN = /^```[ \t]*([A-Za-z0-9_+-]*)[ \t]*$/;
const FENCE_CLOSE = /^```[ \t]*$/;
const HEADING = /^(#{1,6})(?=[ \t]|$)/;
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const BULLET = /^([-*+])[ \t]+/;
const ORDERED = /^(\d{1,9})([.)])[ \t]+/;
const isBlank = (l) => /^[ \t]*$/.test(l);
const isHr = (l) => HR.test(l);

function matchListMarker(line) {
  let m = BULLET.exec(line);
  if (m) return { ordered: false, kind: 'u' + m[1], indent: m[0].length, start: null };
  m = ORDERED.exec(line);
  if (m) return { ordered: true, kind: 'o' + m[2], indent: m[0].length, start: parseInt(m[1], 10) };
  return null;
}

// Blocos que encerram uma lista quando aparecem sem recuo.
const startsSpecialBlock = (l) => FENCE_OPEN.test(l) || HEADING.test(l) || l[0] === '>';
// Blocos que interrompem um parágrafo.
const interruptsParagraph = (l) => FENCE_OPEN.test(l) || HEADING.test(l) || isHr(l) || l[0] === '>' || matchListMarker(l) !== null;

const blockHtml = (b) => (b.para ? `<p>${b.html}</p>` : b.html);

function parseList(lines, i) {
  const first = matchListMarker(lines[i]);
  const items = [{ indent: first.indent, lines: [lines[i].slice(first.indent)] }];
  let cur = items[0];
  i++;
  while (i < lines.length) {
    const l = lines[i];
    if (isBlank(l)) break;
    if (l[0] !== ' ' && l[0] !== '\t' && isHr(l)) break;
    const mk = matchListMarker(l);
    if (mk) {
      if (mk.kind !== first.kind) break;
      cur = { indent: mk.indent, lines: [l.slice(mk.indent)] };
      items.push(cur);
      i++;
      continue;
    }
    if (l[0] === ' ' || l[0] === '\t') {
      let k = 0;
      while (k < cur.indent && k < l.length && l[k] === ' ') k++;
      cur.lines.push(l.slice(k));
      i++;
      continue;
    }
    if (startsSpecialBlock(l)) break;
    cur.lines.push(l);
    i++;
  }

  const itemsHtml = items.map((it) => {
    const blocks = parseBlocks(it.lines);
    let body = blocks.map((b) => b.html).join('\n');
    if (blocks.length) {
      if (!blocks[0].para) body = '\n' + body;
      if (!blocks[blocks.length - 1].para) body = body + '\n';
    }
    return `<li>${body}</li>\n`;
  });

  let open;
  if (first.ordered) open = first.start === 1 ? '<ol>\n' : `<ol start="${first.start}">\n`;
  else open = '<ul>\n';
  const close = first.ordered ? '</ol>' : '</ul>';
  return { html: open + itemsHtml.join('') + close, next: i };
}

function parseParagraph(lines, i) {
  const plines = [lines[i]];
  i++;
  while (i < lines.length && !isBlank(lines[i]) && !interruptsParagraph(lines[i])) {
    plines.push(lines[i]);
    i++;
  }
  const last = plines.length - 1;
  const text = plines
    .map((raw, j) => {
      let t = raw.replace(/^[ \t]+/, '');
      const hard = j < last && / {2,}$/.test(t);
      t = t.replace(/[ \t]+$/, '');
      return hard ? t + '\u0001' : t;
    })
    .join('\n');
  return { block: { para: true, html: renderInline(text).replace(/\u0001/g, '<br>') }, next: i };
}

function parseBlocks(lines) {
  const out = [];
  let i = 0;
  const n = lines.length;
  while (i < n) {
    const line = lines[i];
    if (isBlank(line)) {
      i++;
      continue;
    }

    // Código cercado
    const fence = FENCE_OPEN.exec(line);
    if (fence) {
      const lang = fence[1];
      const body = [];
      i++;
      while (i < n && !FENCE_CLOSE.test(lines[i])) {
        body.push(lines[i]);
        i++;
      }
      if (i < n) i++;
      const code = body.length ? body.join('\n') + '\n' : '';
      const cls = lang ? ` class="language-${lang}"` : '';
      out.push({ para: false, html: `<pre><code${cls}>${esc(code)}</code></pre>` });
      continue;
    }

    // Título
    const h = HEADING.exec(line);
    if (h) {
      const level = h[1].length;
      const text = line
        .slice(level)
        .replace(/[ \t]+#+[ \t]*$/, '')
        .replace(/^[ \t]+|[ \t]+$/g, '');
      out.push({ para: false, html: `<h${level}>${renderInline(text)}</h${level}>` });
      i++;
      continue;
    }

    // Régua
    if (isHr(line)) {
      out.push({ para: false, html: '<hr>' });
      i++;
      continue;
    }

    // Citação
    if (line[0] === '>') {
      const q = [];
      while (i < n && lines[i][0] === '>') {
        q.push(lines[i].replace(/^>[ ]?/, ''));
        i++;
      }
      const inner = parseBlocks(q);
      out.push({ para: false, html: '<blockquote>\n' + inner.map((b) => blockHtml(b) + '\n').join('') + '</blockquote>' });
      continue;
    }

    // Lista
    if (matchListMarker(line)) {
      const r = parseList(lines, i);
      out.push({ para: false, html: r.html });
      i = r.next;
      continue;
    }

    // Parágrafo
    const p = parseParagraph(lines, i);
    out.push(p.block);
    i = p.next;
  }
  return out;
}

export function render(markdown) {
  const src = String(markdown).replace(/\r\n?/g, '\n');
  if (src === '') return '';
  return parseBlocks(src.split('\n'))
    .map((b) => blockHtml(b) + '\n')
    .join('');
}

const PH = /([0-9a-z]+)/g;

export function renderInline(text) {
  const s = String(text);
  const held = [];
  const hold = (html) => {
    held.push(html);
    return `${(held.length - 1).toString(36)}`;
  };
  let out = '';
  let buf = '';
  const flush = () => {
    if (buf) {
      out += esc(buf);
      buf = '';
    }
  };

  let p = 0;
  while (p < s.length) {
    const c = s[p];
    const rest = s.slice(p);

    if (c === '`') {
      const N = /^`+/.exec(rest)[0].length;
      const after = p + N;
      const re = /`+/g;
      re.lastIndex = after;
      let closeAt = -1;
      let m;
      while ((m = re.exec(s))) {
        if (m[0].length === N) {
          closeAt = m.index;
          break;
        }
      }
      if (closeAt >= 0) {
        flush();
        let content = s.slice(after, closeAt).replace(/\r?\n/g, ' ');
        if (content.startsWith(' ') && content.endsWith(' ') && /[^ ]/.test(content)) {
          content = content.slice(1, -1);
        }
        out += hold(`<code>${esc(content)}</code>`);
        p = closeAt + N;
      } else {
        buf += s.slice(p, after);
        p = after;
      }
      continue;
    }

    if (c === '\\') {
      const nx = s[p + 1];
      if (nx !== undefined && ASCII_PUNCT.test(nx)) {
        flush();
        out += hold(esc(nx));
        p += 2;
      } else {
        buf += c;
        p++;
      }
      continue;
    }

    if (c === '<') {
      const m = /^<(https?:\/\/[^\s<>]+)>/.exec(rest);
      if (m) {
        flush();
        const u = esc(m[1]);
        out += hold(`<a href="${u}">${u}</a>`);
        p += m[0].length;
        continue;
      }
    }

    if (c === '!' || c === '[') {
      if (c === '!') {
        const im = /^!\[([^\]]*)\]\(([^\s()]*)(?: +"([^"]*)")?\)/.exec(rest);
        if (im) {
          flush();
          const title = im[3] !== undefined ? ` title="${esc(im[3])}"` : '';
          out += hold(`<img src="${esc(im[2])}" alt="${esc(im[1])}"${title}>`);
          p += im[0].length;
          continue;
        }
      } else {
        const lm = /^\[([^\]]*)\]\(([^\s()]*)(?: +"([^"]*)")?\)/.exec(rest);
        if (lm) {
          flush();
          const title = lm[3] !== undefined ? ` title="${esc(lm[3])}"` : '';
          out += hold(`<a href="${esc(lm[2])}"${title}>${renderInline(lm[1])}</a>`);
          p += lm[0].length;
          continue;
        }
      }
    }

    buf += c;
    p++;
  }
  flush();

  // Ênfase: quatro passadas, na ordem especificada.
  out = out.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(?<![\p{L}\p{N}_])__(?=\S)([\s\S]*?\S)__(?![\p{L}\p{N}_])/gu, '<strong>$1</strong>');
  out = out.replace(/\*(?=\S)([\s\S]*?\S)\*/g, '<em>$1</em>');
  out = out.replace(/(?<![\p{L}\p{N}_])_(?=\S)([\s\S]*?\S)_(?![\p{L}\p{N}_])/gu, '<em>$1</em>');

  return out.replace(PH, (_, k) => held[parseInt(k, 36)]);
}
