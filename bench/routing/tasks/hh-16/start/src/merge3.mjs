// Merge de três vias por linhas. Veja o README.
export function merge3(base, ours, theirs) {
  const n = Math.max(base.length, ours.length, theirs.length);
  const chunks = [];
  let conflicts = 0;
  for (let i = 0; i < n; i++) {
    const b = base[i], o = ours[i], t = theirs[i];
    let line;
    if (o === t) line = o;
    else if (o === b) line = t;
    else if (t === b) line = o;
    else {
      chunks.push({ type: "conflict", base: b === undefined ? [] : [b], ours: o === undefined ? [] : [o], theirs: t === undefined ? [] : [t] });
      conflicts++;
      continue;
    }
    if (line === undefined) continue;
    const last = chunks[chunks.length - 1];
    if (last && last.type === "ok") last.lines.push(line);
    else chunks.push({ type: "ok", lines: [line] });
  }
  return { chunks, conflicts };
}
