export class AppError extends Error {
  constructor(status, code, details = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const notFound = (what) => new AppError(404, "not_found", { what });
export const forbidden = () => new AppError(403, "forbidden");
export const badRequest = (field) => new AppError(400, "bad_request", { field });
export const conflict = (code, details = {}) => new AppError(409, code, details);
