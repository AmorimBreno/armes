// Erro de aplicação com código estável (VALIDATION, NOT_FOUND, FORBIDDEN, CONFLICT).
export class AppError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

export const validationError = msg => new AppError('VALIDATION', msg);
export const notFoundError = msg => new AppError('NOT_FOUND', msg);
export const forbiddenError = msg => new AppError('FORBIDDEN', msg);
export const conflictError = msg => new AppError('CONFLICT', msg);
