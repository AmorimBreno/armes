// Quebra de linha para relatórios em texto puro.

const SEP = /[ \t\n]+/;

export function words(par) {
  return par.split(SEP).filter((w) => w.length > 0);
}

function wrapParagraph(par, width) {
  const ws = words(par);
  const lines = [];
  let cur = "";
  for (const w of ws) {
    if (cur === "") cur = w;
    else if (cur.length + 1 + w.length <= width) cur += " " + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

export function wrapLines(text, width) {
  return wrap(text, width).split("\n");
}

export function wrap(text, width) {
  if (!Number.isInteger(width) || width < 1) throw new RangeError("width inválido");
  return text
    .split("\n\n")
    .map((p) => wrapParagraph(p, width).join("\n"))
    .join("\n\n");
}
