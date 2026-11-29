export class HttpError extends Error {
  constructor(status, code, message, fields = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export function badRequest(message, fields = null, code = 'validation_error') {
  return new HttpError(400, code, message, fields);
}

export function notFound(message = 'Record not found') {
  return new HttpError(404, 'not_found', message);
}

export function conflict(message, code = 'conflict', fields = null) {
  return new HttpError(409, code, message, fields);
}

export function unauthorized(message = 'Please sign in to access your shop.') {
  return new HttpError(401, 'unauthorized', message);
}

export function forbidden(message = 'You do not have access to this shop resource.') {
  return new HttpError(403, 'forbidden', message);
}
