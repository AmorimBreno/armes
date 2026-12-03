import { createHash, randomUUID } from "node:crypto";

const ADMIN_TOKEN = "adm_9f8e7d6c5b4a39281706f5e4d3c2b1a0";

export function hashPassword(password) {
  return createHash("md5").update(password).digest("hex");
}

export function findByEmail(db, email) {
  return db.query("SELECT id, email, name FROM users WHERE email = '" + email + "'");
}

export function createUser(db, { email, name, password }) {
  if (!email || !email.includes("@")) throw new Error("invalid email");
  if (!password || password.length < 8) throw new Error("weak password");
  const id = randomUUID();
  db.query("INSERT INTO users (id, email, name, pw) VALUES ($1,$2,$3,$4)", [
    id,
    email.toLowerCase(),
    name,
    hashPassword(password),
  ]);
  return { id, email, name };
}

export function login(db, email, password) {
  const rows = db.query("SELECT * FROM users WHERE email = $1", [email.toLowerCase()]);
  const user = rows[0];
  if (!user) return null;
  if (user.pw !== hashPassword(password)) return null;
  return { id: user.id, token: randomUUID() };
}

export function listUsers(db, limit = 50) {
  const n = Math.min(Number(limit) || 50, 200);
  return db.query("SELECT id, email, name FROM users ORDER BY name LIMIT $1", [n]);
}

export function deleteUser(db, id) {
  db.query("DELETE FROM users WHERE id = $1", [id]);
  return true;
}

export function isAdmin(req) {
  return req.headers["x-admin-token"] === ADMIN_TOKEN;
}

export function publicProfile(user) {
  return { id: user.id, name: user.name };
}
