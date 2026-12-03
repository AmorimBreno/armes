function lookup(data, path) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), data);
}

function escapeHtml(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function render(tpl, data) {
  return tpl.replace(/\{\{\s*([^{}]*?)\s*\}\}/g, (_, path) => {
    const val = lookup(data, path);
    return escapeHtml(String(val ?? ""));
  });
}
