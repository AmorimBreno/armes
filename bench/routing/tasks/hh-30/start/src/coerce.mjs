import { CoerceError } from "./errors.mjs";
import { parseDate, formatDate } from "./dates.mjs";
import { DateError } from "./errors.mjs";

const TRUE = new Set(["true", "1", "yes", "sim"]);
const FALSE = new Set(["false", "0", "no", "não", "nao"]);

export function coerce(value, type) {
  if (type === "string") return value;
  const t = value.trim();
  switch (type) {
    case "int": {
      if (t === "") return 0;
      if (!/^-?\d+$/.test(t) || !Number.isSafeInteger(Number(t))) throw new CoerceError("inteiro inválido: " + value);
      return Number(t);
    }
    case "decimal": {
      if (!/^-?\d+(\.\d+)?$/.test(t)) throw new CoerceError("decimal inválido: " + value);
      return Number(t);
    }
    case "bool": {
      const k = t.toLowerCase();
      if (TRUE.has(k)) return true;
      if (FALSE.has(k)) return false;
      throw new CoerceError("booleano inválido: " + value);
    }
    case "date": {
      try {
        return formatDate(parseDate(t));
      } catch (e) {
        if (e instanceof DateError) throw new CoerceError(e.message);
        throw e;
      }
    }
    default:
      throw new CoerceError("tipo desconhecido: " + type);
  }
}
