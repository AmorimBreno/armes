const TOKENS = new Map([
  ["good-token", { user: "ana", exp: 2_000_000_000_000 }],
  ["expired-token", { user: "bob", exp: 1_000 }],
]);

export async function auth(req, res, next, state) {
  const raw = req.headers?.authorization ?? "";
  const tok = TOKENS.get(raw.replace(/^Bearer /, ""));
  if (!tok || tok.exp < (state.now ?? Date.now())) {
    res.status = 401;
    res.body = { error: "unauthorized" };
    return;
  }
  req.user = tok.user;
  await next();
}
