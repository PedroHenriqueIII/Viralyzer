export class AppError extends Error {
  public code: string
  public statusCode: number
  public details?: Record<string, unknown>

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message)
    this.statusCode = statusCode
    this.code = code
    this.name = "AppError"
    this.details = details
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details && { details: this.details }),
      },
    }
  }
}

export const Errors = {
  NotFound: class NotFound extends AppError {
    constructor(code: string, msg: string) {
      super(404, code, msg)
    }
  },
  BadRequest: (code: string, msg: string, details?: Record<string, unknown>) =>
    new AppError(400, code, msg, details),
  Forbidden: (code: string, msg: string) => new AppError(403, code, msg),
  Unauthorized: (code: string, msg: string) => new AppError(401, code, msg),
  Conflict: (code: string, msg: string) => new AppError(409, code, msg),
  Internal: (msg: string, details?: Record<string, unknown>) =>
    new AppError(500, "INTERNAL_ERROR", msg, details),
}
