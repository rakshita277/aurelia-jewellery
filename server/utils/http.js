'use strict';

/** Error that is safe to show to the client. */
class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields; // optional { fieldName: 'message' }
  }
}

const badRequest = (msg, fields) => new HttpError(400, msg, fields);
const unauthorized = (msg = 'Please sign in to continue.') => new HttpError(401, msg);
const forbidden = (msg = 'You do not have permission to do that.') => new HttpError(403, msg);
const notFound = (msg = 'Not found.') => new HttpError(404, msg);
const conflict = (msg, fields) => new HttpError(409, msg, fields);

module.exports = { HttpError, badRequest, unauthorized, forbidden, notFound, conflict };
