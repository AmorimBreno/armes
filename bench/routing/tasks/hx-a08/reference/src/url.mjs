const RE = /^(([^:/?#]+):)?(\/\/([^/?#]*))?([^?#]*)(\?([^#]*))?(#(.*))?/s;

function split(s) {
  const m = RE.exec(s);
  return { scheme: m[2], authority: m[4], path: m[5], query: m[7], fragment: m[9] };
}

function removeDotSegments(path) {
  let input = path, out = "";
  while (input.length) {
    if (input.startsWith("../")) input = input.slice(3);
    else if (input.startsWith("./")) input = input.slice(2);
    else if (input.startsWith("/./")) input = input.slice(2);
    else if (input === "/.") input = "/";
    else if (input.startsWith("/../") || input === "/..") {
      input = input === "/.." ? "/" : input.slice(3);
      out = out.slice(0, Math.max(0, out.lastIndexOf("/")));
    } else if (input === "." || input === "..") input = "";
    else {
      const i = input.indexOf("/", 1);
      const seg = i === -1 ? input : input.slice(0, i);
      out += seg;
      input = input.slice(seg.length);
    }
  }
  return out;
}

function recompose(t) {
  let s = "";
  if (t.scheme !== undefined) s += t.scheme + ":";
  if (t.authority !== undefined) s += "//" + t.authority;
  s += t.path;
  if (t.query !== undefined) s += "?" + t.query;
  if (t.fragment !== undefined) s += "#" + t.fragment;
  return s;
}

export function resolve(base, ref) {
  const B = split(String(base));
  if (B.scheme === undefined) throw new Error("base must be absolute");
  const R = split(String(ref));
  const T = {};
  if (R.scheme !== undefined) {
    T.scheme = R.scheme; T.authority = R.authority; T.path = removeDotSegments(R.path); T.query = R.query;
  } else {
    if (R.authority !== undefined) {
      T.authority = R.authority; T.path = removeDotSegments(R.path); T.query = R.query;
    } else {
      if (R.path === "") {
        T.path = B.path;
        T.query = R.query !== undefined ? R.query : B.query;
      } else {
        if (R.path.startsWith("/")) T.path = removeDotSegments(R.path);
        else {
          const merged = B.authority !== undefined && B.path === "" ? "/" + R.path : B.path.slice(0, B.path.lastIndexOf("/") + 1) + R.path;
          T.path = removeDotSegments(merged);
        }
        T.query = R.query;
      }
      T.authority = B.authority;
    }
    T.scheme = B.scheme;
  }
  T.fragment = R.fragment;
  return recompose(T);
}

const UNRESERVED = /^[A-Za-z0-9\-._~]$/;
function pct(s) {
  return s.replace(/%([0-9A-Fa-f]{2})/g, (m, h) => {
    const c = String.fromCharCode(parseInt(h, 16));
    return UNRESERVED.test(c) ? c : "%" + h.toUpperCase();
  });
}

const DEFAULT_PORT = { http: "80", https: "443", ws: "80", wss: "443", ftp: "21" };
const EMPTY_PATH_SLASH = new Set(["http", "https", "ws", "wss", "ftp"]);

export function normalize(url) {
  const U = split(String(url));
  if (U.scheme === undefined) throw new Error("url must be absolute");
  const scheme = U.scheme.toLowerCase();
  const T = { scheme };
  if (U.authority !== undefined) {
    let a = U.authority, userinfo = "";
    const at = a.lastIndexOf("@");
    if (at !== -1) { userinfo = pct(a.slice(0, at)) + "@"; a = a.slice(at + 1); }
    let host = a, port = "";
    const m = /^(.*?)(?::(\d*))?$/.exec(a);
    if (a.startsWith("[")) {
      const close = a.indexOf("]");
      host = a.slice(0, close + 1);
      const rest = a.slice(close + 1);
      port = rest.startsWith(":") ? rest.slice(1) : "";
    } else if (m) { host = m[1]; port = m[2] ?? ""; }
    host = host.toLowerCase();
    if (port === "" || (DEFAULT_PORT[scheme] !== undefined && Number(port) === Number(DEFAULT_PORT[scheme]) && /^\d+$/.test(port))) port = "";
    T.authority = userinfo + host + (port ? ":" + port : "");
  }
  let path = pct(U.path);
  if (T.authority !== undefined || path.startsWith("/")) path = removeDotSegments(path);
  if (T.authority !== undefined && path === "" && EMPTY_PATH_SLASH.has(scheme)) path = "/";
  T.path = path;
  T.query = U.query === undefined ? undefined : pct(U.query);
  T.fragment = U.fragment === undefined ? undefined : pct(U.fragment);
  return recompose(T);
}
