import { DateError } from "./errors.mjs";

const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})?)?$/;
const BR = /^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}):(\d{2})(?::(\d{2}))?)?$/;

function build(y, mo, d, h, mi, s, ms, offMin) {
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || s > 59) throw new DateError("data/hora inválida");
  const dt = new Date(0);
  dt.setUTCFullYear(y, mo - 1, d);
  dt.setUTCHours(h, mi, s, ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) throw new DateError("dia inexistente");
  return dt.getTime() - offMin * 60000;
}

export function parseDate(str) {
  let m = ISO.exec(str);
  if (m) {
    const [, y, mo, d, h = "0", mi = "0", s = "0", frac = "0", z = "Z"] = m;
    let off = 0;
    if (z !== "Z") {
      const sign = z[0] === "-" ? -1 : 1;
      const oh = Number(z.slice(1, 3)), om = Number(z.slice(4, 6));
      if (oh > 23 || om > 59) throw new DateError("fuso inválido");
      off = sign * (oh * 60 + om);
    }
    const ms = Number((frac + "00").slice(0, 3));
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
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  if (Number.isNaN(ms) || y < 0 || y > 9999) throw new RangeError("ano fora de 0000..9999");
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(y, 4)}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}T${p(dt.getUTCHours())}:${p(dt.getUTCMinutes())}:${p(dt.getUTCSeconds())}.${p(dt.getUTCMilliseconds(), 3)}Z`;
}
