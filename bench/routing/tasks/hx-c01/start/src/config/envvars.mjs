// APP_HTTP_TIMEOUT é em SEGUNDOS (legado do launcher antigo).
const MAP = {
  APP_HTTP_TIMEOUT: ["http.timeoutMs", (v) => Number(v) * 1000],
  APP_LOG_LEVEL: ["logLevel", String],
};

export function fromEnv(env = process.env) {
  const out = {};
  for (const [name, [path, cast]] of Object.entries(MAP)) {
    if (env[name] === undefined) continue;
    const parts = path.split(".");
    let cur = out;
    for (const p of parts.slice(0, -1)) cur = cur[p] ??= {};
    cur[parts.at(-1)] = cast(env[name]);
  }
  return out;
}
