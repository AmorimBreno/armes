import { auditLog } from "./audit-log.mjs";

// Decorator: grava no audit log depois que o handler roda com sucesso.
export function audited(action, handler) {
  return new Proxy(handler, {
    async apply(target, thisArg, args) {
      const result = await Reflect.apply(target, thisArg, args);
      const [req] = args;
      auditLog.push({ action, user: req.user ?? null });
      return result;
    },
  });
}
