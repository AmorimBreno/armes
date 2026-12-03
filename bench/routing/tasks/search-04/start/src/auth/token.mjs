const TOKEN_TTL = 900;

export function tokenExpiry(now = Date.now()) {
  return now + TOKEN_TTL * 1000;
}
