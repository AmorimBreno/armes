// Subconjunto de Markdown para HTML (regras exatas no TASK.md).

const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const RE = {
  blank: /^[ \t]*$/,
  fence: /^```[ \t]*([\w+-]*)[ \t]*$/,
  fenceEnd: /^```[ \t]*$/,
  heading: /^(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/,
  hr: /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/,
  quote: /^>/,
  ul: /^([-*+])[ ]+(.*)$/,
  ol: /^(\d{1,9})([.)])[ ]+(.*)$/,
};

function listMarker(line) {
  let m = RE.ul.exec(line);
  if (m) return { kind: 'ul', key: m[1], indent: line.length - m[2].length, text: m[2] };
  m = RE.ol.exec(line);
  if (m) return { kind: 'ol', key: m[2], start: Number(m[1]), indent: line.length - m[3].length, text: m[3] };
  return null;
}

const startsBlock = line => RE.fence.test(line) || RE.heading.test(line) || RE.hr.test(line) || RE.quote.test(line) || !!listMarker(line);

// ---------- inline ----------
export function renderInline(text) {
  const slots = [];
  const hold = html => { slots.push(html); return `\u0000${slots.length - 1}\u0000`; };
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '`') {
      let n = 0;
      while (text[i + n] === '`') n++;
      const run = '`'.repeat(n);
      let j = i + n, close = -1;
      while ((j = text.indexOf(run, j)) >= 0) {
        if (text[j + n] !== '`' && text[j - 1] !== '`') { close = j; break; }
        while (text[j] === '`') j++;
      }
      if (close < 0) { out += run; i += n; continue; }
      let code = text.slice(i + n, close).replace(/\n/g, ' ');
      if (code.length >= 2 && code[0] === ' ' && code[code.length - 1] === ' ' && code.trim() !== '') code = code.slice(1, -1);
      out += hold(`<code>${escapeHtml(code)}</code>`);
      i = close + n;
      continue;
    }
    if (c === '\\' && /[!-\/:-@[-`{-~]/.test(text[i + 1] || '')) { out += hold(escapeHtml(text[i + 1])); i += 2; continue; }
    if (c === '<') {
      const m = /^<(https?:\/\/[^\s<>]+)>/.exec(text.slice(i));
      if (m) { const u = escapeHtml(m[1]); out += hold(`<a href="${u}">${u}</a>`); i += m[0].length; continue; }
    }
    if (c === '!' || c === '[') {
      const m = /^(!?)\[([^\]]*)\]\(([^\s()]*)(?:[ \t]+"([^"]*)")?\)/.exec(text.slice(i));
      if (m) {
        const [all, bang, label, url, title] = m;
        const t = title !== undefined ? ` title="${escapeHtml(title)}"` : '';
        if (bang) out += hold(`<img src="${escapeHtml(url)}" alt="${escapeHtml(label)}"${t}>`);
        else out += hold(`<a href="${escapeHtml(url)}"${t}>${renderInline(label)}</a>`);
        i += all.length;
        continue;
      }
    }
    out += c;
    i++;
  }
  let html = escapeHtml(out);
  html = html.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(?<![\p{L}\p{N}_])__(?=\S)([\s\S]*?\S)__(?![\p{L}\p{N}_])/gu, '<strong>$1</strong>');
  html = html.replace(/\*(?=\S)([\s\S]*?\S)\*/g, '<em>$1</em>');
  html = html.replace(/(?<![\p{L}\p{N}_])_(?=\S)([\s\S]*?\S)_(?![\p{L}\p{N}_])/gu, '<em>$1</em>');
  return html.replace(/\u0000(\d+)\u0000/g, (_, n) => slots[Number(n)]);
}

// ---------- blocos ----------
function parseBlocks(lines) {
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (RE.blank.test(line)) { i++; continue; }
    let m;
    if ((m = RE.fence.exec(line))) {
      const body = [];
      i++;
      while (i < lines.length && !RE.fenceEnd.test(lines[i])) body.push(lines[i++]);
      i++;
      blocks.push({ type: 'code', lang: m[1], text: body.length ? body.join('\n') + '\n' : '' });
      continue;
    }
    if ((m = RE.heading.exec(line))) {
      blocks.push({ type: 'heading', level: m[1].length, text: (m[2] || '').trim() });
      i++;
      continue;
    }
    if (RE.hr.test(line)) { blocks.push({ type: 'hr' }); i++; continue; }
    if (RE.quote.test(line)) {
      const inner = [];
      while (i < lines.length && RE.quote.test(lines[i])) inner.push(lines[i++].replace(/^> ?/, ''));
      blocks.push({ type: 'quote', children: parseBlocks(inner) });
      continue;
    }
    const first = listMarker(line);
    if (first) {
      const list = { type: first.kind, start: first.start, items: [] };
      let cur = null;
      while (i < lines.length && !RE.blank.test(lines[i])) {
        const l = lines[i];
        const mk = listMarker(l);
        if (mk) {
          if (mk.kind !== first.kind || mk.key !== first.key) break;
          cur = { indent: mk.indent, lines: [mk.text] };
          list.items.push(cur);
        } else if (/^[ \t]/.test(l)) {
          const lead = /^ */.exec(l)[0].length;
          cur.lines.push(l.slice(Math.min(lead, cur.indent)));
        } else {
          if (RE.fence.test(l) || RE.heading.test(l) || RE.hr.test(l) || RE.quote.test(l)) break;
          cur.lines.push(l);
        }
        i++;
      }
      list.items = list.items.map(it => parseBlocks(it.lines));
      blocks.push(list);
      continue;
    }
    const para = [];
    while (i < lines.length && !RE.blank.test(lines[i]) && (para.length === 0 || !startsBlock(lines[i]))) para.push(lines[i++].replace(/^[ \t]+/, ''));
    blocks.push({ type: 'para', lines: para });
  }
  return blocks;
}

function paraHtml(lines) {
  const text = lines.map((l, idx) => (idx < lines.length - 1 && / {2,}$/.test(l) ? l.replace(/ +$/, '') + '\u0001' : l.replace(/[ \t]+$/, ''))).join('\n');
  return renderInline(text).replace(/\u0001/g, '<br>');
}

function blockHtml(b) {
  switch (b.type) {
    case 'code': return `<pre><code${b.lang ? ` class="language-${b.lang}"` : ''}>${escapeHtml(b.text)}</code></pre>`;
    case 'heading': return `<h${b.level}>${renderInline(b.text)}</h${b.level}>`;
    case 'hr': return '<hr>';
    case 'quote': return `<blockquote>\n${b.children.map(c => blockHtml(c) + '\n').join('')}</blockquote>`;
    case 'para': return `<p>${paraHtml(b.lines)}</p>`;
    case 'ul':
    case 'ol': {
      const open = b.type === 'ol' && b.start !== 1 ? `<ol start="${b.start}">` : `<${b.type}>`;
      const items = b.items.map(blocks => {
        const parts = blocks.map(c => (c.type === 'para' ? paraHtml(c.lines) : blockHtml(c)));
        let inner = parts.join('\n');
        if (blocks.length && blocks[0].type !== 'para') inner = '\n' + inner;
        if (blocks.length && blocks[blocks.length - 1].type !== 'para') inner += '\n';
        return `<li>${inner}</li>\n`;
      });
      return `${open}\n${items.join('')}</${b.type}>`;
    }
  }
}

export function render(markdown) {
  if (typeof markdown !== 'string') throw new TypeError('markdown deve ser string');
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  return parseBlocks(lines).map(b => blockHtml(b) + '\n').join('');
}
