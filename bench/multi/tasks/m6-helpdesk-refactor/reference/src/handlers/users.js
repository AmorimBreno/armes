// Casos de uso de usuários.
import { notFoundError, conflictError } from '../errors.js';
import { requireText, validateEmail, oneOf } from '../domain/validation.js';
import { ROLES } from '../domain/permissions.js';

export function createUserHandlers({ users }) {
  const mustGet = id => {
    const u = users.get(id);
    if (!u) throw notFoundError(`usuário não encontrado: ${id}`);
    return u;
  };
  const assertFreeEmail = (email, id = null) => {
    const other = users.byEmail(email);
    if (other && other.id !== id) throw conflictError(`e-mail já cadastrado: ${email}`);
  };

  return {
    create({ name, email, role } = {}) {
      const n = requireText(name, 'nome', { min: 2, max: 80 });
      const e = validateEmail(email);
      const r = oneOf(role, 'papel', ROLES, 'customer');
      assertFreeEmail(e);
      return users.insert({ name: n, email: e, role: r, active: true });
    },
    update(id, patch = {}) {
      mustGet(id);
      const next = {};
      if ('name' in patch) next.name = requireText(patch.name, 'nome', { min: 2, max: 80 });
      if ('email' in patch) {
        next.email = validateEmail(patch.email);
        assertFreeEmail(next.email, id);
      }
      if ('role' in patch) next.role = oneOf(patch.role, 'papel', ROLES);
      if ('active' in patch) next.active = Boolean(patch.active);
      return users.update(id, next);
    },
    get: mustGet,
    list({ role } = {}) {
      if (role !== undefined) oneOf(role, 'papel', ROLES);
      return users.list({ role });
    },
  };
}
