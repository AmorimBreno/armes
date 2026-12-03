const COOKIE_MAX_AGE = 86400; // cookie de preferências, não é a sessão

export function prefsCookie(value) {
  return "prefs=" + value + "; Max-Age=" + COOKIE_MAX_AGE;
}
