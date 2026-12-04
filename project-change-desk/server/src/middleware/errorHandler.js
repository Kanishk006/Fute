// Centralised error handler. Express recognises it as an error handler because
// it has FOUR parameters (err, req, res, next). Any error thrown in a route —
// including in async functions (Express 5 catches those for us) — ends up here.
import { isProduction } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  // A response was already (partly) sent: let Express close the connection.
  if (res.headersSent) {
    return next(err);
  }

  // Mongoose schema validation failed -> the client sent bad data (400), not a server bug.
  if (err.name === 'ValidationError' && err.errors) {
    err.statusCode = 400;
    err.details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    err.message = 'Validation failed';
  }

  const statusCode = err.statusCode || err.status || 500;
  // ApiErrors are failures we anticipated (e.g. "AI service timed out", 504):
  // their message is written for users, and a stack trace would only add noise.
  const unexpected = !(err instanceof ApiError);

  // Unexpected server errors are logged so we can debug them.
  if (statusCode >= 500 && unexpected) {
    console.error(err);
  }

  // Optional response headers set by the code that threw (e.g. WWW-Authenticate on 401).
  if (err.headers) {
    res.set(err.headers);
  }

  res.status(statusCode).json({
    success: false,
    message:
      statusCode >= 500 && isProduction
        ? 'Something went wrong' // don't leak internals in production
        : err.message,
    ...(err.details && { details: err.details }),
    ...(!isProduction && statusCode >= 500 && unexpected && { stack: err.stack }),
  });
}
