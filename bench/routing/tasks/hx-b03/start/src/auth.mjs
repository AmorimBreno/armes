export function authenticate(req, users) {
  const id = req.headers?.["x-user"];
  if (!id) return null;
  return users.find((u) => u.id === id) ?? null;
}

// Usuário só enxerga recursos da própria organização; org "*" enxerga todas.
export const canSeeOrg = (user, org) => user.org === "*" || user.org === org;
