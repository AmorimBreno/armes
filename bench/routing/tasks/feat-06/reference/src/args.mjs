export function parseArgs(argv) {
  const flags = {};
  const positionals = [];
  const put = (k, v) => {
    if (k in flags) flags[k] = Array.isArray(flags[k]) ? [...flags[k], v] : [flags[k], v];
    else flags[k] = v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { positionals.push(...argv.slice(i + 1)); break; }
    if (a === "-" || !a.startsWith("-")) { positionals.push(a); continue; }
    if (a.startsWith("--")) {
      const body = a.slice(2);
      const eq = body.indexOf("=");
      if (eq >= 0) { put(body.slice(0, eq), body.slice(eq + 1)); continue; }
      if (body.startsWith("no-") && body.length > 3) { put(body.slice(3), false); continue; }
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("-")) { put(body, next); i++; } else put(body, true);
      continue;
    }
    const body = a.slice(1);
    if (body.length === 1) {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("-")) { put(body, next); i++; } else put(body, true);
    } else if (body.includes("=")) {
      const eq = body.indexOf("=");
      put(body.slice(0, eq), body.slice(eq + 1));
    } else for (const ch of body) put(ch, true);
  }
  return { flags, positionals };
}
