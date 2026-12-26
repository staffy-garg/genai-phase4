// Central place for errors, so that every error response has the same shape.

// An error that carries an HTTP status code.
// expose: true means the message is safe to show to clients, even for 5xx errors.
// retryAfter: seconds the client should wait (used for rate limits).
export class AppError extends Error {
  constructor(statusCode, message, { expose = false, retryAfter } = {}) {
    super(message);
    this.statusCode = statusCode;
    this.expose = expose;
    this.retryAfter = retryAfter;
  }
}

// Runs when no route matched the request.
export function notFoundHandler(req, res, next) {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// Turns any error into a status code and a message that is safe to send.
export function toPublicError(err) {
  // express.json() sets err.status (400 for bad JSON, 413 for a body that is too large).
  const statusCode = err.statusCode || err.status || 500;
  let message = err.message;

  if (err.type === 'entity.parse.failed') {
    message = 'Request body contains invalid JSON';
  }

  // Log unexpected server errors for yourself, but do not reveal details to clients.
  // Exposed errors were written by us and have already been logged.
  if (statusCode >= 500 && !err.expose) {
    console.error(err);
    message = 'Internal server error';
  }

  return { statusCode, message };
}

// Express recognises an error handler by its FOUR parameters, so keep `next`
// even when it looks unused.
export function errorHandler(err, req, res, next) {
  // If a response is already being sent, let Express close the connection.
  if (res.headersSent) {
    return next(err);
  }

  if (err.retryAfter) {
    res.set('Retry-After', err.retryAfter);
  }

  const error = toPublicError(err);
  res.status(error.statusCode).json({ success: false, error });
}
