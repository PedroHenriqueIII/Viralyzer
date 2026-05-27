export class AppError extends Error {
  public code: string
  public statusCode: number
  public details?: Record<string, unknown>

  constructor(statusCode: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message)
    this.statusCode = statusCode
    this.code = code
    this.details = details
    this.name = "AppError"
  }
}

export const Errors = {
  NotFound: (code: string, msg: string) => new AppError(404, code, msg),
  BadRequest: (code: string, msg: string, details?: Record<string, unknown>) =>
    new AppError(400, code, msg, details),
  Forbidden: (code: string, msg: string) => new AppError(403, code, msg),
  Unauthorized: (code: string, msg: string) => new AppError(401, code, msg),
  Conflict: (code: string, msg: string) => new AppError(409, code, msg),
  Internal: (msg: string, details?: Record<string, unknown>) =>
    new AppError(500, "INTERNAL_ERROR", msg, details),
}
