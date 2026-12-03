import { DateError } from "./errors.mjs";

const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})?)?$/;
const BR = /^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}):(\d{2})(?::(\d{2}))?)?$/;

function build(y, mo, d, h, mi, s, ms, offMin) {
  if (h > 23 || mi > 59 || s > 59) throw new DateError("hora inválida");
  return Date.UTC(y, mo - 1, d, h, mi, s, ms) - offMin * 60000;
}

export function parseDate(str) {
  let m = ISO.exec(str);
  if (m) {
    const [, y, mo, d, h = "0", mi = "0", s = "0", frac = "0", z = "Z"] = m;
    let off = 0;
    if (z !== "Z") {
      const sign = z[0] === "-" ? -1 : 1;
      off = sign * Number(z.slice(1, 3)) * 60 + Number(z.slice(4, 6));
    }
    const ms = Math.round(parseFloat("0." + frac) * 1000);
    return build(+y, +mo, +d, +h, +mi, +s, ms, off);
  }
  m = BR.exec(str);
  if (m) {
    const [, d, mo, y, h = "0", mi = "0", s = "0"] = m;
    return build(+y, +mo, +d, +h, +mi, +s, 0, 0);
  }
  throw new DateError("formato de data não reconhecido: " + str);
}

export function formatDate(ms) {
  return new Date(ms).toISOString();
}
