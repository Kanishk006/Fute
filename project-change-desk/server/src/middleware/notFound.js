// Runs when no route matched the request. It creates a 404 error and passes
// it to the error handler, so ALL error responses share the same JSON shape.
import { ApiError } from '../utils/ApiError.js';

export function notFound(req, res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}
