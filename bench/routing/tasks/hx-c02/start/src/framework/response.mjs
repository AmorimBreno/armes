export function makeRes() {
  return { status: 200, headers: {}, body: null, set(k, v) { this.headers[k.toLowerCase()] = v; return this; } };
}
