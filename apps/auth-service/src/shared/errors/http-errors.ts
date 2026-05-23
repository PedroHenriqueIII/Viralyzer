export class AppError extends Error {
  public code: string
  public statusCode: number

  constructor(statusCode: number, code: string, message: string) {
    super(message)
    this.statusCode = statusCode
    this.code = code
    this.name = "AppError"
  }
}

export const Errors = {
  NotFound: (code: string, msg: string) => new AppError(404, code, msg),
  BadRequest: (code: string, msg: string) => new AppError(400, code, msg),
  Forbidden: (code: string, msg: string) => new AppError(403, code, msg),
  Unauthorized: (code: string, msg: string) => new AppError(401, code, msg),
  Conflict: (code: string, msg: string) => new AppError(409, code, msg),
  Internal: (msg: string) => new AppError(500, "INTERNAL_ERROR", msg),
}