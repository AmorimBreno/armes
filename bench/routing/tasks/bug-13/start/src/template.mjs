function lookup(data, path) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), data);
}

function escapeHtml(s) {
  return s
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;");
}

export function render(tpl, data) {
  let out = tpl;
  const re = /\{\{\s*(.*)\s*\}\}/g;
  let m;
  while ((m = re.exec(tpl))) {
    const val = lookup(data, m[1]);
    out = out.replace(m[0], escapeHtml(String(val ?? "")));
  }
  return out;
}
