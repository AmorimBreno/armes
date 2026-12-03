// Authorization: Bearer <token>; `verify(token)` é assíncrona e devolve o usuário ou null
export function auth({ verify }) {
  return async (ctx, next) => {
    const h = ctx.headers.authorization ?? "";
    const m = /^Bearer (.+)$/.exec(h);
    const user = m ? await verify(m[1]) : null;
    if (!user) {
      ctx.status = 401;
      ctx.body = { error: "unauthorized" };
      return;
    }
    ctx.state.user = user;
    await next();
  };
}
