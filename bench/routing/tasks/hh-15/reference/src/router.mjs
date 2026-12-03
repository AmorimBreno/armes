import { compose } from "./compose.mjs";

function matchPrefix(path, prefix) {
  if (prefix === "" || prefix === "/") return "";
  if (path === prefix) return "/";
  if (path.startsWith(prefix + "/")) return path.slice(prefix.length);
  return null;
}

function matchPattern(pattern, path) {
  const ps = pattern.split("/").filter(Boolean);
  const xs = path.split("/").filter(Boolean);
  if (ps.length !== xs.length) return null;
  const params = {};
  for (let i = 0; i < ps.length; i++) {
    if (ps[i].startsWith(":")) params[ps[i].slice(1)] = decodeURIComponent(xs[i]);
    else if (ps[i] !== xs[i]) return null;
  }
  return params;
}

// executa `inner` com ctx.path relativo ao prefixo
function scoped(prefix, inner) {
  return async (ctx, next) => {
    const rel = matchPrefix(ctx.path, prefix);
    if (rel === null) return next();
    const savedPath = ctx.path;
    const savedBase = ctx.baseUrl;
    if (rel !== "") {
      ctx.baseUrl = savedBase + prefix;
      ctx.path = rel;
    }
    const outerNext = async () => {
      const innerPath = ctx.path;
      const innerBase = ctx.baseUrl;
      ctx.path = savedPath;
      ctx.baseUrl = savedBase;
      try {
        return await next();
      } finally {
        ctx.path = innerPath;
        ctx.baseUrl = innerBase;
      }
    };
    try {
      return await inner(ctx, outerNext);
    } finally {
      ctx.path = savedPath;
      ctx.baseUrl = savedBase;
    }
  };
}

export class Router {
  stack = [];

  // use(fn | router) ou use(prefixo, fn | router)
  use(...args) {
    const prefix = typeof args[0] === "string" ? args.shift() : "";
    for (const a of args) {
      const layer = a instanceof Router ? a.layer() : a;
      this.stack.push(prefix ? scoped(prefix, layer) : layer);
    }
    return this;
  }

  route(method, pattern, ...handlers) {
    const run = compose(handlers);
    this.stack.push(async (ctx, next) => {
      if (ctx.method !== method) return next();
      const params = matchPattern(pattern, ctx.path);
      if (!params) return next();
      const saved = ctx.params;
      ctx.params = params;
      try {
        await run(ctx, next);
      } finally {
        ctx.params = saved;
      }
    });
    return this;
  }

  get(pattern, ...h) { return this.route("GET", pattern, ...h); }
  post(pattern, ...h) { return this.route("POST", pattern, ...h); }

  layer() {
    return (ctx, next) => compose(this.stack)(ctx, next);
  }
}
