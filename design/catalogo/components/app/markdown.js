/* Armes · ArmesMarkdown: markdown mínimo e SEGURO para as mensagens da IA (chefe do projeto e chat global) e o "Visualizar" de arquivos .md.
   Segurança: todo o texto é escapado ANTES de qualquer marcação (HTML cru nunca passa); links só http/https (abrem fora do app,
   rel="noopener noreferrer"); imagens viram link de texto (nada remoto é carregado). Sem biblioteca externa.
   Suporta: parágrafos, quebra de linha, títulos (#..######), listas (-, *, +, 1.), citação (>), linha (---), blocos de código (```),
   `código`, **negrito**, __negrito__, *itálico*, _itálico_, ~~riscado~~, [texto](https://...), URLs soltas e tabelas simples (| a | b |).
   API: ArmesMarkdown.render(texto, { headings: true }) -> string HTML  ·  ArmesMarkdown.escape(texto) */
(function (g) {
  "use strict";
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const escape = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ESC[c]);
  const unescape = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (m, k) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[k]);

  /* URL já escapada (vem do texto escapado): só http/https, sem espaço nem caractere de controle */
  function safeUrl(escUrl) {
    const raw = unescape(escUrl).trim();
    if (!/^https?:\/\/[^\s<>"'`]+$/i.test(raw)) return null;
    try { const u = new URL(raw); if (u.protocol !== "http:" && u.protocol !== "https:") return null; return escape(u.href); } catch (e) { return null; }
  }
  const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

  /* trechos em linha (o texto já chegou escapado) */
  function inline(s) {
    const keep = [];
    const hold = (html) => "\u0000" + (keep.push(html) - 1) + "\u0000";
    s = s.replace(/(`+)([^`\n]|[^`\n][\s\S]*?[^`\n])\1(?!`)/g, (m, t, code) => hold(`<code>${code.trim() === "" ? code : code.replace(/^ (.*) $/, "$1")}</code>`));
    /* imagem: nunca carrega; vira link (se a URL for segura) ou só o texto alternativo */
    s = s.replace(/!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+&quot;[^\n]*?&quot;)?\)/g, (m, alt, url) => { const h = safeUrl(url); const t = "Imagem" + (alt ? ": " + alt : ""); return hold(h ? link(h, t) : t); });
    s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)(?:\s+&quot;[^\n]*?&quot;)?\)/g, (m, text, url) => { const h = safeUrl(url); return h ? hold(link(h, text)) : text + " (" + url + ")"; });
    s = s.replace(/&lt;(https?:\/\/[^\s&]+(?:&amp;[^\s&]+)*)&gt;/g, (m, url) => { const h = safeUrl(url); return h ? hold(link(h, url)) : m; });
    s = s.replace(/(^|[\s(])(https?:\/\/(?:(?!&quot;|&#39;|&lt;|&gt;)[^\s<])+)/g, (m, pre, url) => {
      const tail = (url.match(/[.,;:!?)\]]+$/) || [""])[0]; url = url.slice(0, url.length - tail.length);   // pontuação no fim da frase não é parte do endereço
      const h = safeUrl(url); return h ? pre + hold(link(h, url)) + tail : m;
    });
    s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>").replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, "$1<strong>$2</strong>");
    s = s.replace(/(^|[^*\w])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?!\*)/g, "$1<em>$2</em>").replace(/(^|[^\w])_(?=[^\s_])([^_\n]*?[^\s_])_(?!\w)/g, "$1<em>$2</em>");
    s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>");
    return s.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[+i]);
  }

  const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l) && l.includes("-");
  const cells = (l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

  function render(text, o) {
    o = o || {};
    const lines = escape(String(text == null ? "" : text).replace(/\r\n?/g, "\n")).split("\n");
    const out = [];
    let para = [];
    const flushPara = () => { if (para.length) { out.push("<p>" + para.map(inline).join("<br>") + "</p>"); para = []; } };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      let m;
      if ((m = l.match(/^\s*(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/))) {             // bloco de código
        flushPara();
        const fence = m[1], body = [];
        for (i++; i < lines.length && !lines[i].trim().startsWith(fence); i++) body.push(lines[i]);
        out.push(`<pre class="md-pre"${m[2] ? ` data-lang="${m[2]}"` : ""}><code>${body.join("\n")}</code></pre>`);
        continue;
      }
      if (!l.trim()) { flushPara(); continue; }
      if ((m = l.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/))) {                 // título
        flushPara();
        const n = Math.min(6, m[1].length + (o.headings === false ? 3 : 0));
        out.push(`<h${n} class="md-h">${inline(m[2])}</h${n}>`); continue;
      }
      if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l)) { flushPara(); out.push("<hr>"); continue; }
      if (/^\s{0,3}&gt;/.test(l)) {                                           // citação
        flushPara();
        const q = [];
        for (; i < lines.length && /^\s{0,3}&gt;/.test(lines[i]); i++) q.push(lines[i].replace(/^\s{0,3}&gt;\s?/, ""));
        i--; out.push("<blockquote>" + render(unescape(q.join("\n")), o) + "</blockquote>"); continue;
      }
      if (l.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {   // tabela simples
        flushPara();
        const head = cells(l), rows = [];
        for (i += 2; i < lines.length && lines[i].includes("|") && lines[i].trim(); i++) rows.push(cells(lines[i]));
        i--;
        out.push(`<div class="md-tbl"><table><thead><tr>${head.map((c) => `<th scope="col">${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, k) => `<td>${inline(r[k] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
        continue;
      }
      if ((m = l.match(/^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/))) {               // lista (um nível de aninhamento por recuo)
        flushPara();
        const ordered = /\d/.test(m[2]), tag = ordered ? "ol" : "ul", start = ordered ? parseInt(m[2], 10) : 1;
        const items = [];
        for (; i < lines.length; i++) {
          const x = lines[i].match(/^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/);
          if (x && x[1].length < 2 && /\d/.test(x[2]) === ordered) { items.push({ t: [x[3]], sub: [] }); continue; }
          if (x && x[1].length >= 2 && items.length) { items[items.length - 1].sub.push(lines[i].replace(/^\s{2,4}/, "")); continue; }
          if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) { items[items.length - 1].t.push(lines[i].trim()); continue; }
          break;
        }
        i--;
        out.push(`<${tag}${ordered && start !== 1 ? ` start="${start}"` : ""}>${items.map((it) => `<li>${it.t.map(inline).join("<br>")}${it.sub.length ? render(unescape(it.sub.join("\n")), o) : ""}</li>`).join("")}</${tag}>`);
        continue;
      }
      para.push(l.trim());
    }
    flushPara();
    return out.join("");
  }

  g.ArmesMarkdown = { render, escape };
})(window);
