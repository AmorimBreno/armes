// Erro de domínio com código estável (VALIDATION, NOT_FOUND, FORBIDDEN, CONFLICT).
export class AppError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

export function fail(code, message) {
  return new AppError(code, message);
}
