export class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const badRequest = (message, fields) => new HttpError(400, 'validation_failed', message, fields);
export const notFound = (message = 'Not found') => new HttpError(404, 'not_found', message);
export const conflict = (message, fields) => new HttpError(409, 'conflict', message, fields);
export const unprocessable = (message, fields) => new HttpError(422, 'unprocessable', message, fields);
