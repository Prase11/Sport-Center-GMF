export class AppError extends Error {
  constructor(code, message, status = 409, details) {
    super(message)
    this.code = code
    this.status = status
    this.details = details
  }
}
export const notFound = (message) => new AppError('NOT_FOUND', message, 404)
export const invalid = (message) => new AppError('INVALID', message, 400)
