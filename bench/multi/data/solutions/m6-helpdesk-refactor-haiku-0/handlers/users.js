import { fail } from '../errors.js';
import { validateEmail, validateRole, validateText } from '../domain/validation.js';

const NAME = { label: 'nome', min: 2, max: 80 };

export function createUserHandlers({ users }) {
  return {
    create(data) {
      data = data || {};
      const name = validateText(data.name, NAME);
      const email = validateEmail(data.email);
      const role = validateRole(data.role ?? 'customer');
      if (users.findByEmail(email)) throw fail('CONFLICT', 'e-mail já cadastrado: ' + email);
      return users.insert({ name, email, role, active: true });
    },

    update(id, patch) {
      patch = patch || {};
      users.get(id);
      const next = {};
      if ('name' in patch) next.name = validateText(patch.name, NAME);
      if ('email' in patch) {
        const e = validateEmail(patch.email);
        const other = users.findByEmail(e);
        if (other && other.id !== id) throw fail('CONFLICT', 'e-mail já cadastrado: ' + e);
        next.email = e;
      }
      if ('role' in patch) next.role = validateRole(patch.role);
      if ('active' in patch) next.active = Boolean(patch.active);
      return users.update(id, next);
    },

    get: id => users.get(id),

    list(filter) {
      const role = filter ? filter.role : undefined;
      if (role !== undefined) validateRole(role);
      return users.list().filter(u => !role || u.role === role);
    },
  };
}
