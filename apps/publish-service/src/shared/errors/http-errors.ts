import { HTTPError } from "fastify"

export class AppError extends HTTPError {
  constructor(
    statusCode: number,
    public code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(statusCode, message)
    this.name = "AppError"
    this.code = code
    ;(this as any)._details = details
  }

  get details() {
    return (this as any)._details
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
  NotFound: (code: string, msg: string) => new AppError(404, code, msg),
  BadRequest: (code: string, msg: string, details?: Record<string, unknown>) =>
    new AppError(400, code, msg, details),
  Forbidden: (code: string, msg: string) => new AppError(403, code, msg),
  Unauthorized: (code: string, msg: string) => new AppError(401, code, msg),
  Conflict: (code: string, msg: string) => new AppError(409, code, msg),
  Internal: (msg: string, details?: Record<string, unknown>) =>
    new AppError(500, "INTERNAL_ERROR", msg, details),
}
