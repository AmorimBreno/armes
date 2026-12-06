import { db, nextId } from '../db.js';
import { err, clone } from '../legacy.js';

function checkEmail(email) {
  const e = String(email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw err('VALIDATION', 'e-mail inválido: ' + email);
  return e;
}

export function createUser(data) {
  data = data || {};
  // nome
  if (typeof data.name !== 'string' || !data.name.trim()) throw err('VALIDATION', 'nome obrigatório');
  const name = data.name.trim();
  if (name.length < 2) throw err('VALIDATION', 'nome muito curto');
  if (name.length > 80) throw err('VALIDATION', 'nome muito longo');
  // email
  const email = checkEmail(data.email);
  // papel
  let role = data.role;
  if (role === undefined || role === null) role = 'customer';
  if (!['customer', 'agent', 'admin'].includes(role)) throw err('VALIDATION', 'papel inválido: ' + data.role);
  for (const u of db.users) {
    if (u.email === email) throw err('CONFLICT', 'e-mail já cadastrado: ' + email);
  }
  const user = { id: nextId('u'), name, email, role, active: true };
  db.users.push(user);
  return clone(user);
}

export function updateUser(id, patch) {
  patch = patch || {};
  const user = db.users.find(u => u.id === id);
  if (!user) throw err('NOT_FOUND', 'usuário não encontrado: ' + id);
  const next = {};
  if ('name' in patch) {
    if (typeof patch.name !== 'string' || !patch.name.trim()) throw err('VALIDATION', 'nome obrigatório');
    const n = patch.name.trim();
    if (n.length < 2) throw err('VALIDATION', 'nome muito curto');
    if (n.length > 80) throw err('VALIDATION', 'nome muito longo');
    next.name = n;
  }
  if ('email' in patch) {
    const e = String(patch.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw err('VALIDATION', 'e-mail inválido: ' + patch.email);
    const other = db.users.find(u => u.email === e);
    if (other && other.id !== id) throw err('CONFLICT', 'e-mail já cadastrado: ' + e);
    next.email = e;
  }
  if ('role' in patch) {
    if (!['customer', 'agent', 'admin'].includes(patch.role)) throw err('VALIDATION', 'papel inválido: ' + patch.role);
    next.role = patch.role;
  }
  if ('active' in patch) next.active = Boolean(patch.active);
  Object.assign(user, next);
  return clone(user);
}

export function getUser(id) {
  const user = db.users.find(u => u.id === id);
  if (!user) throw err('NOT_FOUND', 'usuário não encontrado: ' + id);
  return clone(user);
}

export function listUsers(filter) {
  const role = filter ? filter.role : undefined;
  if (role !== undefined && !['customer', 'agent', 'admin'].includes(role)) throw err('VALIDATION', 'papel inválido: ' + role);
  const out = [];
  for (const u of db.users) {
    if (!role || u.role === role) out.push(clone(u));
  }
  return out;
}
